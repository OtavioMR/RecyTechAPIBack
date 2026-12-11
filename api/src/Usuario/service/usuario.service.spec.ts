import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { DataSource, IsNull } from 'typeorm';
import { DadosUsuario } from '../../Dados-Usuario/entity/dados-usuario.entity';
import { EnderecoUsuario } from '../../endereco-usuario/entity/endereco-usuario.entity';
import { Pedido } from '../../pedido/entity/pedido.entity';
import { ColetasGateway } from '../../realtime/coletas.gateway';
import { Usuario } from '../entity/usuario.entity';
import { UsuarioService } from './usuario.service';

jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('hashed_pw'),
}));

describe('UsuarioService', () => {
  let service: UsuarioService;

  const mockUsuarioRepo = {
    findOne: jest.fn(),
    delete: jest.fn(),
  };
  const mockDadosRepo = {
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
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
        UsuarioService,
        { provide: getRepositoryToken(Usuario), useValue: mockUsuarioRepo },
        { provide: getRepositoryToken(DadosUsuario), useValue: mockDadosRepo },
        { provide: DataSource, useValue: mockDataSource },
        { provide: ColetasGateway, useValue: { disconnectUser: jest.fn() } },
      ],
    }).compile();

    service = module.get<UsuarioService>(UsuarioService);
  });

  it('deve cadastrar usuário e dados em transação com hash bcrypt', async () => {
    mockUsuarioRepo.findOne.mockResolvedValue(null);
    mockDadosRepo.findOne.mockResolvedValue(null);

    const res = await service.create({
      nomeCompleto: 'Maria',
      email: 'maria@recytech.com',
      senha: 'password123',
    });

    expect(bcrypt.hash).toHaveBeenCalledWith('password123', 12);
    expect(mockDataSource.transaction).toHaveBeenCalled();
    expect(res).toEqual({
      id: 1,
      nomeCompleto: 'Maria',
      email: 'maria@recytech.com',
      avatarUrl: null,
    });
  });

  it('deve lançar ConflictException quando e-mail já existe', async () => {
    mockUsuarioRepo.findOne.mockResolvedValue(null);
    mockDadosRepo.findOne.mockResolvedValue({ id: 99 });

    await expect(
      service.create({
        nomeCompleto: 'Maria',
        email: 'dup@recytech.com',
        senha: 'password123',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('deve lançar NotFoundException ao buscar usuário inexistente', async () => {
    mockUsuarioRepo.findOne.mockResolvedValue(null);
    await expect(service.findOne(999)).rejects.toThrow(NotFoundException);
  });

  it('deve fazer soft delete da conta, cancelar pedidos abertos e preservar histórico', async () => {
    mockUsuarioRepo.findOne.mockResolvedValue({ id: 1 });
    mockManager.count.mockResolvedValue(0);

    await service.remove(1);

    expect(mockUpdateQb.execute).toHaveBeenCalled();
    expect(mockManager.softDelete).toHaveBeenCalledWith(DadosUsuario, {
      usuario: { id: 1 },
      deletedAt: IsNull(),
    });
    expect(mockManager.softDelete).toHaveBeenCalledWith(EnderecoUsuario, {
      usuario: { id: 1 },
      deletedAt: IsNull(),
    });
    expect(mockManager.softDelete).toHaveBeenCalledWith(Usuario, 1);
    expect(mockManager.softDelete).not.toHaveBeenCalledWith(Pedido, expect.anything());
  });

  it('deve bloquear soft delete de morador com coleta a caminho ou em andamento', async () => {
    mockUsuarioRepo.findOne.mockResolvedValue({ id: 1 });
    mockManager.count.mockResolvedValue(1);

    await expect(service.remove(1)).rejects.toThrow(ConflictException);
    expect(mockManager.softDelete).not.toHaveBeenCalled();
  });
});
