import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { createHmac } from 'crypto';
import type { Server } from 'http';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { limparBancoE2E } from './helpers/e2e-app.helper';

function b64(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}

function forjar(secret: string, header: object, payload: object): string {
  const data = `${b64(header)}.${b64(payload)}`;
  const sig = createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

async function criarApp(nodeEnvDuranteConfig: string): Promise<NestExpressApplication> {
  process.env.NODE_ENV = 'test';
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  process.env.NODE_ENV = nodeEnvDuranteConfig;
  configureApp(app);
  process.env.NODE_ENV = 'test';
  await app.init();
  return app;
}

describe('Hardening — REC-13, REC-29, REC-30 (E2E)', () => {
  let app: NestExpressApplication;
  let prodApp: NestExpressApplication;
  let secret: string;
  let server: Server;
  let prodServer: Server;

  beforeAll(async () => {
    app = await criarApp('test');
    prodApp = await criarApp('production');
    await limparBancoE2E(app.get(DataSource));
    secret = app.get(ConfigService).getOrThrow<string>('JWT_SECRET');
    server = app.getHttpServer();
    prodServer = prodApp.getHttpServer();
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await prodApp.close();
  });

  it('Swagger ativo fora de produção e desligado em produção', async () => {
    await request(server).get('/api-json').expect(200);
    await request(prodServer).get('/api-json').expect(404);
    await request(prodServer).get('/api').expect(404);
  });

  it('/health não expõe environment nem uptime', async () => {
    const res = await request(server).get('/health').expect(200);
    const body = res.body as Record<string, unknown>;
    expect(body.environment).toBeUndefined();
    expect(body.uptime).toBeUndefined();
    expect(body.status).toBe('ok');
  });

  it('corpo acima de 100kb retorna 413 em rota comum', async () => {
    await request(server)
      .post('/auth/login/usuario')
      .send({ email: 'a@b.com', senha: 'x'.repeat(200_000) })
      .expect(413);
  });

  it('rotas de avatar aceitam corpo de até 1mb (não retornam 413)', async () => {
    const email = 'avatar.hardening@example.com';
    await request(server).post('/usuarios').send({ nomeCompleto: 'Avatar', email, senha: 'Password@123' }).expect(201);
    const login = await request(server).post('/auth/login/usuario').send({ email, senha: 'Password@123' }).expect(200);
    const jwt = (login.body as { access_token: string }).access_token;
    const res = await request(server)
      .patch('/usuarios/me')
      .set('Authorization', `Bearer ${jwt}`)
      .send({
        avatarUrl:
          'data:image/png;base64,' +
          Buffer.concat([
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
            Buffer.alloc(400_000),
          ]).toString('base64'),
      });
    expect(res.status).toBe(200);
    await request(server)
      .patch('/usuarios/me')
      .set('Authorization', `Bearer ${jwt}`)
      .send({ avatarUrl: 'A'.repeat(1_200_000) })
      .expect(413);

    // token legítimo (HS256 + issuer) é aceito
    await request(server).get('/auth/me').set('Authorization', `Bearer ${jwt}`).expect(200);
  });

  it('JWT com alg none, sem issuer ou issuer errado é rejeitado', async () => {
    const payload = { sub: 1, role: 'usuario', exp: Math.floor(Date.now() / 1000) + 600 };
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ ...payload, iss: 'recytech-api' })}.`;
    const semIss = forjar(secret, { alg: 'HS256', typ: 'JWT' }, payload);
    const issErrado = forjar(secret, { alg: 'HS256', typ: 'JWT' }, { ...payload, iss: 'outro' });
    const hs512 = `${b64({ alg: 'HS512', typ: 'JWT' })}.${b64({ ...payload, iss: 'recytech-api' })}.${createHmac('sha512', secret)
      .update(`${b64({ alg: 'HS512', typ: 'JWT' })}.${b64({ ...payload, iss: 'recytech-api' })}`)
      .digest('base64url')}`;

    for (const token of [none, semIss, issErrado, hs512]) {
      await request(server).get('/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
    }
  });
});
