import { ClassSerializerInterceptor, INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';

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
