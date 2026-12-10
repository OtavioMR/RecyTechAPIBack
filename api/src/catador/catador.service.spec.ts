import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { DadosCatador } from '../dados-catador/entity/dados-catador.entity';
import { CatadorService } from './catador.service';
import { Catador } from './entity/catador.entity';

jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('hashed_pw'),
}));

describe('CatadorService', () => {
  let service: CatadorService;
  const mockCatadorRepo = { findOne: jest.fn(), delete: jest.fn() };
  const mockDadosRepo = { findOne: jest.fn(), createQueryBuilder: jest.fn() };
  const mockManager = {
    create: jest.fn((_, data) => data),
    save: jest.fn(async (_, entity) => ({ id: 1, ...entity })),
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
      ],
    }).compile();

    service = module.get<CatadorService>(CatadorService);
  });

  it('deve cadastrar catador e dados 1:1 em transação', async () => {
    mockCatadorRepo.findOne.mockResolvedValue(null);
    mockDadosRepo.findOne.mockResolvedValue(null);

    const res = await service.create({
      nomeCompleto: 'Carlos',
      nomeUsuario: 'carlos',
      email: 'carlos@recytech.com',
      senha: 'password123',
    });

    expect(mockDataSource.transaction).toHaveBeenCalled();
    expect(res.email).toBe('carlos@recytech.com');
  });

  it('deve lançar ConflictException para nomeUsuario duplicado', async () => {
    mockCatadorRepo.findOne.mockResolvedValue({ id: 2 });
    await expect(
      service.create({
        nomeCompleto: 'Carlos',
        nomeUsuario: 'carlos',
        email: 'carlos@recytech.com',
        senha: 'password123',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('deve lançar NotFoundException ao buscar catador inexistente', async () => {
    mockCatadorRepo.findOne.mockResolvedValue(null);
    await expect(service.findOne(99)).rejects.toThrow(NotFoundException);
  });
});
