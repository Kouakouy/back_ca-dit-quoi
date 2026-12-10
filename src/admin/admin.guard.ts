import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { ApiError } from '../http';

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext) {
    const expected = this.config.get<string>('ADMIN_API_TOKEN');
    if (!expected || !/^[A-Za-z0-9_-]{43,}$/.test(expected)) {
      throw new ApiError(
        503,
        'ADMIN_ACCESS_NOT_CONFIGURED',
        'L’accès au tableau de bord admin n’est pas configuré.',
      );
    }
    const request = context.switchToHttp().getRequest<Request>();
    const supplied = /^Bearer ([A-Za-z0-9_-]+)$/.exec(
      request.headers.authorization ?? '',
    )?.[1];
    if (!supplied) {
      throw new ApiError(401, 'ADMIN_UNAUTHORIZED', 'Accès admin requis.');
    }
    const expectedBytes = Buffer.from(expected);
    const suppliedBytes = Buffer.from(supplied);
    if (
      expectedBytes.length !== suppliedBytes.length ||
      !timingSafeEqual(expectedBytes, suppliedBytes)
    ) {
      throw new ApiError(401, 'ADMIN_UNAUTHORIZED', 'Accès admin requis.');
    }
    return true;
  }
}
