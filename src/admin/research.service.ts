import { Injectable } from '@nestjs/common';
import { Difficulty, QuestionStatus } from '../generated/prisma/client';
import { ApiError } from '../http';
import { Database } from '../database';

const difficultyLabels: Record<Difficulty, string> = {
  EASY: 'facile',
  MEDIUM: 'moyenne',
  HARD: 'difficile',
};

const imageLicenses = ['cc0', 'pdm', 'by', 'by-sa'];

interface ResearchRequest {
  modeCode: string;
  categoryId: string;
  easyCount: number;
  mediumCount: number;
  hardCount: number;
  focus?: string;
}

interface GeneratedQuestion {
  statement: string;
  difficulty: Difficulty;
  explanation: string;
  sourceUrl: string;
  sourceTitle: string;
  imageSearchQuery: string;
  options: { label: string; isCorrect: boolean }[];
}

interface WebSource {
  url: string;
  title?: string;
}

function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function similarQuestion(left: string, right: string) {
  const normalizedLeft = normalizeText(left);
  const normalizedRight = normalizeText(right);
  if (!normalizedLeft || !normalizedRight) return false;
  if (normalizedLeft === normalizedRight) return true;
  const leftTokens = new Set(
    normalizedLeft.split(' ').filter((part) => part.length > 3),
  );
  const rightTokens = new Set(
    normalizedRight.split(' ').filter((part) => part.length > 3),
  );
  if (leftTokens.size < 4 || rightTokens.size < 4) return false;
  const overlap = [...leftTokens].filter((part) =>
    rightTokens.has(part),
  ).length;
  return overlap / Math.min(leftTokens.size, rightTokens.size) >= 0.82;
}

function canonicalUrl(value: string) {
  try {
    const url = new URL(value);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return null;
    url.hash = '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

function readOutputText(payload: Record<string, unknown>) {
  if (typeof payload.output_text === 'string') return payload.output_text;
  const output = Array.isArray(payload.output)
    ? payload.output
    : Array.isArray(payload.steps)
      ? payload.steps
      : [];
  for (const item of output) {
    if (!item || typeof item !== 'object') continue;
    const message = item as { type?: string; content?: unknown[] };
    if (
      !['message', 'model_output'].includes(message.type ?? '') ||
      !Array.isArray(message.content)
    )
      continue;
    const text = message.content
      .map((part) =>
        part && typeof part === 'object'
          ? (part as { text?: unknown }).text
          : null,
      )
      .find((part): part is string => typeof part === 'string');
    if (text) return text;
  }
  return null;
}

function readProviderErrorCode(payload: unknown) {
  if (!payload || typeof payload !== 'object') return null;
  const error = (payload as { error?: unknown }).error;
  if (!error || typeof error !== 'object') return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : null;
}

function readSources(payload: Record<string, unknown>): WebSource[] {
  const found = new Map<string, WebSource>();
  const output = Array.isArray(payload.output)
    ? payload.output
    : Array.isArray(payload.steps)
      ? payload.steps
      : [];
  for (const item of output) {
    if (!item || typeof item !== 'object') continue;
    const row = item as {
      type?: string;
      action?: { sources?: unknown[] };
      content?: { annotations?: unknown[] }[];
    };
    for (const source of row.action?.sources ?? []) {
      if (!source || typeof source !== 'object') continue;
      const value = source as { url?: unknown; title?: unknown };
      if (typeof value.url === 'string') {
        const url = canonicalUrl(value.url);
        if (url)
          found.set(url, {
            url,
            title: typeof value.title === 'string' ? value.title : undefined,
          });
      }
    }
    for (const content of row.content ?? []) {
      for (const annotation of content.annotations ?? []) {
        if (!annotation || typeof annotation !== 'object') continue;
        const citation = (
          annotation as { url_citation?: { url?: unknown; title?: unknown } }
        ).url_citation;
        if (typeof citation?.url !== 'string') continue;
        const url = canonicalUrl(citation.url);
        if (url)
          found.set(url, {
            url,
            title:
              typeof citation.title === 'string' ? citation.title : undefined,
          });
      }
    }
  }
  return [...found.values()];
}

function outputSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['questions'],
    properties: {
      questions: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: [
            'statement',
            'difficulty',
            'explanation',
            'sourceUrl',
            'sourceTitle',
            'imageSearchQuery',
            'options',
          ],
          properties: {
            statement: { type: 'string' },
            difficulty: { type: 'string', enum: ['EASY', 'MEDIUM', 'HARD'] },
            explanation: { type: 'string' },
            sourceUrl: { type: 'string' },
            sourceTitle: { type: 'string' },
            imageSearchQuery: { type: 'string' },
            options: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['label', 'isCorrect'],
                properties: {
                  label: { type: 'string' },
                  isCorrect: { type: 'boolean' },
                },
              },
            },
          },
        },
      },
    },
  };
}

