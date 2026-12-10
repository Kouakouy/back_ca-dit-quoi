import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const sourceUrl = process.env.DATABASE_URL;
const targetValue = process.env.TARGET_DATABASE_URL;

if (!sourceUrl || !targetValue) {
  throw new Error(
    'Configure DATABASE_URL (base locale) et TARGET_DATABASE_URL (base Render) dans backend/.env.',
  );
}

function secureTargetUrl(value: string) {
  const url = new URL(value);
  const source = new URL(sourceUrl!);
  const localHosts = ['localhost', '127.0.0.1', '[::1]'];
  if (url.hostname === source.hostname && url.pathname === source.pathname) {
    throw new Error('La base cible ne peut pas être la base locale.');
  }
  if (!localHosts.includes(url.hostname)) {
    url.searchParams.set('sslmode', 'verify-full');
  }
  return url.toString();
}

function runPrisma(args: string[], env: NodeJS.ProcessEnv) {
  const prismaCli = resolve(
    process.cwd(),
    'node_modules/prisma/build/index.js',
  );
  const result = spawnSync(process.execPath, [prismaCli, ...args], {
    stdio: 'inherit',
    env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`La commande Prisma « ${args.join(' ')} » a échoué.`);
  }
}

const targetUrl = secureTargetUrl(targetValue);
const env = { ...process.env, DATABASE_URL: targetUrl };

try {
  runPrisma(['migrate', 'deploy'], env);
  runPrisma(['db', 'seed'], env);
  console.log('La base Render est migrée et initialisée.');
} catch (error) {
  console.error(
    error instanceof Error ? error.message : 'Initialisation échouée.',
  );
  process.exitCode = 1;
}
