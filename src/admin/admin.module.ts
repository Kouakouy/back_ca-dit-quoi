import { Controller, Get, Module, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Database } from '../database';
import { AdminGuard } from './admin.guard';
import { AdminContentController } from './content.controller';
import { AdminMediaController, MediaController } from './media.controller';
import { AdminModerationController } from './moderation.controller';
import { AdminResearchController } from './research.controller';
import { ResearchService } from './research.service';

@Controller('admin/dashboard')
@ApiTags('Administration')
@ApiBearerAuth()
@UseGuards(AdminGuard)
class AdminDashboardController {
  constructor(private readonly db: Database) {}

  @Get()
  @ApiOkResponse({
    schema: {
      example: {
        generatedAt: '2026-12-09T12:00:00.000Z',
        stats: {
          players: 120,
          completedSessions: 840,
          sessionsLast7Days: 95,
          publishedQuestions: 60,
          editorialWorkflowQuestions: 12,
          openReports: 3,
          totalXp: 24800,
        },
        modes: [],
      },
    },
  })
  async getDashboard() {
    const now = new Date();
    const since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const since30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const [
      players,
      newPlayers30Days,
      suspendedPlayers,
      activePlayers30Days,
      completedSessions,
      sessionsLast7Days,
      xp,
      questionStatuses,
      reportStatuses,
      modes,
      globalLeaderboard,
      modeActivity,
      modeLeaderboards,
      dailyActivity,
    ] = await Promise.all([
      this.db.playerProfile.count(),
      this.db.playerProfile.count({
        where: { createdAt: { gte: since30Days } },
      }),
      this.db.playerProfile.count({ where: { isSuspended: true } }),
      this.db.gameSession.groupBy({
        by: ['playerId'],
        where: { status: 'COMPLETED', completedAt: { gte: since30Days } },
      }),
      this.db.gameSession.count({ where: { status: 'COMPLETED' } }),
      this.db.gameSession.count({
        where: { status: 'COMPLETED', completedAt: { gte: since } },
      }),
      this.db.playerProfile.aggregate({ _sum: { totalXp: true } }),
      this.db.question.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.db.questionReport.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.db.gameMode.findMany({
        orderBy: { code: 'asc' },
        select: {
          id: true,
          code: true,
          name: true,
          isActive: true,
        },
      }),
      this.db.playerProfile.findMany({
        where: {
          isSuspended: false,
          sessions: { some: { status: 'COMPLETED' } },
        },
        orderBy: [{ totalXp: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
        take: 10,
        select: { id: true, nickname: true, avatarKey: true, totalXp: true },
      }),
      this.db.$queryRaw<
        {
          modeId: string;
          sessions: bigint;
          players: bigint;
          averageScore: number | null;
          bestScore: number | null;
        }[]
      >`SELECT "modeId", COUNT(*) AS sessions, COUNT(DISTINCT "playerId") AS players,
          AVG(score)::float8 AS "averageScore", MAX(score) AS "bestScore"
        FROM "GameSession" WHERE status = 'COMPLETED' GROUP BY "modeId"`,
      this.db.$queryRaw<
        {
          modeId: string;
          rank: bigint;
          playerId: string;
          nickname: string;
          avatarKey: string;
          bestScore: number;
          totalScore: bigint;
          sessions: bigint;
        }[]
      >`WITH per_player AS (
          SELECT s."modeId", s."playerId", MAX(s.score) AS "bestScore", SUM(s.score) AS "totalScore", COUNT(*) AS sessions
          FROM "GameSession" s JOIN "PlayerProfile" p ON p.id = s."playerId"
          WHERE s.status = 'COMPLETED' AND p."isSuspended" = false
          GROUP BY s."modeId", s."playerId"
        ), ranked AS (
          SELECT pp.*, p.nickname, p."avatarKey",
            ROW_NUMBER() OVER (PARTITION BY pp."modeId" ORDER BY pp."bestScore" DESC, pp."totalScore" DESC, pp.sessions DESC, p.nickname ASC) AS rank
          FROM per_player pp JOIN "PlayerProfile" p ON p.id = pp."playerId"
        )
        SELECT "modeId", rank, "playerId", nickname, "avatarKey", "bestScore", "totalScore", sessions
        FROM ranked WHERE rank <= 5 ORDER BY "modeId", rank`,
      this.db.$queryRaw<
        { day: string; players: bigint; sessions: bigint }[]
      >`WITH calendar AS (
          SELECT local_today.day - series.n AS day
          FROM (SELECT (NOW() AT TIME ZONE 'Africa/Abidjan')::date AS day) local_today
          CROSS JOIN generate_series(0, 13) AS series(n)
        ), activity AS (
          SELECT DATE("completedAt" AT TIME ZONE 'Africa/Abidjan') AS day,
            COUNT(*) AS sessions, COUNT(DISTINCT "playerId") AS players
          FROM "GameSession" WHERE status = 'COMPLETED'
            AND DATE("completedAt" AT TIME ZONE 'Africa/Abidjan') >=
              (NOW() AT TIME ZONE 'Africa/Abidjan')::date - 13
          GROUP BY DATE("completedAt" AT TIME ZONE 'Africa/Abidjan')
        )
        SELECT TO_CHAR(calendar.day, 'YYYY-MM-DD') AS day,
          COALESCE(activity.players, 0)::bigint AS players,
          COALESCE(activity.sessions, 0)::bigint AS sessions
        FROM calendar
        LEFT JOIN activity USING (day)
        ORDER BY calendar.day`,
    ]);
    const questionCountsByMode = await this.db.question.groupBy({
      by: ['modeId', 'status'],
      _count: { _all: true },
    });
    const countOf = (
      rows: { status: string; _count: { _all: number } }[],
      status: string,
    ) => rows.find((row) => row.status === status)?._count._all ?? 0;

    return {
      generatedAt: new Date().toISOString(),
      stats: {
        players,
        newPlayers30Days,
        suspendedPlayers,
        activePlayers30Days: activePlayers30Days.length,
        completedSessions,
        sessionsLast7Days,
        publishedQuestions: countOf(questionStatuses, 'PUBLISHED'),
        editorialWorkflowQuestions:
          countOf(questionStatuses, 'REVIEW') +
          countOf(questionStatuses, 'APPROVED'),
        openReports: countOf(reportStatuses, 'OPEN'),
        totalXp: xp._sum.totalXp ?? 0,
      },
      modes: modes.map((mode) => {
        const counts = questionCountsByMode.filter(
          (row) => row.modeId === mode.id,
        );
        const activity = modeActivity.find((row) => row.modeId === mode.id);
        const modeRanking = modeLeaderboards
          .filter((row) => row.modeId === mode.id)
          .map((row) => ({
            rank: Number(row.rank),
            playerId: row.playerId,
            nickname: row.nickname,
            avatarKey: row.avatarKey,
            bestScore: row.bestScore,
            totalScore: Number(row.totalScore),
            sessions: Number(row.sessions),
          }));
        return {
          code: mode.code,
          name: mode.name,
          isActive: mode.isActive,
          completedSessions: Number(activity?.sessions ?? 0),
          uniquePlayers: Number(activity?.players ?? 0),
          averageScore: activity?.averageScore ?? 0,
          bestScore: activity?.bestScore ?? 0,
          leaderboard: modeRanking,
          publishedQuestions: countOf(counts, 'PUBLISHED'),
          editorialWorkflowQuestions:
            countOf(counts, 'REVIEW') + countOf(counts, 'APPROVED'),
        };
      }),
      globalLeaderboard: globalLeaderboard.map((player, index) => ({
        rank: index + 1,
        playerId: player.id,
        nickname: player.nickname,
        avatarKey: player.avatarKey,
        totalXp: player.totalXp,
      })),
      dailyActivity: dailyActivity.map((row) => ({
        day: row.day,
        players: Number(row.players),
        sessions: Number(row.sessions),
      })),
      location: {
        available: false,
        message: 'Aucune localisation n’est collectée.',
      },
    };
  }
}

@Controller('admin/leaderboards')
@ApiTags('Administration')
@ApiBearerAuth()
@UseGuards(AdminGuard)
class AdminLeaderboardsController {
  constructor(private readonly db: Database) {}

  @Get()
  async getLeaderboard(
    @Query('mode') modeCode?: string,
    @Query('page') pageValue?: string,
  ) {
    const page = Math.max(
      1,
      Math.min(10000, Number.parseInt(pageValue ?? '1', 10) || 1),
    );
    const limit = 25;
    const skip = (page - 1) * limit;
    const modes = await this.db.gameMode.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { code: true, name: true },
    });

    if (!modeCode || modeCode === 'general') {
      const [total, players] = await Promise.all([
        this.db.playerProfile.count({
          where: {
            isSuspended: false,
            sessions: { some: { status: 'COMPLETED' } },
          },
        }),
        this.db.playerProfile.findMany({
          where: {
            isSuspended: false,
            sessions: { some: { status: 'COMPLETED' } },
          },
          orderBy: [{ totalXp: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
          skip,
          take: limit,
          select: { id: true, nickname: true, avatarKey: true, totalXp: true },
        }),
      ]);
      return {
        mode: 'general',
        metric: 'XP totale',
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        modes,
        entries: players.map((player, index) => ({
          rank: skip + index + 1,
          playerId: player.id,
          nickname: player.nickname,
          avatarKey: player.avatarKey,
          score: player.totalXp,
        })),
      };
    }

    const selectedMode = modes.find((candidate) => candidate.code === modeCode);
    if (!selectedMode) {
      return {
        mode: modeCode,
        metric: 'Meilleur score',
        page,
        limit,
        total: 0,
        totalPages: 0,
        modes,
        entries: [],
      };
    }
    const modeId = await this.db.gameMode.findUniqueOrThrow({
      where: { code: modeCode },
      select: { id: true },
    });
    const [totalRows, entries] = await Promise.all([
      this.db.$queryRaw<{ total: bigint }[]>`
        SELECT COUNT(*) AS total FROM (
          SELECT s."playerId" FROM "GameSession" s
          JOIN "PlayerProfile" p ON p.id = s."playerId"
          WHERE s."modeId" = ${modeId.id} AND s.status = 'COMPLETED' AND p."isSuspended" = false
          GROUP BY s."playerId"
        ) ranked_players`,
      this.db.$queryRaw<
        {
          rank: bigint;
          playerId: string;
          nickname: string;
          avatarKey: string;
          score: number;
        }[]
      >`WITH per_player AS (
          SELECT s."playerId", MAX(s.score) AS score, SUM(s.score) AS "totalScore", COUNT(*) AS sessions
          FROM "GameSession" s JOIN "PlayerProfile" p ON p.id = s."playerId"
          WHERE s."modeId" = ${modeId.id} AND s.status = 'COMPLETED' AND p."isSuspended" = false
          GROUP BY s."playerId"
        ), ranked AS (
          SELECT pp.score, pp."totalScore", pp.sessions, p.id AS "playerId", p.nickname, p."avatarKey",
            ROW_NUMBER() OVER (ORDER BY pp.score DESC, pp."totalScore" DESC, pp.sessions DESC, p.nickname ASC) AS rank
          FROM per_player pp JOIN "PlayerProfile" p ON p.id = pp."playerId"
        )
        SELECT rank, "playerId", nickname, "avatarKey", score FROM ranked
        ORDER BY rank LIMIT ${limit} OFFSET ${skip}`,
    ]);
    const total = Number(totalRows[0]?.total ?? 0);
    return {
      mode: selectedMode.code,
      metric: 'Meilleur score',
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      modes,
      entries: entries.map((entry) => ({
        rank: Number(entry.rank),
        playerId: entry.playerId,
        nickname: entry.nickname,
        avatarKey: entry.avatarKey,
        score: entry.score,
      })),
    };
  }
}

@Module({
  controllers: [
    AdminDashboardController,
    AdminLeaderboardsController,
    AdminContentController,
    AdminMediaController,
    MediaController,
    AdminModerationController,
    AdminResearchController,
  ],
  providers: [AdminGuard, ResearchService],
})
export class AdminModule {}
