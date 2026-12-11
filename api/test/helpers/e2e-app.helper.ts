import { ClassSerializerInterceptor, INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { Administrador } from '../../src/admin/entity/administrador.entity';
import { AdminLevel } from '../../src/admin/enums/admin-level.enum';
import { ALL_ADMIN_PERMISSIONS } from '../../src/admin/enums/admin-permission.enum';
import { AppModule } from '../../src/app.module';
import { SocketIoAdapter } from '../../src/realtime/socket-io.adapter';

/**
 * Inicializa a aplicação NestJS real em modo `test` usando as credenciais do `.env`
 * local (conectando automaticamente em `DB_TEST_DATABASE`, ex: `recytech_test`).
 */
export async function createE2EApp(): Promise<{ app: INestApplication; dataSource: DataSource }> {
  process.env.NODE_ENV = 'test';

  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleFixture.createNestApplication();

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

  app.useWebSocketAdapter(new SocketIoAdapter(app));

  await app.init();
  const dataSource = app.get(DataSource);

  return { app, dataSource };
}

/**
 * Limpa todas as tabelas transacionais entre execuções de suítes E2E,
 * preservando os tipos de lixo populados pelo seeder.
 */
export async function limparBancoE2E(dataSource: DataSource): Promise<void> {
  await dataSource.query(`
    TRUNCATE TABLE
      refresh_tokens,
      sessoes_auth,
      recusas_pedido,
      itens_pedido,
      pedidos,
      veiculos_catador,
      dados_catador,
      catadores,
      enderecos_usuario,
      dados_usuario,
      usuarios
    RESTART IDENTITY CASCADE;
  `);
}

/**
 * Cria um Super Admin diretamente no banco de testes (a API não faz mais auto-seed no boot).
 */
export async function criarSuperAdminE2E(
  dataSource: DataSource,
  email: string,
  senhaPlana: string,
): Promise<Administrador> {
  const repo = dataSource.getRepository(Administrador);
  return repo.save(
    repo.create({
      nomeCompleto: 'Super Admin E2E',
      email: email.trim().toLowerCase(),
      senha: await bcrypt.hash(senhaPlana, 4),
      nivel: AdminLevel.SUPER_ADMIN,
      permissoes: [...ALL_ADMIN_PERMISSIONS],
      ativo: true,
      criadoPorId: null,
    }),
  );
}
