import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThan, Repository } from 'typeorm';
import { DadosCatador } from '../dados-catador/entity/dados-catador.entity';
import { Pedido } from '../pedido/entity/pedido.entity';
import { RecusaPedido } from '../pedido/entity/recusa-pedido.entity';
import { StatusPedido } from '../pedido/enums/status-pedido.enum';
import {
  mascararPedidoParaCatador,
  removerLocalizacaoDoCatador,
} from '../pedido/pedido-privacy.util';
import { VeiculoCatador } from '../veiculo-catador/entity/veiculo.entity';
import { ColetasGateway, type OnlineCatadorPresence } from './coletas.gateway';
import { calculateDistanceKm, getDispatchConfig } from './geo.util';

const ACTIVE_PICKUP_STATUSES = [
  StatusPedido.ACEITO,
  StatusPedido.A_CAMINHO,
  StatusPedido.EM_COLETA,
];

/**
 * Serviço responsável pelo despacho em ondas progressivas por proximidade (6 km -> 10 km -> 15 km)
 * e pela emissão de eventos em tempo real durante todo o ciclo de vida da coleta.
 */
@Injectable()
export class DespachoService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DespachoService.name);
  private readonly notifiedCatadoresByPedido = new Map<number, Set<number>>();
  private expansionTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly gateway: ColetasGateway,
    @InjectRepository(Pedido)
    private readonly pedidoRepository: Repository<Pedido>,
    @InjectRepository(RecusaPedido)
    private readonly recusaRepository: Repository<RecusaPedido>,
    @InjectRepository(DadosCatador)
    private readonly dadosCatadorRepository: Repository<DadosCatador>,
    @InjectRepository(VeiculoCatador)
    private readonly veiculoRepository: Repository<VeiculoCatador>,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') {
      return;
    }

    this.expansionTimer = setInterval(() => {
      void this.expandirPedidosPendentes().catch((err) => {
        this.logger.warn(`Erro ao expandir raio de pedidos pendentes: ${String(err)}`);
      });
    }, 30_000);
  }

  onModuleDestroy(): void {
    if (this.expansionTimer) {
      clearInterval(this.expansionTimer);
      this.expansionTimer = null;
    }
  }

  /**
   * Despacha um pedido recém-criado (ou devolvido após desistência) para catadores próximos.
   * Se não houver nenhum catador livre e pronto no raio inicial (wave1Km), expande imediatamente para wave2Km.
   */
  async despacharNovoPedido(pedido: Pedido): Promise<void> {
    const config = getDispatchConfig();
    const online = this.gateway.getOnlineCatadores();
    if (online.length === 0) {
      return;
    }

    const { destinatarios, livresProntos } = await this.filtrarCatadoresElegiveis(pedido.id, online);
    if (destinatarios.length === 0) {
      return;
    }

    const pedidoLat = pedido.endereco?.latitude;
    const pedidoLng = pedido.endereco?.longitude;
    const temCoordPedido = pedidoLat != null && pedidoLng != null;

    let raioEfetivo = pedido.raioAtualKm || config.wave1Km;

    if (temCoordPedido) {
      const livresComCoord = livresProntos.filter(
        (c) => c.latitude != null && c.longitude != null,
      );

      if (livresComCoord.length > 0) {
        const algumNaOnda1 = livresComCoord.some(
          (c) => calculateDistanceKm(pedidoLat, pedidoLng, c.latitude!, c.longitude!) <= raioEfetivo,
        );

        if (!algumNaOnda1 && raioEfetivo < config.wave2Km) {
          raioEfetivo = config.wave2Km;
          const agora = new Date();
          pedido.raioAtualKm = raioEfetivo;
          pedido.ultimaExpansaoEm = agora;
          await this.pedidoRepository.update(pedido.id, {
            raioAtualKm: raioEfetivo,
            ultimaExpansaoEm: agora,
          });
        }
      }
    }

    this.emitirPedidoParaElegiveis(pedido, destinatarios, raioEfetivo);
  }

  /**
   * Verifica periodicamente pedidos pendentes cujo tempo de onda venceu e amplia o raio.
   */
  async expandirPedidosPendentes(): Promise<void> {
    const config = getDispatchConfig();
    const pendentes = await this.pedidoRepository.find({
      where: {
        status: StatusPedido.PENDENTE,
        deletedAt: IsNull(),
        raioAtualKm: LessThan(config.wave3Km),
      },
      relations: ['usuario', 'endereco', 'itens', 'itens.tipoLixo'],
    });

    if (pendentes.length === 0) {
      return;
    }

    const online = this.gateway.getOnlineCatadores();
    const agoraMs = Date.now();

    for (const pedido of pendentes) {
      const referencia = (pedido.ultimaExpansaoEm ?? pedido.criadoEm).getTime();
      if (agoraMs - referencia < config.waveIntervalMs) {
        continue;
      }

      const proximoRaio =
        (pedido.raioAtualKm ?? config.wave1Km) < config.wave2Km ? config.wave2Km : config.wave3Km;

      const agora = new Date();
      pedido.raioAtualKm = proximoRaio;
      pedido.ultimaExpansaoEm = agora;

      await this.pedidoRepository.update(pedido.id, {
        raioAtualKm: proximoRaio,
        ultimaExpansaoEm: agora,
      });

      if (online.length > 0) {
        const { destinatarios } = await this.filtrarCatadoresElegiveis(pedido.id, online);
        this.emitirPedidoParaElegiveis(pedido, destinatarios, proximoRaio);
      }
    }
  }

  notificarPedidoAceito(pedido: Pedido, catadorId: number): void {
    this.notifiedCatadoresByPedido.delete(pedido.id);
    this.gateway.emitToOnlineCatadores(
      'pedido:indisponivel',
      { pedidoId: pedido.id, motivo: 'aceito' },
      catadorId,
    );
    this.gateway.emitToUsuario(pedido.usuario.id, 'pedido:atualizado', {
      pedido: removerLocalizacaoDoCatador(pedido),
      evento: 'aceito',
    });
  }

  notificarStatusAtualizado(
    pedido: Pedido,
    evento: 'a_caminho' | 'em_coleta' | 'concluido' | 'cancelado_catador',
  ): void {
    this.gateway.emitToUsuario(pedido.usuario.id, 'pedido:atualizado', {
      pedido: removerLocalizacaoDoCatador(pedido),
      evento,
    });
  }

  async notificarDesistenciaCatador(pedido: Pedido): Promise<void> {
    this.notifiedCatadoresByPedido.delete(pedido.id);
    this.gateway.emitToUsuario(pedido.usuario.id, 'pedido:atualizado', {
      pedido: removerLocalizacaoDoCatador(pedido),
      evento: 'desistencia',
    });
    await this.despacharNovoPedido(pedido);
  }

  notificarCancelamentoMorador(pedido: Pedido, catadorAnteriorId: number | null): void {
    this.notifiedCatadoresByPedido.delete(pedido.id);
    this.gateway.emitToOnlineCatadores('pedido:indisponivel', {
      pedidoId: pedido.id,
      motivo: 'cancelado',
    });

    if (catadorAnteriorId) {
      this.gateway.emitToCatador(catadorAnteriorId, 'pedido:cancelado', {
        pedido: removerLocalizacaoDoCatador(pedido),
        motivo: pedido.motivoCancelamento,
      });
    }
  }

  /** Descarta o estado em memória de despacho de um pedido (aceito, cancelado, removido...). */
  limparEstadoPedido(pedidoId: number): void {
    this.notifiedCatadoresByPedido.delete(pedidoId);
  }

  /**
   * REC-11: emite os mesmos eventos dos fluxos normais quando a administração altera o status
   * de um pedido, e limpa o estado em memória do despacho. `catadorAnteriorId` é o catador
   * vinculado ANTES da alteração (pode ter sido desvinculado ao devolver o pedido ao radar).
   */
  async notificarAlteracaoAdministrativa(
    pedido: Pedido,
    catadorAnteriorId: number | null,
  ): Promise<void> {
    switch (pedido.status) {
      case StatusPedido.PENDENTE:
        if (catadorAnteriorId) {
          this.gateway.emitToCatador(catadorAnteriorId, 'pedido:cancelado', {
            pedido: removerLocalizacaoDoCatador(pedido),
            motivo: 'Coleta devolvida ao radar pela administração',
          });
        }
        await this.notificarDesistenciaCatador(pedido);
        return;
      case StatusPedido.ACEITO:
        if (pedido.catador) {
          this.notificarPedidoAceito(pedido, pedido.catador.id);
        }
        return;
      case StatusPedido.A_CAMINHO:
        this.limparEstadoPedido(pedido.id);
        this.notificarStatusAtualizado(pedido, 'a_caminho');
        return;
      case StatusPedido.EM_COLETA:
        this.limparEstadoPedido(pedido.id);
        this.notificarStatusAtualizado(pedido, 'em_coleta');
        return;
      case StatusPedido.CONCLUIDO:
        this.limparEstadoPedido(pedido.id);
        this.notificarStatusAtualizado(pedido, 'concluido');
        return;
      case StatusPedido.CANCELADO:
        this.notificarCancelamentoMorador(pedido, catadorAnteriorId);
        this.gateway.emitToUsuario(pedido.usuario.id, 'pedido:atualizado', {
          pedido: removerLocalizacaoDoCatador(pedido),
          evento: 'cancelado_admin',
        });
        return;
    }
  }

  private emitirPedidoParaElegiveis(
    pedido: Pedido,
    destinatarios: OnlineCatadorPresence[],
    raioKm: number,
  ): void {
    let notified = this.notifiedCatadoresByPedido.get(pedido.id);
    if (!notified) {
      notified = new Set<number>();
      this.notifiedCatadoresByPedido.set(pedido.id, notified);
    }

    const pedidoLat = pedido.endereco?.latitude;
    const pedidoLng = pedido.endereco?.longitude;
    const temCoordPedido = pedidoLat != null && pedidoLng != null;

    for (const catador of destinatarios) {
      if (notified.has(catador.catadorId)) {
        continue;
      }

      if (temCoordPedido && catador.latitude != null && catador.longitude != null) {
        const distanciaKm = calculateDistanceKm(
          pedidoLat,
          pedidoLng,
          catador.latitude,
          catador.longitude,
        );
        if (distanciaKm > raioKm) {
          continue;
        }

        notified.add(catador.catadorId);
        this.gateway.emitToCatador(catador.catadorId, 'pedido:novo', {
          ...mascararPedidoParaCatador(pedido),
          distanciaKm,
        });
      } else {
        notified.add(catador.catadorId);
        this.gateway.emitToCatador(catador.catadorId, 'pedido:novo', {
          ...mascararPedidoParaCatador(pedido),
          distanciaKm: null,
        });
      }
    }
  }

  private async filtrarCatadoresElegiveis(
    pedidoId: number,
    online: OnlineCatadorPresence[],
  ): Promise<{
    destinatarios: OnlineCatadorPresence[];
    livresProntos: OnlineCatadorPresence[];
  }> {
    const ids = online.map((c) => c.catadorId);

    const [recusas, dadosList, veiculosRows, pedidosAtivos] = await Promise.all([
      this.recusaRepository.find({
        where: { pedido: { id: pedidoId }, deletedAt: IsNull() },
        relations: ['catador'],
      }),
      this.dadosCatadorRepository.find({
        where: { catador: { id: In(ids) }, deletedAt: IsNull() },
        relations: ['catador'],
      }),
      this.veiculoRepository
        .createQueryBuilder('v')
        .select('v.id_catador', 'catadorId')
        .where('v.id_catador IN (:...ids)', { ids })
        .andWhere('v.deleted_at IS NULL')
        .groupBy('v.id_catador')
        .getRawMany<{ catadorId: number }>(),
      this.pedidoRepository
        .createQueryBuilder('p')
        .select('p.id_catador', 'catadorId')
        .where('p.id_catador IN (:...ids)', { ids })
        .andWhere('p.status IN (:...statuses)', { statuses: ACTIVE_PICKUP_STATUSES })
        .andWhere('p.deleted_at IS NULL')
        .getRawMany<{ catadorId: number }>(),
    ]);

    const recusadosSet = new Set(recusas.map((r) => r.catador?.id).filter(Boolean));
    const comTelefoneSet = new Set(
      dadosList
        .filter((d) => Boolean(d.telefone?.trim()) && d.catador?.id)
        .map((d) => d.catador.id),
    );
    const comVeiculoSet = new Set(veiculosRows.map((row) => Number(row.catadorId)));
    const ocupadosSet = new Set(pedidosAtivos.map((row) => Number(row.catadorId)));

    // Só recebem `pedido:novo` catadores aptos: com localização, telefone e veículo.
    const destinatarios = online.filter(
      (c) =>
        !recusadosSet.has(c.catadorId) &&
        c.latitude != null &&
        c.longitude != null &&
        comTelefoneSet.has(c.catadorId) &&
        comVeiculoSet.has(c.catadorId),
    );
    const livresProntos = destinatarios.filter((c) => !ocupadosSet.has(c.catadorId));

    return { destinatarios, livresProntos };
  }
}
