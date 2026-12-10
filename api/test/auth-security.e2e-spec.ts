import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createE2EApp, limparBancoE2E } from './helpers/e2e-app.helper';

describe('Segurança, Autenticação e Controle de Acesso (E2E)', () => {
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

  it('deve cadastrar, autenticar, isolar papéis (RBAC), bloquear BOLA/IDOR e jamais vazar senha', async () => {
    const server = app.getHttpServer();

    // 1. Cadastro de Morador 1 e Morador 2
    const morador1Res = await request(server)
      .post('/usuarios')
      .send({
        nomeCompleto: 'Maria Moradora',
        nomeUsuario: 'maria.e2e',
        email: 'maria.e2e@recytech.com',
        senha: 'Password@123',
      })
      .expect(201);

    expect(morador1Res.body.senha).toBeUndefined();

    await request(server)
      .post('/usuarios')
      .send({
        nomeCompleto: 'João Morador',
        nomeUsuario: 'joao.e2e',
        email: 'joao.e2e@recytech.com',
        senha: 'Password@123',
      })
      .expect(201);

    // 2. Cadastro de Catador 1 (com ID propositalmente diferente após outro cadastro se houver)
    const catadorRes = await request(server)
      .post('/catadores')
      .send({
        nomeCompleto: 'Carlos Catador',
        nomeUsuario: 'carlos.e2e',
        email: 'carlos.e2e@recytech.com',
        senha: 'Password@123',
      })
      .expect(201);

    expect(catadorRes.body.senha).toBeUndefined();

    // 3. Login Morador 1 e Morador 2
    const loginM1 = await request(server)
      .post('/auth/login/usuario')
      .send({ email: 'maria.e2e@recytech.com', senha: 'Password@123' })
      .expect(200);

    const tokenM1 = loginM1.body.access_token;
    expect(tokenM1).toBeDefined();
    expect(JSON.stringify(loginM1.body)).not.toContain('Password@123');
    expect(loginM1.body.usuario.senha).toBeUndefined();

    const loginM2 = await request(server)
      .post('/auth/login/usuario')
      .send({ email: 'joao.e2e@recytech.com', senha: 'Password@123' })
      .expect(200);
    const tokenM2 = loginM2.body.access_token;

    // 4. Login Catador 1 e validação de /auth/me (garante sub === catadores.id)
    const loginC1 = await request(server)
      .post('/auth/login/catador')
      .send({ email: 'carlos.e2e@recytech.com', senha: 'Password@123' })
      .expect(200);

    const tokenC1 = loginC1.body.access_token;
    expect(loginC1.body.catador.id).toBe(catadorRes.body.id);
    expect(loginC1.body.catador.senha).toBeUndefined();

    const meCatador = await request(server)
      .get('/auth/me')
      .set('Authorization', `Bearer ${tokenC1}`)
      .expect(200);

    expect(meCatador.body.id).toBe(catadorRes.body.id);
    expect(meCatador.body.role).toBe('catador');

    // 5. Bloqueio 401 sem token
    await request(server).get('/usuarios/me').expect(401);
    await request(server).get('/pedidos/disponiveis').expect(401);

    // 6. Bloqueio 403 cross-role (Morador tentando rota de Catador e vice-versa)
    await request(server)
      .get('/pedidos/disponiveis')
      .set('Authorization', `Bearer ${tokenM1}`)
      .expect(403);

    await request(server)
      .get('/enderecos')
      .set('Authorization', `Bearer ${tokenC1}`)
      .expect(403);

    await request(server)
      .patch('/dados-usuario/me')
      .set('Authorization', `Bearer ${tokenC1}`)
      .send({ telefone: '11999990000' })
      .expect(403);

    // 7. Rejeição de payload com campos extras (forbidNonWhitelisted -> 400)
    await request(server)
      .post('/enderecos')
      .set('Authorization', `Bearer ${tokenM1}`)
      .send({
        logradouro: 'Rua Teste',
        numero: '10',
        bairro: 'Centro',
        cidade: 'São Paulo',
        estado: 'SP',
        cep: '01001-000',
        campoMalicioso: 'admin',
      })
      .expect(400);

    // 8. Bloqueio BOLA/IDOR: Morador 2 tentando acessar/apagar endereço do Morador 1
    const endM1 = await request(server)
      .post('/enderecos')
      .set('Authorization', `Bearer ${tokenM1}`)
      .send({
        logradouro: 'Rua das Palmeiras',
        numero: '100',
        bairro: 'Jardins',
        cidade: 'São Paulo',
        estado: 'SP',
        cep: '01401-000',
      })
      .expect(201);

    await request(server)
      .get(`/enderecos/${endM1.body.id}`)
      .set('Authorization', `Bearer ${tokenM2}`)
      .expect(403);

    await request(server)
      .delete(`/enderecos/${endM1.body.id}`)
      .set('Authorization', `Bearer ${tokenM2}`)
      .expect(403);

    // 9. Login com senha errada deve retornar 401 genérico
    await request(server)
      .post('/auth/login/catador')
      .send({ email: 'carlos.e2e@recytech.com', senha: 'Errada' })
      .expect(401);
  });
});
