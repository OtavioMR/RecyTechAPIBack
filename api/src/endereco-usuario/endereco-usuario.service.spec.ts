import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EnderecoUsuarioService } from './endereco-usuario.service';
import { EnderecoUsuario } from './entity/endereco-usuario.entity';

describe('EnderecoUsuarioService', () => {
  let service: EnderecoUsuarioService;
  const mockRepo = {
    create: jest.fn((data) => data),
    save: jest.fn(async (e) => ({ id: 1, ...e })),
    find: jest.fn(),
    findOne: jest.fn(),
    remove: jest.fn(),
    softRemove: jest.fn(),
  };
  const mockLockQb = {
    setLock: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getOne: jest.fn(),
  };
  const mockManager = {
    createQueryBuilder: jest.fn(() => mockLockQb),
    count: jest.fn().mockResolvedValue(0),
    save: jest.fn(async (_, e) => e),
    softRemove: jest.fn(async (_, e) => e),
  };
  const mockDataSource = { transaction: jest.fn(async (cb) => cb(mockManager)) };

  const enderecoBase = () => ({
    id: 5,
    logradouro: 'Rua A',
    numero: '10',
    complemento: null,
    bairro: 'Centro',
    cidade: 'São Paulo',
    estado: 'SP',
    cep: '01001-000',
    apelido: null,
    favorito: false,
    latitude: null,
    longitude: null,
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    mockManager.count.mockResolvedValue(0);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EnderecoUsuarioService,
        { provide: getRepositoryToken(EnderecoUsuario), useValue: mockRepo },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<EnderecoUsuarioService>(EnderecoUsuarioService);
  });

  it('deve cadastrar endereço normalizando UF para maiúsculas', async () => {
    const res = await service.create(
      {
        logradouro: 'Rua A',
        numero: '10',
        bairro: 'Centro',
        cidade: 'São Paulo',
        estado: 'sp',
        cep: '01001-000',
      },
      7,
    );

    expect(res.estado).toBe('SP');
    expect(res.usuario).toEqual({ id: 7 });
  });

  it('deve responder 404 (e não 403) ao acessar endereço de outro morador', async () => {
    mockRepo.findOne.mockResolvedValue({ id: 5, usuario: { id: 99 } });
    await expect(service.findOneByOwner(5, 1)).rejects.toThrow(NotFoundException);
  });

  it('deve lançar NotFoundException quando endereço não existir', async () => {
    mockRepo.findOne.mockResolvedValue(null);
    await expect(service.findOneByOwner(999, 1)).rejects.toThrow(NotFoundException);
  });

  it('deve realizar soft delete ao remover endereço do morador sem pedido ativo', async () => {
    const endereco = enderecoBase();
    mockLockQb.getOne.mockResolvedValue(endereco);

    await service.remove(5, 7);

    expect(mockManager.softRemove).toHaveBeenCalledWith(EnderecoUsuario, endereco);
    expect(mockRepo.remove).not.toHaveBeenCalled();
  });

  it('deve bloquear (409) remoção de endereço vinculado a pedido ativo', async () => {
    mockLockQb.getOne.mockResolvedValue(enderecoBase());
    mockManager.count.mockResolvedValue(1);

    await expect(service.remove(5, 7)).rejects.toThrow(ConflictException);
    expect(mockManager.softRemove).not.toHaveBeenCalled();
  });

  it('deve bloquear (409) alteração de localização com pedido ativo, mas permitir favorito', async () => {
    mockManager.count.mockResolvedValue(1);

    mockLockQb.getOne.mockResolvedValue(enderecoBase());
    await expect(service.update(5, { logradouro: 'Rua B' }, 7)).rejects.toThrow(ConflictException);

    mockLockQb.getOne.mockResolvedValue(enderecoBase());
    await expect(service.update(5, { favorito: true }, 7)).resolves.toMatchObject({ favorito: true });
  });

  it('deve responder 404 ao editar endereço inexistente ou de outro morador', async () => {
    mockLockQb.getOne.mockResolvedValue(null);
    await expect(service.update(5, { logradouro: 'X' }, 7)).rejects.toThrow(NotFoundException);
  });
});
