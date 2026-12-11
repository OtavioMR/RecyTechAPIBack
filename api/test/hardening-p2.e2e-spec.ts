import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ColetasGateway } from '../src/realtime/coletas.gateway';
import { DespachoService } from '../src/realtime/despacho.service';
import { criarSuperAdminE2E, createE2EApp, limparBancoE2E } from './helpers/e2e-app.helper';

const SENHA = 'Password@123';
const SENHA_ADMIN = 'SenhaE2E#Teste123';

/**
 * Hardening P2 — REC-15/16/18/19/20/22/23 (E2E).
 * Os limites de throttling ficam em `throttling-p2.e2e-spec.ts` (isolado).
 */
describe('Hardening P2 — REC-15/16/18/19/20/22/23 (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let server: ReturnType<INestApplication['getHttpServer']>;
  let adminToken: string;
  let idTipoLixo: number;

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  async function criarMorador(email: string) {
    await request(server).post('/usuarios').send({ nomeCompleto: 'Morador P2', email, senha: SENHA }).expect(201);
    const login = await request(server).post('/auth/login/usuario').send({ email, senha: SENHA }).expect(200);
    const token: string = login.body.access_token;
    const endereco = await request(server)
      .post('/enderecos')
      .set(auth(token))
      .send({
        logradouro: 'Rua Original',
        numero: '100',
        bairro: 'Centro',
        cidade: 'Campinas',
        estado: 'SP',
        cep: '13000-000',
      })
      .expect(201);
    return { token, id: login.body.usuario.id as number, enderecoId: endereco.body.id as number };
  }

  async function criarCatador(email: string) {
    await request(server).post('/catadores').send({ nomeCompleto: 'Catador P2', email, senha: SENHA }).expect(201);
    const login = await request(server).post('/auth/login/catador').send({ email, senha: SENHA }).expect(200);
    return { token: login.body.access_token as string, id: login.body.catador.id as number };
  }

  const pedidoBody = (idEndereco: number, itens = 1) => ({
    idEndereco,
    itens: Array.from({ length: itens }, () => ({ idTipoLixo, quantidade: 'pouco' })),
  });

  beforeAll(async () => {
    const setup = await createE2EApp();
    app = setup.app;
    dataSource = setup.dataSource;
    server = app.getHttpServer();
    await limparBancoE2E(dataSource);
    await dataSource.query('TRUNCATE TABLE administradores RESTART IDENTITY CASCADE;');
    await criarSuperAdminE2E(dataSource, 'super.p2@example.com', SENHA_ADMIN);
    const loginAdmin = await request(server)
      .post('/auth/login/admin')
      .send({ email: 'super.p2@example.com', senha: SENHA_ADMIN })
      .expect(200);
    adminToken = loginAdmin.body.access_token;
    idTipoLixo = (await request(server).get('/tipos-lixo').expect(200)).body[0].id;
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  describe('REC-16 — e-mail case-insensitive', () => {
    it('cadastra normalizado, loga com e-mail em maiúsculas e rejeita duplicado por caixa (409)', async () => {
      const cadastro = await request(server)
        .post('/usuarios')
        .send({ nomeCompleto: 'Maria Caixa', email: '  Maria.Caixa@Recytech.COM ', senha: SENHA })
        .expect(201);
      expect(cadastro.body.email).toBe('maria.caixa@recytech.com');

      await request(server)
        .post('/auth/login/usuario')
        .send({ email: 'MARIA.CAIXA@RECYTECH.COM', senha: SENHA })
        .expect(200);

      await request(server)
        .post('/usuarios')
        .send({ nomeCompleto: 'Outra Maria', email: 'maria.CAIXA@recytech.com', senha: SENHA })
        .expect(409);
    });

    it('catador: mesmo comportamento (login em maiúsculas e duplicado por caixa -> 409)', async () => {
      await request(server)
        .post('/catadores')
        .send({ nomeCompleto: 'Carlos Caixa', email: 'Carlos.Caixa@Recytech.com', senha: SENHA })
        .expect(201);
      await request(server)
        .post('/auth/login/catador')
        .send({ email: 'CARLOS.CAIXA@RECYTECH.COM', senha: SENHA })
        .expect(200);
      await request(server)
        .post('/catadores')
        .send({ nomeCompleto: 'Outro Carlos', email: 'carlos.caixa@RECYTECH.com', senha: SENHA })
        .expect(409);
    });

    it('troca de e-mail para variação de caixa de outra conta -> 409', async () => {
      const a = await criarMorador('troca.a.p2@recytech.com');
      await criarMorador('troca.b.p2@recytech.com');
      await request(server)
        .patch('/usuarios/me')
        .set(auth(a.token))
        .send({ email: 'TROCA.B.P2@recytech.com', senhaAtual: SENHA })
        .expect(409);
    });

    it('admin: cadastro e login com e-mail em maiúsculas; duplicado por caixa -> 409', async () => {
      const novo = await request(server)
        .post('/admin/api/administradores')
        .set(auth(adminToken))
        .send({
          nomeCompleto: 'Admin Caixa',
          email: 'Admin.Caixa@Example.com',
          senha: 'SenhaAdmin#12345',
          nivel: 'operador',
        })
        .expect(201);
      expect(novo.body.email).toBe('admin.caixa@example.com');
      await request(server)
        .post('/auth/login/admin')
        .send({ email: 'ADMIN.CAIXA@EXAMPLE.COM', senha: 'SenhaAdmin#12345' })
        .expect(200);
      await request(server)
        .post('/admin/api/administradores')
        .set(auth(adminToken))
        .send({
          nomeCompleto: 'Admin Dup',
          email: 'ADMIN.caixa@example.com',
          senha: 'SenhaAdmin#12345',
          nivel: 'operador',
        })
        .expect(409);
    });

    it('índice único funcional (criado pela migration) bloqueia duplicado por caixa direto no banco', async () => {
      await dataSource.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_dados_usuario_email_lower_active" ON "dados_usuario" (LOWER("emailUsuario")) WHERE "deleted_at" IS NULL`,
      );
      try {
        await criarMorador('idx.db.p2@recytech.com');
        const outro = await dataSource.query(`INSERT INTO usuarios("nomeCompleto", senha) VALUES ('x','h') RETURNING id`);
        await expect(
          dataSource.query(
            `INSERT INTO dados_usuario("emailUsuario", id_usuario) VALUES ('IDX.DB.P2@recytech.com', $1)`,
            [outro[0].id],
          ),
        ).rejects.toThrow(/UQ_dados_usuario_email_lower_active/);
      } finally {
        await dataSource.query(`DROP INDEX IF EXISTS "UQ_dados_usuario_email_lower_active"`);
      }
    });
  });

  describe('REC-15 — enumeração de contas', () => {
    it('conta inexistente e senha errada retornam o mesmo 401 genérico', async () => {
      await criarMorador('enum.p2@recytech.com');
      const inexistente = await request(server)
        .post('/auth/login/usuario')
        .send({ email: 'nao.existe.p2@recytech.com', senha: SENHA })
        .expect(401);
      const senhaErrada = await request(server)
        .post('/auth/login/usuario')
        .send({ email: 'enum.p2@recytech.com', senha: 'SenhaErrada#1' })
        .expect(401);
      expect(inexistente.body.message).toBe(senhaErrada.body.message);
    });

    it('recurso de outro morador/catador responde 404 (não 403); RBAC de admin continua 403', async () => {
      const dono = await criarMorador('dono.404.p2@recytech.com');
      const outro = await criarMorador('outro.404.p2@recytech.com');
      const pedido = await request(server)
        .post('/pedidos')
        .set(auth(dono.token))
        .send(pedidoBody(dono.enderecoId))
        .expect(201);

      await request(server).get(`/pedidos/${pedido.body.id}`).set(auth(outro.token)).expect(404);
      await request(server).post(`/pedidos/${pedido.body.id}/cancelar`).set(auth(outro.token)).send({}).expect(404);
      await request(server).get(`/enderecos/${dono.enderecoId}`).set(auth(outro.token)).expect(404);
      await request(server).post('/pedidos').set(auth(outro.token)).send(pedidoBody(dono.enderecoId)).expect(404);

      const catador = await criarCatador('cat.404.p2@recytech.com');
      await request(server)
        .patch(`/pedidos/${pedido.body.id}/status`)
        .set(auth(catador.token))
        .send({ status: 'a_caminho' })
        .expect(404);

      // RBAC de admin segue 403: morador não acessa rota administrativa
      await request(server).get('/admin/api/usuarios').set(auth(dono.token)).expect(403);
    });
  });

  describe('REC-18 — paginação, itens e busca', () => {
    it('mais de 10 itens no pedido -> 400', async () => {
      const m = await criarMorador('itens.p2@recytech.com');
      await request(server).post('/pedidos').set(auth(m.token)).send(pedidoBody(m.enderecoId, 11)).expect(400);
    });

    it('busca com curingas LIKE (% e _) é literal e não casa tudo; busca > 80 chars -> 400', async () => {
      const total = (await request(server).get('/admin/api/usuarios').set(auth(adminToken)).expect(200)).body.length;
      expect(total).toBeGreaterThan(2);

      for (const busca of ['%', '_', '\\', '%%', 'a%b']) {
        const res = await request(server)
          .get('/admin/api/usuarios')
          .query({ busca })
          .set(auth(adminToken))
          .expect(200);
        expect(res.body).toHaveLength(0);
        const cat = await request(server)
          .get('/admin/api/catadores')
          .query({ busca })
          .set(auth(adminToken))
          .expect(200);
        expect(cat.body).toHaveLength(0);
      }

      const normal = await request(server)
        .get('/admin/api/usuarios')
        .query({ busca: 'maria.caixa' })
        .set(auth(adminToken))
        .expect(200);
      expect(normal.body).toHaveLength(1);

      await request(server)
        .get('/admin/api/usuarios')
        .query({ busca: 'x'.repeat(81) })
        .set(auth(adminToken))
        .expect(400);
    });

    it('listagens admin continuam arrays; limit/page aplicados e total em X-Total-Count', async () => {
      const todos = await request(server).get('/admin/api/usuarios').set(auth(adminToken)).expect(200);
      expect(Array.isArray(todos.body)).toBe(true);
      expect(Number(todos.headers['x-total-count'])).toBe(todos.body.length);

      const pagina = await request(server)
        .get('/admin/api/usuarios')
        .query({ limit: 2, page: 2 })
        .set(auth(adminToken))
        .expect(200);
      expect(pagina.body).toHaveLength(2);
      expect(Number(pagina.headers['x-total-count'])).toBe(todos.body.length);
      expect(pagina.body[0].id).toBe(todos.body[2].id);

      for (const rota of ['catadores', 'enderecos', 'veiculos', 'pedidos', 'tipos-lixo', 'administradores']) {
        const res = await request(server)
          .get(`/admin/api/${rota}`)
          .query({ limit: 1 })
          .set(auth(adminToken))
          .expect(200);
        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBeLessThanOrEqual(1);
        expect(res.headers['x-total-count']).toBeDefined();
      }
    });

    it('limit > 100, limit < 1 e page < 1 -> 400', async () => {
      for (const q of [{ limit: 101 }, { limit: 0 }, { page: 0 }, { page: 'abc' }]) {
        await request(server).get('/admin/api/usuarios').query(q).set(auth(adminToken)).expect(400);
      }
    });

    it('pedidos/meus e pedidos/disponiveis: array + X-Total-Count + paginação', async () => {
      const m = await criarMorador('pag.p2@recytech.com');
      for (let i = 0; i < 3; i++) {
        await request(server).post('/pedidos').set(auth(m.token)).send(pedidoBody(m.enderecoId)).expect(201);
      }
      const meus = await request(server).get('/pedidos/meus').set(auth(m.token)).expect(200);
      expect(meus.body).toHaveLength(3);
      expect(meus.headers['x-total-count']).toBe('3');

      const pagina = await request(server).get('/pedidos/meus').query({ limit: 2 }).set(auth(m.token)).expect(200);
      expect(pagina.body).toHaveLength(2);
      expect(pagina.headers['x-total-count']).toBe('3');

      await request(server).get('/pedidos/meus').query({ limit: 500 }).set(auth(m.token)).expect(400);

      const catador = await criarCatador('pag.cat.p2@recytech.com');
      const disp = await request(server).get('/pedidos/disponiveis').set(auth(catador.token)).expect(200);
      expect(Array.isArray(disp.body)).toBe(true);
      expect(disp.headers['x-total-count']).toBeDefined();
    });
  });

  describe('REC-19 — limites de uso', () => {
    it('4º pedido pendente simultâneo do morador -> 409 (e a concorrência respeita o limite)', async () => {
      const m = await criarMorador('limite.p2@recytech.com');
      const ids: number[] = [];
      for (let i = 0; i < 3; i++) {
        const r = await request(server).post('/pedidos').set(auth(m.token)).send(pedidoBody(m.enderecoId)).expect(201);
        ids.push(r.body.id);
      }
      await request(server).post('/pedidos').set(auth(m.token)).send(pedidoBody(m.enderecoId)).expect(409);

      // Libera 1 vaga e dispara 2 criações simultâneas: exatamente 1 vence.
      await request(server).post(`/pedidos/${ids[0]}/cancelar`).set(auth(m.token)).send({}).expect(200);
      const [a, b] = await Promise.all([
        request(server).post('/pedidos').set(auth(m.token)).send(pedidoBody(m.enderecoId)),
        request(server).post('/pedidos').set(auth(m.token)).send(pedidoBody(m.enderecoId)),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
    });

    it('rota duplicada /auth/catador/login foi removida; /auth/login/catador segue válida', async () => {
      await request(server).post('/auth/catador/login').send({ email: 'x@x.com', senha: SENHA }).expect(404);
      await request(server).post('/auth/login/catador').send({ email: 'x@x.com', senha: SENHA }).expect(401);
    });
  });

  describe('REC-20 — estado em memória do despacho', () => {
    it('PATCH /catadores/me/localizacao sincroniza a posição em memória do gateway', async () => {
      const catador = await criarCatador('loc.p2@recytech.com');
      const spy = jest.spyOn(app.get(ColetasGateway), 'syncCatadorLocationInMemory');
      await request(server)
        .patch('/catadores/me/localizacao')
        .set(auth(catador.token))
        .send({ latitude: -22.9, longitude: -47.06, fonte: 'ip' })
        .expect(200);
      expect(spy).toHaveBeenCalledWith(catador.id, -22.9, -47.06, 'ip');
      spy.mockRestore();
    });

    it('limpa o estado de notificados ao cancelar (morador/admin) e poda entradas órfãs', async () => {
      const despacho = app.get(DespachoService);
      const mapa = (despacho as unknown as { notifiedCatadoresByPedido: Map<number, Set<number>> })
        .notifiedCatadoresByPedido;
      const m = await criarMorador('mem.p2@recytech.com');

      const p1 = await request(server).post('/pedidos').set(auth(m.token)).send(pedidoBody(m.enderecoId)).expect(201);
      mapa.set(p1.body.id, new Set([1]));
      await request(server).post(`/pedidos/${p1.body.id}/cancelar`).set(auth(m.token)).send({}).expect(200);
      expect(mapa.has(p1.body.id)).toBe(false);

      // Mudança feita pelo admin (pendente -> cancelado)
      const p2 = await request(server).post('/pedidos').set(auth(m.token)).send(pedidoBody(m.enderecoId)).expect(201);
      mapa.set(p2.body.id, new Set([1]));
      await request(server)
        .patch(`/admin/api/pedidos/${p2.body.id}/status`)
        .set(auth(adminToken))
        .send({ status: 'cancelado' })
        .expect(200);
      expect(mapa.has(p2.body.id)).toBe(false);

      // Entrada órfã (pedido que saiu de pendente por outro caminho) é podada; pendente permanece.
      const p3 = await request(server).post('/pedidos').set(auth(m.token)).send(pedidoBody(m.enderecoId)).expect(201);
      const p4 = await request(server).post('/pedidos').set(auth(m.token)).send(pedidoBody(m.enderecoId)).expect(201);
      mapa.set(p3.body.id, new Set([1]));
      mapa.set(p4.body.id, new Set([1]));
      mapa.set(987654, new Set([1]));
      await dataSource.query(`UPDATE pedidos SET status = 'cancelado' WHERE id = $1`, [p3.body.id]);
      await despacho.podarEstadoPedidos();
      expect(mapa.has(p3.body.id)).toBe(false);
      expect(mapa.has(987654)).toBe(false);
      expect(mapa.has(p4.body.id)).toBe(true);
      mapa.clear();
    });

    it('expandirPedidosPendentes amplia o raio dos pedidos vencidos em lote', async () => {
      const despacho = app.get(DespachoService);
      const m = await criarMorador('expande.p2@recytech.com');
      const ids: number[] = [];
      for (let i = 0; i < 2; i++) {
        const r = await request(server).post('/pedidos').set(auth(m.token)).send(pedidoBody(m.enderecoId)).expect(201);
        ids.push(r.body.id);
      }
      await dataSource.query(`UPDATE pedidos SET "criadoEm" = NOW() - INTERVAL '1 hour' WHERE id = ANY($1)`, [ids]);
      await despacho.expandirPedidosPendentes();
      const linhas = await dataSource.query(`SELECT raio_atual_km FROM pedidos WHERE id = ANY($1)`, [ids]);
      expect(linhas).toHaveLength(2);
      for (const l of linhas) {
        expect(Number(l.raio_atual_km)).toBeGreaterThan(6);
      }
    });
  });

  describe('REC-22 — política de senha', () => {
    it('senha > 72 caracteres -> 400 no cadastro e na troca; < 8 -> 400', async () => {
      await request(server)
        .post('/usuarios')
        .send({ nomeCompleto: 'Longa', email: 'longa.p2@recytech.com', senha: 'a'.repeat(73) })
        .expect(400);
      await request(server)
        .post('/catadores')
        .send({ nomeCompleto: 'Longa', email: 'longa.cat.p2@recytech.com', senha: 'a'.repeat(73) })
        .expect(400);
      await request(server)
        .post('/usuarios')
        .send({ nomeCompleto: 'Curta', email: 'curta.p2@recytech.com', senha: 'a1b2c3d' })
        .expect(400);
      await request(server)
        .post('/usuarios')
        .send({ nomeCompleto: 'Limite', email: 'limite72.p2@recytech.com', senha: 'a'.repeat(72) })
        .expect(201);

      const m = await criarMorador('troca.senha.p2@recytech.com');
      await request(server)
        .patch('/usuarios/me')
        .set(auth(m.token))
        .send({ senha: 'b'.repeat(73), senhaAtual: SENHA })
        .expect(400);
    });

    it('admin: senha < 12 ou > 72 -> 400 (criar, editar, trocar a própria); campos de texto limitados', async () => {
      const base = { nomeCompleto: 'Admin Senha', email: 'admin.senha.p2@example.com', nivel: 'operador' };
      await request(server)
        .post('/admin/api/administradores')
        .set(auth(adminToken))
        .send({ ...base, senha: 'Curta#1234' })
        .expect(400);
      await request(server)
        .post('/admin/api/administradores')
        .set(auth(adminToken))
        .send({ ...base, senha: 'a'.repeat(73) })
        .expect(400);
      await request(server)
        .post('/admin/api/administradores')
        .set(auth(adminToken))
        .send({ ...base, nomeCompleto: 'N'.repeat(121), senha: 'SenhaAdmin#12345' })
        .expect(400);
      const criado = await request(server)
        .post('/admin/api/administradores')
        .set(auth(adminToken))
        .send({ ...base, senha: 'SenhaAdmin#12345' })
        .expect(201);

      await request(server)
        .patch(`/admin/api/administradores/${criado.body.id}`)
        .set(auth(adminToken))
        .send({ senha: 'curta1234' })
        .expect(400);
      await request(server)
        .patch('/admin/api/me')
        .set(auth(adminToken))
        .send({ senha: 'Curta#1234', senhaAtual: SENHA_ADMIN })
        .expect(400);
      await request(server)
        .patch('/admin/api/me')
        .set(auth(adminToken))
        .send({ senha: 'a'.repeat(73), senhaAtual: SENHA_ADMIN })
        .expect(400);

      const m = await criarMorador('admin.txt.p2@recytech.com');
      await request(server)
        .patch(`/admin/api/usuarios/${m.id}`)
        .set(auth(adminToken))
        .send({ telefone: '1'.repeat(21) })
        .expect(400);
      await request(server)
        .post('/admin/api/tipos-lixo')
        .set(auth(adminToken))
        .send({ nome: 'T'.repeat(81) })
        .expect(400);
    });
  });

  describe('REC-23 — snapshot e bloqueio de endereço em uso', () => {
    it('editar/excluir endereço com pedido ativo -> 409; apelido/favorito continuam livres', async () => {
      const m = await criarMorador('snap.bloq.p2@recytech.com');
      await request(server).post('/pedidos').set(auth(m.token)).send(pedidoBody(m.enderecoId)).expect(201);

      await request(server)
        .patch(`/enderecos/${m.enderecoId}`)
        .set(auth(m.token))
        .send({ logradouro: 'Rua Nova' })
        .expect(409);
      await request(server).delete(`/enderecos/${m.enderecoId}`).set(auth(m.token)).expect(409);
      await request(server)
        .patch(`/enderecos/${m.enderecoId}`)
        .set(auth(m.token))
        .send({ favorito: true, apelido: 'Casa' })
        .expect(200);

      // admin também não remove endereço em uso
      await request(server).delete(`/admin/api/enderecos/${m.enderecoId}`).set(auth(adminToken)).expect(409);

      const [{ logradouro }] = await dataSource.query(`SELECT logradouro FROM enderecos_usuario WHERE id = $1`, [
        m.enderecoId,
      ]);
      expect(logradouro).toBe('Rua Original');
    });

    it('pedido mantém o endereço original após edição permitida (pedido cancelado)', async () => {
      const m = await criarMorador('snap.hist.p2@recytech.com');
      const pedido = await request(server)
        .post('/pedidos')
        .set(auth(m.token))
        .send(pedidoBody(m.enderecoId))
        .expect(201);
      expect(pedido.body.endereco.logradouro).toBe('Rua Original');
      await request(server).post(`/pedidos/${pedido.body.id}/cancelar`).set(auth(m.token)).send({}).expect(200);

      await request(server)
        .patch(`/enderecos/${m.enderecoId}`)
        .set(auth(m.token))
        .send({ logradouro: 'Rua Editada', numero: '999' })
        .expect(200);

      const detalhe = await request(server).get(`/pedidos/${pedido.body.id}`).set(auth(m.token)).expect(200);
      expect(detalhe.body.endereco.logradouro).toBe('Rua Original');
      expect(detalhe.body.endereco.numero).toBe('100');
      expect(detalhe.body.enderecoSnapshot).toBeUndefined();

      const lista = await request(server).get('/pedidos/meus').set(auth(m.token)).expect(200);
      expect(lista.body[0].endereco.logradouro).toBe('Rua Original');

      const admin = await request(server)
        .get(`/admin/api/pedidos/${pedido.body.id}`)
        .set(auth(adminToken))
        .expect(200);
      expect(admin.body.endereco.logradouro).toBe('Rua Original');

      // Novo pedido usa o endereço atualizado
      const novo = await request(server).post('/pedidos').set(auth(m.token)).send(pedidoBody(m.enderecoId)).expect(201);
      expect(novo.body.endereco.logradouro).toBe('Rua Editada');

      // Excluir o endereço (sem pedido ativo após cancelar) também preserva o histórico
      await request(server).post(`/pedidos/${novo.body.id}/cancelar`).set(auth(m.token)).send({}).expect(200);
      await request(server).delete(`/enderecos/${m.enderecoId}`).set(auth(m.token)).expect(204);
      const aposExclusao = await request(server).get(`/pedidos/${pedido.body.id}`).set(auth(m.token)).expect(200);
      expect(aposExclusao.body.endereco.logradouro).toBe('Rua Original');
    });

    it('pedidos antigos sem snapshot usam a relação (fallback)', async () => {
      const m = await criarMorador('snap.legado.p2@recytech.com');
      const pedido = await request(server)
        .post('/pedidos')
        .set(auth(m.token))
        .send(pedidoBody(m.enderecoId))
        .expect(201);
      await request(server).post(`/pedidos/${pedido.body.id}/cancelar`).set(auth(m.token)).send({}).expect(200);
      await dataSource.query(`UPDATE pedidos SET endereco_snapshot = NULL WHERE id = $1`, [pedido.body.id]);
      await request(server)
        .patch(`/enderecos/${m.enderecoId}`)
        .set(auth(m.token))
        .send({ logradouro: 'Rua Mudou' })
        .expect(200);
      const detalhe = await request(server).get(`/pedidos/${pedido.body.id}`).set(auth(m.token)).expect(200);
      expect(detalhe.body.endereco.logradouro).toBe('Rua Mudou');
    });
  });
});
