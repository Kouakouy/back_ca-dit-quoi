import {
  Body,
  Controller,
  Module,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsEnum, IsString, Length, ValidateIf } from 'class-validator';
import { Database, isUniqueViolation } from './database';
import {
  QuestionStatus,
  ReportReason,
  ReportStatus,
} from './generated/prisma/client';
import { ApiError, ResourceIdDto } from './http';
import { AuthModule, PlayerGuard, PlayerId } from './players/auth';

class ReportDto {
  @ApiProperty({ enum: ReportReason })
  @IsEnum(ReportReason)
  reason!: ReportReason;

  @ApiPropertyOptional({ maxLength: 500 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @ValidateIf((_body, value) => value !== undefined)
  @IsString()
  @Length(1, 500)
  details?: string;
}

class ReportReceipt {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: ReportStatus })
  status!: ReportStatus;
}

@Controller('questions/:id/reports')
@ApiTags('Signalements')
@ApiBearerAuth()
@UseGuards(PlayerGuard)
class ReportsController {
  constructor(private readonly db: Database) {}

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiCreatedResponse({ type: ReportReceipt })
  async report(
    @PlayerId() playerId: string,
    @Param() { id }: ResourceIdDto,
    @Body() body: ReportDto,
  ) {
    const question = await this.db.question.findUnique({
      where: {
        id,
        OR: [
          { status: QuestionStatus.PUBLISHED },
          {
            sessions: {
              some: { openedAt: { not: null }, session: { playerId } },
            },
          },
        ],
      },
      select: { id: true },
    });
    if (!question)
      throw new ApiError(404, 'QUESTION_NOT_FOUND', 'Question introuvable.');

    const key = { playerId, questionId: id, reason: body.reason };
    const select = { id: true, status: true } as const;
    try {
      return await this.db.questionReport.create({
        data: { ...key, details: body.details },
        select,
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const report = await this.db.questionReport.findUniqueOrThrow({
        where: { playerId_questionId_reason: key },
        select: { ...select, details: true },
      });
      if ((body.details ?? null) !== report.details) {
        throw new ApiError(
          409,
          'REPORT_ALREADY_RECORDED',
          'Un signalement existe déjà pour ce motif.',
        );
      }
      return { id: report.id, status: report.status };
    }
  }
}

@Module({ imports: [AuthModule], controllers: [ReportsController] })
export class ReportsModule {}
