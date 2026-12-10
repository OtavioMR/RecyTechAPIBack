import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { DadosCatador } from '../dados-catador/entity/dados-catador.entity';
import { EnderecoUsuario } from '../endereco-usuario/entity/endereco-usuario.entity';
import { QuantidadeItem } from '../item-pedido/enums/quantidade-item.enum';
import { TipoLixo } from '../tipo-lixo/entity/tipoLixo.entity';
import { VeiculoCatador } from '../veiculo-catador/entity/veiculo.entity';
import { Pedido } from './entity/pedido.entity';
import { RecusaPedido } from './entity/recusa-pedido.entity';
import { StatusPedido } from './enums/status-pedido.enum';
import { PedidoService } from './pedido.service';

describe('PedidoService', () => {
  let service: PedidoService;

  const mockPedidoRepo = { findOne: jest.fn(), save: jest.fn() };
  const mockRecusaRepo = { findOne: jest.fn(), create: jest.fn((d) => d), save: jest.fn() };
  const mockEnderecoRepo = { findOne: jest.fn() };
  const mockTipoLixoRepo = { find: jest.fn() };
  const mockDadosCatadorRepo = { findOne: jest.fn() };
  const mockVeiculoRepo = { count: jest.fn() };

  const mockLockQb = {
    setLock: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    getOne: jest.fn(),
  };
  const mockUpdateQb = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    execute: jest.fn(),
  };
  const mockManager = {
    createQueryBuilder: jest.fn((_, alias?: string) => (alias ? mockLockQb : mockUpdateQb)),
    create: jest.fn((_, d) => d),
    save: jest.fn(async (_, d) => ({ id: 1, ...d })),
    findOne: jest.fn(),
  };
  const mockDataSource = {
    transaction: jest.fn(async (cb) => cb(mockManager)),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PedidoService,
        { provide: getRepositoryToken(Pedido), useValue: mockPedidoRepo },
        { provide: getRepositoryToken(RecusaPedido), useValue: mockRecusaRepo },
        { provide: getRepositoryToken(EnderecoUsuario), useValue: mockEnderecoRepo },
        { provide: getRepositoryToken(TipoLixo), useValue: mockTipoLixoRepo },
        { provide: getRepositoryToken(DadosCatador), useValue: mockDadosCatadorRepo },
        { provide: getRepositoryToken(VeiculoCatador), useValue: mockVeiculoRepo },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<PedidoService>(PedidoService);
  });

  it('deve bloquear criação de pedido para endereço de outro morador', async () => {
    mockEnderecoRepo.findOne.mockResolvedValue({ id: 1, usuario: { id: 99 } });

    await expect(
      service.create(
        { idEndereco: 1, itens: [{ idTipoLixo: 1, quantidade: QuantidadeItem.POUCO }] },
        1,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('deve rejeitar tipos de lixo duplicados no mesmo pedido', async () => {
    mockEnderecoRepo.findOne.mockResolvedValue({ id: 1, usuario: { id: 1 } });

    await expect(
      service.create(
        {
          idEndereco: 1,
          itens: [
            { idTipoLixo: 1, quantidade: QuantidadeItem.POUCO },
            { idTipoLixo: 1, quantidade: QuantidadeItem.MUITO },
          ],
        },
        1,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('deve impedir aceite se catador não tiver telefone ou veículo cadastrado', async () => {
    mockDadosCatadorRepo.findOne.mockResolvedValue({ id: 1, telefone: null });
    await expect(service.aceitar(10, 5)).rejects.toThrow(BadRequestException);

    mockDadosCatadorRepo.findOne.mockResolvedValue({ id: 1, telefone: '11999990000' });
    mockVeiculoRepo.count.mockResolvedValue(0);
    await expect(service.aceitar(10, 5)).rejects.toThrow(BadRequestException);
  });

  it('deve lançar ConflictException (409) se pedido já foi aceito por outro catador', async () => {
    mockDadosCatadorRepo.findOne.mockResolvedValue({ id: 1, telefone: '11999990000' });
    mockVeiculoRepo.count.mockResolvedValue(1);
    mockLockQb.getOne.mockResolvedValue({ id: 10, status: StatusPedido.ACEITO });

    await expect(service.aceitar(10, 5)).rejects.toThrow(ConflictException);
  });

  it('deve rejeitar transição de status inválida pelo catador', async () => {
    mockPedidoRepo.findOne.mockResolvedValue({
      id: 10,
      status: StatusPedido.ACEITO,
      catador: { id: 5 },
      usuario: { id: 1 },
    });

    await expect(
      service.atualizarStatusPorCatador(10, { status: StatusPedido.CONCLUIDO }, 5),
    ).rejects.toThrow(BadRequestException);
  });
});
