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

async function seedSuperAdmin() {
  loadEnvFile(path.resolve(process.cwd(), '.env'));

  const dataSource = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    username: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_DATABASE || 'recytech',
    entities: [Administrador],
    synchronize: true,
  });

  await dataSource.initialize();

  try {
    const repo = dataSource.getRepository(Administrador);
    const email = 'otavvioo11@gmail.com';
    const senhaHash = await bcrypt.hash('senha123', 12);

    let admin = await repo.findOne({ where: { email }, withDeleted: true });
    if (admin) {
      admin.nomeCompleto = 'Otávio Monteiro Rodrigues';
      admin.senha = senhaHash;
      admin.nivel = AdminLevel.SUPER_ADMIN;
      admin.permissoes = [...ALL_ADMIN_PERMISSIONS];
      admin.ativo = true;
      admin.deletedAt = null;
      await repo.save(admin);
      console.log(`Super Administrador atualizado no banco: ${admin.nomeCompleto} (${admin.email}) [id=${admin.id}]`);
    } else {
      admin = repo.create({
        nomeCompleto: 'Otávio Monteiro Rodrigues',
        email,
        senha: senhaHash,
        nivel: AdminLevel.SUPER_ADMIN,
        permissoes: [...ALL_ADMIN_PERMISSIONS],
        ativo: true,
        criadoPorId: null,
      });
      await repo.save(admin);
      console.log(`Super Administrador criado no banco: ${admin.nomeCompleto} (${admin.email}) [id=${admin.id}]`);
    }
  } finally {
    await dataSource.destroy();
  }
}

seedSuperAdmin().catch((err) => {
  console.error('Erro ao cadastrar Super Administrador:', err);
  process.exit(1);
});
