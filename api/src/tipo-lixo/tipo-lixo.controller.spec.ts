import { Test, TestingModule } from '@nestjs/testing';
import { TipoLixoController } from './tipo-lixo.controller';
import { TipoLixoService } from './tipo-lixo.service';

describe('TipoLixoController', () => {
  let controller: TipoLixoController;
  const mockService = {
    findAllAtivos: jest.fn().mockResolvedValue([{ id: 1, nome: 'Plástico' }]),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [TipoLixoController],
      providers: [{ provide: TipoLixoService, useValue: mockService }],
    }).compile();

    controller = module.get<TipoLixoController>(TipoLixoController);
  });

  it('deve listar tipos ativos e não expor criação pública', async () => {
    await expect(controller.findAll()).resolves.toEqual([{ id: 1, nome: 'Plástico' }]);
    expect((controller as unknown as Record<string, unknown>).create).toBeUndefined();
  });
});
