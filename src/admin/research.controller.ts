import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiError } from '../http';
import { AdminGuard } from './admin.guard';
import { ResearchService } from './research.service';

class GenerateResearchQuestionsDto {
  @ApiProperty({ example: 'quiz-ivoirien' })
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  modeCode!: string;

  @ApiProperty({ description: 'Identifiant de la rubrique éditoriale' })
  @Matches(/^c[a-z0-9]{24}$/)
  categoryId!: string;

  @ApiProperty({ minimum: 0, maximum: 10, default: 3 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10)
  easyCount = 3;

  @ApiProperty({ minimum: 0, maximum: 10, default: 4 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10)
  mediumCount = 4;

  @ApiProperty({ minimum: 0, maximum: 10, default: 3 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10)
  hardCount = 3;

  @ApiPropertyOptional({ maxLength: 250 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(3, 250)
  focus?: string;
}

@Controller('admin/research')
@ApiTags('Administration · recherche IA')
@ApiBearerAuth()
@UseGuards(AdminGuard)
export class AdminResearchController {
  constructor(private readonly research: ResearchService) {}

  @Post('questions')
  @ApiCreatedResponse()
  generateQuestions(@Body() body: GenerateResearchQuestionsDto) {
    if (body.easyCount + body.mediumCount + body.hardCount > 10) {
      throw new ApiError(
        400,
        'INVALID_RESEARCH_COUNT',
        'Choisis 10 questions maximum par recherche.',
      );
    }
    return this.research.generate(body);
  }
}
