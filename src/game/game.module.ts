import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Module,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { Matches, ValidateIf } from 'class-validator';
import { Database } from '../database';
import { Difficulty, SessionStatus } from '../generated/prisma/client';
import { ApiError, ResourceIdDto, resourceIdPattern } from '../http';
import { AuthModule, PlayerGuard, PlayerId } from '../players/auth';
import { BadgeDto, GameResultDto } from '../players/players';
import { questionPlan } from './rules';
import { SessionsService } from './sessions.service';

class ModeDto {
  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty()
  sortOrder!: number;

  @ApiProperty()
  accentColor!: string;

  @ApiProperty()
  artworkKey!: string;

  @ApiProperty()
  requiresMedia!: boolean;
}

class StartSessionDto {
  @ApiProperty({ example: 'quiz-ivoirien' })
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  @Matches(/^.{1,40}$/)
  modeCode!: string;
}

class AnswerDto {
  @ApiProperty()
  @Matches(resourceIdPattern)
  questionId!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Utiliser null après expiration du délai.',
  })
  @ValidateIf((_body, value) => value !== null)
  @Matches(resourceIdPattern)
  optionId!: string | null;
}

class AnswerOptionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  label!: string;
}

class QuestionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  position!: number;

  @ApiProperty()
  statement!: string;

  @ApiProperty({ type: String, nullable: true })
  categoryName!: string | null;

  @ApiProperty({ enum: Difficulty })
  difficulty!: Difficulty;

  @ApiProperty({ type: String, nullable: true })
  mediaUrl!: string | null;

  @ApiProperty({ type: String, nullable: true })
  mediaCredit!: string | null;

  @ApiProperty({ type: [AnswerOptionDto] })
  options!: AnswerOptionDto[];

  @ApiProperty({ type: String, format: 'date-time' })
  openedAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  deadlineAt!: Date;
}

class SessionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  modeCode!: string;

  @ApiProperty({ enum: SessionStatus })
  status!: SessionStatus;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  challengeDate!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  startedAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  expiresAt!: Date;

  @ApiProperty()
  questionCount!: number;

  @ApiProperty({ type: QuestionDto, nullable: true })
  question!: QuestionDto | null;
}

class AnswerFeedbackDto {
  @ApiProperty()
  questionId!: string;

  @ApiProperty({ type: String, nullable: true })
  selectedOptionId!: string | null;

  @ApiProperty()
  correctOptionId!: string;

  @ApiProperty({ type: String, nullable: true })
  explanation!: string | null;

  @ApiProperty()
  isCorrect!: boolean;

  @ApiProperty()
  timedOut!: boolean;

  @ApiProperty()
  responseMs!: number;

  @ApiProperty()
  pointsAwarded!: number;
}

class AnswerResultDto {
  @ApiProperty({ type: AnswerFeedbackDto })
  answer!: AnswerFeedbackDto;

  @ApiProperty({ type: SessionDto })
  session!: SessionDto;
}

class CompletedGameDto extends GameResultDto {
  @ApiProperty({ type: [BadgeDto] })
  badges!: BadgeDto[];
}

class DailyChallengeDto {
  @ApiProperty({ type: String, format: 'date' })
  date!: string;

  @ApiProperty()
  modeCode!: string;

  @ApiProperty()
  questionCount!: number;
}

@Controller('game-modes')
@ApiTags('Catalogue')
class ModesController {
  constructor(private readonly db: Database) {}

  @Get()
  @ApiOkResponse({ type: [ModeDto] })
  async list() {
    const modes = await this.db.gameMode.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
        sortOrder: true,
        accentColor: true,
        artworkKey: true,
        requiresMedia: true,
      },
    });
    if (modes.length === 0) return [];

    const mediaModeIds = modes
      .filter((mode) => mode.requiresMedia)
      .map((mode) => mode.id);
    const textModeIds = modes
      .filter((mode) => !mode.requiresMedia)
      .map((mode) => mode.id);
    const questionCounts = await this.db.question.groupBy({
      by: ['modeId', 'difficulty'],
      where: {
        status: 'PUBLISHED',
        OR: [
          { modeId: { in: textModeIds } },
          { modeId: { in: mediaModeIds }, mediaUrl: { not: null } },
        ],
      },
      _count: { _all: true },
    });
    const countOf = (modeId: string, difficulty: string) =>
      questionCounts.find(
        (row) => row.modeId === modeId && row.difficulty === difficulty,
      )?._count._all ?? 0;
    return modes
      .filter((mode) =>
        questionPlan.every(
          ({ difficulty, count }) => countOf(mode.id, difficulty) >= count,
        ),
      )
      .map(({ id: _id, ...mode }) => mode);
  }
}

@Controller('game-sessions')
@ApiTags('Parties')
@ApiBearerAuth()
@UseGuards(PlayerGuard)
class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @Post()
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Clé ASCII de 8 à 80 caractères pour rejouer la création.',
  })
  @ApiCreatedResponse({ type: SessionDto })
  start(
    @PlayerId() playerId: string,
    @Body() body: StartSessionDto,
    @Headers('idempotency-key') key?: string,
  ) {
    if (key !== undefined && !/^[A-Za-z0-9_-]{8,80}$/.test(key)) {
      throw new ApiError(
        400,
        'INVALID_IDEMPOTENCY_KEY',
        'Clé d’idempotence invalide.',
      );
    }
    return this.sessions.start(playerId, body.modeCode, key);
  }

  @Get(':id')
  @ApiOkResponse({ type: SessionDto })
  get(@PlayerId() playerId: string, @Param() { id }: ResourceIdDto) {
    return this.sessions.get(playerId, id);
  }

  @Post(':id/answers')
  @HttpCode(200)
  @ApiOkResponse({ type: AnswerResultDto })
  answer(
    @PlayerId() playerId: string,
    @Param() { id }: ResourceIdDto,
    @Body() body: AnswerDto,
  ) {
    return this.sessions.answer(playerId, id, body.questionId, body.optionId);
  }

  @Post(':id/complete')
  @HttpCode(200)
  @ApiOkResponse({ type: CompletedGameDto })
  complete(@PlayerId() playerId: string, @Param() { id }: ResourceIdDto) {
    return this.sessions.complete(playerId, id);
  }
}

@Controller('daily-challenges/current')
@ApiTags('Défi quotidien')
class DailyChallengeController {
  constructor(private readonly sessions: SessionsService) {}

  @Get()
  @ApiOkResponse({ type: DailyChallengeDto })
  current() {
    return this.sessions.challenge();
  }

  @Post('attempts')
  @ApiBearerAuth()
  @UseGuards(PlayerGuard)
  @ApiCreatedResponse({ type: SessionDto })
  attempt(@PlayerId() playerId: string) {
    return this.sessions.startDaily(playerId);
  }
}

@Module({
  imports: [AuthModule],
  controllers: [ModesController, SessionsController, DailyChallengeController],
  providers: [SessionsService],
})
export class GameModule {}
