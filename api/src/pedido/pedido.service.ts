import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { DataSource, In, IsNull, QueryFailedError, Repository } from 'typeorm';
import { type Paginado, resolverPaginacao } from '../common/dto/paginacao-query.dto';
import { Role } from '../auth/enums/role.enum';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { Catador } from '../catador/entity/catador.entity';
import { DadosCatador } from '../dados-catador/entity/dados-catador.entity';
import { EnderecoUsuario } from '../endereco-usuario/entity/endereco-usuario.entity';
import { ItemPedido } from '../item-pedido/entity/itemPedido.entity';
import { DespachoService } from '../realtime/despacho.service';
import { calculateDistanceKm, getDispatchConfig } from '../realtime/geo.util';
import { TipoLixo } from '../tipo-lixo/entity/tipoLixo.entity';
import { Usuario } from '../Usuario/entity/usuario.entity';
import { VeiculoCatador } from '../veiculo-catador/entity/veiculo.entity';
import { CancelarPedidoDto } from './dto/cancelar-pedido.dto';
import { CreatePedidoDto } from './dto/create-Pedido.dto';
import { UpdateStatusPedidoDto } from './dto/update-status-pedido.dto';
import { Pedido } from './entity/pedido.entity';
import { RecusaPedido } from './entity/recusa-pedido.entity';
import { StatusPedido } from './enums/status-pedido.enum';
import { criarSnapshotEndereco } from './endereco-snapshot';
import { mascararPedidoParaCatador, removerAvatarDoPedido } from './pedido-privacy.util';

/** REC-19: máximo de pedidos `pendente` simultâneos por morador. */
export const MAX_PEDIDOS_PENDENTES_POR_MORADOR = 3;

/** SQLSTATE do PostgreSQL para violação de unicidade. */
const PG_UNIQUE_VIOLATION = '23505';

function violouUnicidade(err: unknown): boolean {
  return (
    err instanceof QueryFailedError &&
    (err.driverError as { code?: string } | undefined)?.code === PG_UNIQUE_VIOLATION
  );
}

/** Pedido pendente visto por um catador que ainda não o aceitou (payload reduzido). */
export type PedidoDisponivel = ReturnType<typeof mascararPedidoParaCatador> & {
  distanciaKm: number | null;
};

/**
 * Serviço central do domínio de coletas (`Pedido`), implementando:
 * - Máquina de estados estilo Uber/99;
 * - Lock pessimista (`SELECT ... FOR UPDATE`) para zero condições de corrida no aceite;
 * - Recusas individuais por catador sem cancelar o pedido para os demais.
 */
@Injectable()
export class PedidoService {
  constructor(
    @InjectRepository(Pedido)
    private readonly pedidoRepository: Repository<Pedido>,
    @InjectRepository(RecusaPedido)
    private readonly recusaRepository: Repository<RecusaPedido>,
    @InjectRepository(EnderecoUsuario)
    private readonly enderecoRepository: Repository<EnderecoUsuario>,
    @InjectRepository(TipoLixo)
    private readonly tipoLixoRepository: Repository<TipoLixo>,
    @InjectRepository(DadosCatador)
    private readonly dadosCatadorRepository: Repository<DadosCatador>,
    @InjectRepository(VeiculoCatador)
    private readonly veiculoRepository: Repository<VeiculoCatador>,
    @InjectRepository(Catador)
    private readonly catadorRepository: Repository<Catador>,
    private readonly dataSource: DataSource,
    @Optional()
    private readonly despachoService?: DespachoService,
  ) {}

