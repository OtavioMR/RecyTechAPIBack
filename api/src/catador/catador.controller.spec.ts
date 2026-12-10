import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '../auth/enums/role.enum';
import { CatadorController } from './catador.controller';
import { CatadorService } from './catador.service';

describe('CatadorController', () => {
  let controller: CatadorController;
  const mockService = {
    create: jest.fn().mockResolvedValue({ id: 1 }),
    findOne: jest.fn().mockResolvedValue({ id: 1 }),
    update: jest.fn().mockResolvedValue({ id: 1 }),
    remove: jest.fn().mockResolvedValue(undefined),
  };
  const user = { id: 1, nomeCompleto: 'C', nomeUsuario: 'c', role: Role.CATADOR };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CatadorController],
      providers: [{ provide: CatadorService, useValue: mockService }],
    }).compile();

    controller = module.get<CatadorController>(CatadorController);
  });

  it('deve gerenciar perfil do catador autenticado', async () => {
    await expect(controller.getProfile(user)).resolves.toEqual({ id: 1 });
    await expect(controller.removeProfile(user)).resolves.toBeUndefined();
  });
});
