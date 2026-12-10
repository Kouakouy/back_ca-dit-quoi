import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
  ValidationPipe,
} from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Matches, Max, Min } from 'class-validator';
import type { Response } from 'express';

export class ApiError extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    readonly details: string | string[],
  ) {
    super({ code, message: details }, status);
  }
}

@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiErrorFilter.name);

  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof ApiError) {
      response.status(error.getStatus()).json({
        statusCode: error.getStatus(),
        code: error.code,
        message: error.details,
      });
      return;
    }

    const statusCode =
      error instanceof HttpException
        ? error.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    if (statusCode >= 500)
      this.logger.error(error instanceof Error ? error.name : 'UnknownError');
    const messages: Record<number, [string, string]> = {
      400: ['BAD_REQUEST', 'Requête invalide.'],
      401: ['UNAUTHORIZED', 'Jeton joueur requis ou invalide.'],
      404: ['NOT_FOUND', 'Ressource introuvable.'],
      413: ['PAYLOAD_TOO_LARGE', 'Requête trop volumineuse.'],
      422: ['UNPROCESSABLE_ENTITY', 'Requête impossible à traiter.'],
      429: ['RATE_LIMITED', 'Trop de requêtes. Réessaie dans un instant.'],
      503: ['SERVICE_UNAVAILABLE', 'Service temporairement indisponible.'],
    };
    const [code, message] = messages[statusCode] ?? [
      'INTERNAL_ERROR',
      'Erreur interne.',
    ];
    response.status(statusCode).json({ statusCode, code, message });
  }
}

export const validationPipe = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
  validationError: { target: false, value: false },
  exceptionFactory: (errors) =>
    new ApiError(
      400,
      'VALIDATION_ERROR',
      errors.flatMap((error) => Object.values(error.constraints ?? {})),
    ),
});

export const resourceIdPattern = /^c[a-z0-9]{24}$/;

export class ResourceIdDto {
  @ApiProperty({ description: 'Identifiant de la ressource' })
  @Matches(resourceIdPattern)
  id!: string;
}

export class PageDto {
  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 10000 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class PageInfo {
  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  hasMore!: boolean;
}

export function pageOf<T>(rows: T[], { page, limit }: PageDto) {
  return {
    entries: rows.slice(0, limit),
    page,
    limit,
    hasMore: rows.length > limit,
  };
}
