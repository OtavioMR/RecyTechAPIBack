import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '../auth/enums/role.enum';
import { QuantidadeItem } from '../item-pedido/enums/quantidade-item.enum';
import { StatusPedido } from './enums/status-pedido.enum';
import { PedidoController } from './pedido.controller';
import { PedidoService } from './pedido.service';

describe('PedidoController', () => {
  let controller: PedidoController;
  const mockService = {
    create: jest.fn().mockResolvedValue({ id: 1, status: StatusPedido.PENDENTE }),
    findMeusPedidos: jest.fn().mockResolvedValue([{ id: 1 }]),
    findDisponiveisParaCatador: jest.fn().mockResolvedValue([{ id: 1 }]),
    findOneAutorizado: jest.fn().mockResolvedValue({ id: 1 }),
    aceitar: jest.fn().mockResolvedValue({ id: 1, status: StatusPedido.ACEITO }),
    recusar: jest.fn().mockResolvedValue({ message: 'Recusado' }),
    atualizarStatusPorCatador: jest.fn().mockResolvedValue({ id: 1, status: StatusPedido.A_CAMINHO }),
    cancelarPorUsuario: jest.fn().mockResolvedValue({ id: 1, status: StatusPedido.CANCELADO }),
  };
  const morador = { id: 1, nomeCompleto: 'M', nomeUsuario: 'm', role: Role.USUARIO };
  const catador = { id: 2, nomeCompleto: 'C', nomeUsuario: 'c', role: Role.CATADOR };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PedidoController],
      providers: [{ provide: PedidoService, useValue: mockService }],
    }).compile();

    controller = module.get<PedidoController>(PedidoController);
  });

  it('deve delegar criação, aceite e ciclo de status dos pedidos', async () => {
    await expect(
      controller.create(
        { idEndereco: 1, itens: [{ idTipoLixo: 1, quantidade: QuantidadeItem.POUCO }] },
        morador,
      ),
    ).resolves.toEqual({ id: 1, status: StatusPedido.PENDENTE });

    await expect(controller.aceitar(1, catador)).resolves.toEqual({
      id: 1,
      status: StatusPedido.ACEITO,
    });

    await expect(
      controller.atualizarStatus(1, { status: StatusPedido.A_CAMINHO }, catador),
    ).resolves.toEqual({ id: 1, status: StatusPedido.A_CAMINHO });
  });
});
