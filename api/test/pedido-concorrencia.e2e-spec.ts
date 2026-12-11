import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createE2EApp, limparBancoE2E } from './helpers/e2e-app.helper';

describe('Concorrência no Aceite de Pedido — Lock Pessimista (E2E)', () => {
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

  it('deve garantir que apenas 1 entre 5 catadores simultâneos vença o aceite do mesmo pedido', async () => {
    const server = app.getHttpServer();

    const tiposRes = await request(server).get('/tipos-lixo').expect(200);
    const idTipoLixo = tiposRes.body[0].id;

    // 1. Criar Morador, endereço e 1 pedido pendente
    await request(server)
      .post('/usuarios')
      .send({
        nomeCompleto: 'Morador Concorrencia',
        email: 'morador.conc@recytech.com',
        senha: 'Password@123',
      })
      .expect(201);

    const loginMorador = await request(server)
      .post('/auth/login/usuario')
      .send({ email: 'morador.conc@recytech.com', senha: 'Password@123' })
      .expect(200);
    const tokenMorador = loginMorador.body.access_token;

    const endereco = await request(server)
      .post('/enderecos')
      .set('Authorization', `Bearer ${tokenMorador}`)
      .send({
        logradouro: 'Rua da Disputa',
        numero: '42',
        bairro: 'Centro',
        cidade: 'São Paulo',
        estado: 'SP',
        cep: '01000-000',
        latitude: -22.9,
        longitude: -47.06,
      })
      .expect(201);

    const pedido = await request(server)
      .post('/pedidos')
      .set('Authorization', `Bearer ${tokenMorador}`)
      .send({
        idEndereco: endereco.body.id,
        itens: [{ idTipoLixo, quantidade: 'muito' }],
      })
      .expect(201);

    const pedidoId = pedido.body.id;

    // 2. Cadastrar 5 catadores reais com telefone e veículo
    const catadores: Array<{ id: number; token: string }> = [];
    for (let i = 1; i <= 5; i++) {
      await request(server)
        .post('/catadores')
        .send({
          nomeCompleto: `Catador ${i}`,
          email: `catador.conc.${i}@recytech.com`,
          senha: 'Password@123',
        })
        .expect(201);

      const login = await request(server)
        .post('/auth/login/catador')
        .send({ email: `catador.conc.${i}@recytech.com`, senha: 'Password@123' })
        .expect(200);

      const token = login.body.access_token;
      const catadorId = login.body.catador.id;

      await request(server)
        .patch('/dados-catador/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ telefone: `1199999000${i}` })
        .expect(200);

      await request(server)
        .post('/veiculos')
        .set('Authorization', `Bearer ${token}`)
        .send({ placa: `CON000${i}`, modelo: 'Fiorino', porte: 'medio' })
        .expect(201);

      await request(server)
        .patch('/catadores/me/localizacao')
        .set('Authorization', `Bearer ${token}`)
        .send({ latitude: -22.9, longitude: -47.06 })
        .expect(200);

      catadores.push({ id: catadorId, token });
    }

    // 3. Disparar 5 requisições simultâneas para aceitar o MESMO pedido
    const resultados = await Promise.all(
      catadores.map((c) =>
        request(server)
          .post(`/pedidos/${pedidoId}/aceitar`)
          .set('Authorization', `Bearer ${c.token}`)
          .then((res) => ({ status: res.status, body: res.body, catadorId: c.id })),
      ),
    );

    const vencedores = resultados.filter((r) => r.status === 200);
    const perdedores = resultados.filter((r) => r.status === 409);

    expect(vencedores).toHaveLength(1);
    expect(perdedores).toHaveLength(4);

    // 4. Confirmar no PostgreSQL que o pedido pertence exclusivamente ao vencedor
    const pedidoFinal = await request(server)
      .get(`/pedidos/${pedidoId}`)
      .set('Authorization', `Bearer ${tokenMorador}`)
      .expect(200);

    expect(pedidoFinal.body.status).toBe('aceito');
    expect(pedidoFinal.body.catador.id).toBe(vencedores[0].catadorId);
  });
});