@Injectable()
export class ResearchService {
  constructor(private readonly db: Database) {}

  async generate(request: ResearchRequest) {
    const total = request.easyCount + request.mediumCount + request.hardCount;
    if (total < 1 || total > 10) {
      throw new ApiError(
        400,
        'INVALID_RESEARCH_COUNT',
        'Choisis entre 1 et 10 questions par recherche.',
      );
    }

    const [mode, category] = await Promise.all([
      this.db.gameMode.findUnique({ where: { code: request.modeCode } }),
      this.db.category.findUnique({ where: { id: request.categoryId } }),
    ]);
    if (!mode)
      throw new ApiError(404, 'MODE_NOT_FOUND', 'Mode de jeu introuvable.');
    if (!category)
      throw new ApiError(404, 'CATEGORY_NOT_FOUND', 'Rubrique introuvable.');
    const provider =
      process.env.AI_RESEARCH_PROVIDER?.trim().toLowerCase() || 'openai';
    if (!['openai', 'gemini'].includes(provider)) {
      throw new ApiError(
        503,
        'AI_PROVIDER_INVALID',
        'AI_RESEARCH_PROVIDER doit valoir « openai » ou « gemini ».',
      );
    }
    const apiKey =
      provider === 'gemini'
        ? process.env.GEMINI_API_KEY?.trim()
        : process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      throw new ApiError(
        503,
        'AI_NOT_CONFIGURED',
        provider === 'gemini'
          ? 'Configure GEMINI_API_KEY dans backend/.env pour lancer une recherche IA avec Gemini.'
          : 'Configure OPENAI_API_KEY dans backend/.env pour lancer une recherche IA.',
      );
    }

    const [existing, relatedModes] = await Promise.all([
      this.db.question.findMany({
        where: { modeId: mode.id, status: { not: QuestionStatus.ARCHIVED } },
        orderBy: { updatedAt: 'desc' },
        take: 60,
        select: { statement: true },
      }),
      this.db.gameMode.findMany({
        where: { isActive: true },
        select: { code: true, name: true },
      }),
    ]);
    const requestedCounts = {
      EASY: request.easyCount,
      MEDIUM: request.mediumCount,
      HARD: request.hardCount,
    };
    const generated = await this.researchQuestions({
      provider,
      apiKey,
      mode: {
        code: mode.code,
        name: mode.name,
        description: mode.description,
        requiresMedia: mode.requiresMedia,
      },
      categoryName: category.name,
      requestedCounts,
      focus: request.focus?.trim() ?? '',
      existingQuestions: existing.map((question) => question.statement),
      relatedModes,
    });

    const sourceSet = new Map(
      readSources(generated.payload).map((source) => [
        canonicalUrl(source.url)!,
        source,
      ]),
    );
    const questions = generated.questions;
    const rejected = { duplicate: 0, source: 0, format: 0 };
    const accepted: {
      draft: GeneratedQuestion;
      sourceUrl: string;
      sourceTitle: string;
      mediaUrl: string | null;
      mediaCredit: string | null;
    }[] = [];
    const seen = existing.map((question) => question.statement);

    for (const draft of questions) {
      if (!this.validDraft(draft)) {
        rejected.format++;
        continue;
      }
      const sourceUrl = canonicalUrl(draft.sourceUrl);
      const source = sourceUrl ? sourceSet.get(sourceUrl) : undefined;
      if (!sourceUrl || sourceUrl.length > 500 || !source) {
        rejected.source++;
        continue;
      }
      const expectedCount = requestedCounts[draft.difficulty];
      if (
        !expectedCount ||
        accepted.filter((item) => item.draft.difficulty === draft.difficulty)
          .length >= expectedCount
      ) {
        rejected.format++;
        continue;
      }
      if (
        seen.some((statement) => similarQuestion(statement, draft.statement))
      ) {
        rejected.duplicate++;
        continue;
      }
      seen.push(draft.statement);
      accepted.push({
        draft,
        sourceUrl,
        sourceTitle: source.title ?? draft.sourceTitle,
        mediaUrl: null,
        mediaCredit: null,
      });
    }

