import { Injectable } from '@nestjs/common';
import { Database } from '../database';
import { GameAnswer, Prisma, SessionStatus } from '../generated/prisma/client';
import { ApiError } from '../http';
import { readSnapshot, selectQuestions } from './questions';
import {
  abidjanDay,
  dailyMode,
  pointsFor,
  questionCount,
  questionDurationMs,
  sessionDurationMs,
  xpFor,
} from './rules';

const gameDetails = {
  mode: { select: { code: true } },
  dailyAttempt: { select: { date: true } },
  questions: { orderBy: { position: 'asc' }, include: { answer: true } },
} satisfies Prisma.GameSessionInclude;

type Game = Prisma.GameSessionGetPayload<{ include: typeof gameDetails }>;
type PendingQuestion = Game['questions'][number];
type OrderedQuestion = Pick<
  PendingQuestion,
  'questionId' | 'position' | 'snapshot'
>;

function currentQuestion(game: Game) {
  return game.questions.find((question) => !question.answer);
}

function visibleQuestion(question: PendingQuestion | undefined) {
  if (!question?.openedAt) return null;
  const {
    statement,
    categoryName,
    difficulty,
    mediaUrl,
    mediaCredit,
    options,
  } = readSnapshot(question.snapshot);
  return {
    id: question.questionId,
    position: question.position,
    statement,
    categoryName: categoryName ?? null,
    difficulty,
    mediaUrl,
    mediaCredit,
    options,
    openedAt: question.openedAt,
    deadlineAt: new Date(question.openedAt.getTime() + questionDurationMs),
  };
}

function visibleGame(game: Game, now = new Date()) {
  const status =
    game.status === SessionStatus.IN_PROGRESS && now >= game.expiresAt
      ? SessionStatus.EXPIRED
      : game.status;
  return {
    id: game.id,
    modeCode: game.mode.code,
    status,
    challengeDate: game.dailyAttempt?.date ?? null,
    startedAt: game.startedAt,
    expiresAt: game.expiresAt,
    questionCount: game.questions.length,
    question:
      status === SessionStatus.IN_PROGRESS
        ? visibleQuestion(currentQuestion(game))
        : null,
  };
}

function answerFeedback(answer: GameAnswer, question: PendingQuestion) {
  const { correctOptionId, explanation } = readSnapshot(question.snapshot);
  return {
    questionId: answer.questionId,
    selectedOptionId: answer.selectedOption,
    correctOptionId,
    explanation,
    isCorrect: answer.isCorrect,
    timedOut: answer.timedOut,
    responseMs: answer.responseMs,
    pointsAwarded: answer.pointsAwarded,
  };
}

function assertPlayable(game: Game, now: Date) {
  if (game.status === SessionStatus.EXPIRED || now >= game.expiresAt) {
    throw new ApiError(410, 'SESSION_EXPIRED', 'La partie a expiré.');
  }
  if (game.status !== SessionStatus.IN_PROGRESS) {
    throw new ApiError(409, 'SESSION_CLOSED', 'La partie est déjà clôturée.');
  }
}

@Injectable()
export class SessionsService {
  constructor(private readonly db: Database) {}

  async start(playerId: string, modeCode: string, key?: string) {
    return this.db.$transaction(async (tx) => {
      if (key) {
        await this.lockPlayer(tx, playerId);
        const existing = await tx.gameSession.findUnique({
          where: { playerId_idempotencyKey: { playerId, idempotencyKey: key } },
          include: gameDetails,
        });
        if (existing) {
          if (existing.mode.code !== modeCode) {
            throw new ApiError(
              409,
              'IDEMPOTENCY_CONFLICT',
              'Cette clé a déjà servi pour un autre mode.',
            );
          }
          return visibleGame(existing);
        }
      }

      const mode = await this.activeMode(tx, modeCode);
      const questions = await selectQuestions(tx, mode.id);
      return visibleGame(
        await this.createGame(tx, playerId, mode.id, questions, key),
      );
    });
  }

  async challenge() {
    const date = abidjanDay();
    return this.db.$transaction(async (tx) => {
      await this.activeMode(tx, dailyMode);
      const questions = await this.dailyQuestions(tx, date);
      return { date, modeCode: dailyMode, questionCount: questions.length };
    });
  }

