import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AdminLevel } from '../src/admin/enums/admin-level.enum';
import { AdminPermission } from '../src/admin/enums/admin-permission.enum';
import { criarSuperAdminE2E, createE2EApp, limparBancoE2E } from './helpers/e2e-app.helper';

describe('Administração, Hierarquia e Permissões (E2E)', () => {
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
  }, 30_000);

  afterAll(async () => {
    await app.close();
  });

  it('deve autenticar Super Admin, criar subordinado com permissões parciais, aplicar RBAC granular e proteger o Owner', async () => {
    const server = app.getHttpServer();

    // 1. Login do Super Admin semeado no banco
    const loginSuper = await request(server)
      .post('/auth/login/admin')
      .send({ email: 'super.e2e@example.com', senha: 'SenhaE2E#Teste123' })
      .expect(200);

    superToken = loginSuper.body.access_token;
    expect(superToken).toBeDefined();
    expect(loginSuper.body.administrador.nivel).toBe(AdminLevel.SUPER_ADMIN);
    expect(loginSuper.body.administrador.senha).toBeUndefined();

    // 2. Super Admin acessa dashboard
    const dash = await request(server)
      .get('/admin/api/dashboard')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect(dash.body.totais).toBeDefined();

    // 3. Rejeita tentativa de criar outro super_admin
    await request(server)
      .post('/admin/api/administradores')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        nomeCompleto: 'Fake Owner',
        email: 'fake@recytech.com',
        senha: 'Password@123',
        nivel: 'super_admin',
      })
      .expect(400);

    // 4. Super Admin cria administrador subordinado apenas com pedidos:ver
    const subRes = await request(server)
      .post('/admin/api/administradores')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        nomeCompleto: 'Operador Restrito',
        email: 'restrito.e2e@recytech.com',
        senha: 'Password@123',
        nivel: AdminLevel.OPERADOR,
        permissoes: [AdminPermission.PEDIDOS_VER],
      })
      .expect(201);

    const subId = subRes.body.id;

    // 5. Login do subordinado
    const loginSub = await request(server)
      .post('/auth/login/admin')
      .send({ email: 'restrito.e2e@recytech.com', senha: 'Password@123' })
      .expect(200);
    const subToken = loginSub.body.access_token;

    // 6. Subordinado consegue ler pedidos (200), mas é bloqueado ao tentar deletar morador (403)
    await request(server)
      .get('/admin/api/pedidos')
      .set('Authorization', `Bearer ${subToken}`)
      .expect(200);

    await request(server)
      .delete('/admin/api/usuarios/999')
      .set('Authorization', `Bearer ${subToken}`)
      .expect(403);

    // 7. Super Admin concede permissão de gerenciar moradores e subordinado passa a ter acesso
    await request(server)
      .patch(`/admin/api/administradores/${subId}`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        permissoes: [AdminPermission.PEDIDOS_VER, AdminPermission.USUARIOS_GERENCIAR],
      })
      .expect(200);

    // 8. Agora subordinado passa pelo guard de permissão (retorna 404 para ID inexistente, não 403)
    await request(server)
      .delete('/admin/api/usuarios/999')
      .set('Authorization', `Bearer ${subToken}`)
      .expect(404);

    // 9. Mesmo com permissão admins:gerenciar, ninguém altera ou remove o Super Admin
    await request(server)
      .patch(`/admin/api/administradores/${subId}`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        nivel: AdminLevel.ADMIN,
        permissoes: [AdminPermission.ADMINS_GERENCIAR, AdminPermission.ADMINS_VER],
      })
      .expect(200);

    await request(server)
      .delete('/admin/api/administradores/1')
      .set('Authorization', `Bearer ${subToken}`)
      .expect(403);
  });
});
