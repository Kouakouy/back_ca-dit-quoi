import { randomInt } from 'node:crypto';
import { Difficulty, Prisma, QuestionStatus } from '../generated/prisma/client';
import { ApiError } from '../http';
import { questionPlan } from './rules';

export interface QuestionSnapshot {
  statement: string;
  categoryName?: string;
  difficulty: Difficulty;
  mediaUrl: string | null;
  mediaCredit: string | null;
  explanation: string | null;
  options: { id: string; label: string }[];
  correctOptionId: string;
}

export function readSnapshot(json: Prisma.JsonValue) {
  // Only the server writes snapshots, using the shape below for both session types.
  return json as unknown as QuestionSnapshot;
}

function shuffled<T>(values: T[]): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const choice = randomInt(index + 1);
    [result[index], result[choice]] = [result[choice], result[index]];
  }
  return result;
}

export async function selectQuestions(
  db: Prisma.TransactionClient,
  modeId?: string,
) {
  const questions = await db.question.findMany({
    where: {
      status: QuestionStatus.PUBLISHED,
      modeId,
      mode: { isActive: true },
    },
    select: {
      id: true,
      statement: true,
      difficulty: true,
      explanation: true,
      mediaUrl: true,
      mediaCredit: true,
      mode: { select: { requiresMedia: true } },
      category: { select: { name: true } },
      options: { select: { id: true, label: true, isCorrect: true } },
    },
  });
  const playable = questions.filter(
    ({ mode, mediaUrl, options }) =>
      (!mode.requiresMedia || mediaUrl) &&
      options.length >= 2 &&
      options.filter((option) => option.isCorrect).length === 1,
  );
  return questionPlan
    .flatMap(({ difficulty, count }) => {
      const candidates = playable.filter(
        (question) => question.difficulty === difficulty,
      );
      if (candidates.length < count) {
        throw new ApiError(
          409,
          'QUESTION_POOL_INCOMPLETE',
          'Il manque des questions publiées pour cette partie.',
        );
      }
      return shuffled(candidates).slice(0, count);
    })
    .map(
      (
        {
          id,
          statement,
          difficulty,
          explanation,
          mediaUrl,
          mediaCredit,
          category,
          options,
        },
        index,
      ) => ({
        questionId: id,
        position: index + 1,
        snapshot: {
          statement,
          categoryName: category.name,
          difficulty,
          explanation,
          mediaUrl,
          mediaCredit,
          correctOptionId: options.find((option) => option.isCorrect)!.id,
          options: shuffled(options).map(({ id, label }) => ({ id, label })),
        } satisfies QuestionSnapshot,
      }),
    );
}
