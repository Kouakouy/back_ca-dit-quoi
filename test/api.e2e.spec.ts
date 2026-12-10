import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule, configureApp } from '../src/app.module';
import { Database } from '../src/database';
import { abidjanDay, questionPlan } from '../src/game/rules';
import { QuestionStatus } from '../src/generated/prisma/client';

const base = '/api/v1';
const modeCode = 'quiz-ivoirien';

interface TestQuestion {
  id: string;
  position: number;
  difficulty: string;
  options: { id: string; label: string }[];
}

describe('API avec PostgreSQL', () => {
  const schema = `test_${randomBytes(8).toString('hex')}`;
  let app: INestApplication;
  let db: Database;
  let databaseUrl: string;
  let playerToken: string;
  let playerId: string;
  let otherToken: string;
  const correctOptions = new Map<string, string>();
  let schemaCreated = false;

  const api = () => request(app.getHttpServer());
  const auth = (token = playerToken) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const testUrl = process.env.TEST_DATABASE_URL;
    if (!testUrl)
      throw new Error(
        'Définir TEST_DATABASE_URL pour exécuter les tests PostgreSQL.',
      );
    const url = new URL(testUrl);
    url.searchParams.set('schema', schema);
    databaseUrl = url.toString();

    const dbAdmin = new Client({ connectionString: databaseUrl });
    await dbAdmin.connect();
    try {
      await dbAdmin.query(`CREATE SCHEMA "${schema}"`);
      schemaCreated = true;
    } finally {
      await dbAdmin.end();
    }

    process.env.DATABASE_URL = databaseUrl;
    const prisma = require.resolve('prisma/build/index.js');
    for (const args of [
      ['migrate', 'deploy'],
      ['db', 'seed'],
    ]) {
      execFileSync(process.execPath, [prisma, ...args], {
        env: { ...process.env, DATABASE_URL: databaseUrl },
        stdio: 'pipe',
      });
    }

    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();

    db = app.get(Database);
    const mode = await db.gameMode.findUniqueOrThrow({
      where: { code: modeCode },
    });
    const category = await db.category.create({
      data: { name: 'Catégorie de test' },
    });
    for (const { difficulty, count } of questionPlan) {
      for (let index = 0; index < count; index++) {
        const question = await db.question.create({
          data: {
            modeId: mode.id,
            categoryId: category.id,
            statement: `Énoncé de test ${difficulty} ${index}`,
            source: 'Donnée fictive pour les tests',
            explanation: 'Explication réservée au retour après réponse.',
            difficulty,
            status: QuestionStatus.PUBLISHED,
            options: {
              createMany: {
                data: [
                  { label: 'Choix A', isCorrect: true },
                  { label: 'Choix B', isCorrect: false },
                  { label: 'Choix C', isCorrect: false },
                ],
              },
            },
          },
          include: { options: true },
        });
        correctOptions.set(
          question.id,
          question.options.find((option) => option.isCorrect)!.id,
        );
      }
    }

    const [player, other] = await Promise.all([
      api()
        .post(`${base}/players/anonymous`)
        .send({ nickname: '  Awa  225 ', avatarKey: 'avatar-01' })
        .expect(201),
      api()
        .post(`${base}/players/anonymous`)
        .send({ nickname: 'Koffi', avatarKey: 'avatar-02' })
        .expect(201),
    ]);
    playerToken = player.body.accessToken;
    playerId = player.body.player.id;
    otherToken = other.body.accessToken;
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    if (!schemaCreated) return;
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await client.end();
    }
  });

  async function start(token = playerToken, key?: string) {
    const call = api().post(`${base}/game-sessions`).set(auth(token));
    if (key) call.set('Idempotency-Key', key);
    return (await call.send({ modeCode }).expect(201)).body;
  }

  function answer(id: string, questionId: string, optionId: string | null) {
    return api()
      .post(`${base}/game-sessions/${id}/answers`)
      .set(auth())
      .send({ questionId, optionId });
  }

  function complete(id: string) {
    return api().post(`${base}/game-sessions/${id}/complete`).set(auth());
  }

  it('publie le catalogue et OpenAPI, protège le profil et valide le pseudonyme', async () => {
    await api().get(`${base}/health`).expect(200, { status: 'ok' });
    expect(
      (await api().get(`${base}/game-modes`).expect(200)).body,
    ).toHaveLength(6);
    const openapi = await api().get('/api/docs-json').expect(200);
    expect(
      openapi.body.paths[`${base}/game-sessions/{id}/answers`].post,
    ).toBeDefined();
    expect(
      openapi.body.components.schemas.QuestionDto.properties.correctOptionId,
    ).toBeUndefined();
    await api().get(`${base}/players/me`).expect(401);
    await api()
      .get(`${base}/players/me`)
      .set(auth())
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          nickname: 'Awa 225',
          totalXp: 0,
          level: 'Débutant',
        }),
      );
    await api()
      .post(`${base}/players/anonymous`)
      .send({ nickname: 'ＡＷＡ 225', avatarKey: 'avatar-02' })
      .expect(409);
    await api()
      .post(`${base}/players/anonymous`)
      .send({ nickname: 'Autre', avatarKey: 'inconnu' })
      .expect(400);
  });

  it('autorise une seule réponse par question et clôture atomiquement avec XP, badges et historique', async () => {
    const [session, retry] = await Promise.all([
      start(playerToken, 'creation-1'),
      start(playerToken, 'creation-1'),
    ]);

    expect(retry.id).toBe(session.id);
    expect(session.questionCount).toBe(10);
    expect(session.question.position).toBe(1);
    expect(Object.keys(session.question.options[0]).sort()).toEqual([
      'id',
      'label',
    ]);
    expect(session.question.correctOptionId).toBeUndefined();
    expect(session.question.explanation).toBeUndefined();
    await api()
      .post(`${base}/game-sessions`)
      .set(auth())
      .send({ modeCode, source: 'offline', score: 1500 })
      .expect(400);
    const route = `${base}/game-sessions/${session.id}`;
    await api().get(route).set(auth(otherToken)).expect(404);
    await api()
      .post(`${route}/answers`)
      .set(auth(otherToken))
      .send({
        questionId: session.question.id,
        optionId: session.question.options[0].id,
      })
      .expect(404);
    await complete(session.id).expect(409);
    await api()
      .post(`${base}/game-sessions`)
      .set(auth())
      .set('Idempotency-Key', 'creation-1')
      .send({ modeCode: 'defi-express' })
      .expect(409);

    const future = await db.gameSessionQuestion.findUniqueOrThrow({
      where: { sessionId_position: { sessionId: session.id, position: 2 } },
    });
    await answer(
      session.id,
      future.questionId,
      correctOptions.get(future.questionId)!,
    ).expect(409);
    await answer(session.id, session.question.id, null).expect(409);
    await api()
      .post(`${route}/answers`)
      .set(auth())
      .send({ questionId: session.question.id })
      .expect(400);
    await api()
      .post(`${route}/answers`)
      .set(auth())
      .send({
        questionId: session.question.id,
        optionId: session.question.options[0].id,
        score: 1500,
      })
      .expect(400);
    await answer(
      session.id,
      session.question.id,
      correctOptions.get(future.questionId)!,
    ).expect(400);

    const firstCorrect = correctOptions.get(session.question.id)!;
    const alternative = session.question.options.find(
      (option: { id: string }) => option.id !== firstCorrect,
    ).id;
    const simultaneous = await Promise.all([
      answer(session.id, session.question.id, firstCorrect),
      answer(session.id, session.question.id, alternative),
    ]);
    expect(simultaneous.map((response) => response.status).sort()).toEqual([
      200, 409,
    ]);
    const recorded = simultaneous.find(
      (response) => response.status === 200,
    )!.body;
    const replay = await answer(
      session.id,
      session.question.id,
      recorded.answer.selectedOptionId,
    ).expect(200);
    expect(replay.body).toEqual(recorded);
    await api()
      .get(route)
      .set(auth())
      .expect(200)
      .expect(({ body }) => expect(body).toEqual(recorded.session));

    let question: TestQuestion | null = recorded.session.question;
    let earned = recorded.answer.pointsAwarded;
    const correct = Number(recorded.answer.isCorrect) + 9;
    const difficulties = [session.question.difficulty];
    while (question) {
      difficulties.push(question.difficulty);
      const response = await answer(
        session.id,
        question.id,
        correctOptions.get(question.id)!,
      ).expect(200);
      earned += response.body.answer.pointsAwarded;
      question = response.body.session.question;
    }
    expect(difficulties).toEqual(
      questionPlan.flatMap(({ difficulty, count }) =>
        Array(count).fill(difficulty),
      ),
    );

    const [result, repeated] = await Promise.all([
      complete(session.id)
        .send({ score: 999999, xpEarned: 999999 })
        .expect(200),
      complete(session.id).expect(200),
    ]);
    const xp = 10 * correct + (correct === 10 ? 20 : 0);
    expect(result.body).toEqual(repeated.body);
    expect(result.body).toMatchObject({
      score: earned,
      correct,
      wrong: 10 - correct,
      timedOut: 0,
      xpEarned: xp,
    });
    expect(result.body.badges).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'FIRST_GAME' })]),
    );
    expect(
      await db.gameAnswer.count({ where: { sessionId: session.id } }),
    ).toBe(10);
    await api()
      .get(`${base}/players/me`)
      .set(auth())
      .expect(200)
      .expect(({ body }) => expect(body.totalXp).toBe(xp));
    const history = await api()
      .get(`${base}/players/me/history?limit=1`)
      .set(auth())
      .expect(200);
    expect(history.body).toMatchObject({
      limit: 1,
      hasMore: false,
      entries: [{ id: session.id, score: earned }],
    });

    const weekly = await api().get(`${base}/leaderboards/weekly`).expect(200);
    expect(weekly.body.entries).toMatchObject([
      { rank: 1, playerId, score: earned },
    ]);
    const general = await api().get(`${base}/leaderboards/general`).expect(200);
    expect(general.body.entries).toMatchObject([
      { rank: 1, playerId, totalXp: xp },
    ]);
    const daily = await api().get(`${base}/leaderboards/daily`).expect(200);
    expect(daily.body.entries).toEqual([]);
  });

  it('expire une réponse tardive, bloque les sessions expirées et conserve une tentative quotidienne unique', async () => {
    const dailyRoute = `${base}/daily-challenges/current`;
    const [challenge, first, duplicate, other] = await Promise.all([
      api().get(dailyRoute).expect(200),
      api().post(`${dailyRoute}/attempts`).set(auth()).expect(201),
      api().post(`${dailyRoute}/attempts`).set(auth()).expect(201),
      api().post(`${dailyRoute}/attempts`).set(auth(otherToken)).expect(201),
    ]);
    expect(challenge.body).toMatchObject({
      date: abidjanDay(),
      questionCount: 10,
    });
    expect(duplicate.body.id).toBe(first.body.id);
    expect(other.body.id).not.toBe(first.body.id);
    const { id, question } = first.body;
    const dailyQuestions = await db.gameSessionQuestion.findMany({
      where: { sessionId: id },
      orderBy: { position: 'asc' },
      select: { questionId: true, snapshot: true },
    });
    expect(dailyQuestions).toEqual(
      await db.gameSessionQuestion.findMany({
        where: { sessionId: other.body.id },
        orderBy: { position: 'asc' },
        select: { questionId: true, snapshot: true },
      }),
    );
    await db.gameSessionQuestion.update({
      where: {
        sessionId_questionId: { sessionId: id, questionId: question.id },
      },
      data: { openedAt: new Date(Date.now() - 15_001) },
    });
    const late = await answer(
      id,
      question.id,
      correctOptions.get(question.id)!,
    ).expect(200);
    expect(late.body.answer).toMatchObject({
      selectedOptionId: null,
      timedOut: true,
      pointsAwarded: 0,
    });
    let next: TestQuestion | null = late.body.session.question;
    while (next) {
      const response = await answer(
        id,
        next.id,
        correctOptions.get(next.id)!,
      ).expect(200);
      next = response.body.session.question;
    }
    await complete(id)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ correct: 9, timedOut: 1 }),
      );
    const scores = await api().get(`${base}/leaderboards/daily`).expect(200);
    expect(scores.body.entries).toMatchObject([
      { rank: 1, playerId, correct: 9 },
    ]);

    const stale = await start();
    await db.gameSession.update({
      where: { id: stale.id },
      data: { expiresAt: new Date(Date.now() - 1) },
    });
    await api()
      .get(`${base}/game-sessions/${stale.id}`)
      .set(auth())
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ status: 'EXPIRED', question: null }),
      );
    await answer(
      stale.id,
      stale.question.id,
      stale.question.options[0].id,
    ).expect(410);
    await complete(stale.id).expect(410);

    const weekly = await api().get(`${base}/leaderboards/weekly`).expect(200);
    expect(weekly.body.entries).toMatchObject([{ rank: 1, playerId }]);
  });

  it('enregistre un signalement authentifié et rejoue une requête identique', async () => {
    const [questionId] = correctOptions.keys();
    const route = `${base}/questions/${questionId}/reports`;
    await api().post(route).send({ reason: 'AMBIGUITY' }).expect(401);
    const report = { reason: 'AMBIGUITY', details: 'Énoncé ambigu.' };
    const response = await api()
      .post(route)
      .set(auth())
      .send(report)
      .expect(201);
    expect(response.body.status).toBe('OPEN');
    await api().post(route).set(auth()).send(report).expect(201, response.body);
    await api()
      .post(route)
      .set(auth())
      .send({ ...report, details: 'Autre texte.' })
      .expect(409);
  });
});
