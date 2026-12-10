import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsHexColor,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  Min,
  Max,
  Validate,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import {
  Difficulty,
  QuestionStatus,
  ReportStatus,
} from '../generated/prisma/client';
import { ApiError, PageDto, pageOf, ResourceIdDto } from '../http';
import { Database } from '../database';
import { AdminGuard } from './admin.guard';

class AdminQuestionQuery extends PageDto {
  @ApiPropertyOptional({ enum: QuestionStatus })
  @IsOptional()
  @IsEnum(QuestionStatus)
  status?: QuestionStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  modeCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^c[a-z0-9]{24}$/)
  categoryId?: string;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(120)
  search?: string;
}

class AdminOptionDto {
  @ApiProperty({ maxLength: 180 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 180)
  label!: string;

  @ApiProperty()
  @IsBoolean()
  isCorrect!: boolean;
}

@ValidatorConstraint({ name: 'mediaSource', async: false })
class MediaSourceConstraint implements ValidatorConstraintInterface {
  validate(value: unknown) {
    if (typeof value !== 'string') return false;
    if (
      /^\/media\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/.test(
        value,
      )
    )
      return true;
    try {
      const url = new URL(value);
      return (
        ['http:', 'https:'].includes(url.protocol) &&
        Boolean(url.hostname) &&
        !url.username &&
        !url.password
      );
    } catch {
      return false;
    }
  }

  defaultMessage() {
    return 'L’image doit être une URL HTTP(S) ou un média importé.';
  }
}

class AdminQuestionWriteDto {
  @ApiProperty({ example: 'quiz-ivoirien' })
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  modeCode!: string;

  @ApiProperty({ description: 'Identifiant d’une rubrique éditoriale' })
  @Matches(/^c[a-z0-9]{24}$/)
  categoryId!: string;

