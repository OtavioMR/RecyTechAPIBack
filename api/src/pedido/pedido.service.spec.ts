import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Catador } from '../catador/entity/catador.entity';
import { DadosCatador } from '../dados-catador/entity/dados-catador.entity';
import { EnderecoUsuario } from '../endereco-usuario/entity/endereco-usuario.entity';
import { QuantidadeItem } from '../item-pedido/enums/quantidade-item.enum';
import { TipoLixo } from '../tipo-lixo/entity/tipoLixo.entity';
import { VeiculoCatador } from '../veiculo-catador/entity/veiculo.entity';
import { Pedido } from './entity/pedido.entity';
import { RecusaPedido } from './entity/recusa-pedido.entity';
import { StatusPedido } from './enums/status-pedido.enum';
import { MAX_PEDIDOS_PENDENTES_POR_MORADOR, PedidoService } from './pedido.service';

describe('PedidoService', () => {
  let service: PedidoService;

  const mockPedidoRepo = {
    findOne: jest.fn(),
    save: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const mockRecusaRepo = { findOne: jest.fn(), create: jest.fn((d) => d), save: jest.fn() };
  const mockEnderecoRepo = { findOne: jest.fn() };
  const mockTipoLixoRepo = { find: jest.fn() };
  const mockDadosCatadorRepo = { findOne: jest.fn() };
  const mockVeiculoRepo = { count: jest.fn() };
  const mockCatadorRepo = { findOne: jest.fn() };

  const mockLockQb = {
    select: jest.fn().mockReturnThis(),
    setLock: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getOne: jest.fn(),
    getCount: jest.fn().mockResolvedValue(0),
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
    count: jest.fn().mockResolvedValue(0),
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
        { provide: getRepositoryToken(Catador), useValue: mockCatadorRepo },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<PedidoService>(PedidoService);
  });

  it('deve responder 404 (e não 403) ao criar pedido com endereço de outro morador', async () => {
    mockEnderecoRepo.findOne.mockResolvedValue({ id: 1, usuario: { id: 99 } });

    await expect(
      service.create(
        { idEndereco: 1, itens: [{ idTipoLixo: 1, quantidade: QuantidadeItem.POUCO }] },
        1,
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('deve responder 409 ao criar o 4º pedido pendente do morador', async () => {
    mockEnderecoRepo.findOne.mockResolvedValue({ id: 1, usuario: { id: 1 } });
    mockTipoLixoRepo.find.mockResolvedValue([{ id: 1 }]);
    mockManager.count.mockResolvedValueOnce(MAX_PEDIDOS_PENDENTES_POR_MORADOR);

    await expect(
      service.create(
        { idEndereco: 1, itens: [{ idTipoLixo: 1, quantidade: QuantidadeItem.POUCO }] },
        1,
      ),
    ).rejects.toThrow(ConflictException);
    expect(mockManager.save).not.toHaveBeenCalled();
  });

  it('deve gravar snapshot do endereço no pedido criado', async () => {
    mockEnderecoRepo.findOne.mockResolvedValue({ id: 7, usuario: { id: 1 } });
    mockTipoLixoRepo.find.mockResolvedValue([{ id: 1 }]);
    mockLockQb.getOne
      .mockResolvedValueOnce({ id: 1 }) // lock do morador
      .mockResolvedValueOnce({
        id: 7,
        logradouro: 'Rua A',
        numero: '10',
        complemento: null,
        bairro: 'Centro',
        cidade: 'SP',
        estado: 'SP',
        cep: '01001000',
        apelido: null,
        favorito: false,
        latitude: -23.5,
        longitude: -46.6,
      });
    mockPedidoRepo.findOne.mockResolvedValue({ id: 1, usuario: { id: 1 }, endereco: {} });

    await service.create(
      { idEndereco: 7, itens: [{ idTipoLixo: 1, quantidade: QuantidadeItem.POUCO }] },
      1,
    );

    expect(mockManager.create).toHaveBeenCalledWith(
      Pedido,
      expect.objectContaining({
        enderecoSnapshot: expect.objectContaining({ id: 7, logradouro: 'Rua A', cidade: 'SP' }),
      }),
    );
  });

  it('deve responder 404 (e não 403) quando catador atualiza status de coleta de outro catador', async () => {
    mockPedidoRepo.findOne.mockResolvedValue({
      id: 10,
      status: StatusPedido.ACEITO,
      catador: { id: 99 },
      usuario: { id: 1 },
    });
    await expect(
      service.atualizarStatusPorCatador(10, { status: StatusPedido.A_CAMINHO }, 5),
    ).rejects.toThrow(NotFoundException);
  });

  it('deve responder 404 (e não 403) ao cancelar pedido de outro morador', async () => {
    mockPedidoRepo.findOne.mockResolvedValue({ id: 10, status: StatusPedido.PENDENTE, usuario: { id: 99 } });
    await expect(service.cancelarPorUsuario(10, {}, 1)).rejects.toThrow(NotFoundException);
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
    mockCatadorRepo.findOne.mockResolvedValue({ id: 5, latitude: -23.55, longitude: -46.63 });
    // 1ª chamada: lock do catador; 2ª: lock do pedido (já aceito por outro).
    mockLockQb.getOne
      .mockResolvedValueOnce({ id: 5 })
      .mockResolvedValueOnce({ id: 10, status: StatusPedido.ACEITO });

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

  it('deve impedir que catador aceite uma segunda coleta enquanto já tem uma ativa', async () => {
    mockDadosCatadorRepo.findOne.mockResolvedValue({ id: 1, telefone: '11999990000' });
    mockVeiculoRepo.count.mockResolvedValue(1);
    mockCatadorRepo.findOne.mockResolvedValue({ id: 5, latitude: -23.55, longitude: -46.63 });
    mockLockQb.getOne.mockResolvedValueOnce({ id: 5 });
    mockLockQb.getCount.mockResolvedValueOnce(1);

    await expect(service.aceitar(10, 5)).rejects.toThrow(ConflictException);
  });

  it('deve filtrar pedidos fora do raioAtualKm e ordenar disponíveis por distância crescente', async () => {
    mockCatadorRepo.findOne.mockResolvedValue({
      id: 5,
      latitude: -23.55052,
      longitude: -46.633308,
    });
    mockDadosCatadorRepo.findOne.mockResolvedValue({ id: 1, telefone: '11999990000' });
    mockVeiculoRepo.count.mockResolvedValue(1);

    const pedidoLonge = {
      id: 1,
      criadoEm: new Date('2026-12-10T10:00:00Z'),
      raioAtualKm: 6,
      endereco: { latitude: -23.7, longitude: -46.8 }, // > 20 km
    };
    const pedidoMedio = {
      id: 2,
      criadoEm: new Date('2026-12-10T10:01:00Z'),
      raioAtualKm: 6,
      endereco: { latitude: -23.57, longitude: -46.65 }, // ~2.7 km
    };
    const pedidoPerto = {
      id: 3,
      criadoEm: new Date('2026-12-10T10:02:00Z'),
      raioAtualKm: 6,
      endereco: { latitude: -23.552, longitude: -46.634 }, // ~0.18 km
    };

    const qbMock = {
      withDeleted: jest.fn().mockReturnThis(),
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      setParameter: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([pedidoLonge, pedidoMedio, pedidoPerto]),
    };
    mockPedidoRepo.createQueryBuilder.mockReturnValue(qbMock);

    const disponiveis = await service.findDisponiveisParaCatador(5);
    expect(disponiveis.total).toBe(2);
    expect(disponiveis.itens.map((p) => p.id)).toEqual([3, 2]);
    expect(disponiveis.itens[0].distanciaKm).toBeLessThan(disponiveis.itens[1].distanciaKm!);
  });

  it('deve retornar lista vazia para catador sem localização, telefone ou veículo', async () => {
    mockCatadorRepo.findOne.mockResolvedValue({ id: 5, latitude: null, longitude: null });
    mockDadosCatadorRepo.findOne.mockResolvedValue({ id: 1, telefone: '11999990000' });
    mockVeiculoRepo.count.mockResolvedValue(1);
    await expect(service.findDisponiveisParaCatador(5)).resolves.toEqual({ itens: [], total: 0 });
    expect(mockPedidoRepo.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('deve rejeitar aceite de catador sem localização', async () => {
    mockDadosCatadorRepo.findOne.mockResolvedValue({ id: 1, telefone: '11999990000' });
    mockVeiculoRepo.count.mockResolvedValue(1);
    mockCatadorRepo.findOne.mockResolvedValue({ id: 5, latitude: null, longitude: null });
    await expect(service.aceitar(10, 5)).rejects.toThrow(BadRequestException);
  });
});