  /**
   * Cria um novo pedido de coleta para o Morador autenticado dentro de uma transação.
   */
  async create(dto: CreatePedidoDto, usuarioId: number): Promise<Pedido> {
    const endereco = await this.enderecoRepository.findOne({
      where: { id: dto.idEndereco },
      relations: ['usuario'],
    });

    // REC-15: endereço inexistente e endereço de outro morador são indistinguíveis (404).
    if (!endereco || endereco.usuario?.id !== usuarioId) {
      throw new NotFoundException('Endereço de coleta não encontrado.');
    }

    const tipoIds = dto.itens.map((item) => item.idTipoLixo);
    const tiposUnicos = new Set(tipoIds);
    if (tiposUnicos.size !== tipoIds.length) {
      throw new BadRequestException('Não informe tipos de lixo repetidos no mesmo pedido.');
    }

    const tiposEncontrados = await this.tipoLixoRepository.find({
      where: { id: In(tipoIds), ativo: true },
    });

    if (tiposEncontrados.length !== tipoIds.length) {
      throw new BadRequestException(
        'Um ou mais tipos de lixo informados não existem ou estão inativos.',
      );
    }

    const mapaTipos = new Map(tiposEncontrados.map((t) => [t.id, t]));

    const { wave1Km } = getDispatchConfig();

    const pedidoId = await this.dataSource.transaction(async (manager) => {
      // REC-19: serializa as criações do MESMO morador para o limite de pendentes valer sob concorrência.
      await manager
        .createQueryBuilder(Usuario, 'usuario')
        .select('usuario.id')
        .setLock('pessimistic_write')
        .where('usuario.id = :usuarioId', { usuarioId })
        .getOne();

      const pendentes = await manager.count(Pedido, {
        where: { usuario: { id: usuarioId }, status: StatusPedido.PENDENTE },
      });
      if (pendentes >= MAX_PEDIDOS_PENDENTES_POR_MORADOR) {
        throw new ConflictException(
          `Você já possui ${MAX_PEDIDOS_PENDENTES_POR_MORADOR} pedidos pendentes. Aguarde o atendimento ou cancele um deles.`,
        );
      }

      // REC-23: trava o endereço (impede edição/exclusão concorrente) e grava o snapshot atual.
      const enderecoAtual = await manager
        .createQueryBuilder(EnderecoUsuario, 'endereco')
        .setLock('pessimistic_read')
        .where('endereco.id = :enderecoId', { enderecoId: endereco.id })
        .getOne();
      if (!enderecoAtual) {
        throw new NotFoundException('Endereço de coleta não encontrado.');
      }

      const novoPedido = manager.create(Pedido, {
        status: StatusPedido.PENDENTE,
        observacao: dto.observacao ?? null,
        raioAtualKm: wave1Km,
        ultimaExpansaoEm: null,
        usuario: { id: usuarioId } as Usuario,
        endereco: enderecoAtual,
        enderecoSnapshot: criarSnapshotEndereco(enderecoAtual),
      });

      const pedidoSalvo = await manager.save(Pedido, novoPedido);

      const itens = dto.itens.map((itemDto) =>
        manager.create(ItemPedido, {
          quantidade: itemDto.quantidade,
          tipoLixo: mapaTipos.get(itemDto.idTipoLixo),
          pedido: pedidoSalvo,
        }),
      );

      await manager.save(ItemPedido, itens);
      return pedidoSalvo.id;
    });

    const pedido = await this.findByIdInternal(pedidoId);
    void this.despachoService?.despacharNovoPedido(pedido).catch(() => undefined);
    return removerAvatarDoPedido(pedido);
  }

