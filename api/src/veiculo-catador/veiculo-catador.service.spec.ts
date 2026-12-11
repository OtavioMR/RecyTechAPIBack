import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { VeiculoCatador } from './entity/veiculo.entity';
import { VeiculoCatadorService } from './veiculo-catador.service';

describe('VeiculoCatadorService', () => {
  let service: VeiculoCatadorService;
  const mockRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn((data) => data),
    save: jest.fn(async (e) => ({ id: 1, ...e })),
    remove: jest.fn(),
    softRemove: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VeiculoCatadorService,
        { provide: getRepositoryToken(VeiculoCatador), useValue: mockRepo },
      ],
    }).compile();

    service = module.get<VeiculoCatadorService>(VeiculoCatadorService);
  });

  it('deve normalizar placa para maiúsculas ao cadastrar veículo', async () => {
    mockRepo.findOne.mockResolvedValue(null);
    const res = await service.create({ placa: 'abc1d23', modelo: 'Fiorino', porte: 'medio' }, 3);
    expect(res.placa).toBe('ABC1D23');
  });

  it('deve impedir cadastro de placa duplicada', async () => {
    mockRepo.findOne.mockResolvedValue({ id: 10, placa: 'ABC1D23' });
    await expect(
      service.create({ placa: 'ABC1D23', modelo: 'Fiorino', porte: 'medio' }, 3),
    ).rejects.toThrow(ConflictException);
  });

  it('deve responder 404 (e não 403) para veículo de outro catador', async () => {
    mockRepo.findOne.mockResolvedValue({ id: 10, catador: { id: 99 } });
    await expect(service.findOneByOwner(10, 3)).rejects.toThrow(NotFoundException);
  });

  it('deve realizar soft delete ao remover veículo do catador', async () => {
    const veiculo = { id: 10, catador: { id: 3 } };
    mockRepo.findOne.mockResolvedValue(veiculo);

    await service.remove(10, 3);

    expect(mockRepo.softRemove).toHaveBeenCalledWith(veiculo);
    expect(mockRepo.remove).not.toHaveBeenCalled();
  });
});
