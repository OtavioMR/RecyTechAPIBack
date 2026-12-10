import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '../../auth/enums/role.enum';
import { UsuarioService } from '../service/usuario.service';
import { UsuarioController } from './usuario.controller';

describe('UsuarioController', () => {
  let controller: UsuarioController;
  const mockUsuarioService = {
    create: jest.fn().mockResolvedValue({ id: 1, nomeUsuario: 'maria' }),
    findOne: jest.fn().mockResolvedValue({ id: 1, nomeUsuario: 'maria' }),
    update: jest.fn().mockResolvedValue({ id: 1, nomeCompleto: 'Maria Nova' }),
    remove: jest.fn().mockResolvedValue(undefined),
  };

  const user = { id: 1, nomeCompleto: 'Maria', nomeUsuario: 'maria', role: Role.USUARIO };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsuarioController],
      providers: [{ provide: UsuarioService, useValue: mockUsuarioService }],
    }).compile();

    controller = module.get<UsuarioController>(UsuarioController);
  });

  it('deve cadastrar e gerenciar apenas o perfil do usuário autenticado', async () => {
    await expect(controller.getProfile(user)).resolves.toEqual({ id: 1, nomeUsuario: 'maria' });
    await expect(controller.updateProfile(user, { nomeCompleto: 'Maria Nova' })).resolves.toEqual({
      id: 1,
      nomeCompleto: 'Maria Nova',
    });
    await expect(controller.removeProfile(user)).resolves.toBeUndefined();
    expect(mockUsuarioService.remove).toHaveBeenCalledWith(1);
  });
});
