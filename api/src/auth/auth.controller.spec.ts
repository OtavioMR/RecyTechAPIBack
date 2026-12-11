import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { Role } from './enums/role.enum';

describe('AuthController', () => {
  let controller: AuthController;
  const mockAuthService = {
    loginUsuario: jest.fn().mockResolvedValue({ tokens: { accessToken: 'u-token', refreshToken: 'u-rt' }, usuario: { id: 1 } }),
    loginCatador: jest.fn().mockResolvedValue({ tokens: { accessToken: 'c-token', refreshToken: 'c-rt' }, catador: { id: 2 } }),
    loginAdmin: jest.fn().mockResolvedValue({ tokens: { accessToken: 'a-token', refreshToken: 'a-rt' }, administrador: { id: 3 } }),
  };
  const req = (headers: Record<string, string> = {}) => ({ headers }) as never;
  const res = () => ({ cookie: jest.fn(), clearCookie: jest.fn() });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: mockAuthService }],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('clientes de API recebem access_token no corpo; cookies HttpOnly são sempre gravados', async () => {
    const r1 = res();
    await expect(controller.loginUsuario({ email: 'a@a.com', senha: '123' }, req(), r1 as never)).resolves.toEqual({
      access_token: 'u-token',
      usuario: { id: 1 },
    });
    expect(r1.cookie).toHaveBeenCalledWith('recytech_at', 'u-token', expect.objectContaining({ httpOnly: true, path: '/' }));
    expect(r1.cookie).toHaveBeenCalledWith('recytech_rt', 'u-rt', expect.objectContaining({ httpOnly: true, path: '/auth' }));

    await expect(controller.loginCatador({ email: 'b@b.com', senha: '123' }, req(), res() as never)).resolves.toEqual({
      access_token: 'c-token',
      catador: { id: 2 },
    });

    const r3 = res();
    await expect(controller.loginAdmin({ email: 'admin@recytech.com', senha: '123' }, req(), r3 as never)).resolves.toEqual({
      access_token: 'a-token',
      administrador: { id: 3 },
    });
    expect(r3.cookie).toHaveBeenCalledWith('recytech_adm_at', 'a-token', expect.anything());
  });

  it('SPA (X-Auth-Scope) nunca recebe tokens no corpo da resposta', async () => {
    const body = await controller.loginUsuario({ email: 'a@a.com', senha: '123' }, req({ 'x-auth-scope': 'user' }), res() as never);
    expect(body).toEqual({ usuario: { id: 1 } });
    expect(JSON.stringify(body)).not.toContain('token');
  });

  it('/me não expõe o id da sessão', () => {
    const user = { id: 1, nomeCompleto: 'A', role: Role.USUARIO };
    expect(controller.me({ ...user, sessaoId: 'sid' })).toEqual(user);
  });
});