  async startDaily(playerId: string) {
    const date = abidjanDay();
    return this.db.$transaction(async (tx) => {
      await this.lockPlayer(tx, playerId);
      const existing = await tx.dailyChallengeAttempt.findUnique({
        where: { date_playerId: { date, playerId } },
        select: { session: { include: gameDetails } },
      });
      if (existing) return visibleGame(existing.session);

      const mode = await this.activeMode(tx, dailyMode);
      const questions = await this.dailyQuestions(tx, date);
      const game = await this.createGame(tx, playerId, mode.id, questions);
      await tx.dailyChallengeAttempt.create({
        data: { date, playerId, sessionId: game.id },
      });
      return visibleGame({ ...game, dailyAttempt: { date } });
    });
  }

  async get(playerId: string, id: string) {
    const game = await this.db.$transaction(
      (tx) => this.findGame(tx, playerId, id),
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );
    return visibleGame(game);
  }

  async answer(
    playerId: string,
    id: string,
    questionId: string,
    optionId: string | null,
  ) {
    const receivedAt = new Date();
    return this.db.$transaction(async (tx) => {
      await this.lockGame(tx, playerId, id);
      const game = await this.findGame(tx, playerId, id);
      const question = game.questions.find(
        (item) => item.questionId === questionId,
      );
      if (question?.answer) {
        if (question.answer.requestedOption !== optionId) {
          throw new ApiError(
            409,
            'ANSWER_ALREADY_RECORDED',
            'Une réponse est déjà enregistrée.',
          );
        }
        return {
          answer: answerFeedback(question.answer, question),
          session: visibleGame(game),
        };
      }

      assertPlayable(game, receivedAt);
      if (
        !question?.openedAt ||
        question !== currentQuestion(game) ||
        receivedAt < question.openedAt
      ) {
        throw new ApiError(
          409,
          'QUESTION_OUT_OF_ORDER',
          'Cette question ne peut pas être jouée maintenant.',
        );
      }

      const snapshot = readSnapshot(question.snapshot);
      if (
        optionId !== null &&
        !snapshot.options.some((option) => option.id === optionId)
      ) {
        throw new ApiError(
          400,
          'INVALID_OPTION',
          'Cette option ne correspond pas à la question.',
        );
      }
      const elapsed = receivedAt.getTime() - question.openedAt.getTime();
      const timedOut = elapsed >= questionDurationMs;
      if (optionId === null && !timedOut) {
        throw new ApiError(
          409,
          'QUESTION_STILL_OPEN',
          'Le délai de réponse est encore ouvert.',
        );
      }

      const isCorrect = !timedOut && optionId === snapshot.correctOptionId;
      const responseMs = Math.min(elapsed, questionDurationMs);
      const answer = await tx.gameAnswer.create({
        data: {
          sessionId: id,
          questionId,
          requestedOption: optionId,
          selectedOption: timedOut ? null : optionId,
          isCorrect,
          timedOut,
          responseMs,
          pointsAwarded: pointsFor(isCorrect, responseMs),
          answeredAt: receivedAt,
        },
      });
      question.answer = answer;
      const next = currentQuestion(game);
      if (next) {
        next.openedAt = new Date();
        await tx.gameSessionQuestion.update({
          where: {
            sessionId_questionId: {
              sessionId: id,
              questionId: next.questionId,
            },
          },
          data: { openedAt: next.openedAt },
        });
      }
      return {
        answer: answerFeedback(answer, question),
        session: visibleGame(game),
      };
    });
  }

  async complete(playerId: string, id: string) {
    const receivedAt = new Date();
    return this.db.$transaction(async (tx) => {
      await this.lockGame(tx, playerId, id);
      const game = await this.findGame(tx, playerId, id);
      if (game.status === SessionStatus.COMPLETED) return this.result(tx, game);
      assertPlayable(game, receivedAt);
      if (currentQuestion(game)) {
        throw new ApiError(
          409,
          'SESSION_INCOMPLETE',
          'Toutes les questions doivent être traitées.',
        );
      }

      let score = 0;
      let correct = 0;
      let timedOut = 0;
      let responseMs = 0;
      let lastAnsweredAt = game.startedAt;
      for (const { answer } of game.questions) {
        if (!answer) throw new Error('Missing answer in complete session');
        score += answer.pointsAwarded;
        correct += Number(answer.isCorrect);
        timedOut += Number(answer.timedOut);
        responseMs += answer.responseMs;
        lastAnsweredAt = answer.answeredAt;
      }
      const xpEarned = xpFor(correct);
      const { totalXp } = await tx.playerProfile.update({
        where: { id: playerId },
        data: { totalXp: { increment: xpEarned } },
        select: { totalXp: true },
      });
      const completedAt = new Date();
      const badgeCodes = ['FIRST_GAME'];
      if (correct === questionCount) badgeCodes.push('PERFECT_GAME');
      if (totalXp >= 1000) badgeCodes.push('CONNOISSEUR');
      const definitions = await tx.achievement.findMany({
        where: { code: { in: badgeCodes } },
        select: { code: true },
      });
      await tx.playerAchievement.createMany({
        data: definitions.map(({ code }) => ({
          playerId,
          code,
          sessionId: id,
          earnedAt: completedAt,
        })),
        skipDuplicates: true,
      });

      const updated = await tx.gameSession.update({
        where: { id },
        data: {
          status: SessionStatus.COMPLETED,
          score,
          correct,
          timedOut,
          responseMs,
          xpEarned,
          completedAt,
          wrong: game.questions.length - correct - timedOut,
          durationMs: Math.max(
            0,
            lastAnsweredAt.getTime() - game.startedAt.getTime(),
          ),
        },
      });
      return this.result(tx, { ...game, ...updated });
    });
  }

