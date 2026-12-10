import {
  Controller,
  Get,
  INestApplication,
  Module,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import {
  ApiOkResponse,
  ApiTags,
  DocumentBuilder,
  SwaggerModule,
} from '@nestjs/swagger';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { resolve } from 'node:path';
import { Database, DatabaseModule } from './database';
import { AdminModule } from './admin/admin.module';
import { GameModule } from './game/game.module';
import { ApiErrorFilter, validationPipe } from './http';
import { LeaderboardsModule } from './leaderboards';
import { PlayersModule } from './players/players';
import { ReportsModule } from './reports';

@Controller('health')
@ApiTags('Santé')
class HealthController {
  constructor(private readonly db: Database) {}

  @Get()
  @ApiOkResponse({ schema: { example: { status: 'ok' } } })
  async health() {
    try {
      await this.db.$queryRaw`SELECT 1`;
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException();
    }
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: resolve(__dirname, '../.env'),
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    DatabaseModule,
    PlayersModule,
    GameModule,
    LeaderboardsModule,
    ReportsModule,
    AdminModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}

export function configureApp(app: INestApplication) {
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS ?? '0');
  if (!Number.isInteger(proxyHops) || proxyHops < 0) {
    throw new Error('TRUST_PROXY_HOPS doit être un entier positif ou nul.');
  }
  app.getHttpAdapter().getInstance().set('trust proxy', proxyHops);
  app.use(helmet());
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(validationPipe);
  app.useGlobalFilters(new ApiErrorFilter());

  const config = new DocumentBuilder()
    .setTitle('ÇA DIT QUOI ?')
    .setVersion('1.0')
    .setDescription(
      'API du quiz ivoirien. Les délais, le score et l’XP sont calculés par le serveur.',
    )
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'opaque' })
    .addGlobalResponse({
      status: 'default',
      description: 'Erreur de l’API',
      schema: {
        type: 'object',
        required: ['statusCode', 'code', 'message'],
        properties: {
          statusCode: { type: 'integer' },
          code: { type: 'string' },
          message: {
            oneOf: [
              { type: 'string' },
              { type: 'array', items: { type: 'string' } },
            ],
          },
        },
      },
    })
    .build();
  SwaggerModule.setup('api/docs', app, () =>
    SwaggerModule.createDocument(app, config),
  );
}
