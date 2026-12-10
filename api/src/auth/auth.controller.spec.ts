import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { Role } from './enums/role.enum';

describe('AuthController', () => {
  let controller: AuthController;
  const mockAuthService = {
    loginUsuario: jest.fn().mockResolvedValue({ access_token: 'u-token' }),
    loginCatador: jest.fn().mockResolvedValue({ access_token: 'c-token' }),
    loginAdmin: jest.fn().mockResolvedValue({ access_token: 'a-token' }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: mockAuthService }],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('deve delegar login de morador e catador e retornar usuário atual em /me', async () => {
    await expect(
      controller.loginUsuario({ email: 'a@a.com', senha: '123' }),
    ).resolves.toEqual({ access_token: 'u-token' });

    await expect(
      controller.loginCatador({ email: 'b@b.com', senha: '123' }),
    ).resolves.toEqual({ access_token: 'c-token' });

    await expect(
      controller.loginAdmin({ email: 'admin@recytech.com', senha: '123' }),
    ).resolves.toEqual({ access_token: 'a-token' });

    const user = { id: 1, nomeCompleto: 'A', nomeUsuario: 'a', role: Role.USUARIO };
    expect(controller.me(user)).toEqual(user);
  });
});
