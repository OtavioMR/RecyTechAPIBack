import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { TipoLixo } from './entity/tipoLixo.entity';
import { TipoLixoService } from './tipo-lixo.service';

describe('TipoLixoService', () => {
  let service: TipoLixoService;

  const mockQb = {
    where: jest.fn().mockReturnThis(),
    getOne: jest.fn(),
  };

  const mockRepo = {
    count: jest.fn(),
    create: jest.fn((data) => data),
    save: jest.fn(async (data) => data),
    find: jest.fn(),
    createQueryBuilder: jest.fn(() => mockQb),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TipoLixoService,
        { provide: getRepositoryToken(TipoLixo), useValue: mockRepo },
      ],
    }).compile();

    service = module.get<TipoLixoService>(TipoLixoService);
  });

  it('deve executar seed automático no boot quando a tabela estiver vazia', async () => {
    mockRepo.count.mockResolvedValue(0);
    await service.onModuleInit();
    expect(mockRepo.save).toHaveBeenCalledTimes(1);
  });

  it('não deve duplicar seed quando já houver registros', async () => {
    mockRepo.count.mockResolvedValue(6);
    await service.onModuleInit();
    expect(mockRepo.save).not.toHaveBeenCalled();
  });

  it('deve impedir cadastro de tipo de lixo duplicado', async () => {
    mockQb.getOne.mockResolvedValue({ id: 1, nome: 'Plástico' });
    await expect(service.create({ nome: 'Plástico' })).rejects.toThrow(ConflictException);
  });
});
