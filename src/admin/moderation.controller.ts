import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { SessionReviewStatus, SessionStatus } from '../generated/prisma/client';
import { Database } from '../database';
import { ApiError, PageDto, pageOf, ResourceIdDto } from '../http';
import { AdminGuard } from './admin.guard';

class AdminPlayerQuery extends PageDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: ['all', 'active', 'suspended'] })
  @IsOptional()
  @IsIn(['all', 'active', 'suspended'])
  state: 'all' | 'active' | 'suspended' = 'all';
}

class PlayerModerationDto {
  @ApiProperty()
  @IsBoolean()
  isSuspended!: boolean;

  @ApiPropertyOptional({ minLength: 3, maxLength: 500 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(3, 500)
  reason?: string;
}

class SessionReviewDto {
  @ApiProperty({
    enum: [SessionReviewStatus.CLEARED, SessionReviewStatus.ACTION_TAKEN],
  })
  @IsEnum(SessionReviewStatus)
  status!: SessionReviewStatus;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  note?: string;
}

@Controller('admin/moderation')
@ApiTags('Administration · modération')
@ApiBearerAuth()
@UseGuards(AdminGuard)
export class AdminModerationController {
  constructor(private readonly db: Database) {}

  @Get('players')
  @ApiOkResponse()
  async players(@Query() query: AdminPlayerQuery) {
    const rows = await this.db.playerProfile.findMany({
      where: {
        ...(query.state === 'active' ? { isSuspended: false } : {}),
        ...(query.state === 'suspended' ? { isSuspended: true } : {}),
        ...(query.search
          ? { nickname: { contains: query.search, mode: 'insensitive' } }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit + 1,
      select: {
        id: true,
        nickname: true,
        avatarKey: true,
        totalXp: true,
        isSuspended: true,
        moderationNote: true,
        moderatedAt: true,
        createdAt: true,
        _count: { select: { sessions: true, reports: true } },
      },
    });
    return pageOf(rows, query);
  }

  @Patch('players/:id')
  @ApiOkResponse()
  async moderatePlayer(
    @Param() { id }: ResourceIdDto,
    @Body() body: PlayerModerationDto,
  ) {
    if (body.isSuspended && !body.reason) {
      throw new ApiError(
        400,
        'MODERATION_REASON_REQUIRED',
        'Ajoute un motif avant de suspendre ce profil.',
      );
    }
    const player = await this.db.playerProfile.findUnique({
      where: { id },
      select: { id: true, isSuspended: true },
    });
    if (!player) {
      throw new ApiError(404, 'PLAYER_NOT_FOUND', 'Profil introuvable.');
    }
    return this.db.$transaction(async (tx) => {
      const updated = await tx.playerProfile.update({
        where: { id },
        data: {
          isSuspended: body.isSuspended,
          moderationNote: body.isSuspended ? body.reason : null,
          moderatedAt: new Date(),
        },
        select: {
          id: true,
          nickname: true,
          isSuspended: true,
          moderationNote: true,
          moderatedAt: true,
        },
      });
      await tx.adminAuditLog.create({
        data: {
          actor: 'admin-token',
          action: body.isSuspended ? 'PLAYER_SUSPENDED' : 'PLAYER_RESTORED',
          entity: 'PlayerProfile',
          entityId: id,
          details: {
            from: player.isSuspended,
            to: body.isSuspended,
            reason: body.reason ?? null,
          },
        },
      });
      return updated;
    });
  }

  @Get('suspicious-sessions')
  @ApiOkResponse()
  async suspiciousSessions(@Query() query: PageDto) {
    const rows = await this.db.gameSession.findMany({
      where: {
        status: SessionStatus.COMPLETED,
        reviewStatus: SessionReviewStatus.OPEN,
        OR: [{ score: { gte: 1450 } }, { durationMs: { lte: 20_000 } }],
      },
      orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit + 1,
      select: {
        id: true,
        score: true,
        correct: true,
        durationMs: true,
        completedAt: true,
        reviewStatus: true,
        reviewNote: true,
        player: { select: { id: true, nickname: true } },
        mode: { select: { code: true, name: true } },
      },
    });
    return pageOf(rows, query);
  }

  @Patch('suspicious-sessions/:id')
  @ApiOkResponse()
  async reviewSession(
    @Param() { id }: ResourceIdDto,
    @Body() body: SessionReviewDto,
  ) {
    if (body.status === SessionReviewStatus.OPEN) {
      throw new ApiError(
        400,
        'INVALID_SESSION_REVIEW_STATUS',
        'Choisis « vérifié » ou « action prise ».',
      );
    }
    if (body.status === SessionReviewStatus.ACTION_TAKEN && !body.note) {
      throw new ApiError(
        400,
        'REVIEW_NOTE_REQUIRED',
        'Ajoute une note pour consigner l’action prise.',
      );
    }
    const session = await this.db.gameSession.findUnique({
      where: { id },
      select: { id: true, reviewStatus: true },
    });
    if (!session) {
      throw new ApiError(404, 'SESSION_NOT_FOUND', 'Partie introuvable.');
    }
    return this.db.$transaction(async (tx) => {
      const updated = await tx.gameSession.update({
        where: { id },
        data: {
          reviewStatus: body.status,
          reviewNote: body.note ?? null,
          reviewedAt: new Date(),
        },
        select: {
          id: true,
          reviewStatus: true,
          reviewNote: true,
          reviewedAt: true,
        },
      });
      await tx.adminAuditLog.create({
        data: {
          actor: 'admin-token',
          action: 'SESSION_REVIEWED',
          entity: 'GameSession',
          entityId: id,
          details: {
            from: session.reviewStatus,
            to: body.status,
            note: body.note ?? null,
          },
        },
      });
      return updated;
    });
  }
}