    if (mode.requiresMedia) {
      let cursor = 0;
      const workers = Array.from(
        { length: Math.min(3, accepted.length) },
        async () => {
          while (cursor < accepted.length) {
            const index = cursor++;
            const image = await this.findOpenImage(
              accepted[index].draft.imageSearchQuery,
            );
            accepted[index].mediaUrl = image?.url ?? null;
            accepted[index].mediaCredit = image?.credit ?? null;
          }
        },
      );
      await Promise.all(workers);
    }

    if (accepted.length === 0) {
      throw new ApiError(
        422,
        'NO_VERIFIED_DRAFTS',
        'Aucune question n’a pu être vérifiée avec une source trouvée. Réessaie avec une autre rubrique ou précision.',
      );
    }

    const created = await this.db.$transaction(async (tx) => {
      const results = [];
      for (const item of accepted) {
        const question = await tx.question.create({
          data: {
            modeId: mode.id,
            categoryId: category.id,
            statement: item.draft.statement.trim(),
            explanation: item.draft.explanation.trim(),
            difficulty: item.draft.difficulty,
            source: item.sourceUrl,
            mediaUrl: item.mediaUrl,
            mediaCredit: item.mediaCredit,
            status: QuestionStatus.DRAFT,
            options: {
              create: item.draft.options.map((option) => ({
                label: option.label.trim(),
                isCorrect: option.isCorrect,
              })),
            },
          },
          include: { options: { orderBy: { id: 'asc' } } },
        });
        await tx.adminAuditLog.create({
          data: {
            actor: 'admin-token',
            action: 'AI_RESEARCH_DRAFT_CREATED',
            entity: 'Question',
            entityId: question.id,
            details: {
              modeCode: mode.code,
              category: category.name,
              source: item.sourceUrl,
            },
          },
        });
        results.push({
          id: question.id,
          statement: question.statement,
          difficulty: question.difficulty,
          source: item.sourceUrl,
          sourceTitle: item.sourceTitle,
          mediaUrl: item.mediaUrl,
          mediaCredit: item.mediaCredit,
          needsImage: mode.requiresMedia && !item.mediaUrl,
        });
      }
      return results;
    });