  /**
   * Lista os pedidos criados pelo Morador ou aceitos pelo Catador autenticado.
   */
  async findMeusPedidos(
    user: AuthenticatedUser,
    status?: StatusPedido,
    paginacao: { page?: number; limit?: number } = {},
  ): Promise<Paginado<Pedido>> {
    const { skip, take } = resolverPaginacao(paginacao);
    const qb = this.pedidoRepository
      .createQueryBuilder('pedido')
      .withDeleted()
      .leftJoinAndSelect('pedido.usuario', 'usuario')
      .leftJoinAndSelect('pedido.catador', 'catador')
      .leftJoinAndSelect('pedido.endereco', 'endereco')
      .leftJoinAndSelect('pedido.itens', 'itens')
      .leftJoinAndSelect('itens.tipoLixo', 'tipoLixo')
      .where('pedido.deletedAt IS NULL');

    if (user.role === Role.USUARIO) {
      qb.andWhere('usuario.id = :userId', { userId: user.id });
    } else {
      qb.andWhere('catador.id = :userId', { userId: user.id });
    }

    if (status) {
      qb.andWhere('pedido.status = :status', { status });
    }

    const [pedidos, total] = await qb
      .orderBy('pedido.criadoEm', 'DESC')
      .addOrderBy('pedido.id', 'DESC')
      .skip(skip)
      .take(take)
      .getManyAndCount();
    return { itens: pedidos.map((p) => removerAvatarDoPedido(p)), total };
  }

  /**
   * Lista pedidos `pendente` disponíveis para o Catador dentro do raio atual de despacho,
   * ocultando os que ele já recusou e ordenando do mais próximo para o mais distante.
   */
  async findDisponiveisParaCatador(
    catadorId: number,
    paginacao: { page?: number; limit?: number } = {},
  ): Promise<Paginado<PedidoDisponivel>> {
    const contexto = await this.carregarContextoCatador(catadorId);
    if (!contexto) {
      // Sem localização, telefone ou veículo: nenhuma coleta é exibida.
      return { itens: [], total: 0 };
    }

    const pedidos = await this.pedidoRepository
      .createQueryBuilder('pedido')
      .withDeleted()
      .leftJoinAndSelect('pedido.usuario', 'usuario')
      .leftJoinAndSelect('pedido.endereco', 'endereco')
      .leftJoinAndSelect('pedido.itens', 'itens')
      .leftJoinAndSelect('itens.tipoLixo', 'tipoLixo')
      .where('pedido.deletedAt IS NULL')
      .andWhere('pedido.status = :status', { status: StatusPedido.PENDENTE })
      .andWhere('usuario.deletedAt IS NULL')
      .andWhere((qb) => {
        const subQuery = qb
          .subQuery()
          .select('recusa.id_pedido')
          .from(RecusaPedido, 'recusa')
          .where('recusa.id_catador = :catadorId')
          .andWhere('recusa.deleted_at IS NULL')
          .getQuery();
        return `pedido.id NOT IN ${subQuery}`;
      })
      .setParameter('catadorId', catadorId)
      .orderBy('pedido.criadoEm', 'ASC')
      .getMany();

    const resultados: PedidoDisponivel[] = [];

    for (const pedido of pedidos) {
      // Fail-closed: endereço sem coordenadas não pode ser validado contra o raio e não aparece.
      const distanciaKm = this.distanciaAtePedido(contexto, pedido);
      if (distanciaKm == null || distanciaKm > this.raioDoPedido(pedido)) {
        continue;
      }
      resultados.push({ ...mascararPedidoParaCatador(pedido), distanciaKm });
    }

    resultados.sort((a, b) => {
      if (a.distanciaKm != null && b.distanciaKm != null) {
        if (a.distanciaKm !== b.distanciaKm) {
          return a.distanciaKm - b.distanciaKm;
        }
      } else if (a.distanciaKm != null) {
        return -1;
      } else if (b.distanciaKm != null) {
        return 1;
      }
      return new Date(a.criadoEm).getTime() - new Date(b.criadoEm).getTime();
    });

    // O filtro por raio é em memória: a paginação é aplicada sobre o resultado já ordenado.
    const { skip, take } = resolverPaginacao(paginacao);
    return { itens: resultados.slice(skip, skip + take), total: resultados.length };
  }

