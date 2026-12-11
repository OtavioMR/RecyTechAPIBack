import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Catador } from '../src/catador/entity/catador.entity';
import { criarSuperAdminE2E, createE2EApp, limparBancoE2E } from './helpers/e2e-app.helper';

// `ws` já é dependência transitiva do socket.io (sem tipos); usado como cliente Engine.IO cru.
// eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-unsafe-assignment
const WebSocket = require('ws');

const SENHA = 'Password@123';
const NOVA_SENHA = 'NovaSenha@456';

interface SocketProbe {
  /** Resolve `true` se o servidor derrubou o namespace dentro do prazo. */
  waitDisconnect(ms: number): Promise<boolean>;
  connected: Promise<boolean>;
  emit(event: string, data: unknown): void;
  close(): void;
}

/** Cliente Socket.IO mínimo (protocolo v5 sobre WebSocket) para o namespace `/coletas`. */
function conectarSocket(port: number, token: string): SocketProbe {
  /* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access */
  const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
  let disconnected = false;
  const waiters: Array<() => void> = [];
  const markDisconnected = () => {
    disconnected = true;
    waiters.splice(0).forEach((w) => w());
  };

  let resolveConnected!: (v: boolean) => void;
  const connected = new Promise<boolean>((r) => (resolveConnected = r));

  ws.on('message', (raw: Buffer) => {
    const msg = raw.toString();
    if (msg.startsWith('0')) {
      ws.send(`40/coletas,${JSON.stringify({ token })}`);
    } else if (msg === '2') {
      ws.send('3');
    } else if (msg.startsWith('40/coletas')) {
      resolveConnected(true);
    } else if (msg.startsWith('41/coletas') || msg.startsWith('44/coletas')) {
      resolveConnected(false);
      markDisconnected();
    }
  });
  ws.on('close', () => {
    resolveConnected(false);
    markDisconnected();
  });
  ws.on('error', () => undefined);

  return {
    connected,
    waitDisconnect: (ms) =>
      new Promise<boolean>((resolve) => {
        if (disconnected) return resolve(true);
        const t = setTimeout(() => resolve(false), ms);
        waiters.push(() => {
          clearTimeout(t);
          resolve(true);
        });
      }),
    emit: (event, data) => ws.send(`42/coletas,${JSON.stringify([event, data])}`),
    close: () => ws.close(),
  };
  /* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access */
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('REC-08/09/10 — revogação de sessão, senhaAtual e WebSocket (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let server: ReturnType<INestApplication['getHttpServer']>;
  let port: number;
  let n = 0;

  const sockets: SocketProbe[] = [];

  beforeAll(async () => {
    const setup = await createE2EApp();
    app = setup.app;
    dataSource = setup.dataSource;
    await limparBancoE2E(dataSource);
    await dataSource.query('TRUNCATE TABLE administradores RESTART IDENTITY CASCADE;');
    await app.listen(0);
    server = app.getHttpServer();
    port = (server.address() as { port: number }).port;
  }, 30_000);

  afterAll(async () => {
    sockets.forEach((s) => s.close());
    await app.close();
  });

  async function criarMorador() {
    const email = `morador.rev${++n}@example.com`;
    await request(server).post('/usuarios').send({ nomeCompleto: 'Morador Rev', email, senha: SENHA }).expect(201);
    const login = await request(server).post('/auth/login/usuario').send({ email, senha: SENHA }).expect(200);
    return { email, token: login.body.access_token as string, id: login.body.usuario.id as number };
  }

  async function criarCatador() {
    const email = `catador.rev${++n}@example.com`;
    await request(server).post('/catadores').send({ nomeCompleto: 'Catador Rev', email, senha: SENHA }).expect(201);
    const login = await request(server).post('/auth/login/catador').send({ email, senha: SENHA }).expect(200);
    return { email, token: login.body.access_token as string, id: login.body.catador.id as number };
  }

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  describe('REC-08 logout e tokenVersion', () => {
    it('morador: token antigo é rejeitado após POST /auth/logout', async () => {
      const m = await criarMorador();
      await request(server).get('/auth/me').set(auth(m.token)).expect(200);
      await request(server).post('/auth/logout').set(auth(m.token)).expect(204);
      await request(server).get('/auth/me').set(auth(m.token)).expect(401);

      // novo login emite token válido
      const login = await request(server).post('/auth/login/usuario').send({ email: m.email, senha: SENHA }).expect(200);
      await request(server).get('/auth/me').set(auth(login.body.access_token)).expect(200);
    });

    it('catador e admin também revogam o token no logout', async () => {
      const c = await criarCatador();
      await request(server).post('/auth/logout').set(auth(c.token)).expect(204);
      await request(server).get('/auth/me').set(auth(c.token)).expect(401);

      await criarSuperAdminE2E(dataSource, 'rev.admin@example.com', SENHA);
      const login = await request(server).post('/auth/login/admin').send({ email: 'rev.admin@example.com', senha: SENHA }).expect(200);
      const t = login.body.access_token as string;
      await request(server).get('/admin/api/me').set(auth(t)).expect(200);
      await request(server).post('/auth/logout').set(auth(t)).expect(204);
      await request(server).get('/admin/api/me').set(auth(t)).expect(401);
    });

    it('logout sem token retorna 401', async () => {
      await request(server).post('/auth/logout').expect(401);
    });

    it('token sem a claim tv (legado) é rejeitado', async () => {
      const m = await criarMorador();
      const jwt = app.get(require('@nestjs/jwt').JwtService) as { sign: (p: object) => string }; // eslint-disable-line
      const legado = jwt.sign({ sub: m.id, role: 'usuario' });
      await request(server).get('/auth/me').set(auth(legado)).expect(401);
    });
  });

  describe('REC-09 senhaAtual', () => {
    it('PATCH /usuarios/me: troca de senha exige senhaAtual e invalida o token antigo', async () => {
      const m = await criarMorador();

      await request(server).patch('/usuarios/me').set(auth(m.token)).send({ senha: NOVA_SENHA }).expect(400);
      await request(server)
        .patch('/usuarios/me')
        .set(auth(m.token))
        .send({ senha: NOVA_SENHA, senhaAtual: 'errada123' })
        .expect(400);
      // sessão continua válida após tentativas falhas
      await request(server).get('/auth/me').set(auth(m.token)).expect(200);

      await request(server)
        .patch('/usuarios/me')
        .set(auth(m.token))
        .send({ senha: NOVA_SENHA, senhaAtual: SENHA })
        .expect(200);

      await request(server).get('/auth/me').set(auth(m.token)).expect(401);
      await request(server).post('/auth/login/usuario').send({ email: m.email, senha: SENHA }).expect(401);
      await request(server).post('/auth/login/usuario').send({ email: m.email, senha: NOVA_SENHA }).expect(200);
    });

    it('PATCH /usuarios/me: alterar só o nome não exige senhaAtual', async () => {
      const m = await criarMorador();
      await request(server).patch('/usuarios/me').set(auth(m.token)).send({ nomeCompleto: 'Outro Nome' }).expect(200);
      await request(server).get('/auth/me').set(auth(m.token)).expect(200);
    });

    it('PATCH /usuarios/me: troca de e-mail exige senhaAtual', async () => {
      const m = await criarMorador();
      const novo = `novo.${m.email}`;
      await request(server).patch('/usuarios/me').set(auth(m.token)).send({ email: novo }).expect(400);
      await request(server)
        .patch('/usuarios/me')
        .set(auth(m.token))
        .send({ email: novo, senhaAtual: SENHA })
        .expect(200);
      await request(server).get('/auth/me').set(auth(m.token)).expect(401);
    });

    it('PATCH /dados-usuario/me: e-mail exige senhaAtual; telefone não', async () => {
      const m = await criarMorador();
      await request(server).patch('/dados-usuario/me').set(auth(m.token)).send({ telefone: '11999990000' }).expect(200);
      const novo = `dados.${m.email}`;
      await request(server).patch('/dados-usuario/me').set(auth(m.token)).send({ emailUsuario: novo }).expect(400);
      await request(server)
        .patch('/dados-usuario/me')
        .set(auth(m.token))
        .send({ emailUsuario: novo, senhaAtual: 'errada123' })
        .expect(400);
      await request(server)
        .patch('/dados-usuario/me')
        .set(auth(m.token))
        .send({ emailUsuario: novo, senhaAtual: SENHA })
        .expect(200);
      await request(server).get('/auth/me').set(auth(m.token)).expect(401);
    });

    it('PATCH /catadores/me e /dados-catador/me exigem senhaAtual', async () => {
      const c = await criarCatador();
      await request(server).patch('/catadores/me').set(auth(c.token)).send({ senha: NOVA_SENHA }).expect(400);
      await request(server)
        .patch('/catadores/me')
        .set(auth(c.token))
        .send({ senha: NOVA_SENHA, senhaAtual: SENHA })
        .expect(200);
      await request(server).get('/auth/me').set(auth(c.token)).expect(401);

      const login = await request(server).post('/auth/login/catador').send({ email: c.email, senha: NOVA_SENHA }).expect(200);
      const t2 = login.body.access_token as string;
      const novo = `dc.${c.email}`;
      await request(server).patch('/dados-catador/me').set(auth(t2)).send({ email: novo }).expect(400);
      await request(server)
        .patch('/dados-catador/me')
        .set(auth(t2))
        .send({ email: novo, senhaAtual: NOVA_SENHA })
        .expect(200);
      await request(server).get('/auth/me').set(auth(t2)).expect(401);
    });

    it('PATCH /admin/api/me exige senhaAtual para trocar a senha', async () => {
      await criarSuperAdminE2E(dataSource, 'rev.admin2@example.com', SENHA);
      const login = await request(server).post('/auth/login/admin').send({ email: 'rev.admin2@example.com', senha: SENHA }).expect(200);
      const t = login.body.access_token as string;
      await request(server).patch('/admin/api/me').set(auth(t)).send({ senha: NOVA_SENHA }).expect(400);
      await request(server).patch('/admin/api/me').set(auth(t)).send({ senha: NOVA_SENHA, senhaAtual: 'x' }).expect(400);
      await request(server).patch('/admin/api/me').set(auth(t)).send({ senha: NOVA_SENHA, senhaAtual: SENHA }).expect(200);
      await request(server).get('/admin/api/me').set(auth(t)).expect(401);
      await request(server).post('/auth/login/admin').send({ email: 'rev.admin2@example.com', senha: NOVA_SENHA }).expect(200);
    });
  });

  describe('REC-10 WebSocket', () => {
    it('rejeita conexão de conta removida (soft delete) e de token revogado', async () => {
      const c = await criarCatador();
      await dataSource.getRepository(Catador).softDelete(c.id);
      const s = conectarSocket(port, c.token);
      sockets.push(s);
      await s.connected;
      expect(await s.waitDisconnect(2000)).toBe(true);

      const m = await criarMorador();
      await request(server).post('/auth/logout').set(auth(m.token)).expect(204);
      const s2 = conectarSocket(port, m.token);
      sockets.push(s2);
      await s2.connected;
      expect(await s2.waitDisconnect(2000)).toBe(true);
    });

    it('mantém conta válida conectada e derruba no logout', async () => {
      const m = await criarMorador();
      const s = conectarSocket(port, m.token);
      sockets.push(s);
      expect(await s.connected).toBe(true);
      expect(await s.waitDisconnect(400)).toBe(false);

      await request(server).post('/auth/logout').set(auth(m.token)).expect(204);
      expect(await s.waitDisconnect(2000)).toBe(true);
    });

    it('derruba o socket quando a senha é trocada', async () => {
      const c = await criarCatador();
      const s = conectarSocket(port, c.token);
      sockets.push(s);
      expect(await s.connected).toBe(true);
      await request(server)
        .patch('/catadores/me')
        .set(auth(c.token))
        .send({ senha: NOVA_SENHA, senhaAtual: SENHA })
        .expect(200);
      expect(await s.waitDisconnect(2000)).toBe(true);
    });

    it('ignora localizacao inválida e aplica throttle de 5s nas gravações SQL', async () => {
      const c = await criarCatador();
      const s = conectarSocket(port, c.token);
      sockets.push(s);
      expect(await s.connected).toBe(true);

      const repo = dataSource.getRepository(Catador);
      const ler = () => repo.findOneOrFail({ where: { id: c.id } });

      for (const invalido of [
        { latitude: 999, longitude: 0 },
        { latitude: 0, longitude: -181 },
        { latitude: 'abc', longitude: 0 },
        { latitude: null, longitude: null },
        'texto',
        null,
      ]) {
        s.emit('catador:localizacao', invalido);
      }
      await sleep(400);
      expect((await ler()).latitude).toBeNull();

      s.emit('catador:localizacao', { latitude: -22.9, longitude: -47.06, fonte: 'gps' });
      await sleep(400);
      const primeiro = await ler();
      expect(primeiro.latitude).toBeCloseTo(-22.9);

      // segunda atualização dentro da janela de 5s: não grava no banco
      s.emit('catador:localizacao', { latitude: -10, longitude: -10, fonte: 'gps' });
      await sleep(400);
      expect((await ler()).latitude).toBeCloseTo(-22.9);
    });
  });
});
