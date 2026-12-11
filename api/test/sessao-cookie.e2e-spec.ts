import { ORIGEM_E2E } from './helpers/cors-origin-env';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { criarSuperAdminE2E, createE2EApp, limparBancoE2E } from './helpers/e2e-app.helper';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const WebSocket = require('ws');

const SENHA = 'Password@123';
const ORIGEM = ORIGEM_E2E;
const USER = { 'X-Auth-Scope': 'user', Origin: ORIGEM };
const ADMIN = { 'X-Auth-Scope': 'admin', Origin: ORIGEM };

/** Extrai `nome=valor` dos Set-Cookie (sem atributos) e os atributos por nome. */
function lerCookies(res: request.Response): { jar: Record<string, string>; attrs: Record<string, string> } {
  const raw = (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
  const jar: Record<string, string> = {};
  const attrs: Record<string, string> = {};
  for (const c of raw) {
    const [par] = c.split(';');
    const idx = par.indexOf('=');
    jar[par.slice(0, idx)] = par.slice(idx + 1);
    attrs[par.slice(0, idx)] = c;
  }
  return { jar, attrs };
}

const cookieHeader = (jar: Record<string, string>) =>
  Object.entries(jar)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');

/** Conecta no namespace `/coletas` autenticando só pelo cookie; resolve `true` se aceito. */
function conectarSocketCookie(port: number, cookie: string, origin: string): Promise<boolean> {
  /* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access */
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`, {
      headers: { Cookie: cookie, Origin: origin },
    });
    const fim = (ok: boolean) => {
      resolve(ok);
      ws.close();
    };
    ws.on('message', (raw: Buffer) => {
      const msg = raw.toString();
      if (msg.startsWith('0')) ws.send('40/coletas,');
      // O CONNECT pode ser confirmado antes da validação assíncrona: só conta como aceito
      // se o servidor não derrubar o namespace logo em seguida.
      else if (msg.startsWith('40/coletas')) setTimeout(() => fim(true), 600);
      else if (msg.startsWith('41/coletas') || msg.startsWith('44/coletas')) fim(false);
    });
    ws.on('close', () => resolve(false));
    ws.on('error', () => resolve(false));
    setTimeout(() => fim(false), 5000);
  });
  /* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access */
}

describe('REC-07 — sessão por cookie HttpOnly, refresh rotativo, CSRF e WebSocket (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let server: ReturnType<INestApplication['getHttpServer']>;
  let port: number;

  beforeAll(async () => {
    const setup = await createE2EApp();
    app = setup.app;
    dataSource = setup.dataSource;
    await limparBancoE2E(dataSource);
    await dataSource.query('TRUNCATE TABLE administradores RESTART IDENTITY CASCADE;');
    await criarSuperAdminE2E(dataSource, 'cookie.admin@example.com', SENHA);
    await app.listen(0);
    server = app.getHttpServer();
    port = (server.address() as { port: number }).port;

    await request(server)
      .post('/usuarios')
      .send({ nomeCompleto: 'Morador Cookie', email: 'cookie.morador@example.com', senha: SENHA })
      .expect(201);
  }, 30_000);

  afterAll(async () => {
    await app.close();
  });

  async function loginMorador() {
    const res = await request(server)
      .post('/auth/login/usuario')
      .set(USER)
      .send({ email: 'cookie.morador@example.com', senha: SENHA })
      .expect(200);
    return { res, ...lerCookies(res) };
  }

  it('login do SPA grava cookies HttpOnly/SameSite=Strict e não devolve tokens no corpo', async () => {
    const { res, jar, attrs } = await loginMorador();
    expect(JSON.stringify(res.body)).not.toMatch(/token/i);
    expect(res.body.usuario.email).toBe('cookie.morador@example.com');
    expect(jar.recytech_at).toBeTruthy();
    expect(jar.recytech_rt).toBeTruthy();
    expect(attrs.recytech_at).toMatch(/HttpOnly/i);
    expect(attrs.recytech_at).toMatch(/SameSite=Strict/i);
    expect(attrs.recytech_rt).toMatch(/Path=\/auth/i);
  });

  it('autentica pelo cookie do escopo e isola escopos user/admin', async () => {
    const { jar } = await loginMorador();
    await request(server).get('/auth/me').set(USER).set('Cookie', cookieHeader(jar)).expect(200);
    // Cookie de morador não autentica o escopo admin
    await request(server).get('/auth/me').set(ADMIN).set('Cookie', cookieHeader(jar)).expect(401);

    const admin = await request(server)
      .post('/auth/login/admin')
      .set(ADMIN)
      .send({ email: 'cookie.admin@example.com', senha: SENHA })
      .expect(200);
    const adminJar = lerCookies(admin).jar;
    expect(adminJar.recytech_adm_at).toBeTruthy();
    const me = await request(server).get('/auth/me').set(ADMIN).set('Cookie', cookieHeader(adminJar)).expect(200);
    expect(me.body.role).toBe('super_admin');
  });

  it('CSRF: cookie sem X-Auth-Scope e origem não permitida são bloqueados', async () => {
    const { jar } = await loginMorador();
    await request(server).post('/auth/logout').set('Origin', ORIGEM).set('Cookie', cookieHeader(jar)).expect(403);
    await request(server)
      .post('/auth/login/usuario')
      .set({ 'X-Auth-Scope': 'user', Origin: 'https://evil.example' })
      .send({ email: 'cookie.morador@example.com', senha: SENHA })
      .expect(403);
  });

  it('refresh rotaciona; concorrência curta é tolerada; reuso posterior revoga a sessão', async () => {
    const { jar } = await loginMorador();
    const r1 = await request(server).post('/auth/refresh').set(USER).set('Cookie', cookieHeader(jar)).expect(204);
    const novo = lerCookies(r1).jar;
    expect(novo.recytech_rt).toBeTruthy();
    expect(novo.recytech_rt).not.toBe(jar.recytech_rt);

    // Outra aba reapresenta o token antigo logo em seguida: só recebe novo access token.
    const r2 = await request(server).post('/auth/refresh').set(USER).set('Cookie', cookieHeader(jar)).expect(204);
    expect(lerCookies(r2).jar.recytech_at).toBeTruthy();
    expect(lerCookies(r2).jar.recytech_rt).toBeUndefined();

    // Fora da janela de concorrência, reapresentar o token antigo é reuso: revoga tudo.
    const hash = (await dataSource.query(`SELECT encode(sha256($1::bytea), 'hex') AS h`, [jar.recytech_rt]))[0].h;
    await dataSource.query(`UPDATE refresh_tokens SET usado_em = now() - interval '1 minute' WHERE token_hash = $1`, [hash]);
    await request(server).post('/auth/refresh').set(USER).set('Cookie', cookieHeader(jar)).expect(401);

    const atual = { ...jar, ...novo };
    await request(server).post('/auth/refresh').set(USER).set('Cookie', cookieHeader(atual)).expect(401);
    await request(server).get('/auth/me').set(USER).set('Cookie', cookieHeader(atual)).expect(401);
  });

  it('logout revoga a sessão no servidor (cookie antigo deixa de valer) e limpa os cookies', async () => {
    const { jar } = await loginMorador();
    const out = await request(server).post('/auth/logout').set(USER).set('Cookie', cookieHeader(jar)).expect(204);
    expect((out.headers['set-cookie'] as unknown as string[]).join(';')).toMatch(/recytech_at=;/);
    await request(server).get('/auth/me').set(USER).set('Cookie', cookieHeader(jar)).expect(401);
    await request(server).post('/auth/refresh').set(USER).set('Cookie', cookieHeader(jar)).expect(401);
  });

  it('logout encerra só a sessão atual; logout-all encerra todas', async () => {
    const a = await loginMorador();
    const b = await loginMorador();
    await request(server).post('/auth/logout').set(USER).set('Cookie', cookieHeader(a.jar)).expect(204);
    await request(server).get('/auth/me').set(USER).set('Cookie', cookieHeader(b.jar)).expect(200);

    const c = await loginMorador();
    await request(server).post('/auth/logout-all').set(USER).set('Cookie', cookieHeader(c.jar)).expect(204);
    await request(server).get('/auth/me').set(USER).set('Cookie', cookieHeader(b.jar)).expect(401);
    await request(server).post('/auth/refresh').set(USER).set('Cookie', cookieHeader(b.jar)).expect(401);
  });

  it('WebSocket autentica pelo cookie apenas com Origin permitida (anti-CSWSH)', async () => {
    const { jar } = await loginMorador();
    const cookie = cookieHeader(jar);
    await expect(conectarSocketCookie(port, cookie, ORIGEM)).resolves.toBe(true);
    await expect(conectarSocketCookie(port, cookie, 'https://evil.example')).resolves.toBe(false);

    await request(server).post('/auth/logout').set(USER).set('Cookie', cookie).expect(204);
    await expect(conectarSocketCookie(port, cookie, ORIGEM)).resolves.toBe(false);
  });
});
