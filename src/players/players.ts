import {
  Body,
  Controller,
  Get,
  Module,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsIn, IsString, Length, Matches } from 'class-validator';
import { randomBytes } from 'node:crypto';
import { Database, isUniqueViolation } from '../database';
import { SessionStatus } from '../generated/prisma/client';
import { ApiError, PageDto, PageInfo, pageOf } from '../http';
import { AuthModule, digestToken, PlayerGuard, PlayerId } from './auth';

const avatars = [
  'avatar-01',
  'avatar-02',
  'avatar-03',
  'avatar-04',
  'avatar-05',
  'avatar-06',
];

export function playerLevel(xp: number) {
  if (xp >= 10_000) return 'Légende ivoirienne';
  if (xp >= 5_000) return 'Expert';
  if (xp >= 1_000) return 'Connaisseur';
  return 'Débutant';
}

class AnonymousPlayerDto {
  @ApiProperty({ example: 'Awa 225', minLength: 3, maxLength: 24 })
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value.normalize('NFKC').trim().replace(/ +/g, ' ')
      : value,
  )
  @IsString()
  @Length(3, 24)
  @Matches(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _-]*$/u)
  nickname!: string;

  @ApiProperty({ enum: avatars })
  @IsIn(avatars)
  avatarKey!: string;
}

export class BadgeDto {
  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  earnedAt!: Date;
}

class ProfileDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  nickname!: string;

  @ApiProperty({ enum: avatars })
  avatarKey!: string;

  @ApiProperty()
  totalXp!: number;

  @ApiProperty()
  level!: string;

  @ApiProperty({ type: [BadgeDto] })
  badges!: BadgeDto[];
}

class AnonymousProfileDto {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty({ type: ProfileDto })
  player!: ProfileDto;
}

export class GameResultDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  modeCode!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  completedAt!: Date;

  @ApiProperty()
  score!: number;

  @ApiProperty()
  correct!: number;

  @ApiProperty()
  wrong!: number;

  @ApiProperty()
  timedOut!: number;

  @ApiProperty()
  durationMs!: number;

  @ApiProperty()
  xpEarned!: number;
}

class HistoryDto extends PageInfo {
  @ApiProperty({ type: [GameResultDto] })
  entries!: GameResultDto[];
}

const publicPlayer = {
  id: true,
  nickname: true,
  avatarKey: true,
  totalXp: true,
} as const;

@Controller('players')
@ApiTags('Joueurs')
class PlayersController {
  constructor(private readonly db: Database) {}

  @Post('anonymous')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiCreatedResponse({ type: AnonymousProfileDto })
  async anonymous(@Body() body: AnonymousPlayerDto) {
    const accessToken = randomBytes(32).toString('base64url');
    try {
      const player = await this.db.playerProfile.create({
        data: {
          nickname: body.nickname,
          nicknameNormalized: body.nickname.toLowerCase().normalize('NFKC'),
          avatarKey: body.avatarKey,
          user: { create: { tokenDigest: digestToken(accessToken) } },
        },
        select: publicPlayer,
      });
      return {
        accessToken,
        player: { ...player, level: playerLevel(player.totalXp), badges: [] },
      };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new ApiError(
        409,
        'NICKNAME_TAKEN',
        'Ce pseudonyme est déjà utilisé.',
      );
    }
  }

  @Get('me')
  @ApiBearerAuth()
  @UseGuards(PlayerGuard)
  @ApiOkResponse({ type: ProfileDto })
  async profile(@PlayerId() playerId: string) {
    const { achievements, ...player } =
      await this.db.playerProfile.findUniqueOrThrow({
        where: { id: playerId },
        select: {
          ...publicPlayer,
          achievements: {
            orderBy: [{ earnedAt: 'asc' }, { code: 'asc' }],
            select: {
              code: true,
              earnedAt: true,
              badge: { select: { name: true } },
            },
          },
        },
      });
    return {
      ...player,
      level: playerLevel(player.totalXp),
      badges: achievements.map(({ code, earnedAt, badge }) => ({
        code,
        earnedAt,
        name: badge.name,
      })),
    };
  }

  @Get('me/history')
  @ApiBearerAuth()
  @UseGuards(PlayerGuard)
  @ApiOkResponse({ type: HistoryDto })
  async history(@PlayerId() playerId: string, @Query() query: PageDto) {
    const sessions = await this.db.gameSession.findMany({
      where: { playerId, status: SessionStatus.COMPLETED },
      orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit + 1,
      select: {
        id: true,
        mode: { select: { code: true } },
        completedAt: true,
        score: true,
        correct: true,
        wrong: true,
        timedOut: true,
        durationMs: true,
        xpEarned: true,
      },
    });
    return pageOf(
      sessions.map(({ mode, ...session }) => ({
        ...session,
        modeCode: mode.code,
      })),
      query,
    );
  }
}

@Module({ imports: [AuthModule], controllers: [PlayersController] })
export class PlayersModule {}
