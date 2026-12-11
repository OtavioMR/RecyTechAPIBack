import * as fs from 'fs';
import * as path from 'path';
import { DataSource } from 'typeorm';

/** Carrega o `.env` (sem sobrescrever variáveis já definidas) para uso fora do Nest (CLI do TypeORM). */
function loadEnvFile(envPath: string) {
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadEnvFile(path.resolve(process.cwd(), '.env'));

const isTest = process.env.NODE_ENV === 'test';

/**
 * DataSource usado exclusivamente pela CLI (`npm run migration:*`).
 * Lê o mesmo ambiente da aplicação; funciona via ts-node (src) e via dist compilado.
 */
export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  username: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: isTest ? process.env.DB_TEST_DATABASE || process.env.DB_DATABASE : process.env.DB_DATABASE,
  entities: [path.join(__dirname, '..', '**', '*.entity.{ts,js}')],
  migrations: [path.join(__dirname, 'migrations', '*.{ts,js}')],
  synchronize: false,
  migrationsRun: false,
});