  /**
   * Retorna detalhes de um pedido respeitando o controle de acesso por papel e propriedade.
   */
  async findOneAutorizado(id: number, user: AuthenticatedUser): Promise<Pedido | PedidoDisponivel> {
    const pedido = await this.findByIdInternal(id);

    if (user.role === Role.USUARIO) {
      if (pedido.usuario.id !== user.id) {
        // REC-15: pedido de outro morador é indistinguível de pedido inexistente.
        throw new NotFoundException('Pedido de coleta não encontrado.');
      }
      return removerAvatarDoPedido(pedido);
    }

    // Catador: dono (após o aceite) vê tudo; demais só enxergam pendentes dentro do seu escopo.
    if (pedido.status !== StatusPedido.PENDENTE && pedido.catador?.id === user.id) {
      return removerAvatarDoPedido(pedido);
    }

    const naoEncontrado = new NotFoundException('Pedido de coleta não encontrado.');
    if (pedido.status !== StatusPedido.PENDENTE) {
      throw naoEncontrado;
    }

    const contexto = await this.carregarContextoCatador(user.id);
    if (!contexto) {
      throw naoEncontrado;
    }

    const recusado = await this.recusaRepository.findOne({
      where: { pedido: { id }, catador: { id: user.id } },
    });
    if (recusado) {
      throw naoEncontrado;
    }

    const distanciaKm = this.distanciaAtePedido(contexto, pedido);
    if (distanciaKm == null || distanciaKm > this.raioDoPedido(pedido)) {
      throw naoEncontrado;
    }

    return { ...mascararPedidoParaCatador(pedido), distanciaKm };
  }

  /**
   * Aceita uma coleta de forma atômica utilizando lock pessimista (`SELECT ... FOR UPDATE`),
   * garantindo que apenas 1 catador vença em cliques simultâneos.
   */
  async aceitar(id: number, catadorId: number): Promise<Pedido> {
    const dadosCatador = await this.dadosCatadorRepository.findOne({
      where: { catador: { id: catadorId } },
    });

    if (!dadosCatador?.telefone || dadosCatador.telefone.trim() === '') {
      throw new BadRequestException(
        'Cadastre um telefone em /dados-catador/me antes de aceitar coletas.',
      );
    }

    const totalVeiculos = await this.veiculoRepository.count({
      where: { catador: { id: catadorId } },
    });

    if (totalVeiculos === 0) {
      throw new BadRequestException(
        'Cadastre pelo menos 1 veículo em /veiculos antes de aceitar coletas.',
      );
    }

    const contexto = await this.carregarContextoCatador(catadorId);
    if (!contexto) {
      throw new BadRequestException(
        'Atualize sua localização antes de aceitar coletas.',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      // REC-11: serializa aceites do MESMO catador (o FOR UPDATE só do pedido não impede
      // dois aceites simultâneos em pedidos diferentes). Sem joins: exigência do PostgreSQL.
      const catadorTravado = await manager
        .createQueryBuilder(Catador, 'catador')
        .select('catador.id')
        .setLock('pessimistic_write')
        .where('catador.id = :catadorId', { catadorId })
        .getOne();
      if (!catadorTravado) {
        throw new NotFoundException('Catador não encontrado.');
      }

      const coletasAtivas = await manager
        .createQueryBuilder(Pedido, 'p')
        .where('p.id_catador = :catadorId', { catadorId })
        .andWhere('p.status IN (:...ativos)', {
          ativos: [StatusPedido.ACEITO, StatusPedido.A_CAMINHO, StatusPedido.EM_COLETA],
        })
        .getCount();

      if (coletasAtivas > 0) {
        throw new ConflictException(
          'Você já possui uma coleta em andamento. Conclua ou finalize a atual antes de aceitar outra.',
        );
      }

      // Lock pessimista apenas na linha da tabela `pedidos` (sem LEFT JOINs, exigência do PostgreSQL)
      const pedido = await manager
        .createQueryBuilder(Pedido, 'pedido')
        .setLock('pessimistic_write')
        .where('pedido.id = :id', { id })
        .getOne();

      if (!pedido) {
        throw new NotFoundException('Pedido de coleta não encontrado.');
      }

      if (pedido.status !== StatusPedido.PENDENTE) {
        throw new ConflictException(
          'Esta coleta já foi aceita por outro catador ou não está mais disponível.',
        );
      }

      const enderecoPedido = await manager.findOne(Pedido, {
        where: { id },
        relations: { endereco: true },
        loadEagerRelations: false,
        withDeleted: true,
      });
      const distanciaKm = this.distanciaAtePedido(
        contexto,
        enderecoPedido ?? ({ endereco: null } as unknown as Pedido),
      );
      if (distanciaKm == null || distanciaKm > this.raioDoPedido(pedido)) {
        throw new ForbiddenException('Esta coleta está fora do seu raio de atendimento.');
      }

      const resultado = await manager
        .createQueryBuilder()
        .update(Pedido)
        .set({
          status: StatusPedido.ACEITO,
          catador: { id: catadorId } as Catador,
          aceitoEm: new Date(),
        })
        .where('id = :id', { id })
        .andWhere('status = :pendente', { pendente: StatusPedido.PENDENTE })
        .andWhere('deleted_at IS NULL')
        .execute();

      if (resultado.affected !== 1) {
        throw new ConflictException(
          'Esta coleta já foi aceita por outro catador ou não está mais disponível.',
        );
      }
    });

    const pedidoAtualizado = await this.findByIdInternal(id);
    this.despachoService?.notificarPedidoAceito(pedidoAtualizado, catadorId);
    return removerAvatarDoPedido(pedidoAtualizado);
  }

