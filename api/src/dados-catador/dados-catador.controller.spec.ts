import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '../auth/enums/role.enum';
import { DadosCatadorController } from './dados-catador.controller';
import { DadosCatadorService } from './dados-catador.service';

describe('DadosCatadorController', () => {
  let controller: DadosCatadorController;
  const mockService = {
    findByCatadorId: jest.fn().mockResolvedValue({ id: 1, telefone: '11999998888' }),
    atualizarDados: jest.fn().mockResolvedValue({ id: 1, telefone: '11977776666' }),
  };
  const user = { id: 1, nomeCompleto: 'C', nomeUsuario: 'c', role: Role.CATADOR };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [DadosCatadorController],
      providers: [{ provide: DadosCatadorService, useValue: mockService }],
    }).compile();

    controller = module.get<DadosCatadorController>(DadosCatadorController);
  });

  it('deve consultar e atualizar dados de contato do catador', async () => {
    await expect(controller.findMe(user)).resolves.toEqual({ id: 1, telefone: '11999998888' });
    await expect(controller.atualizarDados({ telefone: '11977776666' }, user)).resolves.toEqual({
      id: 1,
      telefone: '11977776666',
    });
  });
});
