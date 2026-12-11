/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  criarSuperAdminE2E,
  createE2EApp,
  limparBancoE2E,
} from './helpers/e2e-app.helper';

const SENHA = 'Password@123';

/**
 * REC-27 — geocodificação centralizada. Nenhuma rede real: `fetch` (usado só pelo UpstreamClient)
 * é substituído. O supertest fala com a aplicação por http local, sem passar pelo `fetch` global.
 */
describe('Geocodificação — REC-27 (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let server: ReturnType<INestApplication['getHttpServer']>;
  let fetchMock: jest.SpyInstance;
  let tokenMorador: string;
  let tokenCatador: string;
  let tokenAdmin: string;

  const nominatimReverse = {
    address: {
      road: 'Rua Teste',
      house_number: '10',
      suburb: 'Centro',
      city: 'Santos',
      state: 'São Paulo',
      postcode: '11010000',
    },
  };

  beforeAll(async () => {
    const setup = await createE2EApp();
    app = setup.app;
    dataSource = setup.dataSource;
    server = app.getHttpServer();
    await limparBancoE2E(dataSource);
    await dataSource.query(
      'TRUNCATE TABLE administradores RESTART IDENTITY CASCADE;',
    );
    await criarSuperAdminE2E(
      dataSource,
      'super.geo@example.com',
      'SenhaE2E#Teste123',
    );

    await request(server)
      .post('/usuarios')
      .send({
        nomeCompleto: 'Morador Geo',
        email: 'morador.geo@recytech.com',
        senha: SENHA,
      })
      .expect(201);
    await request(server)
      .post('/catadores')
      .send({
        nomeCompleto: 'Catador Geo',
        email: 'catador.geo@recytech.com',
        senha: SENHA,
      })
      .expect(201);
    tokenMorador = (
      await request(server)
        .post('/auth/login/usuario')
        .send({ email: 'morador.geo@recytech.com', senha: SENHA })
        .expect(200)
    ).body.access_token;
    tokenCatador = (
      await request(server)
        .post('/auth/login/catador')
        .send({ email: 'catador.geo@recytech.com', senha: SENHA })
        .expect(200)
    ).body.access_token;
    tokenAdmin = (
      await request(server)
        .post('/auth/login/admin')
        .send({ email: 'super.geo@example.com', senha: 'SenhaE2E#Teste123' })
        .expect(200)
    ).body.access_token;
  }, 60_000);

  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch');
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify(nominatimReverse), { status: 200 }),
      ),
    );
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await app.close();
  });

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  it('exige autenticação em todas as rotas e nunca chama provedor sem sessão', async () => {
    for (const url of [
      '/geocoding/places?q=rua',
      '/geocoding/reverse?lat=-23.5&lng=-46.6',
      '/geocoding/cep/01310200',
      '/geocoding/ip',
    ]) {
      await request(server).get(url).expect(401);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('morador e catador podem usar; admin não (403)', async () => {
    await request(server)
      .get('/geocoding/reverse?lat=-23.96&lng=-46.33')
      .set(auth(tokenMorador))
      .expect(200);
    await request(server)
      .get('/geocoding/reverse?lat=-23.96&lng=-46.33')
      .set(auth(tokenCatador))
      .expect(200);
    await request(server)
      .get('/geocoding/reverse?lat=-23.96&lng=-46.33')
      .set(auth(tokenAdmin))
      .expect(403);
  });

  it('reverse devolve endereço normalizado, Cache-Control: no-store, e chama só o host do provedor', async () => {
    const res = await request(server)
      .get('/geocoding/reverse?lat=-23.96&lng=-46.33')
      .set(auth(tokenMorador))
      .expect(200);
    expect(res.body).toMatchObject({
      cep: '11010-000',
      logradouro: 'Rua Teste',
      cidade: 'Santos',
      estado: 'SP',
      latitude: -23.96,
      longitude: -46.33,
    });
    expect(res.headers['cache-control']).toBe('no-store');
    const url = fetchMock.mock.calls[0][0] as URL;
    expect(url.origin).toBe('https://nominatim.openstreetmap.org');
    // nenhuma credencial/cookie do usuário é repassada ao terceiro
    const headers = (fetchMock.mock.calls[0][1] as RequestInit)
      .headers as Record<string, string>;
    expect(JSON.stringify(headers)).not.toMatch(/Bearer|cookie|authorization/i);
  });

  it('validação rigorosa: parâmetros inválidos → 400 sem tocar no provedor', async () => {
    const ruins = [
      '/geocoding/places?q=a',
      '/geocoding/places?q=' + 'x'.repeat(121),
      '/geocoding/places?q=ab&q=cd',
      '/geocoding/places?q[x]=1',
      '/geocoding/places?q=ab&extra=1',
      '/geocoding/places?q=ab%0d%0aHost:evil',
      '/geocoding/reverse?lat=abc&lng=-46',
      '/geocoding/reverse?lat=48.85&lng=2.35',
      '/geocoding/reverse?lat=-23&lng=Infinity',
      '/geocoding/reverse?lat[]=-23&lng=-46',
      '/geocoding/forward?logradouro=Rua&cidade=Santos&estado=XX',
      '/geocoding/cep/1234',
      '/geocoding/cep/..%2F..%2Fetc',
      '/geocoding/cep-by-street?estado=SP&cidade=Sa&logradouro=Rua',
    ];
    for (const url of ruins) {
      await request(server).get(url).set(auth(tokenMorador)).expect(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('falha/timeout do provedor vira erro genérico sem vazar detalhes', async () => {
    fetchMock.mockRejectedValue(
      Object.assign(new Error('connect ECONNREFUSED 10.1.2.3:443 Rua Teste'), {
        name: 'TimeoutError',
      }),
    );
    const res = await request(server)
      .get('/geocoding/reverse?lat=-23.96&lng=-46.33')
      .set(auth(tokenMorador))
      .expect(502);
    expect(JSON.stringify(res.body)).not.toMatch(
      /ECONNREFUSED|10\.1\.2\.3|nominatim|Rua Teste/i,
    );
  });

  it('forward: não encontrado = 200 com coordinates null; tudo indisponível = 503', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response('[]', { status: 200 })),
    );
    fetchMock.mockImplementationOnce(() =>
      Promise.resolve(new Response('[]', { status: 200 })),
    );
    const ok = await request(server)
      .get('/geocoding/forward?logradouro=Rua%20X&cidade=Santos&estado=sp')
      .set(auth(tokenMorador))
      .expect(200);
    expect(ok.body).toEqual({ coordinates: null });

    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await request(server)
      .get('/geocoding/forward?logradouro=Rua%20X&cidade=Santos&estado=SP')
      .set(auth(tokenMorador))
      .expect(503);
  });

  it('cep: 404 para CEP inexistente e IP privado não é enviado a ninguém', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ erro: true }), { status: 200 }),
      ),
    );
    await request(server)
      .get('/geocoding/cep/00000000')
      .set(auth(tokenMorador))
      .expect(404);

    fetchMock.mockClear();
    const ip = await request(server)
      .get('/geocoding/ip')
      .set(auth(tokenCatador))
      .expect(200);
    expect(ip.body).toEqual({ location: null }); // supertest conecta de 127.0.0.1
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ignora IP forjado em query/header (o IP consultado é sempre o do cliente)', async () => {
    await request(server)
      .get('/geocoding/ip?ip=8.8.8.8')
      .set(auth(tokenMorador))
      .expect(200);
    await request(server)
      .get('/geocoding/ip')
      .set(auth(tokenMorador))
      .set('X-Forwarded-For', '8.8.8.8')
      .expect(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('GET-only: métodos mutáveis não existem', async () => {
    await request(server)
      .post('/geocoding/places')
      .set(auth(tokenMorador))
      .send({ q: 'ab' })
      .expect(404);
  });
});

