import { Controller, Get, Module, Query } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Database } from './database';
import { abidjanDay, abidjanWeek } from './game/rules';
import { Prisma } from './generated/prisma/client';
import { PageDto, PageInfo, pageOf } from './http';

class LeaderboardEntry {
  @ApiProperty()
  rank!: number;

  @ApiProperty()
  playerId!: string;

  @ApiProperty()
  nickname!: string;

  @ApiProperty()
  avatarKey!: string;

  @ApiPropertyOptional()
  score?: number;

  @ApiPropertyOptional()
  correct?: number;

  @ApiPropertyOptional()
  responseMs?: number;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  completedAt?: Date;

  @ApiPropertyOptional()
  totalXp?: number;
}

class LeaderboardPage extends PageInfo {
  @ApiProperty({ type: [LeaderboardEntry] })
  entries!: LeaderboardEntry[];
}

const byPerformance = Prisma.sql`
  "score" DESC, "correct" DESC, "responseMs" ASC, "completedAt" ASC
`;

@Controller('leaderboards')
@ApiTags('Classements')
class LeaderboardsController {
  constructor(private readonly db: Database) {}

  @Get('daily')
  @ApiOkResponse({ type: LeaderboardPage })
  daily(@Query() query: PageDto) {
    return this.bestSessions(
      query,
      Prisma.sql`
      JOIN "DailyChallengeAttempt" AS attempt ON attempt."sessionId" = game."id"
      WHERE game."status" = 'COMPLETED' AND attempt."date" = ${abidjanDay()}
    `,
    );
  }

  @Get('weekly')
  @ApiOkResponse({ type: LeaderboardPage })
  weekly(@Query() query: PageDto) {
    const { start, end } = abidjanWeek();
    return this.bestSessions(
      query,
      Prisma.sql`
      WHERE game."status" = 'COMPLETED' AND game."completedAt" >= ${start} AND game."completedAt" < ${end}
    `,
    );
  }

  @Get('general')
  @ApiOkResponse({ type: LeaderboardPage })
  async general(@Query() query: PageDto) {
    const players = await this.db.playerProfile.findMany({
      where: {
        isSuspended: false,
        sessions: { some: { status: 'COMPLETED' } },
      },
      orderBy: [{ totalXp: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit + 1,
      select: { id: true, nickname: true, avatarKey: true, totalXp: true },
    });
    const entries = players.map(({ id, ...player }, index) => ({
      ...player,
      playerId: id,
      rank: (query.page - 1) * query.limit + index + 1,
    }));
    return pageOf(entries, query);
  }

  private async bestSessions(query: PageDto, filter: Prisma.Sql) {
    const entries = await this.db.$queryRaw<LeaderboardEntry[]>`
      WITH eligible AS (
        SELECT game."id", game."playerId", game."score", game."correct", game."responseMs",
          game."completedAt"
        FROM "GameSession" AS game ${filter}
      ), ranked AS (
        SELECT eligible.*, ROW_NUMBER() OVER (PARTITION BY "playerId" ORDER BY ${byPerformance}, "id" ASC) AS best
        FROM eligible
      )
      SELECT CAST(ROW_NUMBER() OVER (ORDER BY ${byPerformance}, ranked."playerId" ASC) AS int) AS "rank",
        ranked."playerId", player."nickname", player."avatarKey", ranked."score",
        ranked."correct", ranked."responseMs", ranked."completedAt"
      FROM ranked
      JOIN "PlayerProfile" AS player ON player."id" = ranked."playerId"
      WHERE ranked.best = 1 AND player."isSuspended" = false
      ORDER BY "rank" LIMIT ${query.limit + 1} OFFSET ${(query.page - 1) * query.limit}
    `;
    return pageOf(entries, query);
  }
}

@Module({ controllers: [LeaderboardsController] })
export class LeaderboardsModule {}
