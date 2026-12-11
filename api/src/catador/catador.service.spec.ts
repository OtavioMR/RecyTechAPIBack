import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, IsNull } from 'typeorm';
import { DadosCatador } from '../dados-catador/entity/dados-catador.entity';
import { Pedido } from '../pedido/entity/pedido.entity';
import { ColetasGateway } from '../realtime/coletas.gateway';
import { RecusaPedido } from '../pedido/entity/recusa-pedido.entity';
import { VeiculoCatador } from '../veiculo-catador/entity/veiculo.entity';
import { CatadorService } from './catador.service';
import { Catador } from './entity/catador.entity';

jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('hashed_pw'),
}));

describe('CatadorService', () => {
  let service: CatadorService;
  const mockCatadorRepo = { findOne: jest.fn(), delete: jest.fn() };
  const mockDadosRepo = { findOne: jest.fn(), createQueryBuilder: jest.fn() };
  const mockUpdateQb = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({}),
  };
  const mockManager = {
    create: jest.fn((_, data) => data),
    save: jest.fn(async (_, entity) => ({ id: 1, ...entity })),
    count: jest.fn().mockResolvedValue(0),
    softDelete: jest.fn().mockResolvedValue({}),
    increment: jest.fn().mockResolvedValue({}),
    createQueryBuilder: jest.fn(() => mockUpdateQb),
  };
  const mockDataSource = {
    transaction: jest.fn(async (cb) => cb(mockManager)),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CatadorService,
        { provide: getRepositoryToken(Catador), useValue: mockCatadorRepo },
        { provide: getRepositoryToken(DadosCatador), useValue: mockDadosRepo },
        { provide: DataSource, useValue: mockDataSource },
        { provide: ColetasGateway, useValue: { disconnectUser: jest.fn() } },
      ],
    }).compile();

    service = module.get<CatadorService>(CatadorService);
  });

  it('deve cadastrar catador e dados 1:1 em transação', async () => {
    mockCatadorRepo.findOne.mockResolvedValue(null);
    mockDadosRepo.findOne.mockResolvedValue(null);

    const res = await service.create({
      nomeCompleto: 'Carlos',
      email: 'carlos@recytech.com',
      senha: 'password123',
    });

    expect(mockDataSource.transaction).toHaveBeenCalled();
    expect(res.email).toBe('carlos@recytech.com');
  });

  it('deve lançar ConflictException para e-mail duplicado', async () => {
    mockDadosRepo.findOne.mockResolvedValue({ id: 2 });
    await expect(
      service.create({
        nomeCompleto: 'Carlos',
        email: 'carlos@recytech.com',
        senha: 'password123',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('deve lançar NotFoundException ao buscar catador inexistente', async () => {
    mockCatadorRepo.findOne.mockResolvedValue(null);
    await expect(service.findOne(99)).rejects.toThrow(NotFoundException);
  });

  it('deve fazer soft delete do catador, devolver pedidos aceitos e preservar histórico', async () => {
    mockCatadorRepo.findOne.mockResolvedValue({ id: 4 });
    mockManager.count.mockResolvedValue(0);

    await service.remove(4);

    expect(mockUpdateQb.execute).toHaveBeenCalled();
    expect(mockManager.softDelete).toHaveBeenCalledWith(DadosCatador, {
      catador: { id: 4 },
      deletedAt: IsNull(),
    });
    expect(mockManager.softDelete).toHaveBeenCalledWith(VeiculoCatador, {
      catador: { id: 4 },
      deletedAt: IsNull(),
    });
    expect(mockManager.softDelete).toHaveBeenCalledWith(RecusaPedido, {
      catador: { id: 4 },
      deletedAt: IsNull(),
    });
    expect(mockManager.softDelete).toHaveBeenCalledWith(Catador, 4);
    expect(mockManager.softDelete).not.toHaveBeenCalledWith(Pedido, expect.anything());
  });

  it('deve bloquear soft delete de catador com coleta a caminho ou em andamento', async () => {
    mockCatadorRepo.findOne.mockResolvedValue({ id: 4 });
    mockManager.count.mockResolvedValue(1);

    await expect(service.remove(4)).rejects.toThrow(ConflictException);
    expect(mockManager.softDelete).not.toHaveBeenCalled();
  });
});