describe('Geocodificação — rate limit por conta (E2E)', () => {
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
    await request(server)
      .post('/usuarios')
      .send({ nomeCompleto: 'M1', email: 'm1.geo@recytech.com', senha: SENHA })
      .expect(201);
    await request(server)
      .post('/usuarios')
      .send({ nomeCompleto: 'M2', email: 'm2.geo@recytech.com', senha: SENHA })
      .expect(201);
  }, 60_000);
  afterAll(async () => {
    delete process.env.E2E_THROTTLE_STRICT;
    await app.close();
  });

  it('a 61ª consulta da mesma conta recebe 429 com Retry-After; outra conta não é afetada', async () => {
    const t1 = (
      await request(server)
        .post('/auth/login/usuario')
        .send({ email: 'm1.geo@recytech.com', senha: SENHA })
        .expect(200)
    ).body.access_token;
    const t2 = (
      await request(server)
        .post('/auth/login/usuario')
        .send({ email: 'm2.geo@recytech.com', senha: SENHA })
        .expect(200)
    ).body.access_token;
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() =>
        Promise.resolve(new Response('{"address":{}}', { status: 200 })),
      );
    try {
      for (let i = 0; i < 60; i++) {
        await request(server)
          .get('/geocoding/reverse?lat=-23.96&lng=-46.33')
          .set('Authorization', `Bearer ${t1}`)
          .expect(200);
      }
      const bloqueado = await request(server)
        .get('/geocoding/reverse?lat=-23.96&lng=-46.33')
        .set('Authorization', `Bearer ${t1}`)
        .expect(429);
      expect(Number(bloqueado.headers['retry-after'])).toBeGreaterThan(0);
      await request(server)
        .get('/geocoding/reverse?lat=-23.96&lng=-46.33')
        .set('Authorization', `Bearer ${t2}`)
        .expect(200);
      expect(fetchMock).toHaveBeenCalledTimes(61); // a requisição bloqueada não chegou ao provedor
    } finally {
      fetchMock.mockRestore();
    }
  }, 60_000);
});
