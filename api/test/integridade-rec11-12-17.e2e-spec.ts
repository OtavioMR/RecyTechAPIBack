import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { DespachoService } from '../src/realtime/despacho.service';
import { criarSuperAdminE2E, createE2EApp, limparBancoE2E } from './helpers/e2e-app.helper';

const SENHA = 'Password@123';

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const WEBP_BYTES = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP')]);
const dataUrl = (mime: string, bytes: Buffer) => `data:${mime};base64,${bytes.toString('base64')}`;

describe('Integridade — REC-11, REC-12, REC-17 (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let server: ReturnType<INestApplication['getHttpServer']>;
  let adminToken: string;
  let idTipoLixo: number;

  let moradorToken: string;
  let enderecoId: number;
  let seq = 0;

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  async function criarMorador(email: string) {
    await request(server)
      .post('/usuarios')
      .send({ nomeCompleto: 'Morador Teste', email, senha: SENHA })
      .expect(201);
    const login = await request(server)
      .post('/auth/login/usuario')
      .send({ email, senha: SENHA })
      .expect(200);
    const token: string = login.body.access_token;
    const endereco = await request(server)
      .post('/enderecos')
      .set(auth(token))
      .send({
        logradouro: 'Rua Teste',
        numero: '1',
        bairro: 'Centro',
        cidade: 'Campinas',
        estado: 'SP',
        cep: '13000-000',
        latitude: -22.9,
        longitude: -47.06,
      })
      .expect(201);
    return { token, enderecoId: endereco.body.id as number };
  }

  async function criarCatador(n: number) {
    const email = `catador.int.${n}@recytech.com`;
    await request(server)
      .post('/catadores')
      .send({ nomeCompleto: `Catador ${n}`, email, senha: SENHA })
      .expect(201);
    const login = await request(server).post('/auth/login/catador').send({ email, senha: SENHA }).expect(200);
    const token: string = login.body.access_token;
    await request(server).patch('/dados-catador/me').set(auth(token)).send({ telefone: `1199990${1000 + n}` }).expect(200);
    await request(server)
      .post('/veiculos')
      .set(auth(token))
      .send({ placa: `INT${1000 + n}`, modelo: 'Fiorino', porte: 'medio' })
      .expect(201);
    await request(server)
      .patch('/catadores/me/localizacao')
      .set(auth(token))
      .send({ latitude: -22.9, longitude: -47.06 })
      .expect(200);
    return { token, id: login.body.catador.id as number };
  }

  async function criarPedido(token = moradorToken, endereco = enderecoId): Promise<number> {
    const res = await request(server)
      .post('/pedidos')
      .set(auth(token))
      .send({ idEndereco: endereco, itens: [{ idTipoLixo, quantidade: 'muito' }] })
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
    await criarSuperAdminE2E(dataSource, 'super.int@example.com', 'SenhaE2E#Teste123');
    const loginAdmin = await request(server)
      .post('/auth/login/admin')
      .send({ email: 'super.int@example.com', senha: 'SenhaE2E#Teste123' })
      .expect(200);
    adminToken = loginAdmin.body.access_token;

    const tipos = await request(server).get('/tipos-lixo').expect(200);
    idTipoLixo = tipos.body[0].id;

    const morador = await criarMorador('morador.int@recytech.com');
    moradorToken = morador.token;
    enderecoId = morador.enderecoId;
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  describe('REC-11 — concorrência e máquina de estados', () => {
    it('dois aceites simultâneos do mesmo catador em pedidos diferentes: exatamente 1 vence', async () => {
      const catador = await criarCatador(++seq);
      const p1 = await criarPedido();
      const p2 = await criarPedido();

      const respostas = await Promise.all(
        [p1, p2].map((id) => request(server).post(`/pedidos/${id}/aceitar`).set(auth(catador.token))),
      );
      const status = respostas.map((r) => r.status).sort();
      expect(status).toEqual([200, 409]);

      const [{ total }] = await dataSource.query(
        `SELECT COUNT(*)::int AS total FROM pedidos WHERE id_catador = $1 AND status IN ('aceito','a_caminho','em_coleta')`,
        [catador.id],
      );
      expect(total).toBe(1);
    });

    it('índice único parcial impede 2 coletas ativas do mesmo catador direto no banco', async () => {
      const [{ indexdef }] = await dataSource.query(
        `SELECT indexdef FROM pg_indexes WHERE indexname = 'UQ_pedidos_catador_coleta_ativa'`,
      );
      expect(indexdef).toContain('UNIQUE');
    });

    it('cancelamento do morador x atualização de status do catador: um vence, o outro falha sem 5xx e o estado fica consistente', async () => {
      for (let i = 0; i < 4; i++) {
        const catador = await criarCatador(++seq);
        const pedidoId = await criarPedido();
        await request(server).post(`/pedidos/${pedidoId}/aceitar`).set(auth(catador.token)).expect(200);

        const [cancelar, atualizar] = await Promise.all([
          request(server).post(`/pedidos/${pedidoId}/cancelar`).set(auth(moradorToken)).send({}),
          request(server)
            .patch(`/pedidos/${pedidoId}/status`)
            .set(auth(catador.token))
            .send({ status: 'a_caminho' }),
        ]);

        const [linha] = await dataSource.query(`SELECT status, id_catador FROM pedidos WHERE id = $1`, [pedidoId]);
        // Perdedor: 409 (corrida detectada) ou 400 (já enxergou o estado final e a transição é inválida).
        // Nunca 5xx.
        if (cancelar.status === 200) {
          expect([400, 409]).toContain(atualizar.status);
          expect(linha.status).toBe('cancelado');
        } else {
          expect([400, 409]).toContain(cancelar.status);
          expect(atualizar.status).toBe(200);
          expect(linha.status).toBe('a_caminho');
        }
        // `save()` com relação eager obsoleta não pode apagar/trocar o catador.
        expect(linha.id_catador).toBe(catador.id);
      }
    });

    it('admin: transições inválidas são rejeitadas e eventos de despacho são emitidos', async () => {
      const catador = await criarCatador(++seq);
      const pedidoId = await criarPedido();
      const despacho = app.get(DespachoService);
      const spy = jest.spyOn(despacho, 'notificarAlteracaoAdministrativa');

      // pendente -> aceito/a_caminho/concluido exigem catador
      for (const status of ['aceito', 'a_caminho', 'em_coleta', 'concluido']) {
        await request(server)
          .patch(`/admin/api/pedidos/${pedidoId}/status`)
          .set(auth(adminToken))
          .send({ status })
          .expect(400);
      }
      expect(spy).not.toHaveBeenCalled();

      await request(server).post(`/pedidos/${pedidoId}/aceitar`).set(auth(catador.token)).expect(200);

      const ok = await request(server)
        .patch(`/admin/api/pedidos/${pedidoId}/status`)
        .set(auth(adminToken))
        .send({ status: 'concluido' })
        .expect(200);
      expect(ok.body.status).toBe('concluido');
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][0].status).toBe('concluido');

      // estado terminal não reabre
      await request(server)
        .patch(`/admin/api/pedidos/${pedidoId}/status`)
        .set(auth(adminToken))
        .send({ status: 'pendente' })
        .expect(400);
      spy.mockRestore();
    });
  });

  describe('REC-17 — entradas inválidas viram 4xx', () => {
    it('e-mail duplicado (inclusive em cliques simultâneos) retorna 409, nunca 500', async () => {
      const corpo = { nomeCompleto: 'Dup', email: 'dup.int@recytech.com', senha: SENHA };
      const respostas = await Promise.all([
        request(server).post('/usuarios').send(corpo),
        request(server).post('/usuarios').send(corpo),
        request(server).post('/usuarios').send(corpo),
      ]);
      const status = respostas.map((r) => r.status).sort();
      expect(status).toEqual([201, 409, 409]);
      for (const r of respostas.filter((x) => x.status === 409)) {
        expect(JSON.stringify(r.body)).not.toMatch(/duplicate key|INSERT|constraint/i);
      }
    });

    it('GET /admin/api/pedidos?status=invalido retorna 400; status válido retorna 200', async () => {
      await request(server)
        .get('/admin/api/pedidos?status=invalido')
        .set(auth(adminToken))
        .expect(400);
      await request(server).get('/admin/api/pedidos?status=pendente').set(auth(adminToken)).expect(200);
    });

    it('null em campos opcionais NOT NULL retorna 400', async () => {
      const catador = await criarCatador(++seq);
      const veiculo = await request(server).get('/veiculos').set(auth(catador.token)).expect(200);
      await request(server)
        .patch(`/veiculos/${veiculo.body[0].id}`)
        .set(auth(catador.token))
        .send({ placa: null })
        .expect(400);

      await request(server).patch(`/enderecos/${enderecoId}`).set(auth(moradorToken)).send({ estado: null }).expect(400);
      await request(server).patch(`/enderecos/${enderecoId}`).set(auth(moradorToken)).send({ logradouro: null }).expect(400);
      await request(server).patch('/dados-usuario/me').set(auth(moradorToken)).send({ emailUsuario: null }).expect(400);
      await request(server).patch('/usuarios/me').set(auth(moradorToken)).send({ nomeCompleto: null }).expect(400);
    });
  });

  describe('REC-12 — avatar', () => {
    it('rejeita SVG, URL externa, tipo falso e magic bytes divergentes; aceita PNG/JPEG/WEBP e null', async () => {
      const invalidos = [
        'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64'),
        'https://atacante.example/pixel.gif',
        'http://atacante.example/a.png',
        'javascript:alert(1)',
        dataUrl('image/jpeg', PNG_BYTES), // declara jpeg, conteúdo png
        dataUrl('image/png', JPEG_BYTES),
        dataUrl('image/webp', PNG_BYTES),
        dataUrl('image/gif', Buffer.from('GIF89a....')),
        'data:image/png;base64,###',
        dataUrl('image/png', Buffer.from('texto qualquer sem assinatura')),
        123,
      ];
      const catador = await criarCatador(++seq);
      for (const avatarUrl of invalidos) {
        await request(server).patch('/usuarios/me').set(auth(moradorToken)).send({ avatarUrl }).expect(400);
        await request(server).patch('/catadores/me').set(auth(catador.token)).send({ avatarUrl }).expect(400);
      }

      for (const url of [dataUrl('image/png', PNG_BYTES), dataUrl('image/jpeg', JPEG_BYTES), dataUrl('image/webp', WEBP_BYTES)]) {
        const res = await request(server).patch('/usuarios/me').set(auth(moradorToken)).send({ avatarUrl: url }).expect(200);
        expect(res.body.avatarUrl).toBe(url);
      }
      await request(server).patch('/catadores/me').set(auth(catador.token)).send({ avatarUrl: dataUrl('image/png', PNG_BYTES) }).expect(200);

      await request(server).patch('/usuarios/me').set(auth(moradorToken)).send({ avatarUrl: null }).expect(200);
      await request(server).patch('/usuarios/me').set(auth(moradorToken)).send({ avatarUrl: dataUrl('image/png', PNG_BYTES) }).expect(200);
    });

    it('avatar não aparece em listagens/detalhes de pedido nem em eventos, mas segue em /me', async () => {
      const avatar = dataUrl('image/png', PNG_BYTES);
      const catador = await criarCatador(++seq);
      await request(server).patch('/catadores/me').set(auth(catador.token)).send({ avatarUrl: avatar }).expect(200);
      await request(server).patch('/usuarios/me').set(auth(moradorToken)).send({ avatarUrl: avatar }).expect(200);

      const pedidoId = await criarPedido();
      const disponiveis = await request(server).get('/pedidos/disponiveis').set(auth(catador.token)).expect(200);
      expect(disponiveis.body.length).toBeGreaterThan(0);
      await request(server).post(`/pedidos/${pedidoId}/aceitar`).set(auth(catador.token)).expect(200);

      const respostas = [
        await request(server).get('/pedidos/meus').set(auth(moradorToken)).expect(200),
        await request(server).get('/pedidos/meus').set(auth(catador.token)).expect(200),
        await request(server).get(`/pedidos/${pedidoId}`).set(auth(moradorToken)).expect(200),
        await request(server).get(`/pedidos/${pedidoId}`).set(auth(catador.token)).expect(200),
        await request(server).get('/pedidos/disponiveis').set(auth(catador.token)).expect(200),
        await request(server).get('/admin/api/pedidos').set(auth(adminToken)).expect(200),
        await request(server).get(`/admin/api/pedidos/${pedidoId}`).set(auth(adminToken)).expect(200),
      ];
      for (const r of respostas) {
        const txt = JSON.stringify(r.body);
        expect(txt).not.toContain('avatarUrl');
        expect(txt).not.toContain('data:image');
        expect(txt).not.toContain('tokenVersion');
      }

      const meMorador = await request(server).get('/usuarios/me').set(auth(moradorToken)).expect(200);
      expect(meMorador.body.avatarUrl).toBe(avatar);
      const meCatador = await request(server).get('/catadores/me').set(auth(catador.token)).expect(200);
      expect(meCatador.body.avatarUrl).toBe(avatar);
    });
  });
});
