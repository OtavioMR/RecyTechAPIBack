import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AdminLevel } from '../src/admin/enums/admin-level.enum';
import { criarSuperAdminE2E, createE2EApp, limparBancoE2E } from './helpers/e2e-app.helper';

describe('Soft Delete e Restauração Global (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let superToken: string;

  beforeAll(async () => {
    const setup = await createE2EApp();
    app = setup.app;
    dataSource = setup.dataSource;
    await limparBancoE2E(dataSource);
    await dataSource.query('TRUNCATE TABLE administradores RESTART IDENTITY CASCADE;');
    await criarSuperAdminE2E(dataSource, 'super.e2e@example.com', 'SenhaE2E#Teste123');

    const loginSuper = await request(app.getHttpServer())
      .post('/auth/login/admin')
      .send({ email: 'super.e2e@example.com', senha: 'SenhaE2E#Teste123' })
      .expect(200);
    superToken = loginSuper.body.access_token;
  }, 30_000);

  afterAll(async () => {
    await app.close();
  });

  it('deve aplicar soft delete em Morador, Catador, Veículo, Endereço, TipoLixo, Pedido e Admin com integridade e restauração', async () => {
    const server = app.getHttpServer();

    // 1. Buscar tipos de lixo ativos
    const tiposRes = await request(server).get('/tipos-lixo').expect(200);
    const idPlastico = tiposRes.body[0].id;
    const idPapel = tiposRes.body[1].id;

    // 2. Cadastrar Morador, logar e criar dois endereços
    await request(server)
      .post('/usuarios')
      .send({
        nomeCompleto: 'Morador Soft',
        email: 'morador.soft@recytech.com',
        senha: 'Password@123',
      })
      .expect(201);

    const loginM = await request(server)
      .post('/auth/login/usuario')
      .send({ email: 'morador.soft@recytech.com', senha: 'Password@123' })
      .expect(200);
    let tokenM = loginM.body.access_token;
    const moradorId = loginM.body.usuario.id;

    const end1 = await request(server)
      .post('/enderecos')
      .set('Authorization', `Bearer ${tokenM}`)
      .send({
        logradouro: 'Rua Um',
        numero: '10',
        bairro: 'Centro',
        cidade: 'São Paulo',
        estado: 'SP',
        cep: '01001-000',
        latitude: -22.9,
        longitude: -47.06,
      })
      .expect(201);

    const end2 = await request(server)
      .post('/enderecos')
      .set('Authorization', `Bearer ${tokenM}`)
      .send({
        logradouro: 'Rua Dois',
        numero: '20',
        bairro: 'Centro',
        cidade: 'São Paulo',
        estado: 'SP',
        cep: '01002-000',
        latitude: -22.9,
        longitude: -47.06,
      })
      .expect(201);

    // Excluir end2 individualmente antes do encerramento da conta
    await request(server)
      .delete(`/enderecos/${end2.body.id}`)
      .set('Authorization', `Bearer ${tokenM}`)
      .expect(204);

    // 3. Cadastrar Catador, telefone e veículo
    await request(server)
      .post('/catadores')
      .send({
        nomeCompleto: 'Catador Soft',
        email: 'catador.soft@recytech.com',
        senha: 'Password@123',
      })
      .expect(201);

    const loginC = await request(server)
      .post('/auth/login/catador')
      .send({ email: 'catador.soft@recytech.com', senha: 'Password@123' })
      .expect(200);
    const tokenC = loginC.body.access_token;
    const catadorId = loginC.body.catador.id;

    await request(server)
      .patch('/dados-catador/me')
      .set('Authorization', `Bearer ${tokenC}`)
      .send({ telefone: '11999990000' })
      .expect(200);

    await request(server)
      .patch('/catadores/me/localizacao')
      .set('Authorization', `Bearer ${tokenC}`)
      .send({ latitude: -22.9, longitude: -47.06 })
      .expect(200);

    const veiculoRes = await request(server)
      .post('/veiculos')
      .set('Authorization', `Bearer ${tokenC}`)
      .send({ placa: 'SFT1234', modelo: 'Fiorino', porte: 'medio' })
      .expect(201);
    const veiculoId = veiculoRes.body.id;

    // 4. Soft delete de veículo: oculta da lista, permite recriar placa e bloqueia aceite sem veículo ativo
    await request(server)
      .delete(`/veiculos/${veiculoId}`)
      .set('Authorization', `Bearer ${tokenC}`)
      .expect(204);

    const veiculosAtivos = await request(server)
      .get('/veiculos')
      .set('Authorization', `Bearer ${tokenC}`)
      .expect(200);
    expect(veiculosAtivos.body).toHaveLength(0);

    // Criar pedido pendente para testar bloqueio sem veículo e depois fluxo completo
    const pedido1 = await request(server)
      .post('/pedidos')
      .set('Authorization', `Bearer ${tokenM}`)
      .send({
        idEndereco: end1.body.id,
        itens: [{ idTipoLixo: idPlastico, quantidade: 'pouco' }],
      })
      .expect(201);

    await request(server)
      .post(`/pedidos/${pedido1.body.id}/aceitar`)
      .set('Authorization', `Bearer ${tokenC}`)
      .expect(400);

    // Recriar veículo com a mesma placa (graças ao índice parcial)
    const veiculoNovo = await request(server)
      .post('/veiculos')
      .set('Authorization', `Bearer ${tokenC}`)
      .send({ placa: 'SFT1234', modelo: 'Kombi', porte: 'medio' })
      .expect(201);
    expect(veiculoNovo.body.id).not.toBe(veiculoId);

    // Tentar restaurar o veículo antigo pelo admin deve dar 409 porque a placa está em uso
    await request(server)
      .post(`/admin/api/veiculos/${veiculoId}/restaurar`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(409);

    // 5. Catador aceita pedido1 e coloca a_caminho -> ambos Morador e Catador ficam bloqueados de encerrar conta (409)
    await request(server)
      .post(`/pedidos/${pedido1.body.id}/aceitar`)
      .set('Authorization', `Bearer ${tokenC}`)
      .expect(200);
    await request(server)
      .patch(`/pedidos/${pedido1.body.id}/status`)
      .set('Authorization', `Bearer ${tokenC}`)
      .send({ status: 'a_caminho' })
      .expect(200);

    await request(server)
      .delete('/usuarios/me')
      .set('Authorization', `Bearer ${tokenM}`)
      .expect(409);
    await request(server)
      .delete('/catadores/me')
      .set('Authorization', `Bearer ${tokenC}`)
      .expect(409);

    // Concluir pedido1
    await request(server)
      .patch(`/pedidos/${pedido1.body.id}/status`)
      .set('Authorization', `Bearer ${tokenC}`)
      .send({ status: 'em_coleta' })
      .expect(200);
    await request(server)
      .patch(`/pedidos/${pedido1.body.id}/status`)
      .set('Authorization', `Bearer ${tokenC}`)
      .send({ status: 'concluido' })
      .expect(200);

    // 6. Criar pedido2 (ficará pendente) e pedido3 (catador aceitará)
    const pedido2 = await request(server)
      .post('/pedidos')
      .set('Authorization', `Bearer ${tokenM}`)
      .send({
        idEndereco: end1.body.id,
        itens: [{ idTipoLixo: idPapel, quantidade: 'medio' }],
      })
      .expect(201);

    // 7. Morador encerra própria conta (soft delete)
    await request(server)
      .delete('/usuarios/me')
      .set('Authorization', `Bearer ${tokenM}`)
      .expect(204);

    // Token e login invalidados (401)
    await request(server)
      .get('/usuarios/me')
      .set('Authorization', `Bearer ${tokenM}`)
      .expect(401);
    await request(server)
      .post('/auth/login/usuario')
      .send({ email: 'morador.soft@recytech.com', senha: 'Password@123' })
      .expect(401);

    // Pedido pendente foi cancelado e histórico concluído foi preservado no banco
    const pedido2Row = await dataSource.query(
      'SELECT status, deleted_at FROM pedidos WHERE id = $1',
      [pedido2.body.id],
    );
    expect(pedido2Row[0].status).toBe('cancelado');
    expect(pedido2Row[0].deleted_at).toBeNull();

    const usuarioRow = await dataSource.query('SELECT deleted_at FROM usuarios WHERE id = $1', [
      moradorId,
    ]);
    expect(usuarioRow[0].deleted_at).not.toBeNull();

    // Catador ainda enxerga pedido1 concluído com dados do morador hidratados
    const meusCatador = await request(server)
      .get('/pedidos/meus')
      .set('Authorization', `Bearer ${tokenC}`)
      .expect(200);
    expect(meusCatador.body.find((p: { id: number }) => p.id === pedido1.body.id)?.usuario?.id).toBe(
      moradorId,
    );

    // Admin restaura morador; end2 (excluído antes) continua removido
    const moradorRestaurado = await request(server)
      .post(`/admin/api/usuarios/${moradorId}/restaurar`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(moradorRestaurado.body.enderecos.some((e: { id: number }) => e.id === end1.body.id)).toBe(
      true,
    );
    expect(moradorRestaurado.body.enderecos.some((e: { id: number }) => e.id === end2.body.id)).toBe(
      false,
    );

    // Morador consegue logar novamente e criar pedido3, que o Catador aceita
    // O token antigo foi revogado na exclusão (REC-08): é preciso novo login.
    await request(server).get('/auth/me').set('Authorization', `Bearer ${tokenM}`).expect(401);
    const reLogin = await request(server)
      .post('/auth/login/usuario')
      .send({ email: 'morador.soft@recytech.com', senha: 'Password@123' })
      .expect(200);
    tokenM = reLogin.body.access_token;

    const pedido3 = await request(server)
      .post('/pedidos')
      .set('Authorization', `Bearer ${tokenM}`)
      .send({
        idEndereco: end1.body.id,
        itens: [{ idTipoLixo: idPlastico, quantidade: 'muito' }],
      })
      .expect(201);

    await request(server)
      .post(`/pedidos/${pedido3.body.id}/aceitar`)
      .set('Authorization', `Bearer ${tokenC}`)
      .expect(200);

    // 8. Catador encerra própria conta -> pedido3 volta para pendente; recusa/veículo/dados sofrem soft delete
    await request(server)
      .delete('/catadores/me')
      .set('Authorization', `Bearer ${tokenC}`)
      .expect(204);

    await request(server)
      .get('/catadores/me')
      .set('Authorization', `Bearer ${tokenC}`)
      .expect(401);

    const pedido3After = await dataSource.query(
      'SELECT status, id_catador FROM pedidos WHERE id = $1',
      [pedido3.body.id],
    );
    expect(pedido3After[0].status).toBe('pendente');
    expect(pedido3After[0].id_catador).toBeNull();

    // Novo catador pode se cadastrar com o mesmo e-mail após soft delete
    await request(server)
      .post('/catadores')
      .send({
        nomeCompleto: 'Catador Novo Mesmo Email',
        email: 'catador.soft@recytech.com',
        senha: 'Password@123',
      })
      .expect(201);

    // Tentar restaurar o catador antigo com e-mail em uso retorna 409
    await request(server)
      .post(`/admin/api/catadores/${catadorId}/restaurar`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(409);

    // 9. Admin faz soft delete e restauração de TipoLixo mesmo referenciado em ItemPedido
    await request(server)
      .delete(`/admin/api/tipos-lixo/${idPlastico}`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(204);

    const tiposDepoisDelete = await request(server).get('/tipos-lixo').expect(200);
    expect(tiposDepoisDelete.body.some((t: { id: number }) => t.id === idPlastico)).toBe(false);

    const tiposComRemovidos = await request(server)
      .get('/admin/api/tipos-lixo?incluirRemovidos=true')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(tiposComRemovidos.body.some((t: { id: number }) => t.id === idPlastico)).toBe(true);

    // Pedido novo com tipo de lixo removido deve falhar (400)
    await request(server)
      .post('/pedidos')
      .set('Authorization', `Bearer ${tokenM}`)
      .send({
        idEndereco: end1.body.id,
        itens: [{ idTipoLixo: idPlastico, quantidade: 'pouco' }],
      })
      .expect(400);

    // Restaurar TipoLixo
    await request(server)
      .post(`/admin/api/tipos-lixo/${idPlastico}/restaurar`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);

    // 10. Admin faz soft delete e restauração de Pedido
    await request(server)
      .delete(`/admin/api/pedidos/${pedido3.body.id}`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(204);

    await request(server)
      .get(`/pedidos/${pedido3.body.id}`)
      .set('Authorization', `Bearer ${tokenM}`)
      .expect(404);

    const pedidosAdmin = await request(server)
      .get('/admin/api/pedidos')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(pedidosAdmin.body.some((p: { id: number }) => p.id === pedido3.body.id)).toBe(false);

    const pedidosAdminIncl = await request(server)
      .get('/admin/api/pedidos?incluirRemovidos=true')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(pedidosAdminIncl.body.some((p: { id: number }) => p.id === pedido3.body.id)).toBe(true);

    await request(server)
      .post(`/admin/api/pedidos/${pedido3.body.id}/restaurar`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);

    // 11. Admin faz soft delete e restauração de Administrador subordinado
    const subAdmin = await request(server)
      .post('/admin/api/administradores')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        nomeCompleto: 'Admin Subordinado Soft',
        email: 'sub.soft@recytech.com',
        senha: 'Password@123',
        nivel: AdminLevel.OPERADOR,
      })
      .expect(201);

    await request(server)
      .delete(`/admin/api/administradores/${subAdmin.body.id}`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(204);

    await request(server)
      .post('/auth/login/admin')
      .send({ email: 'sub.soft@recytech.com', senha: 'Password@123' })
      .expect(401);

    await request(server)
      .post(`/admin/api/administradores/${subAdmin.body.id}/restaurar`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);

    await request(server)
      .post('/auth/login/admin')
      .send({ email: 'sub.soft@recytech.com', senha: 'Password@123' })
      .expect(200);
  });
});
