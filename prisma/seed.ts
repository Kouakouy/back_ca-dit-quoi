import 'dotenv/config';
import { postgresAdapter } from '../src/database';
import { PrismaClient } from '../src/generated/prisma/client';
import { badges } from '../src/game/rules';
import { Difficulty, QuestionStatus } from '../src/generated/prisma/client';

const starterQuestions = [
  {
    id: 'c000000000000000000000001',
    statement:
      'Quel parc national ivoirien est inscrit au patrimoine mondial depuis 1982 ?',
    difficulty: Difficulty.EASY,
    explanation:
      'Le parc national de Taï est inscrit au patrimoine mondial depuis 1982.',
    source: 'https://whc.unesco.org/en/list/195/',
    correct: 'Le parc national de Taï',
    wrong: [
      'Le parc national du Banco',
      'Le parc national des Îles Éhotilé',
      'Le parc national de la Comoé',
    ],
  },
  {
    id: 'c000000000000000000000002',
    statement:
      'Quelle ville historique de Côte d’Ivoire est inscrite au patrimoine mondial ?',
    difficulty: Difficulty.EASY,
    explanation: 'La ville historique de Grand-Bassam a été inscrite en 2012.',
    source: 'https://whc.unesco.org/en/statesparties/ci',
    correct: 'Grand-Bassam',
    wrong: ['Dabou', 'Sassandra', 'Aboisso'],
  },
  {
    id: 'c000000000000000000000003',
    statement: 'Le Zaouli est associé à quelles communautés de Côte d’Ivoire ?',
    difficulty: Difficulty.EASY,
    explanation:
      'L’UNESCO décrit le Zaouli comme une musique et une danse populaires des communautés gouro.',
    source:
      'https://ich.unesco.org/fr/RL/le-zaouli-musique-et-danse-populaires-des-communauts-gouro-de-cte-d-ivoire-01255',
    correct: 'Les communautés gouro',
    wrong: [
      'Les communautés tagbana',
      'Les communautés sénoufo',
      'Les communautés koulango',
    ],
  },
  {
    id: 'c000000000000000000000004',
    statement: 'Quel ingrédient est utilisé pour fabriquer l’attiéké ?',
    difficulty: Difficulty.MEDIUM,
    explanation:
      'L’attiéké est préparé à partir de tubercules de manioc cuits à la vapeur.',
    source:
      'https://ich.unesco.org/fr/RL/les-savoir-faire-lies-a-la-fabrication-de-l-attieke-en-cote-d-ivoire-02086',
    correct: 'Le manioc',
    wrong: ['Le mil', 'Le maïs', 'L’igname'],
  },
  {
    id: 'c000000000000000000000005',
    statement: 'Quel instrument caractérise le Gbofe d’Afounkaha ?',
    difficulty: Difficulty.MEDIUM,
    explanation:
      'Le Gbofe est une pratique de la communauté tagbana qui comprend la musique de trompes traversières.',
    source:
      'https://ich.unesco.org/fr/assistances/sauvegarde-et-valorisation-du-gbofe-02204',
    correct: 'La trompe traversière',
    wrong: ['La kora', 'Le balafon', 'Le djembé'],
  },
  {
    id: 'c000000000000000000000006',
    statement:
      'En quelle année la ville historique de Grand-Bassam a-t-elle été inscrite au patrimoine mondial ?',
    difficulty: Difficulty.MEDIUM,
    explanation:
      'Grand-Bassam a été inscrit sur la Liste du patrimoine mondial en 2012.',
    source: 'https://whc.unesco.org/en/statesparties/ci',
    correct: '2012',
    wrong: ['1982', '2008', '2021'],
  },
  {
    id: 'c000000000000000000000007',
    statement:
      'À quelles communautés l’UNESCO associe-t-elle le Gbofe d’Afounkaha ?',
    difficulty: Difficulty.MEDIUM,
    explanation:
      'Le Gbofe est une trompe traversière et une performance de la communauté tagbana.',
    source:
      'https://ich.unesco.org/fr/assistances/sauvegarde-et-valorisation-du-gbofe-02204',
    correct: 'La communauté tagbana',
    wrong: [
      'Les communautés gouro',
      'Les communautés dida',
      'Les communautés abron',
    ],
  },
  {
    id: 'c000000000000000000000008',
    statement:
      'Dans le tissage traditionnel ivoirien décrit par l’UNESCO, de quoi sont faits les fils colorés ?',
    difficulty: Difficulty.HARD,
    explanation:
      'L’UNESCO indique que plusieurs communautés tissent des fils de coton teintés.',
    source:
      'https://ich.unesco.org/fr/RL/les-savoir-faire-traditionnels-lies-au-tissage-du-pagne-en-cote-d-ivoire-01949',
    correct: 'De coton teinté',
    wrong: ['De raphia uniquement', 'De laine', 'De fibres de coco'],
  },
  {
    id: 'c000000000000000000000009',
    statement:
      'Combien de biens ivoiriens figurent sur la Liste du patrimoine mondial de l’UNESCO ?',
    difficulty: Difficulty.HARD,
    explanation: 'La liste de l’UNESCO recense cinq biens ivoiriens.',
    source: 'https://whc.unesco.org/en/statesparties/ci',
    correct: 'Cinq',
    wrong: ['Trois', 'Quatre', 'Sept'],
  },
  {
    id: 'c000000000000000000000010',
    statement:
      'À quelle liste de l’UNESCO le Zaouli a-t-il été inscrit en 2017 ?',
    difficulty: Difficulty.HARD,
    explanation:
      'Le Zaouli a été inscrit en 2017 sur la Liste représentative du patrimoine culturel immatériel de l’humanité.',
    source:
      'https://ich.unesco.org/fr/RL/le-zaouli-musique-et-danse-populaires-des-communauts-gouro-de-cte-d-ivoire-01255',
    correct: 'La Liste représentative du patrimoine culturel immatériel',
    wrong: [
      'La Liste du patrimoine mondial',
      'Le Registre des bonnes pratiques de sauvegarde',
      'La Liste du patrimoine en péril',
    ],
  },
];

