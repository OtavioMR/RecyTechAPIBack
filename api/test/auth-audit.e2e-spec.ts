/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-require-imports */
import { ORIGEM_E2E } from './helpers/cors-origin-env';
import { INestApplication, UnauthorizedException } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { SessaoService } from '../src/auth/sessao/sessao.service';
import {
  criarSuperAdminE2E,
  createE2EApp,
  limparBancoE2E,
} from './helpers/e2e-app.helper';

const WebSocket = require('ws');

const SENHA = 'Password@123';
const ORIGEM = ORIGEM_E2E;
const USER = { 'X-Auth-Scope': 'user', Origin: ORIGEM };
const ADMIN = { 'X-Auth-Scope': 'admin', Origin: ORIGEM };

function lerCookies(res: request.Response): {
  jar: Record<string, string>;
  raw: string[];
} {
  const raw =
    (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
  const jar: Record<string, string> = {};
  for (const c of raw) {
    const [par] = c.split(';');
    const idx = par.indexOf('=');
    jar[par.slice(0, idx)] = par.slice(idx + 1);
  }
  return { jar, raw };
}
const cookieHeader = (jar: Record<string, string>) =>
  Object.entries(jar)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
const sha = async (ds: DataSource, token: string): Promise<string> =>
  (await ds.query(`SELECT encode(sha256($1::bytea), 'hex') AS h`, [token]))[0]
    .h;

/** Abre um socket autenticado por cookie; devolve `closed` (resolve quando o servidor derruba). */
function abrirSocket(
  port: number,
  cookie: string,
): Promise<{ aceito: boolean; closed: Promise<void> }> {
  return new Promise((resolve) => {
    const ws = new WebSocket(
      `ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`,
      {
        headers: { Cookie: cookie, Origin: ORIGEM },
      },
    );
    let resolvido = false;
    const closed = new Promise<void>((done) => ws.on('close', () => done()));
    ws.on('message', (raw: Buffer) => {
      const msg = raw.toString();
      if (msg.startsWith('0')) ws.send('40/coletas,');
      else if (msg.startsWith('40/coletas') && !resolvido) {
        resolvido = true;
        setTimeout(
          () =>
            resolve({ aceito: !ws.readyState || ws.readyState === 1, closed }),
          400,
        );
      } else if (msg.startsWith('41/coletas') || msg.startsWith('44/coletas')) {
        if (!resolvido) resolve({ aceito: false, closed });
        ws.close();
      }
    });
    ws.on('error', () => !resolvido && resolve({ aceito: false, closed }));
    setTimeout(() => !resolvido && resolve({ aceito: false, closed }), 5000);
  });
}

describe('Auditoria independente de sessão (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let server: ReturnType<INestApplication['getHttpServer']>;
  let port: number;

  beforeAll(async () => {
    const setup = await createE2EApp();
    app = setup.app;
    dataSource = setup.dataSource;
    await limparBancoE2E(dataSource);
    await dataSource.query(
      'TRUNCATE TABLE administradores RESTART IDENTITY CASCADE;',
    );
    await criarSuperAdminE2E(dataSource, 'audit.admin@example.com', SENHA);
    await app.listen(0);
    server = app.getHttpServer();
    port = (server.address() as { port: number }).port;
    // Morador e catador com o MESMO id numérico (1): isolamento não pode depender de ids distintos.
    await request(server)
      .post('/usuarios')
      .send({
        nomeCompleto: 'Morador A',
        email: 'audit.morador@example.com',
        senha: SENHA,
      })
      .expect(201);
    await request(server)
      .post('/catadores')
      .send({
        nomeCompleto: 'Catador A',
        email: 'audit.catador@example.com',
        senha: SENHA,
      })
      .expect(201);
  }, 30_000);
  afterAll(async () => {
    await app.close();
  });

  const loginMorador = async () => {
    const res = await request(server)
      .post('/auth/login/usuario')
      .set(USER)
      .send({ email: 'audit.morador@example.com', senha: SENHA })
      .expect(200);
    return lerCookies(res);
  };
  const loginCatador = async () => {
    const res = await request(server)
      .post('/auth/login/catador')
      .set(USER)
      .send({ email: 'audit.catador@example.com', senha: SENHA })
      .expect(200);
    return lerCookies(res);
  };
  const loginAdmin = async () => {
    const res = await request(server)
      .post('/auth/login/admin')
      .set(ADMIN)
      .send({ email: 'audit.admin@example.com', senha: SENHA })
      .expect(200);
    return lerCookies(res);
  };

  describe('isolamento entre papéis', () => {
    it('morador e catador com o mesmo id não acessam rotas um do outro', async () => {
      const m = await loginMorador();
      const c = await loginCatador();
      await request(server)
        .get('/enderecos')
        .set(USER)
        .set('Cookie', cookieHeader(m.jar))
        .expect(200);
      await request(server)
        .get('/enderecos')
        .set(USER)
        .set('Cookie', cookieHeader(c.jar))
        .expect(403);
      await request(server)
        .get('/veiculos')
        .set(USER)
        .set('Cookie', cookieHeader(m.jar))
        .expect(403);
      expect(
        (
          await request(server)
            .get('/auth/me')
            .set(USER)
            .set('Cookie', cookieHeader(m.jar))
        ).body.role,
      ).toBe('usuario');
      expect(
        (
          await request(server)
            .get('/auth/me')
            .set(USER)
            .set('Cookie', cookieHeader(c.jar))
        ).body.role,
      ).toBe('catador');
    });

    it('logout-all e reuso de refresh de um papel não derrubam a sessão do outro papel (mesmo contaId)', async () => {
      const m = await loginMorador();
      const c = await loginCatador();
      await request(server)
        .post('/auth/logout-all')
        .set(USER)
        .set('Cookie', cookieHeader(m.jar))
        .expect(204);
      await request(server)
        .get('/auth/me')
        .set(USER)
        .set('Cookie', cookieHeader(m.jar))
        .expect(401);
      await request(server)
        .get('/auth/me')
        .set(USER)
        .set('Cookie', cookieHeader(c.jar))
        .expect(200);
      await request(server)
        .post('/auth/refresh')
        .set(USER)
        .set('Cookie', cookieHeader(c.jar))
        .expect(204);
    });

    it('cookie de admin não autentica no escopo user nem em rotas de campo; cookie user não autentica no admin', async () => {
      const a = await loginAdmin();
      const m = await loginMorador();
      await request(server)
        .get('/auth/me')
        .set(USER)
        .set('Cookie', cookieHeader(a.jar))
        .expect(401);
      await request(server)
        .get('/auth/me')
        .set(ADMIN)
        .set('Cookie', cookieHeader(m.jar))
        .expect(401);
      await request(server)
        .get('/enderecos')
        .set(ADMIN)
        .set('Cookie', cookieHeader(a.jar))
        .expect(403);
      // refresh de admin não aceita o refresh cookie de morador e vice-versa
      const adminComRtMorador = { recytech_adm_rt: m.jar.recytech_rt };
      await request(server)
        .post('/auth/refresh')
        .set(ADMIN)
        .set('Cookie', cookieHeader(adminComRtMorador))
        .expect(401);
      const userComRtAdmin = { recytech_rt: a.jar.recytech_adm_rt };
      await request(server)
        .post('/auth/refresh')
        .set(USER)
        .set('Cookie', cookieHeader(userComRtAdmin))
        .expect(401);
      // a sessão admin continua válida (a tentativa cruzada não pode ter consumido nada dela de forma destrutiva)
      await request(server)
        .get('/auth/me')
        .set(ADMIN)
        .set('Cookie', cookieHeader(a.jar))
        .expect(200);
    });
  });

  describe('rotação e concorrência de refresh token', () => {
    it('8 renovações simultâneas com o mesmo cookie: todas 204, uma única rotaciona e a sessão segue válida', async () => {
      const { jar } = await loginMorador();
      const resultados = await Promise.all(
        Array.from({ length: 8 }, () =>
          request(server)
            .post('/auth/refresh')
            .set(USER)
            .set('Cookie', cookieHeader(jar)),
        ),
      );
      expect(resultados.map((r) => r.status)).toEqual(Array(8).fill(204));
      const comNovoRt = resultados.filter((r) => lerCookies(r).jar.recytech_rt);
      expect(comNovoRt).toHaveLength(1);
      const novo = { ...jar, ...lerCookies(comNovoRt[0]).jar };
      await request(server)
        .get('/auth/me')
        .set(USER)
        .set('Cookie', cookieHeader(novo))
        .expect(200);
      await request(server)
        .post('/auth/refresh')
        .set(USER)
        .set('Cookie', cookieHeader(novo))
        .expect(204);
    });

    it('reuso fora da janela revoga a sessão E derruba o WebSocket já conectado', async () => {
      const { jar } = await loginMorador();
      const ws = await abrirSocket(port, cookieHeader(jar));
      expect(ws.aceito).toBe(true);

      const r1 = await request(server)
        .post('/auth/refresh')
        .set(USER)
        .set('Cookie', cookieHeader(jar))
        .expect(204);
      const novo = { ...jar, ...lerCookies(r1).jar };
      await dataSource.query(
        `UPDATE refresh_tokens SET usado_em = now() - interval '1 minute' WHERE token_hash = $1`,
        [await sha(dataSource, jar.recytech_rt)],
      );
      await request(server)
        .post('/auth/refresh')
        .set(USER)
        .set('Cookie', cookieHeader(jar))
        .expect(401);

      // O socket aberto antes do reuso precisa cair imediatamente, não só no vencimento do access token.
      await expect(
        Promise.race([
          ws.closed.then(() => 'fechou'),
          new Promise((r) => setTimeout(() => r('aberto'), 3000)),
        ]),
      ).resolves.toBe('fechou');
      await request(server)
        .get('/auth/me')
        .set(USER)
        .set('Cookie', cookieHeader(novo))
        .expect(401);
    });

    it('sessão expirada (absoluta) invalida o access token na hora; inativa recusa refresh e revoga', async () => {
      const a = await loginMorador();
      await dataSource.query(
        `UPDATE sessoes_auth SET expira_em = now() - interval '1 minute' WHERE id = (SELECT sessao_id FROM refresh_tokens WHERE token_hash = $1)`,
        [await sha(dataSource, a.jar.recytech_rt)],
      );
      await request(server)
        .get('/auth/me')
        .set(USER)
        .set('Cookie', cookieHeader(a.jar))
        .expect(401);
      await request(server)
        .post('/auth/refresh')
        .set(USER)
        .set('Cookie', cookieHeader(a.jar))
        .expect(401);

      const b = await loginMorador();
      await dataSource.query(
        `UPDATE sessoes_auth SET ultimo_uso_em = now() - interval '30 days' WHERE id = (SELECT sessao_id FROM refresh_tokens WHERE token_hash = $1)`,
        [await sha(dataSource, b.jar.recytech_rt)],
      );
      await request(server)
        .post('/auth/refresh')
        .set(USER)
        .set('Cookie', cookieHeader(b.jar))
        .expect(401);
      const row = (
        await dataSource.query(
          `SELECT motivo_revogacao FROM sessoes_auth WHERE id = (SELECT sessao_id FROM refresh_tokens WHERE token_hash = $1)`,
          [await sha(dataSource, b.jar.recytech_rt)],
        )
      )[0];
      expect(row.motivo_revogacao).toBe('expirada');
    });

    it('falha transitória na renovação NÃO limpa os cookies; recusa explícita (401) limpa', async () => {
      const { jar } = await loginMorador();
      const sessao = app.get(SessaoService);
      const spy = jest
        .spyOn(sessao, 'rotacionar')
        .mockRejectedValueOnce(new Error('banco indisponível'));
      const falha = await request(server)
        .post('/auth/refresh')
        .set(USER)
        .set('Cookie', cookieHeader(jar));
      expect(falha.status).toBe(500);
      expect(lerCookies(falha).raw.join(';')).not.toMatch(
        /recytech_rt=;|recytech_at=;/,
      );

      spy.mockRejectedValueOnce(new UnauthorizedException('x'));
      const recusa = await request(server)
        .post('/auth/refresh')
        .set(USER)
        .set('Cookie', cookieHeader(jar));
      expect(recusa.status).toBe(401);
      expect(lerCookies(recusa).raw.join(';')).toMatch(/recytech_rt=;/);
      spy.mockRestore();
      // o token continua utilizável (nada foi consumido)
      await request(server)
        .post('/auth/refresh')
        .set(USER)
        .set('Cookie', cookieHeader(jar))
        .expect(204);
    });
  });

  describe('CSRF e Origin', () => {
    it('Origin "null", de terceiros ou com esquema diferente é recusada em todas as rotas mutáveis de sessão', async () => {
      const { jar } = await loginMorador();
      for (const origin of [
        'null',
        'https://evil.example',
        'http://app.recytech.test.evil.example',
        'https://app.recytech.test',
        'http://app.recytech.test:8080',
      ]) {
        for (const rota of [
          '/auth/refresh',
          '/auth/logout',
          '/auth/logout-all',
        ]) {
          await request(server)
            .post(rota)
            .set({ 'X-Auth-Scope': 'user', Origin: origin })
            .set('Cookie', cookieHeader(jar))
            .expect(403);
        }
      }
      await request(server)
        .get('/auth/me')
        .set(USER)
        .set('Cookie', cookieHeader(jar))
        .expect(200);
    });

    it('com cookie, mutação sem X-Auth-Scope é bloqueada mesmo sem Origin; GET não é afetado', async () => {
      const { jar } = await loginMorador();
      await request(server)
        .post('/auth/logout-all')
        .set('Cookie', cookieHeader(jar))
        .expect(403);
      await request(server)
        .post('/auth/refresh')
        .set('Cookie', cookieHeader(jar))
        .expect(403);
      await request(server)
        .get('/auth/me')
        .set('Cookie', cookieHeader(jar))
        .expect(200);
    });

    it('Authorization Bearer inválido não permite escapar da proteção usando o cookie', async () => {
      const { jar } = await loginMorador();
      await request(server)
        .get('/auth/me')
        .set({ Authorization: 'Bearer lixo', 'X-Auth-Scope': 'user' })
        .set('Cookie', cookieHeader(jar))
        .expect(401);
    });
  });

  describe('atributos dos cookies', () => {
    it('HttpOnly, SameSite=Strict e Path corretos (modo não-Secure de teste)', async () => {
      const { raw } = await loginMorador();
      const at = raw.find((c) => c.startsWith('recytech_at='))!;
      const rt = raw.find((c) => c.startsWith('recytech_rt='))!;
      for (const c of [at, rt]) {
        expect(c).toMatch(/HttpOnly/i);
        expect(c).toMatch(/SameSite=Strict/i);
        expect(c).not.toMatch(/Domain=/i);
      }
      expect(at).toMatch(/Path=\/(;|$)/);
      expect(rt).toMatch(/Path=\/auth/);
    });
  });
});

describe('Logout — limite de requisições (E2E)', () => {
  let app: INestApplication;
  let server: ReturnType<INestApplication['getHttpServer']>;
  beforeAll(async () => {
    process.env.E2E_THROTTLE_STRICT = 'true';
    const setup = await createE2EApp();
    app = setup.app;
    server = app.getHttpServer();
  }, 30_000);
  afterAll(async () => {
    delete process.env.E2E_THROTTLE_STRICT;
    await app.close();
  });

  it('logout anônimo não é ilimitado: a 31ª chamada por minuto recebe 429', async () => {
    for (let i = 0; i < 30; i++) {
      await request(server).post('/auth/logout').set(USER).expect(401);
    }
    await request(server).post('/auth/logout').set(USER).expect(429);
  });
});