  /**
   * Registra recusa individual do catador para que o pedido deixe de aparecer apenas para ele.
   */
  async recusar(id: number, catadorId: number) {
    const pedido = await this.pedidoRepository.findOne({ where: { id } });
    if (!pedido) {
      throw new NotFoundException('Pedido de coleta não encontrado.');
    }

    if (pedido.status !== StatusPedido.PENDENTE) {
      throw new ConflictException('Só é possível recusar pedidos que ainda estão pendentes.');
    }

    const jaRecusado = await this.recusaRepository.findOne({
      where: { pedido: { id }, catador: { id: catadorId } },
    });

    if (!jaRecusado) {
      const recusa = this.recusaRepository.create({
        pedido: { id } as Pedido,
        catador: { id: catadorId } as Catador,
      });
      try {
        await this.recusaRepository.save(recusa);
      } catch (err) {
        // Cliques simultâneos: a recusa já existe (índice único) -> operação idempotente.
        if (!violouUnicidade(err)) {
          throw err;
        }
      }
    }

    return {
      message: 'Pedido recusado. Ele permanecerá disponível para outros catadores.',
    };
  }

  /**
   * Avança o status do pedido pela máquina de estados ou processa desistência do catador.
   */
  async atualizarStatusPorCatador(
    id: number,
    dto: UpdateStatusPedidoDto,
    catadorId: number,
  ): Promise<Pedido> {
    const pedido = await this.findByIdInternal(id);

    if (!pedido.catador || pedido.catador.id !== catadorId) {
      // REC-15: não revela a existência de coletas de outros catadores.
      throw new NotFoundException('Pedido de coleta não encontrado.');
    }

    const statusAtual = pedido.status;
    const novoStatus = dto.status;

    const transicoesValidas: Record<StatusPedido, StatusPedido[]> = {
      [StatusPedido.PENDENTE]: [],
      [StatusPedido.ACEITO]: [StatusPedido.A_CAMINHO, StatusPedido.PENDENTE],
      [StatusPedido.A_CAMINHO]: [StatusPedido.EM_COLETA, StatusPedido.CANCELADO],
      [StatusPedido.EM_COLETA]: [StatusPedido.CONCLUIDO],
      [StatusPedido.CONCLUIDO]: [],
      [StatusPedido.CANCELADO]: [],
    };

    if (!transicoesValidas[statusAtual].includes(novoStatus)) {
      throw new BadRequestException(
        `Transição de status inválida: "${statusAtual}" -> "${novoStatus}".`,
      );
    }

    if (statusAtual === StatusPedido.ACEITO && novoStatus === StatusPedido.PENDENTE) {
      const { wave1Km } = getDispatchConfig();
      // Desistência: libera a vaga para outros catadores e registra recusa para este catador
      await this.dataSource.transaction(async (manager) => {
        const resultado = await manager
          .createQueryBuilder()
          .update(Pedido)
          .set({
            status: StatusPedido.PENDENTE,
            catador: null,
            aceitoEm: null,
            raioAtualKm: wave1Km,
            ultimaExpansaoEm: null,
          })
          .where('id = :id', { id })
          .andWhere('id_catador = :catadorId', { catadorId })
          .andWhere('status = :statusAtual', { statusAtual })
          .andWhere('deleted_at IS NULL')
          .execute();

        if (resultado.affected !== 1) {
          throw this.conflitoDeEstado();
        }

        const jaRecusado = await manager.findOne(RecusaPedido, {
          where: { pedido: { id }, catador: { id: catadorId } },
        });
        if (!jaRecusado) {
          const recusa = manager.create(RecusaPedido, {
            pedido: { id } as Pedido,
            catador: { id: catadorId } as Catador,
          });
          await manager.save(RecusaPedido, recusa);
        }
      });

      const pedidoDevolvido = await this.findByIdInternal(id);
      void this.despachoService?.notificarDesistenciaCatador(pedidoDevolvido).catch(() => undefined);
      return removerAvatarDoPedido(pedidoDevolvido);
    }

    // REC-11: UPDATE condicional (sem read-modify-save); `save()` poderia regravar `id_catador` obsoleto.
    const campos: QueryDeepPartialEntity<Pedido> = { status: novoStatus };
    if (novoStatus === StatusPedido.CONCLUIDO) {
      campos.concluidoEm = new Date();
    } else if (novoStatus === StatusPedido.CANCELADO) {
      campos.canceladoEm = new Date();
      campos.motivoCancelamento = dto.motivoCancelamento ?? null;
    }

    const resultado = await this.pedidoRepository
      .createQueryBuilder()
      .update(Pedido)
      .set(campos)
      .where('id = :id', { id })
      .andWhere('id_catador = :catadorId', { catadorId })
      .andWhere('status = :statusAtual', { statusAtual })
      .andWhere('deleted_at IS NULL')
      .execute();

    if (resultado.affected !== 1) {
      throw this.conflitoDeEstado();
    }

    const pedidoAtualizado = await this.findByIdInternal(id);

    const eventoMap: Partial<
      Record<StatusPedido, 'a_caminho' | 'em_coleta' | 'concluido' | 'cancelado_catador'>
    > = {
      [StatusPedido.A_CAMINHO]: 'a_caminho',
      [StatusPedido.EM_COLETA]: 'em_coleta',
      [StatusPedido.CONCLUIDO]: 'concluido',
      [StatusPedido.CANCELADO]: 'cancelado_catador',
    };
    const evento = eventoMap[novoStatus];
    if (evento) {
      this.despachoService?.notificarStatusAtualizado(pedidoAtualizado, evento);
    }

    return removerAvatarDoPedido(pedidoAtualizado);
  }

