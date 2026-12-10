import { Global, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from './generated/prisma/client';

export function postgresAdapter(
  connectionString: string,
  connectionTimeoutMillis = 5000,
) {
  const schema =
    new URL(connectionString).searchParams.get('schema') ?? 'public';
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) {
    throw new Error(
      'Le paramètre PostgreSQL « schema » doit être un identifiant en minuscules.',
    );
  }
  return new PrismaPg(
    {
      connectionString,
      connectionTimeoutMillis,
      options: `-c search_path=${schema}`,
    },
    { schema },
  );
}

@Injectable()
export class Database extends PrismaClient implements OnModuleDestroy {
  constructor(config: ConfigService) {
    super({
      adapter: postgresAdapter(config.getOrThrow<string>('DATABASE_URL')),
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}

@Global()
@Module({ providers: [Database], exports: [Database] })
export class DatabaseModule {}

export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}
