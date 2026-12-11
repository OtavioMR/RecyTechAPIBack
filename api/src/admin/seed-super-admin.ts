import * as fs from 'fs';
import * as path from 'path';
import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { Administrador } from './entity/administrador.entity';
import { AdminLevel } from './enums/admin-level.enum';
import { ALL_ADMIN_PERMISSIONS } from './enums/admin-permission.enum';

function loadEnvFile(envPath: string) {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

const MIN_PASSWORD_LENGTH = 12;
const SALT_ROUNDS = 12;

/**
 * Bootstrap único do Super Administrador (executar manualmente: `npm run seed:super-admin`).
 * - Lê SUPER_ADMIN_EMAIL e SUPER_ADMIN_INITIAL_PASSWORD (>= 12 caracteres) do ambiente.
 * - Cria o Super Admin somente se não existir administrador com o e-mail informado.
 * - Nunca sobrescreve hash/dados de um administrador existente.
 * - Não altera o schema (sem synchronize).
 */
async function seedSuperAdmin() {
  loadEnvFile(path.resolve(process.cwd(), '.env'));

  const email = (process.env.SUPER_ADMIN_EMAIL ?? '').trim().toLowerCase();
  const senhaInicial = process.env.SUPER_ADMIN_INITIAL_PASSWORD ?? '';

  if (!email || !email.includes('@')) {
    throw new Error('Defina SUPER_ADMIN_EMAIL com um e-mail válido.');
  }
  if (senhaInicial.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `SUPER_ADMIN_INITIAL_PASSWORD deve ter ao menos ${MIN_PASSWORD_LENGTH} caracteres.`,
    );
  }

  const dataSource = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    username: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_DATABASE || 'recytech',
    entities: [Administrador],
    synchronize: false,
  });

  await dataSource.initialize();

  try {
    const repo = dataSource.getRepository(Administrador);
    const existente = await repo.findOne({ where: { email }, withDeleted: true });
    if (existente) {
      console.log(
        `Administrador com o e-mail informado já existe [id=${existente.id}]. Nada foi alterado.`,
      );
      return;
    }

    const admin = repo.create({
      nomeCompleto: process.env.SUPER_ADMIN_NAME?.trim() || 'Super Administrador',
      email,
      senha: await bcrypt.hash(senhaInicial, SALT_ROUNDS),
      nivel: AdminLevel.SUPER_ADMIN,
      permissoes: [...ALL_ADMIN_PERMISSIONS],
      ativo: true,
      criadoPorId: null,
    });
    await repo.save(admin);
    console.log(`Super Administrador criado [id=${admin.id}]. Troque a senha após o primeiro login.`);
  } finally {
    await dataSource.destroy();
  }
}

seedSuperAdmin().catch((err) => {
  console.error('Erro ao cadastrar Super Administrador:', err instanceof Error ? err.message : err);
  process.exit(1);
});