  /**
   * Permite ao Morador cancelar seu próprio pedido enquanto `pendente` ou `aceito`.
   */
  async cancelarPorUsuario(
    id: number,
    dto: CancelarPedidoDto,
    usuarioId: number,
  ): Promise<Pedido> {
    const pedido = await this.findByIdInternal(id);

    if (pedido.usuario.id !== usuarioId) {
      throw new NotFoundException('Pedido de coleta não encontrado.');
    }

    // REC-11: trava a linha, captura o catador vigente (para notificá-lo) e cancela com UPDATE condicional.
    const catadorAnteriorId = await this.dataSource.transaction(async (manager) => {
      const linhas: Array<{ status: StatusPedido; id_catador: number | null }> =
        await manager.query(
          'SELECT "status", "id_catador" FROM "pedidos" WHERE "id" = $1 AND "deleted_at" IS NULL FOR UPDATE',
          [id],
        );
      const atual = linhas[0];

      if (
        !atual ||
        (atual.status !== StatusPedido.PENDENTE && atual.status !== StatusPedido.ACEITO)
      ) {
        throw new ConflictException(
          'Não é possível cancelar um pedido que já está a caminho, em coleta ou finalizado.',
        );
      }

      const resultado = await manager
        .createQueryBuilder()
        .update(Pedido)
        .set({
          status: StatusPedido.CANCELADO,
          canceladoEm: new Date(),
          motivoCancelamento: dto.motivoCancelamento ?? null,
        })
        .where('id = :id', { id })
        .andWhere('id_usuario = :usuarioId', { usuarioId })
        .andWhere('status IN (:...permitidos)', {
          permitidos: [StatusPedido.PENDENTE, StatusPedido.ACEITO],
        })
        .andWhere('deleted_at IS NULL')
        .execute();

      if (resultado.affected !== 1) {
        throw this.conflitoDeEstado();
      }

      return atual.id_catador;
    });

    const pedidoAtualizado = await this.findByIdInternal(id);
    this.despachoService?.notificarCancelamentoMorador(pedidoAtualizado, catadorAnteriorId);
    return removerAvatarDoPedido(pedidoAtualizado);
  }