  @ApiProperty({ maxLength: 800 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(8, 800)
  statement!: string;

  @ApiPropertyOptional({ maxLength: 800 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(800)
  explanation?: string;

  @ApiProperty({ enum: Difficulty })
  @IsEnum(Difficulty)
  difficulty!: Difficulty;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  source?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @Validate(MediaSourceConstraint)
  @MaxLength(500)
  mediaUrl?: string;

  @ApiPropertyOptional({ maxLength: 600 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(600)
  mediaCredit?: string;

  @ApiProperty({ type: [AdminOptionDto], minItems: 2, maxItems: 6 })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => AdminOptionDto)
  options!: AdminOptionDto[];
}

class QuestionStatusDto {
  @ApiProperty({ enum: QuestionStatus })
  @IsEnum(QuestionStatus)
  status!: QuestionStatus;
}

class AdminReportQuery extends PageDto {
  @ApiPropertyOptional({ enum: ReportStatus })
  @IsOptional()
  @IsEnum(ReportStatus)
  status?: ReportStatus;
}

class ReportStatusDto {
  @ApiProperty({ enum: ReportStatus })
  @IsEnum(ReportStatus)
  status!: ReportStatus;
}

class CategoryDto {
  @ApiProperty({ maxLength: 80 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 80)
  name!: string;
}

const artworkKeys = [
  'culture',
  'expressions',
  'proverb',
  'portrait',
  'dish',
  'express',
  'generic',
];

class GameModeWriteDto {
  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 60)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(180)
  description?: string;

  @ApiProperty()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder!: number;

  @ApiProperty({ example: '#17623C' })
  @IsHexColor()
  accentColor!: string;

  @ApiProperty({ enum: artworkKeys })
  @IsIn(artworkKeys)
  artworkKey!: string;

  @ApiProperty()
  @IsBoolean()
  requiresMedia!: boolean;

  @ApiProperty()
  @IsBoolean()
  isActive!: boolean;
}

class CreateGameModeDto extends GameModeWriteDto {
  @ApiProperty({ example: 'quiz-ivoirien' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  @Length(2, 40)
  code!: string;
}

const questionInclude = {
  mode: { select: { code: true, name: true } },
  category: { select: { id: true, name: true } },
  options: { orderBy: { id: 'asc' as const } },
};

@Controller('admin')
@ApiTags('Administration · contenu')
@ApiBearerAuth()
@UseGuards(AdminGuard)
export class AdminContentController {
  constructor(private readonly db: Database) {}

  @Get('catalog')
  @ApiOkResponse()
  async catalog() {
    const [modes, categories] = await Promise.all([
      this.db.gameMode.findMany({
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: {
          code: true,
          name: true,
          description: true,
          isActive: true,
          sortOrder: true,
          accentColor: true,
          artworkKey: true,
          requiresMedia: true,
        },
      }),
      this.db.category.findMany({ orderBy: { name: 'asc' } }),
    ]);
    return { modes, categories };
  }

  @Post('modes')
  @ApiCreatedResponse()
  async createMode(@Body() body: CreateGameModeDto) {
    const existing = await this.db.gameMode.findUnique({
      where: { code: body.code },
      select: { id: true },
    });
    if (existing)
      throw new ApiError(
        409,
        'MODE_CODE_TAKEN',
        'Ce code de mode existe déjà.',
      );
    return this.db.$transaction(async (tx) => {
      const mode = await tx.gameMode.create({ data: body });
      await tx.adminAuditLog.create({
        data: {
          actor: 'admin-token',
          action: 'GAME_MODE_CREATED',
          entity: 'GameMode',
          entityId: mode.id,
          details: { code: mode.code },
        },
      });
      return mode;
    });
  }

  @Patch('modes/:code')
  @ApiOkResponse()
  async updateMode(
    @Param('code') code: string,
    @Body() body: GameModeWriteDto,
  ) {
    const current = await this.db.gameMode.findUnique({ where: { code } });
    if (!current)
      throw new ApiError(404, 'MODE_NOT_FOUND', 'Mode de jeu introuvable.');
    return this.db.$transaction(async (tx) => {
      const mode = await tx.gameMode.update({ where: { code }, data: body });
      await tx.adminAuditLog.create({
        data: {
          actor: 'admin-token',
          action: 'GAME_MODE_UPDATED',
          entity: 'GameMode',
          entityId: mode.id,
          details: { code, isActive: mode.isActive },
        },
      });
      return mode;
    });
  }

  @Post('categories')
  @ApiCreatedResponse()
  async createCategory(@Body() body: CategoryDto) {
    return this.db.$transaction(async (tx) => {
      const category = await tx.category.upsert({
        where: { name: body.name },
        create: { name: body.name },
        update: {},
      });
      await tx.adminAuditLog.create({
        data: {
          actor: 'admin-token',
          action: 'CATEGORY_SAVED',
          entity: 'Category',
          entityId: category.id,
          details: { name: category.name },
        },
      });
      return category;
    });
  }

  @Get('questions')
  @ApiOkResponse()
  async listQuestions(@Query() query: AdminQuestionQuery) {
    const rows = await this.db.question.findMany({
      where: {
        ...(query.status ? { status: query.status } : {}),
        ...(query.modeCode ? { mode: { code: query.modeCode } } : {}),
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.search
          ? { statement: { contains: query.search, mode: 'insensitive' } }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit + 1,
      include: {
        mode: { select: { code: true, name: true } },
        category: { select: { name: true } },
        _count: { select: { reports: true } },
      },
    });
    return pageOf(rows, query);
  }

  @Get('questions/:id')
  @ApiOkResponse()
  async getQuestion(@Param() { id }: ResourceIdDto) {
    const question = await this.db.question.findUnique({
      where: { id },
      include: questionInclude,
    });
    if (!question) throw this.questionNotFound();
    return question;
  }

  @Post('questions')
  @ApiCreatedResponse()
  async createQuestion(@Body() body: AdminQuestionWriteDto) {
    const { mode, category } = await this.references(body);
    this.validateCorrectAnswer(body.options);
    return this.db.$transaction(async (tx) => {
      const question = await tx.question.create({
        data: {
          modeId: mode.id,
          categoryId: category.id,
          statement: body.statement,
          explanation: body.explanation,
          difficulty: body.difficulty,
          source: body.source,
          mediaUrl: body.mediaUrl,
          mediaCredit: body.mediaCredit,
          status: QuestionStatus.DRAFT,
          options: { create: body.options },
        },
        include: questionInclude,
      });
      await tx.adminAuditLog.create({
        data: {
          actor: 'admin-token',
          action: 'QUESTION_CREATED',
          entity: 'Question',
          entityId: question.id,
          details: { status: QuestionStatus.DRAFT, modeCode: body.modeCode },
        },
      });
      return question;
    });
  }

  @Patch('questions/:id')
  @ApiOkResponse()
  async updateQuestion(
    @Param() { id }: ResourceIdDto,
    @Body() body: AdminQuestionWriteDto,
  ) {
    const current = await this.db.question.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!current) throw this.questionNotFound();
    if (
      current.status !== QuestionStatus.DRAFT &&
      current.status !== QuestionStatus.REVIEW
    ) {
      throw new ApiError(
        409,
        'QUESTION_NOT_EDITABLE',
        'Repasse cette question en brouillon avant de la modifier.',
      );
    }
    const { mode, category } = await this.references(body);
    this.validateCorrectAnswer(body.options);
    return this.db.$transaction(async (tx) => {
      await tx.answerOption.deleteMany({ where: { questionId: id } });
      const updated = await tx.question.update({
        where: { id },
        data: {
          modeId: mode.id,
          categoryId: category.id,
          statement: body.statement,
          explanation: body.explanation,
          difficulty: body.difficulty,
          source: body.source,
          mediaUrl: body.mediaUrl,
          mediaCredit: body.mediaCredit,
          status: QuestionStatus.DRAFT,
          options: { create: body.options },
        },
        include: questionInclude,
      });
      await tx.adminAuditLog.create({
        data: {
          actor: 'admin-token',
          action: 'QUESTION_EDITED',
          entity: 'Question',
          entityId: id,
          details: { status: QuestionStatus.DRAFT },
        },
      });
      return updated;
    });
  }

  @Patch('questions/:id/status')
  @ApiOkResponse()
  async setQuestionStatus(
    @Param() { id }: ResourceIdDto,
    @Body() body: QuestionStatusDto,
  ) {
    const question = await this.db.question.findUnique({
      where: { id },
      include: { options: true, mode: { select: { requiresMedia: true } } },
    });
    if (!question) throw this.questionNotFound();
    const transitions: Record<QuestionStatus, QuestionStatus[]> = {
      DRAFT: [QuestionStatus.REVIEW],
      REVIEW: [QuestionStatus.DRAFT, QuestionStatus.APPROVED],
      APPROVED: [QuestionStatus.REVIEW, QuestionStatus.PUBLISHED],
      PUBLISHED: [QuestionStatus.ARCHIVED],
      ARCHIVED: [QuestionStatus.DRAFT],
    };
    if (!transitions[question.status].includes(body.status)) {
      throw new ApiError(
        409,
        'INVALID_QUESTION_TRANSITION',
        `Transition impossible : ${question.status} → ${body.status}.`,
      );
    }
    if (
      body.status === QuestionStatus.REVIEW ||
      body.status === QuestionStatus.APPROVED ||
      body.status === QuestionStatus.PUBLISHED
    ) {
      this.validateForEditorialWorkflow(question);
    }
    return this.db.$transaction(async (tx) => {
      const updated = await tx.question.update({
        where: { id },
        data: { status: body.status },
        include: questionInclude,
      });
      await tx.adminAuditLog.create({
        data: {
          actor: 'admin-token',
          action: 'QUESTION_STATUS_CHANGED',
          entity: 'Question',
          entityId: id,
          details: { from: question.status, to: body.status },
        },
      });
      return updated;
    });
  }

  @Get('reports')
  @ApiOkResponse()
  async listReports(@Query() query: AdminReportQuery) {
    const rows = await this.db.questionReport.findMany({
      where: query.status ? { status: query.status } : {},
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit + 1,
      include: {
        player: { select: { nickname: true } },
        question: {
          select: {
            id: true,
            statement: true,
            status: true,
            mode: { select: { name: true, code: true } },
          },
        },
      },
    });
    return pageOf(rows, query);
  }

  @Patch('reports/:id')
  @ApiOkResponse()
  async setReportStatus(
    @Param() { id }: ResourceIdDto,
    @Body() body: ReportStatusDto,
  ) {
    const report = await this.db.questionReport.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!report) {
      throw new ApiError(404, 'REPORT_NOT_FOUND', 'Signalement introuvable.');
    }
    return this.db.$transaction(async (tx) => {
      const updated = await tx.questionReport.update({
        where: { id },
        data: { status: body.status },
        select: { id: true, status: true },
      });
      await tx.adminAuditLog.create({
        data: {
          actor: 'admin-token',
          action: 'REPORT_STATUS_CHANGED',
          entity: 'QuestionReport',
          entityId: id,
          details: { from: report.status, to: body.status },
        },
      });
      return updated;
    });
  }

  private async references(body: AdminQuestionWriteDto) {
    const mode = await this.db.gameMode.findUnique({
      where: { code: body.modeCode },
      select: { id: true },
    });
    if (!mode) {
      throw new ApiError(404, 'MODE_NOT_FOUND', 'Mode de jeu introuvable.');
    }
    const category = await this.db.category.findUnique({
      where: { id: body.categoryId },
      select: { id: true },
    });
    if (!category) {
      throw new ApiError(404, 'CATEGORY_NOT_FOUND', 'Rubrique introuvable.');
    }
    return { mode, category };
  }

  private validateCorrectAnswer(options: AdminOptionDto[]) {
    if (options.filter((option) => option.isCorrect).length !== 1) {
      throw new ApiError(
        400,
        'INVALID_CORRECT_OPTION',
        'Une question doit avoir exactement une bonne réponse.',
      );
    }
  }

  private validateForEditorialWorkflow(question: {
    source: string | null;
    explanation: string | null;
    options: { isCorrect: boolean }[];
    mode: { requiresMedia: boolean };
    mediaUrl: string | null;
    mediaCredit: string | null;
  }) {
    const problems = [
      !question.source?.trim() && 'une source de vérification',
      !question.explanation?.trim() && 'une explication courte',
      question.options.length < 2 && 'au moins deux réponses',
      question.options.filter((option) => option.isCorrect).length !== 1 &&
        'exactement une bonne réponse',
      question.mode.requiresMedia &&
        !question.mediaUrl &&
        'une image avec ses droits',
      question.mode.requiresMedia &&
        !question.mediaCredit?.trim() &&
        'le crédit de l’image',
    ].filter((problem): problem is string => typeof problem === 'string');
    if (problems.length) {
      throw new ApiError(
        422,
        'QUESTION_NOT_READY',
        `Il manque : ${problems.join(', ')}.`,
      );
    }
  }

  private questionNotFound() {
    return new ApiError(404, 'QUESTION_NOT_FOUND', 'Question introuvable.');
  }
}
