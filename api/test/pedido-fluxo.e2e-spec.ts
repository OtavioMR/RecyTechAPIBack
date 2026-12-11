import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createE2EApp, limparBancoE2E } from './helpers/e2e-app.helper';

describe('Fluxo Completo de Coleta Uber/99 (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    const setup = await createE2EApp();
    app = setup.app;
    dataSource = setup.dataSource;
    await limparBancoE2E(dataSource);
  }, 30_000);

  afterAll(async () => {
    await app.close();
  });

  it('deve executar toda a jornada: seed, recusa individual, aceite, andamento e conclusão', async () => {
    const server = app.getHttpServer();

    // 1. Verificar seed automático de tipos de lixo
    const tiposRes = await request(server).get('/tipos-lixo').expect(200);
    expect(tiposRes.body.length).toBeGreaterThanOrEqual(6);
    const idPlastico = tiposRes.body[0].id;
    const idPapel = tiposRes.body[1].id;

    // 2. Morador cadastra conta, loga e cria endereço
    await request(server)
      .post('/usuarios')
      .send({
        nomeCompleto: 'Ana Moradora',
        email: 'ana.fluxo@recytech.com',
        senha: 'Password@123',
      })
      .expect(201);

    const loginMorador = await request(server)
      .post('/auth/login/usuario')
      .send({ email: 'ana.fluxo@recytech.com', senha: 'Password@123' })
      .expect(200);
    const tokenMorador = loginMorador.body.access_token;

    const endRes = await request(server)
      .post('/enderecos')
      .set('Authorization', `Bearer ${tokenMorador}`)
      .send({
        logradouro: 'Av. Brasil',
        numero: '500',
        bairro: 'Centro',
        cidade: 'Campinas',
        estado: 'sp',
        cep: '13010-000',
        latitude: -22.9,
        longitude: -47.06,
      })
      .expect(201);

    // 3. Cadastrar 2 Catadores
    await request(server)
      .post('/catadores')
      .send({
        nomeCompleto: 'Catador Um',
        email: 'catador1.fluxo@recytech.com',
        senha: 'Password@123',
      })
      .expect(201);

    await request(server)
      .post('/catadores')
      .send({
        nomeCompleto: 'Catador Dois',
        email: 'catador2.fluxo@recytech.com',
        senha: 'Password@123',
      })
      .expect(201);

    const loginC1 = await request(server)
      .post('/auth/login/catador')
      .send({ email: 'catador1.fluxo@recytech.com', senha: 'Password@123' })
      .expect(200);
    const tokenC1 = loginC1.body.access_token;

    const loginC2 = await request(server)
      .post('/auth/login/catador')
      .send({ email: 'catador2.fluxo@recytech.com', senha: 'Password@123' })
      .expect(200);
    const tokenC2 = loginC2.body.access_token;

    // 4. Morador cria pedido
    const pedidoRes = await request(server)
      .post('/pedidos')
      .set('Authorization', `Bearer ${tokenMorador}`)
      .send({
        idEndereco: endRes.body.id,
        observacao: 'Tocar interfone 12',
        itens: [
          { idTipoLixo: idPlastico, quantidade: 'muito' },
          { idTipoLixo: idPapel, quantidade: 'medio' },
        ],
      })
      .expect(201);

    const pedidoId = pedidoRes.body.id;
    expect(pedidoRes.body.status).toBe('pendente');

    // 5. Catador 2 tenta aceitar ANTES de cadastrar telefone e veículo -> deve falhar (400)
    await request(server)
      .post(`/pedidos/${pedidoId}/aceitar`)
      .set('Authorization', `Bearer ${tokenC2}`)
      .expect(400);

    // 6. Catador 2 cadastra telefone (sem CPF) e veículo
    await request(server)
      .patch('/dados-catador/me')
      .set('Authorization', `Bearer ${tokenC2}`)
      .send({ telefone: '19999998888' })
      .expect(200);

    await request(server)
      .post('/veiculos')
      .set('Authorization', `Bearer ${tokenC2}`)
      .send({ placa: 'REC2026', modelo: 'Fiorino', porte: 'medio' })
      .expect(201);

    await request(server)
      .patch('/catadores/me/localizacao')
      .set('Authorization', `Bearer ${tokenC2}`)
      .send({ latitude: -22.9, longitude: -47.06 })
      .expect(200);

    // 7. Catador 1 recusa o pedido -> some apenas para Catador 1, continua pendente para Catador 2
    await request(server)
      .post(`/pedidos/${pedidoId}/recusar`)
      .set('Authorization', `Bearer ${tokenC1}`)
      .expect(200);

    const dispC1 = await request(server)
      .get('/pedidos/disponiveis')
      .set('Authorization', `Bearer ${tokenC1}`)
      .expect(200);
    expect(dispC1.body.find((p: { id: number }) => p.id === pedidoId)).toBeUndefined();

    const dispC2 = await request(server)
      .get('/pedidos/disponiveis')
      .set('Authorization', `Bearer ${tokenC2}`)
      .expect(200);
    expect(dispC2.body.find((p: { id: number }) => p.id === pedidoId)).toBeDefined();

    // 8. Catador 2 aceita o pedido e avança até concluído
    const aceitoRes = await request(server)
      .post(`/pedidos/${pedidoId}/aceitar`)
      .set('Authorization', `Bearer ${tokenC2}`)
      .expect(200);
    expect(aceitoRes.body.status).toBe('aceito');
    expect(aceitoRes.body.catador.id).toBe(loginC2.body.catador.id);

    // Transição inválida aceito -> concluido deve retornar 400
    await request(server)
      .patch(`/pedidos/${pedidoId}/status`)
      .set('Authorization', `Bearer ${tokenC2}`)
      .send({ status: 'concluido' })
      .expect(400);

    const aCaminhoRes = await request(server)
      .patch(`/pedidos/${pedidoId}/status`)
      .set('Authorization', `Bearer ${tokenC2}`)
      .send({ status: 'a_caminho' })
      .expect(200);
    expect(aCaminhoRes.body.status).toBe('a_caminho');

    const emColetaRes = await request(server)
      .patch(`/pedidos/${pedidoId}/status`)
      .set('Authorization', `Bearer ${tokenC2}`)
      .send({ status: 'em_coleta' })
      .expect(200);
    expect(emColetaRes.body.status).toBe('em_coleta');

    const concluidoRes = await request(server)
      .patch(`/pedidos/${pedidoId}/status`)
      .set('Authorization', `Bearer ${tokenC2}`)
      .send({ status: 'concluido' })
      .expect(200);
    expect(concluidoRes.body.status).toBe('concluido');
    expect(concluidoRes.body.concluidoEm).toBeTruthy();

    // 9. Morador cria um segundo pedido e cancela antes de ser aceito
    const pedido2 = await request(server)
      .post('/pedidos')
      .set('Authorization', `Bearer ${tokenMorador}`)
      .send({
        idEndereco: endRes.body.id,
        itens: [{ idTipoLixo: idPlastico, quantidade: 'pouco' }],
      })
      .expect(201);

    const canceladoRes = await request(server)
      .post(`/pedidos/${pedido2.body.id}/cancelar`)
      .set('Authorization', `Bearer ${tokenMorador}`)
      .send({ motivoCancelamento: 'Imprevisto' })
      .expect(200);

    expect(canceladoRes.body.status).toBe('cancelado');
    expect(canceladoRes.body.motivoCancelamento).toBe('Imprevisto');
  });
});
