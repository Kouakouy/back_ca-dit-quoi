import 'dotenv/config';
import { PrismaClient } from '../src/generated/prisma/client';
import { postgresAdapter } from '../src/database';

const sourceUrl = process.env.DATABASE_URL;
const targetUrl = process.env.TARGET_DATABASE_URL;

if (!sourceUrl || !targetUrl) {
  throw new Error(
    'Configure DATABASE_URL (base locale) et TARGET_DATABASE_URL (base Render) dans backend/.env.',
  );
}
if (sourceUrl === targetUrl) {
  throw new Error('La base source et la base cible doivent être différentes.');
}

function secureTargetUrl(value: string) {
  const url = new URL(value);
  if (!['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
    url.searchParams.set('sslmode', 'verify-full');
  }
  return url.toString();
}

const source = new PrismaClient({ adapter: postgresAdapter(sourceUrl) });
const target = new PrismaClient({
  adapter: postgresAdapter(secureTargetUrl(targetUrl), 30000),
});

async function importQuestionBank() {
  const schemaState = await target.$queryRaw<{ ready: boolean }[]>`
    SELECT to_regclass('public."GameMode"') IS NOT NULL AS ready
  `;
  if (!schemaState[0]?.ready) {
    throw new Error(
      'La base Render ne contient pas encore les tables Prisma. Exécute npm run db:deploy puis npm run db:seed sur le service Render, puis relance cette commande.',
    );
  }

  const questions = await source.question.findMany({
    include: { mode: true, category: true, options: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  const modes = new Map<string, string>();
  const categories = new Map<string, string>();

  for (const question of questions) {
    if (!modes.has(question.mode.code)) {
      const mode = await target.gameMode.upsert({
        where: { code: question.mode.code },
        create: {
          code: question.mode.code,
          name: question.mode.name,
          description: question.mode.description,
          isActive: question.mode.isActive,
          sortOrder: question.mode.sortOrder,
          accentColor: question.mode.accentColor,
          artworkKey: question.mode.artworkKey,
          requiresMedia: question.mode.requiresMedia,
        },
        update: {},
        select: { id: true },
      });
      modes.set(question.mode.code, mode.id);
    }

    if (!categories.has(question.category.name)) {
      const category = await target.category.upsert({
        where: { name: question.category.name },
        create: { name: question.category.name },
        update: {},
        select: { id: true },
      });
      categories.set(question.category.name, category.id);
    }

    const modeId = modes.get(question.mode.code);
    const categoryId = categories.get(question.category.name);
    if (!modeId || !categoryId)
      throw new Error('Référence mode/rubrique introuvable.');

    await target.question.upsert({
      where: { id: question.id },
      create: {
        id: question.id,
        modeId,
        categoryId,
        statement: question.statement,
        explanation: question.explanation,
        difficulty: question.difficulty,
        status: question.status,
        source: question.source,
        mediaUrl: question.mediaUrl,
        mediaCredit: question.mediaCredit,
        createdAt: question.createdAt,
        options: {
          create: question.options.map(({ label, isCorrect }) => ({
            label,
            isCorrect,
          })),
        },
      },
      update: {
        modeId,
        categoryId,
        statement: question.statement,
        explanation: question.explanation,
        difficulty: question.difficulty,
        status: question.status,
        source: question.source,
        mediaUrl: question.mediaUrl,
        mediaCredit: question.mediaCredit,
        options: {
          deleteMany: {},
          create: question.options.map(({ label, isCorrect }) => ({
            label,
            isCorrect,
          })),
        },
      },
    });
  }

  return questions.length;
}

async function main() {
  try {
    const count = await importQuestionBank();
    console.log(`${count} questions importées ou mises à jour.`);
    console.log(
      'Les profils, parties et autres données de production sont conservés.',
    );
  } finally {
    await Promise.all([source.$disconnect(), target.$disconnect()]);
  }
}

void main();
