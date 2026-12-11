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
    // REC-20: descarta estado em memória de pedidos que já não estão pendentes (evita vazamento).
    await this.podarEstadoPedidos();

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

    const agoraMs = Date.now();
    const vencidos = pendentes.filter((pedido) => {
      const referencia = (pedido.ultimaExpansaoEm ?? pedido.criadoEm).getTime();
      return agoraMs - referencia >= config.waveIntervalMs;
    });
    if (vencidos.length === 0) {
      return;
    }

    // REC-20: atualiza os raios em lote (no máximo 2 UPDATEs, um por raio de destino).
    const agora = new Date();
    const idsPorRaio = new Map<number, number[]>();
    const raioDoVencido = new Map<number, number>();
    for (const pedido of vencidos) {
      const proximoRaio =
        (pedido.raioAtualKm ?? config.wave1Km) < config.wave2Km ? config.wave2Km : config.wave3Km;
      raioDoVencido.set(pedido.id, proximoRaio);
      idsPorRaio.set(proximoRaio, [...(idsPorRaio.get(proximoRaio) ?? []), pedido.id]);
      pedido.raioAtualKm = proximoRaio;
      pedido.ultimaExpansaoEm = agora;
    }
    for (const [raio, ids] of idsPorRaio) {
      await this.pedidoRepository.update({ id: In(ids) }, { raioAtualKm: raio, ultimaExpansaoEm: agora });
    }

    const online = this.gateway.getOnlineCatadores();
    if (online.length === 0) {
      return;
    }

    // REC-20: elegibilidade dos catadores (telefone/veículo/ocupado) e recusas carregadas uma única
    // vez para todos os pedidos, em vez de 4 consultas por pedido (N+1).
    const base = await this.carregarBaseElegibilidade(online);
    const recusasPorPedido = await this.carregarRecusasPorPedido(vencidos.map((p) => p.id));
    for (const pedido of vencidos) {
      const { destinatarios } = this.calcularElegiveis(
        online,
        base,
        recusasPorPedido.get(pedido.id) ?? new Set<number>(),
      );
      this.emitirPedidoParaElegiveis(pedido, destinatarios, raioDoVencido.get(pedido.id)!);
    }
  }

  /**
   * REC-20: remove de `notifiedCatadoresByPedido` os pedidos que não estão mais `pendente`
   * (aceitos, cancelados por morador/admin, conta encerrada, removidos...).
   */
  async podarEstadoPedidos(): Promise<void> {
    const ids = [...this.notifiedCatadoresByPedido.keys()];
    if (ids.length === 0) {
      return;
    }
    const pendentes = await this.pedidoRepository.find({
      select: { id: true },
      where: { id: In(ids), status: StatusPedido.PENDENTE, deletedAt: IsNull() },
      loadEagerRelations: false,
    });
    const aindaPendentes = new Set(pendentes.map((p) => p.id));
    for (const id of ids) {
      if (!aindaPendentes.has(id)) {
        this.notifiedCatadoresByPedido.delete(id);
      }
    }
  }

  /** Tamanho do estado em memória do despacho (diagnóstico/testes). */
  get pedidosComEstadoEmMemoria(): number {
    return this.notifiedCatadoresByPedido.size;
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
    const [base, recusas] = await Promise.all([
      this.carregarBaseElegibilidade(online),
      this.carregarRecusasPorPedido([pedidoId]),
    ]);
    return this.calcularElegiveis(online, base, recusas.get(pedidoId) ?? new Set<number>());
  }

  /** Recusas ativas agrupadas por pedido, em uma única consulta. */
  private async carregarRecusasPorPedido(pedidoIds: number[]): Promise<Map<number, Set<number>>> {
    const resultado = new Map<number, Set<number>>();
    if (pedidoIds.length === 0) {
      return resultado;
    }
    const recusas = await this.recusaRepository
      .createQueryBuilder('r')
      .select('r.id_pedido', 'pedidoId')
      .addSelect('r.id_catador', 'catadorId')
      .where('r.id_pedido IN (:...pedidoIds)', { pedidoIds })
      .andWhere('r.deleted_at IS NULL')
      .getRawMany<{ pedidoId: number; catadorId: number }>();
    for (const r of recusas) {
      const pedidoId = Number(r.pedidoId);
      const set = resultado.get(pedidoId) ?? new Set<number>();
      set.add(Number(r.catadorId));
      resultado.set(pedidoId, set);
    }
    return resultado;
  }

  /** Dados que independem do pedido: quem tem telefone, veículo e quem já está em coleta. */
  private async carregarBaseElegibilidade(online: OnlineCatadorPresence[]): Promise<{
    comTelefoneSet: Set<number>;
    comVeiculoSet: Set<number>;
    ocupadosSet: Set<number>;
  }> {
    const ids = online.map((c) => c.catadorId);

    const [dadosList, veiculosRows, pedidosAtivos] = await Promise.all([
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

    const comTelefoneSet = new Set(
      dadosList
        .filter((d) => Boolean(d.telefone?.trim()) && d.catador?.id)
        .map((d) => d.catador.id),
    );
    const comVeiculoSet = new Set(veiculosRows.map((row) => Number(row.catadorId)));
    const ocupadosSet = new Set(pedidosAtivos.map((row) => Number(row.catadorId)));

    return { comTelefoneSet, comVeiculoSet, ocupadosSet };
  }

  private calcularElegiveis(
    online: OnlineCatadorPresence[],
    base: { comTelefoneSet: Set<number>; comVeiculoSet: Set<number>; ocupadosSet: Set<number> },
    recusadosSet: Set<number>,
  ): {
    destinatarios: OnlineCatadorPresence[];
    livresProntos: OnlineCatadorPresence[];
  } {
    const { comTelefoneSet, comVeiculoSet, ocupadosSet } = base;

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
