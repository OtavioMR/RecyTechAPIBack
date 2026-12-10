import { Test, TestingModule } from '@nestjs/testing';
import { TipoLixoController } from './tipo-lixo.controller';
import { TipoLixoService } from './tipo-lixo.service';

describe('TipoLixoController', () => {
  let controller: TipoLixoController;
  const mockService = {
    findAllAtivos: jest.fn().mockResolvedValue([{ id: 1, nome: 'Plástico' }]),
    create: jest.fn().mockResolvedValue({ id: 7, nome: 'Baterias' }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [TipoLixoController],
      providers: [{ provide: TipoLixoService, useValue: mockService }],
    }).compile();

    controller = module.get<TipoLixoController>(TipoLixoController);
  });

  it('deve listar tipos ativos e criar nova categoria', async () => {
    await expect(controller.findAll()).resolves.toEqual([{ id: 1, nome: 'Plástico' }]);
    await expect(controller.create({ nome: 'Baterias' })).resolves.toEqual({
      id: 7,
      nome: 'Baterias',
    });
  });
});
