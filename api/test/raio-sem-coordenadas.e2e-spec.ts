import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createE2EApp, limparBancoE2E } from './helpers/e2e-app.helper';

const SENHA = 'Password@123';

describe('Filtro de raio é fail-closed para endereços sem coordenadas (E2E)', () => {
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

  it('pedido sem coordenadas não aparece no radar, não abre detalhe e não pode ser aceito', async () => {
    const server = app.getHttpServer();
    const tipos = await request(server).get('/tipos-lixo').expect(200);

    await request(server)
      .post('/usuarios')
      .send({ nomeCompleto: 'Morador Raio', email: 'raio.morador@example.com', senha: SENHA })
      .expect(201);
    const m = await request(server).post('/auth/login/usuario').send({ email: 'raio.morador@example.com', senha: SENHA }).expect(200);
    const tm = m.body.access_token as string;

    const endSem = await request(server)
      .post('/enderecos')
      .set('Authorization', `Bearer ${tm}`)
      .send({ logradouro: 'Rua Sem Coord', numero: '1', bairro: 'Centro', cidade: 'Campinas', estado: 'sp', cep: '13010-000' })
      .expect(201);
    const pedido = await request(server)
      .post('/pedidos')
      .set('Authorization', `Bearer ${tm}`)
      .send({ idEndereco: endSem.body.id, itens: [{ idTipoLixo: tipos.body[0].id, quantidade: 'muito' }] })
      .expect(201);
    const pedidoId = pedido.body.id as number;

    await request(server).post('/catadores').send({ nomeCompleto: 'Catador Raio', email: 'raio.catador@example.com', senha: SENHA }).expect(201);
    const c = await request(server).post('/auth/login/catador').send({ email: 'raio.catador@example.com', senha: SENHA }).expect(200);
    const tc = c.body.access_token as string;
    await request(server).patch('/dados-catador/me').set('Authorization', `Bearer ${tc}`).send({ telefone: '19999998888' }).expect(200);
    await request(server).post('/veiculos').set('Authorization', `Bearer ${tc}`).send({ placa: 'RAI2026', modelo: 'Fiorino', porte: 'medio' }).expect(201);
    await request(server).patch('/catadores/me/localizacao').set('Authorization', `Bearer ${tc}`).send({ latitude: -22.9, longitude: -47.06 }).expect(200);

    const lista = await request(server).get('/pedidos/disponiveis').set('Authorization', `Bearer ${tc}`).expect(200);
    expect((lista.body as Array<{ id: number }>).some((p) => p.id === pedidoId)).toBe(false);
    await request(server).get(`/pedidos/${pedidoId}`).set('Authorization', `Bearer ${tc}`).expect(404);
    await request(server).post(`/pedidos/${pedidoId}/aceitar`).set('Authorization', `Bearer ${tc}`).expect(403);

  });
});
