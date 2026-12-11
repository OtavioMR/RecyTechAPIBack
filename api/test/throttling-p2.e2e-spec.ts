import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { criarSuperAdminE2E, createE2EApp, limparBancoE2E } from './helpers/e2e-app.helper';

const SENHA = 'Password@123';

/**
 * REC-19 — rate limiting por ip+e-mail no login e 5/min nos cadastros públicos.
 * Isolado em arquivo próprio: liga os limites estritos (desligados nas demais suítes E2E)
 * e sobe sua própria aplicação (storage do throttler em memória por instância).
 */
describe('Throttling — REC-19 (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let server: ReturnType<INestApplication['getHttpServer']>;

  beforeAll(async () => {
    process.env.E2E_THROTTLE_STRICT = 'true';
    const setup = await createE2EApp();
    app = setup.app;
    dataSource = setup.dataSource;
    server = app.getHttpServer();
    await limparBancoE2E(dataSource);
    await dataSource.query('TRUNCATE TABLE administradores RESTART IDENTITY CASCADE;');
    await criarSuperAdminE2E(dataSource, 'super.thr@example.com', 'SenhaE2E#Teste123');
  }, 60_000);

  afterAll(async () => {
    delete process.env.E2E_THROTTLE_STRICT;
    await app.close();
  });

  it('login: 5 tentativas por ip+e-mail por minuto; a 6ª recebe 429 e outro e-mail não é afetado', async () => {
    const email = 'alvo.thr@recytech.com';
    for (let i = 0; i < 5; i++) {
      await request(server).post('/auth/login/usuario').send({ email, senha: 'Errada#12345' }).expect(401);
    }
    await request(server).post('/auth/login/usuario').send({ email, senha: 'Errada#12345' }).expect(429);
    // A caixa do e-mail não escapa do limite (chave normalizada em minúsculas)
    await request(server)
      .post('/auth/login/usuario')
      .send({ email: 'ALVO.thr@recytech.com', senha: 'Errada#12345' })
      .expect(429);
    // Outro e-mail, mesmo IP: continua permitido
    await request(server)
      .post('/auth/login/usuario')
      .send({ email: 'outro.thr@recytech.com', senha: 'Errada#12345' })
      .expect(401);
  });

  it('login de catador e de admin também são limitados por ip+e-mail', async () => {
    for (let i = 0; i < 5; i++) {
      await request(server).post('/auth/login/catador').send({ email: 'cat.thr@recytech.com', senha: 'x' }).expect(401);
      await request(server).post('/auth/login/admin').send({ email: 'super.thr@example.com', senha: 'x' }).expect(401);
    }
    await request(server).post('/auth/login/catador').send({ email: 'cat.thr@recytech.com', senha: 'x' }).expect(429);
    await request(server).post('/auth/login/admin').send({ email: 'super.thr@example.com', senha: 'x' }).expect(429);
  });

  it('cadastros públicos: 5/min por IP; o 6º recebe 429', async () => {
    for (let i = 0; i < 5; i++) {
      await request(server)
        .post('/usuarios')
        .send({ nomeCompleto: `Morador ${i}`, email: `signup${i}.thr@recytech.com`, senha: SENHA })
        .expect(201);
    }
    await request(server)
      .post('/usuarios')
      .send({ nomeCompleto: 'Morador 6', email: 'signup6.thr@recytech.com', senha: SENHA })
      .expect(429);

    for (let i = 0; i < 5; i++) {
      await request(server)
        .post('/catadores')
        .send({ nomeCompleto: `Catador ${i}`, email: `signupc${i}.thr@recytech.com`, senha: SENHA })
        .expect(201);
    }
    await request(server)
      .post('/catadores')
      .send({ nomeCompleto: 'Catador 6', email: 'signupc6.thr@recytech.com', senha: SENHA })
      .expect(429);
  });
});