  private conflitoDeEstado(): ConflictException {
    return new ConflictException(
      'O estado desta coleta mudou durante a operação. Atualize e tente novamente.',
    );
  }

  /**
   * Carrega o pedido completo com todos os relacionamentos públicos necessários.
   */
  private async findByIdInternal(id: number): Promise<Pedido> {
    const pedido = await this.pedidoRepository.findOne({
      where: { id, deletedAt: IsNull() },
      relations: ['usuario', 'catador', 'endereco', 'itens', 'itens.tipoLixo'],
      withDeleted: true,
    });

    if (!pedido) {
      throw new NotFoundException('Pedido de coleta não encontrado.');
    }

    return pedido;
  }

  /**
   * Retorna a localização do catador somente se ele estiver apto (localização + telefone + veículo).
   */
  private async carregarContextoCatador(
    catadorId: number,
  ): Promise<{ latitude: number; longitude: number } | null> {
    const [catador, dados, totalVeiculos] = await Promise.all([
      this.catadorRepository.findOne({
        where: { id: catadorId },
        select: ['id', 'latitude', 'longitude'],
      }),
      this.dadosCatadorRepository.findOne({ where: { catador: { id: catadorId } } }),
      this.veiculoRepository.count({ where: { catador: { id: catadorId } } }),
    ]);

    if (
      catador?.latitude == null ||
      catador.longitude == null ||
      !dados?.telefone?.trim() ||
      totalVeiculos === 0
    ) {
      return null;
    }

    return { latitude: catador.latitude, longitude: catador.longitude };
  }

  private raioDoPedido(pedido: Pedido): number {
    return pedido.raioAtualKm ?? getDispatchConfig().wave1Km;
  }

  /**
   * Distância catador -> endereço do pedido; `null` quando o endereço não possui coordenadas.
   */
  private distanciaAtePedido(
    origem: { latitude: number; longitude: number },
    pedido: Pedido,
  ): number | null {
    const lat = pedido.endereco?.latitude ?? null;
    const lng = pedido.endereco?.longitude ?? null;
    if (lat == null || lng == null) {
      return null;
    }
    return calculateDistanceKm(origem.latitude, origem.longitude, lat, lng);
  }
}