    return {
      mode: mode.name,
      category: category.name,
      requested: total,
      created: created.length,
      rejected,
      questions: created,
    };
  }

  private async researchQuestions(input: {
    provider: string;
    apiKey: string;
    mode: {
      code: string;
      name: string;
      description: string | null;
      requiresMedia: boolean;
    };
    categoryName: string;
    requestedCounts: Record<Difficulty, number>;
    focus: string;
    existingQuestions: string[];
    relatedModes: { code: string; name: string }[];
  }) {
    const model =
      input.provider === 'gemini'
        ? process.env.GEMINI_RESEARCH_MODEL?.trim() || 'gemini-3.8-flash'
        : process.env.OPENAI_RESEARCH_MODEL?.trim() || 'gpt-6.2-astra';
    const requiredDistribution = Object.entries(input.requestedCounts)
      .filter(([, count]) => count > 0)
      .map(
        ([difficulty, count]) =>
          `${count} ${difficultyLabels[difficulty as Difficulty]}`,
      )
      .join(', ');
    const instructions = [
      'Tu es un documentaliste et rédacteur de quiz ivoirien. Tu recherches sur le web avant de rédiger.',
      'Crée des questions originales à partir de faits vérifiables. Ne copie pas les formulations d’autres quiz.',
      'Privilégie les sources primaires ivoiriennes, les institutions culturelles, les universités, les musées et les organismes officiels liés au sujet.',
      'Chaque question doit avoir quatre réponses distinctes et exactement une bonne réponse.',
      'Utilise les sources consultées par la recherche web. Pour chaque question, sourceUrl doit être exactement une URL présente dans les résultats de recherche renvoyés à la réponse.',
      'N’invente aucun fait ni URL. Si les sources ne permettent pas de vérifier le fait, propose une autre question mieux documentée.',
      'Facile : fait connu et rappel direct. Moyenne : relie deux éléments ou demande un détail. Difficile : fait précis et moins évident, sans piège ni ambiguïté.',
      'Respecte le thème du mode et de la rubrique. Les questions sont en français et portent sur la Côte d’Ivoire.',
      input.mode.requiresMedia
        ? 'Pour chaque question, imageSearchQuery doit décrire précisément le sujet visible à rechercher dans un catalogue d’images sous licence ouverte.'
        : 'imageSearchQuery peut être une chaîne vide.',
    ].join('\n');
    const prompt = JSON.stringify({
      mode: input.mode,
      category: input.categoryName,
      focus: input.focus || null,
      numberOfQuestions: Object.values(input.requestedCounts).reduce(
        (sum, count) => sum + count,
        0,
      ),
      difficultyDistribution: input.requestedCounts,
      existingQuestionsToAvoid: input.existingQuestions,
      otherActiveModes: input.relatedModes,
      outputLanguage: 'français',
      outputRequirement: `Génère exactement ${requiredDistribution}. Si une difficulté est à zéro, ne crée aucune question de cette difficulté.`,
    });
    let response: Response;
    try {
      const isGemini = input.provider === 'gemini';
      response = await fetch(
        isGemini
          ? 'https://generativelanguage.googleapis.com/v1beta/interactions'
          : 'https://api.openai.com/v1/responses',
        {
          method: 'POST',
          headers: {
            ...(isGemini
              ? {
                  'x-goog-api-key': input.apiKey,
                  'Api-Revision': '2026-05-20',
                }
              : { Authorization: `Bearer ${input.apiKey}` }),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(
            isGemini
              ? {
                  model,
                  input: `${instructions}\n\nDonnées de la demande : ${prompt}`,
                  tools: [{ type: 'google_search' }],
                  response_format: {
                    type: 'text',
                    mime_type: 'application/json',
                    schema: outputSchema(),
                  },
                }
              : {
                  model,
                  reasoning: { effort: 'medium' },
                  tools: [{ type: 'web_search', search_context_size: 'high' }],
                  tool_choice: 'required',
                  include: ['web_search_call.action.sources'],
                  instructions,
                  input: prompt,
                  text: {
                    format: {
                      type: 'json_schema',
                      name: 'quiz_research_drafts',
                      strict: true,
                      schema: outputSchema(),
                    },
                  },
                },
          ),
          signal: AbortSignal.timeout(120_000),
        },
      );
    } catch {
      throw new ApiError(
        502,
        'AI_RESEARCH_UNAVAILABLE',
        'La recherche IA est indisponible. Réessaie dans un instant.',
      );
    }
    if (!response.ok) {
      const providerError = await response.json().catch(() => null);
      if (response.status === 401) {
        throw new ApiError(
          503,
          'AI_KEY_INVALID',
          input.provider === 'gemini'
            ? 'La clé GEMINI_API_KEY est invalide. Vérifie la configuration du backend.'
            : 'La clé OPENAI_API_KEY est invalide. Vérifie la configuration du backend.',
        );
      }
      if (response.status === 429) {
        const code = readProviderErrorCode(providerError);
        const openAiQuotaCodes = [
          'credit_balance_exhausted',
          'organization_spend_limit_exceeded',
          'project_spend_limit_exceeded',
          'api_key_spend_limit_exceeded',
          'organization_usage_limit_exceeded',
          'insufficient_quota',
        ];
        if (
          input.provider === 'openai' &&
          openAiQuotaCodes.includes(code ?? '')
        ) {
          throw new ApiError(
            503,
            'AI_QUOTA_EXHAUSTED',
            'Le quota ou le plafond de dépenses de l’API OpenAI est atteint. Vérifie la facturation et les limites du projet OpenAI.',
          );
        }
        const retryAfter = Number(response.headers.get('retry-after'));
        const retryHint =
          Number.isInteger(retryAfter) && retryAfter > 0 && retryAfter <= 3600
            ? ` Réessaie dans ${retryAfter} secondes.`
            : ' Attends un peu avant de réessayer.';
        throw new ApiError(
          429,
          'AI_RATE_LIMITED',
          input.provider === 'gemini'
            ? `Gemini a refusé la requête pour dépassement de quota.${retryHint} Si l’erreur revient, vérifie les limites du modèle et de Google Search Grounding dans AI Studio. Avec Gemini 3.8 Flash, la recherche Google nécessite un projet avec facturation active.`
            : `La limite temporaire de requêtes de l’API OpenAI est atteinte.${retryHint}`,
        );
      }
      throw new ApiError(
        502,
        'AI_RESEARCH_FAILED',
        'La recherche IA n’a pas abouti. Vérifie le modèle configuré et réessaie.',
      );
    }
    const payload = (await response.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const text = payload ? readOutputText(payload) : null;
    if (!payload || !text) {
      throw new ApiError(
        502,
        'AI_INVALID_RESPONSE',
        'La recherche n’a pas retourné de questions exploitables.',
      );
    }
    let parsed: { questions?: GeneratedQuestion[] };
    try {
      parsed = JSON.parse(text) as { questions?: GeneratedQuestion[] };
    } catch {
      throw new ApiError(
        502,
        'AI_INVALID_RESPONSE',
        'La recherche n’a pas retourné de questions structurées.',
      );
    }
    if (!Array.isArray(parsed.questions)) {
      throw new ApiError(
        502,
        'AI_INVALID_RESPONSE',
        'La recherche n’a pas retourné de questions structurées.',
      );
    }
    return { payload, questions: parsed.questions };
  }

  private validDraft(question: GeneratedQuestion) {
    if (
      !question ||
      typeof question.statement !== 'string' ||
      typeof question.explanation !== 'string' ||
      typeof question.sourceTitle !== 'string' ||
      typeof question.sourceUrl !== 'string' ||
      typeof question.imageSearchQuery !== 'string' ||
      ![Difficulty.EASY, Difficulty.MEDIUM, Difficulty.HARD].includes(
        question.difficulty,
      )
    )
      return false;
    const statement = question.statement.trim();
    const explanation = question.explanation.trim();
    const sourceTitle = question.sourceTitle.trim();
    const options = question.options;
    if (
      statement.length < 8 ||
      statement.length > 800 ||
      !explanation ||
      explanation.length > 800 ||
      !sourceTitle
    )
      return false;
    if (!Array.isArray(options) || options.length !== 4) return false;
    if (
      options.some(
        (option) =>
          typeof option?.label !== 'string' ||
          typeof option.isCorrect !== 'boolean',
      )
    )
      return false;
    const normalizedOptions = options.map((option) =>
      normalizeText(option.label ?? ''),
    );
    return (
      normalizedOptions.every(Boolean) &&
      new Set(normalizedOptions).size === 4 &&
      options.filter((option) => option.isCorrect).length === 1
    );
  }

  private async findOpenImage(query: string) {
    const cleaned = query.trim().slice(0, 180);
    if (!cleaned) return null;
    const url = new URL('https://api.openverse.org/v1/images/');
    url.searchParams.set('q', cleaned);
    url.searchParams.set('license', imageLicenses.join(','));
    url.searchParams.set('mature', 'false');
    url.searchParams.set('page_size', '5');
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
      if (!response.ok) return null;
      const payload = (await response.json()) as { results?: unknown[] };
      for (const item of payload.results ?? []) {
        if (!item || typeof item !== 'object') continue;
        const image = item as {
          url?: unknown;
          title?: unknown;
          creator?: unknown;
          license?: unknown;
          license_version?: unknown;
          license_url?: unknown;
          foreign_landing_url?: unknown;
          filetype?: unknown;
          attribution?: unknown;
        };
        if (
          typeof image.url !== 'string' ||
          !image.url.startsWith('https://') ||
          (typeof image.filetype === 'string' &&
            !['jpg', 'jpeg', 'png', 'webp'].includes(
              image.filetype.toLowerCase(),
            )) ||
          typeof image.license !== 'string' ||
          !imageLicenses.includes(image.license) ||
          typeof image.foreign_landing_url !== 'string'
        )
          continue;
        const creator =
          typeof image.creator === 'string' && image.creator.trim()
            ? image.creator.trim().slice(0, 90)
            : 'Auteur non indiqué';
        const license = `${image.license.toUpperCase()}${typeof image.license_version === 'string' ? ` ${image.license_version}` : ''}`;
        const title = typeof image.title === 'string' ? image.title.trim() : '';
        const licenseUrl =
          typeof image.license_url === 'string' ? image.license_url : '';
        const attribution =
          typeof image.attribution === 'string'
            ? image.attribution.trim()
            : `${title ? `« ${title} » · ` : ''}${creator} · ${license}${licenseUrl ? ` · ${licenseUrl}` : ''} · ${image.foreign_landing_url}`;
        const credit = attribution.includes(image.foreign_landing_url)
          ? attribution
          : `${attribution} · ${image.foreign_landing_url}`;
        if (image.url.length > 500 || credit.length > 600) continue;
        return {
          url: image.url,
          credit,
          title: typeof image.title === 'string' ? image.title : '',
        };
      }
    } catch {
      return null;
    }
    return null;
  }
}
