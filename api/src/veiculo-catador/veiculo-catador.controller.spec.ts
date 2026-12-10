import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '../auth/enums/role.enum';
import { VeiculoCatadorController } from './veiculo-catador.controller';
import { VeiculoCatadorService } from './veiculo-catador.service';

describe('VeiculoCatadorController', () => {
  let controller: VeiculoCatadorController;
  const mockService = {
    create: jest.fn().mockResolvedValue({ id: 1 }),
    findByCatadorId: jest.fn().mockResolvedValue([{ id: 1 }]),
    findOneByOwner: jest.fn().mockResolvedValue({ id: 1 }),
    update: jest.fn().mockResolvedValue({ id: 1 }),
    remove: jest.fn().mockResolvedValue(undefined),
  };
  const user = { id: 1, nomeCompleto: 'C', nomeUsuario: 'c', role: Role.CATADOR };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [VeiculoCatadorController],
      providers: [{ provide: VeiculoCatadorService, useValue: mockService }],
    }).compile();

    controller = module.get<VeiculoCatadorController>(VeiculoCatadorController);
  });

  it('deve delegar CRUD de veículos do catador', async () => {
    await expect(controller.findAllMine(user)).resolves.toEqual([{ id: 1 }]);
    await expect(controller.remove(1, user)).resolves.toBeUndefined();
  });
});