  private async activeMode(tx: Prisma.TransactionClient, code: string) {
    const mode = await tx.gameMode.findUnique({
      where: { code, isActive: true },
    });
    if (!mode) throw new ApiError(404, 'MODE_NOT_FOUND', 'Mode introuvable.');
    return mode;
  }

  private async createGame(
    tx: Prisma.TransactionClient,
    playerId: string,
    modeId: string,
    questions: OrderedQuestion[],
    key?: string,
  ) {
    const startedAt = new Date();
    return tx.gameSession.create({
      data: {
        playerId,
        modeId,
        idempotencyKey: key,
        startedAt,
        expiresAt: new Date(startedAt.getTime() + sessionDurationMs),
        questions: {
          createMany: {
            data: questions.map(({ questionId, position, snapshot }) => ({
              questionId,
              position,
              snapshot: snapshot as Prisma.InputJsonValue,
              openedAt: position === 1 ? startedAt : null,
            })),
          },
        },
      },
      include: gameDetails,
    });
  }

  private async dailyQuestions(
    tx: Prisma.TransactionClient,
    date: string,
  ): Promise<OrderedQuestion[]> {
    // The primary key serializes initial creation across API processes.
    const inserted = await tx.$executeRaw`
      INSERT INTO "DailyChallenge" ("date") VALUES (${date}) ON CONFLICT ("date") DO NOTHING
    `;
    if (!inserted) {
      return tx.dailyChallengeQuestion.findMany({
        where: { date },
        orderBy: { position: 'asc' },
      });
    }

    const questions = await selectQuestions(tx);
    await tx.dailyChallengeQuestion.createMany({
      data: questions.map((question) => ({ date, ...question })),
    });
    return questions;
  }

  private async findGame(
    tx: Prisma.TransactionClient,
    playerId: string,
    id: string,
  ) {
    const game = await tx.gameSession.findUnique({
      where: { id, playerId },
      include: gameDetails,
    });
    if (!game)
      throw new ApiError(404, 'SESSION_NOT_FOUND', 'Partie introuvable.');
    return game;
  }

  private async lockGame(
    tx: Prisma.TransactionClient,
    playerId: string,
    id: string,
  ) {
    await tx.$queryRaw`SELECT "id" FROM "GameSession" WHERE "id" = ${id} AND "playerId" = ${playerId} FOR UPDATE`;
  }

  private async lockPlayer(tx: Prisma.TransactionClient, playerId: string) {
    await tx.$queryRaw`SELECT "id" FROM "PlayerProfile" WHERE "id" = ${playerId} FOR UPDATE`;
  }

  private async result(tx: Prisma.TransactionClient, game: Game) {
    const earned = await tx.playerAchievement.findMany({
      where: { sessionId: game.id },
      orderBy: { code: 'asc' },
      select: { code: true, earnedAt: true, badge: { select: { name: true } } },
    });
    const {
      id,
      score,
      correct,
      wrong,
      timedOut,
      durationMs,
      xpEarned,
      completedAt,
    } = game;
    return {
      id,
      modeCode: game.mode.code,
      completedAt,
      score,
      correct,
      wrong,
      timedOut,
      durationMs,
      xpEarned,
      badges: earned.map(({ code, earnedAt, badge }) => ({
        code,
        earnedAt,
        name: badge.name,
      })),
    };
  }
}
