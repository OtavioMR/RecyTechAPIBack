import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createE2EApp, limparBancoE2E } from './helpers/e2e-app.helper';

describe('Segurança P0 — REC-01, REC-03, REC-04 e REC-05 (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let server: ReturnType<INestApplication['getHttpServer']>;

  let tokenMorador: string;
  let tokenOutroMorador: string;
  let idTipoLixo: number;
  let enderecoId: number;

  let contadorPlaca = 0;
  const SENHA = 'Password@123';
  const PERTO = { latitude: -22.9, longitude: -47.06 };
  const LONGE = { latitude: -23.55, longitude: -46.63 }; // São Paulo, > 80 km de Campinas

  async function criarCatador(
    sufixo: string,
    opcoes: { telefone?: boolean; veiculo?: boolean; local?: { latitude: number; longitude: number } },
  ): Promise<{ token: string; id: number }> {
    const email = `catador.${sufixo}@example.com`;
    await request(server)
      .post('/catadores')
      .send({ nomeCompleto: `Catador ${sufixo}`, email, senha: SENHA })
      .expect(201);
    const login = await request(server)
      .post('/auth/login/catador')
      .send({ email, senha: SENHA })
      .expect(200);
    const token: string = login.body.access_token;

    if (opcoes.telefone) {
      await request(server)
        .patch('/dados-catador/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ telefone: '19999998888' })
        .expect(200);
    }
    if (opcoes.veiculo) {
      await request(server)
        .post('/veiculos')
        .set('Authorization', `Bearer ${token}`)
        .send({ placa: `P0X${String(++contadorPlaca).padStart(4, '0')}`, modelo: 'Fiorino', porte: 'medio' })
        .expect(201);
    }
    if (opcoes.local) {
      await request(server)
        .patch('/catadores/me/localizacao')
        .set('Authorization', `Bearer ${token}`)
        .send(opcoes.local)
        .expect(200);
    }
    return { token, id: login.body.catador.id };
  }

  async function criarPedido(): Promise<number> {
    const res = await request(server)
      .post('/pedidos')
      .set('Authorization', `Bearer ${tokenMorador}`)
      .send({
        idEndereco: enderecoId,
        observacao: 'Portão azul, tocar interfone 12',
        itens: [{ idTipoLixo, quantidade: 'muito' }],
      })
      .expect(201);
    return res.body.id;
  }

  beforeAll(async () => {
    const setup = await createE2EApp();
    app = setup.app;
    dataSource = setup.dataSource;
    server = app.getHttpServer();
    await limparBancoE2E(dataSource);
    await dataSource.query('TRUNCATE TABLE administradores RESTART IDENTITY CASCADE;');

    idTipoLixo = (await request(server).get('/tipos-lixo').expect(200)).body[0].id;

    await request(server)
      .post('/usuarios')
      .send({ nomeCompleto: 'Ana Souza Moradora', email: 'ana.p0@example.com', senha: SENHA })
      .expect(201);
    tokenMorador = (
      await request(server)
        .post('/auth/login/usuario')
        .send({ email: 'ana.p0@example.com', senha: SENHA })
        .expect(200)
    ).body.access_token;

    await request(server)
      .post('/usuarios')
      .send({ nomeCompleto: 'Bruno Curioso', email: 'bruno.p0@example.com', senha: SENHA })
      .expect(201);
    tokenOutroMorador = (
      await request(server)
        .post('/auth/login/usuario')
        .send({ email: 'bruno.p0@example.com', senha: SENHA })
        .expect(200)
    ).body.access_token;

    const end = await request(server)
      .post('/enderecos')
      .set('Authorization', `Bearer ${tokenMorador}`)
      .send({
        logradouro: 'Rua Secreta',
        numero: '777',
        complemento: 'Apto 31',
        bairro: 'Centro',
        cidade: 'Campinas',
        estado: 'SP',
        cep: '13010-000',
        latitude: -22.9012345,
        longitude: -47.0612345,
      })
      .expect(201);
    enderecoId = end.body.id;
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  describe('REC-01 — sem credencial hardcoded nem auto-seed', () => {
    it('não cria Super Admin no boot e a credencial antiga não autentica', async () => {
      const [{ total }] = await dataSource.query('SELECT COUNT(*)::int AS total FROM administradores');
      expect(total).toBe(0);

      await request(server)
        .post('/auth/login/admin')
        .send({ email: 'otavvioo11@gmail.com', senha: 'senha123' })
        .expect(401);
    });
  });

  describe('REC-03 — POST /tipos-lixo removido', () => {
    it('morador, catador e anônimo não criam categoria; GET segue público', async () => {
      const catador = await criarCatador('tipos', {});
      for (const token of [tokenMorador, catador.token]) {
        const res = await request(server)
          .post('/tipos-lixo')
          .set('Authorization', `Bearer ${token}`)
          .send({ nome: 'Categoria Intrusa' });
        expect([403, 404]).toContain(res.status);
      }
      expect([401, 403, 404]).toContain(
        (await request(server).post('/tipos-lixo').send({ nome: 'Categoria Intrusa' })).status,
      );
      const lista = await request(server).get('/tipos-lixo').expect(200);
      expect(lista.body.some((t: { nome: string }) => t.nome === 'Categoria Intrusa')).toBe(false);
    });
  });

  describe('REC-04 — pedido pendente mascarado e escopo do catador', () => {
    it('payload pendente não expõe endereço, observação nem nome completo, e arredonda coordenadas', async () => {
      const pedidoId = await criarPedido();
      const pronto = await criarCatador('pronto', { telefone: true, veiculo: true, local: PERTO });

      const lista = await request(server)
        .get('/pedidos/disponiveis')
        .set('Authorization', `Bearer ${pronto.token}`)
        .expect(200);
      const item = lista.body.find((p: { id: number }) => p.id === pedidoId);
      expect(item).toBeDefined();

      const detalhe = await request(server)
        .get(`/pedidos/${pedidoId}`)
        .set('Authorization', `Bearer ${pronto.token}`)
        .expect(200);

      for (const p of [item, detalhe.body]) {
        expect(p.endereco.logradouro).toBeNull();
        expect(p.endereco.numero).toBeNull();
        expect(p.endereco.complemento).toBeNull();
        expect(p.endereco.cep).toBeNull();
        expect(p.observacao).toBeNull();
        expect(p.endereco.bairro).toBe('Centro');
        expect(p.endereco.cidade).toBe('Campinas');
        expect(p.endereco.latitude).toBe(-22.9);
        expect(p.endereco.longitude).toBe(-47.06);
        expect(p.usuario).toEqual({ id: expect.any(Number), nomeCompleto: 'Ana' });
        const json = JSON.stringify(p);
        for (const proibido of ['Rua Secreta', '777', '13010', 'Apto 31', 'interfone', 'Souza', '-22.9012', '-47.0612']) {
          expect(json).not.toContain(proibido);
        }
        expect(p.itens).toHaveLength(1);
      }

      await request(server)
        .post(`/pedidos/${pedidoId}/cancelar`)
        .set('Authorization', `Bearer ${tokenMorador}`)
        .send({})
        .expect(200);
    });

    it('catador sem GPS, sem telefone ou sem veículo recebe lista vazia e não aceita', async () => {
      const pedidoId = await criarPedido();
      const semGps = await criarCatador('semgps', { telefone: true, veiculo: true });
      const semTel = await criarCatador('semtel', { veiculo: true, local: PERTO });
      const semVeic = await criarCatador('semveic', { telefone: true, local: PERTO });

      for (const c of [semGps, semTel, semVeic]) {
        const lista = await request(server)
          .get('/pedidos/disponiveis')
          .set('Authorization', `Bearer ${c.token}`)
          .expect(200);
        expect(lista.body).toEqual([]);
        await request(server)
          .get(`/pedidos/${pedidoId}`)
          .set('Authorization', `Bearer ${c.token}`)
          .expect(404);
      }
      await request(server)
        .post(`/pedidos/${pedidoId}/aceitar`)
        .set('Authorization', `Bearer ${semGps.token}`)
        .expect(400);

      await request(server)
        .post(`/pedidos/${pedidoId}/cancelar`)
        .set('Authorization', `Bearer ${tokenMorador}`)
        .send({})
        .expect(200);
    });

    it('fora do raio: lista vazia, GET 404 e aceite rejeitado', async () => {
      const pedidoId = await criarPedido();
      const longe = await criarCatador('longe', { telefone: true, veiculo: true, local: LONGE });

      const lista = await request(server)
        .get('/pedidos/disponiveis')
        .set('Authorization', `Bearer ${longe.token}`)
        .expect(200);
      expect(lista.body.find((p: { id: number }) => p.id === pedidoId)).toBeUndefined();

      await request(server)
        .get(`/pedidos/${pedidoId}`)
        .set('Authorization', `Bearer ${longe.token}`)
        .expect(404);

      await request(server)
        .post(`/pedidos/${pedidoId}/aceitar`)
        .set('Authorization', `Bearer ${longe.token}`)
        .expect(403);

      const [{ status }] = await dataSource.query('SELECT status FROM pedidos WHERE id = $1', [pedidoId]);
      expect(status).toBe('pendente');

      await request(server)
        .post(`/pedidos/${pedidoId}/cancelar`)
        .set('Authorization', `Bearer ${tokenMorador}`)
        .send({})
        .expect(200);
    });

    it('após o aceite só o catador dono e o morador dono veem o pedido completo; demais recebem 404/403', async () => {
      const pedidoId = await criarPedido();
      const dono = await criarCatador('dono', { telefone: true, veiculo: true, local: PERTO });
      const outro = await criarCatador('outro', { telefone: true, veiculo: true, local: PERTO });

      await request(server)
        .post(`/pedidos/${pedidoId}/aceitar`)
        .set('Authorization', `Bearer ${dono.token}`)
        .expect(200);

      const completo = await request(server)
        .get(`/pedidos/${pedidoId}`)
        .set('Authorization', `Bearer ${dono.token}`)
        .expect(200);
      expect(completo.body.endereco.logradouro).toBe('Rua Secreta');
      expect(completo.body.endereco.cep).toBe('13010-000');

      const doMorador = await request(server)
        .get(`/pedidos/${pedidoId}`)
        .set('Authorization', `Bearer ${tokenMorador}`)
        .expect(200);
      expect(doMorador.body.endereco.logradouro).toBe('Rua Secreta');

      await request(server)
        .get(`/pedidos/${pedidoId}`)
        .set('Authorization', `Bearer ${outro.token}`)
        .expect(404);
      await request(server)
        .get(`/pedidos/${pedidoId}`)
        .set('Authorization', `Bearer ${tokenOutroMorador}`)
        .expect(404); // REC-15: pedido de outro morador é indistinguível de inexistente

      // REC-05: morador acompanha o pedido sem a localização viva do catador, inclusive após CONCLUIDO
      for (const status of ['a_caminho', 'em_coleta', 'concluido']) {
        await request(server)
          .patch(`/pedidos/${pedidoId}/status`)
          .set('Authorization', `Bearer ${dono.token}`)
          .send({ status })
          .expect(200);
      }

      const meus = await request(server)
        .get('/pedidos/meus')
        .set('Authorization', `Bearer ${tokenMorador}`)
        .expect(200);
      const concluido = meus.body.find((p: { id: number }) => p.id === pedidoId);
      expect(concluido.status).toBe('concluido');
      expect(concluido.catador.id).toBe(dono.id);
      for (const campo of ['latitude', 'longitude', 'localizacaoFonte', 'localizacaoAtualizadaEm']) {
        expect(concluido.catador).not.toHaveProperty(campo);
      }

      const detalheMorador = await request(server)
        .get(`/pedidos/${pedidoId}`)
        .set('Authorization', `Bearer ${tokenMorador}`)
        .expect(200);
      expect(detalheMorador.body.catador).not.toHaveProperty('latitude');
      expect(detalheMorador.body.catador).not.toHaveProperty('longitude');

      // O próprio catador continua recebendo sua localização em /catadores/me
      const me = await request(server)
        .get('/catadores/me')
        .set('Authorization', `Bearer ${dono.token}`)
        .expect(200);
      expect(me.body.latitude).toBe(PERTO.latitude);
      expect(me.body.longitude).toBe(PERTO.longitude);
    });
  });
});