const modes = [
  {
    code: 'quiz-ivoirien',
    name: 'Quiz ivoirien',
    description: 'Culture, histoire, géographie et vie quotidienne.',
    sortOrder: 10,
    accentColor: '#17623C',
    artworkKey: 'culture',
    requiresMedia: false,
  },
  {
    code: 'expressions',
    name: 'Devine l’expression',
    description: 'Expressions ivoiriennes et nouchi.',
    sortOrder: 20,
    accentColor: '#9B4B21',
    artworkKey: 'expressions',
    requiresMedia: false,
  },
  {
    code: 'proverbes',
    name: 'Complète le proverbe',
    description: 'Retrouve la fin du proverbe.',
    sortOrder: 30,
    accentColor: '#674576',
    artworkKey: 'proverb',
    requiresMedia: false,
  },
  {
    code: 'qui-suis-je',
    name: 'Qui suis-je ?',
    description:
      'Identifie la personne, le lieu ou l’objet à partir des indices.',
    sortOrder: 40,
    accentColor: '#31536A',
    artworkKey: 'portrait',
    requiresMedia: false,
  },
  {
    code: 'plats',
    name: 'Reconnais le plat',
    description: 'Identifie les plats ivoiriens à partir d’une image.',
    sortOrder: 50,
    accentColor: '#715008',
    artworkKey: 'dish',
    requiresMedia: true,
  },
  {
    code: 'defi-express',
    name: 'Défi express',
    description: 'Une sélection rapide de questions variées.',
    sortOrder: 60,
    accentColor: '#924533',
    artworkKey: 'express',
    requiresMedia: false,
  },
];

async function seed() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL est requis.');
  const db = new PrismaClient({ adapter: postgresAdapter(url) });
  try {
    await db.$transaction([
      ...modes.map((mode) =>
        db.gameMode.upsert({
          where: { code: mode.code },
          create: mode,
          update: {
            name: mode.name,
            description: mode.description,
            sortOrder: mode.sortOrder,
            accentColor: mode.accentColor,
            artworkKey: mode.artworkKey,
            requiresMedia: mode.requiresMedia,
          },
        }),
      ),
      ...Object.entries(badges).map(([code, name]) =>
        db.achievement.upsert({
          where: { code },
          create: { code, name },
          update: { name },
        }),
      ),
    ]);
    const mode = await db.gameMode.findUniqueOrThrow({
      where: { code: 'quiz-ivoirien' },
    });
    const category = await db.category.upsert({
      where: { name: 'Patrimoine et culture' },
      create: { name: 'Patrimoine et culture' },
      update: {},
    });
    for (const question of starterQuestions) {
      const options = [question.correct, ...question.wrong];
      await db.question.upsert({
        where: { id: question.id },
        create: {
          id: question.id,
          modeId: mode.id,
          categoryId: category.id,
          statement: question.statement,
          explanation: question.explanation,
          difficulty: question.difficulty,
          source: question.source,
          status: QuestionStatus.PUBLISHED,
          options: {
            create: options.map((label, position) => ({
              label,
              isCorrect: position === 0,
            })),
          },
        },
        update: {
          statement: question.statement,
          explanation: question.explanation,
          difficulty: question.difficulty,
          source: question.source,
          status: QuestionStatus.PUBLISHED,
        },
      });
    }
  } finally {
    await db.$disconnect();
  }
}

void seed().catch((error: unknown) => {
  console.error(
    error instanceof Error
      ? error.message
      : 'Échec de l’initialisation du catalogue.',
  );
  process.exitCode = 1;
});
