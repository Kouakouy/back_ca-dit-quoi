import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  Module,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { Database } from '../database';
import { ApiError } from '../http';

interface AuthenticatedRequest extends Request {
  playerId: string;
}

export function digestToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class PlayerGuard implements CanActivate {
  constructor(private readonly db: Database) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(
      request.headers.authorization ?? '',
    )?.[1];
    const user =
      token &&
      (await this.db.user.findUnique({
        where: { tokenDigest: digestToken(token) },
        select: { profile: { select: { id: true, isSuspended: true } } },
      }));
    const profile = user && user.profile;
    if (!profile)
      throw new ApiError(
        401,
        'UNAUTHORIZED',
        'Jeton joueur requis ou invalide.',
      );
    if (profile.isSuspended) {
      throw new ApiError(
        403,
        'PLAYER_SUSPENDED',
        'Ce profil est temporairement suspendu. Contacte l’équipe.',
      );
    }
    request.playerId = profile.id;
    return true;
  }
}

export const PlayerId = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().playerId,
);

@Module({ providers: [PlayerGuard], exports: [PlayerGuard] })
export class AuthModule {}
