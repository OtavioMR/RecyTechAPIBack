import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '../auth/enums/role.enum';
import { EnderecoUsuarioController } from './endereco-usuario.controller';
import { EnderecoUsuarioService } from './endereco-usuario.service';

describe('EnderecoUsuarioController', () => {
  let controller: EnderecoUsuarioController;
  const mockService = {
    create: jest.fn().mockResolvedValue({ id: 1 }),
    findByUsuarioId: jest.fn().mockResolvedValue([{ id: 1 }]),
    findOneByOwner: jest.fn().mockResolvedValue({ id: 1 }),
    update: jest.fn().mockResolvedValue({ id: 1, numero: '20' }),
    remove: jest.fn().mockResolvedValue(undefined),
  };
  const user = { id: 1, nomeCompleto: 'A', nomeUsuario: 'a', role: Role.USUARIO };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [EnderecoUsuarioController],
      providers: [{ provide: EnderecoUsuarioService, useValue: mockService }],
    }).compile();

    controller = module.get<EnderecoUsuarioController>(EnderecoUsuarioController);
  });

  it('deve delegar operações de endereço para o morador autenticado', async () => {
    await expect(controller.findAllMine(user)).resolves.toEqual([{ id: 1 }]);
    await expect(controller.findOne(1, user)).resolves.toEqual({ id: 1 });
    await expect(controller.remove(1, user)).resolves.toBeUndefined();
  });
});
