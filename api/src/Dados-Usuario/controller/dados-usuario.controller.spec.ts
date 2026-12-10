import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '../../auth/enums/role.enum';
import { DadosUsuarioService } from '../service/dados-usuario.service';
import { DadosUsuarioController } from './dados-usuario.controller';

describe('DadosUsuarioController', () => {
  let controller: DadosUsuarioController;
  const mockService = {
    findByUsuarioId: jest.fn().mockResolvedValue({ id: 1, telefone: '11999990000' }),
    updateDados: jest.fn().mockResolvedValue({ id: 1, telefone: '11988887777' }),
  };
  const user = { id: 1, nomeCompleto: 'A', nomeUsuario: 'a', role: Role.USUARIO };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [DadosUsuarioController],
      providers: [{ provide: DadosUsuarioService, useValue: mockService }],
    }).compile();

    controller = module.get<DadosUsuarioController>(DadosUsuarioController);
  });

  it('deve consultar e atualizar dados do morador autenticado', async () => {
    await expect(controller.findMe(user)).resolves.toEqual({ id: 1, telefone: '11999990000' });
    await expect(controller.updateMe({ telefone: '11988887777' }, user)).resolves.toEqual({
      id: 1,
      telefone: '11988887777',
    });
  });
});
