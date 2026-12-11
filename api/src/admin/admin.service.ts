import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { DataSource, ILike, In, IsNull, Repository } from 'typeorm';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { Role } from '../auth/enums/role.enum';
import { assertSenhaAtual } from '../auth/senha-atual.util';
import { type Paginacao, type Paginado, resolverPaginacao } from '../common/dto/paginacao-query.dto';
import { escaparLike, termoLikeContem } from '../common/util/like.util';
import { ColetasGateway } from '../realtime/coletas.gateway';
import { DespachoService } from '../realtime/despacho.service';
import { getDispatchConfig } from '../realtime/geo.util';
import { removerAvatarDoPedido } from '../pedido/pedido-privacy.util';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { Catador } from '../catador/entity/catador.entity';
import { DadosCatador } from '../dados-catador/entity/dados-catador.entity';
import { DadosUsuario } from '../Dados-Usuario/entity/dados-usuario.entity';
import { EnderecoUsuario } from '../endereco-usuario/entity/endereco-usuario.entity';
import { ItemPedido } from '../item-pedido/entity/itemPedido.entity';
import { Pedido } from '../pedido/entity/pedido.entity';
import { RecusaPedido } from '../pedido/entity/recusa-pedido.entity';
import { StatusPedido } from '../pedido/enums/status-pedido.enum';
import { CreateTipoLixoDto } from '../tipo-lixo/dto/create-tipo-lixo.dto';
import { TipoLixo } from '../tipo-lixo/entity/tipoLixo.entity';
import { Usuario } from '../Usuario/entity/usuario.entity';
import { VeiculoCatador } from '../veiculo-catador/entity/veiculo.entity';
import { AdminUpdateCatadorDto } from './dto/admin-update-catador.dto';
import { AdminUpdatePedidoStatusDto } from './dto/admin-update-pedido-status.dto';
import { AdminUpdateTipoLixoDto } from './dto/admin-update-tipo-lixo.dto';
import { AdminUpdateUsuarioDto } from './dto/admin-update-usuario.dto';
import { CreateAdminDto } from './dto/create-admin.dto';
import { UpdateAdminMeDto } from './dto/update-admin-me.dto';
import { UpdateAdminDto } from './dto/update-admin.dto';
import { Administrador } from './entity/administrador.entity';
import {
  ADMIN_LEVEL_RANK,
  AdminLevel,
  ASSIGNABLE_ADMIN_LEVELS,
} from './enums/admin-level.enum';
import {
  AdminPermission,
  DEFAULT_PERMISSIONS_BY_LEVEL,
  PERMISSION_CATALOG,
} from './enums/admin-permission.enum';

const SALT_ROUNDS = 12;

/** Opções das listagens administrativas (REC-18). */
export interface ListagemAdminOpcoes extends Paginacao {
  busca?: string;
  incluirRemovidos?: boolean;
}

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(Administrador)
    private readonly adminRepository: Repository<Administrador>,
    @InjectRepository(Usuario)
    private readonly usuarioRepository: Repository<Usuario>,
    @InjectRepository(DadosUsuario)
    private readonly dadosUsuarioRepository: Repository<DadosUsuario>,
    @InjectRepository(EnderecoUsuario)
    private readonly enderecoRepository: Repository<EnderecoUsuario>,
    @InjectRepository(Catador)
    private readonly catadorRepository: Repository<Catador>,
    @InjectRepository(DadosCatador)
    private readonly dadosCatadorRepository: Repository<DadosCatador>,
    @InjectRepository(VeiculoCatador)
    private readonly veiculoRepository: Repository<VeiculoCatador>,
    @InjectRepository(Pedido)
    private readonly pedidoRepository: Repository<Pedido>,
    @InjectRepository(TipoLixo)
    private readonly tipoLixoRepository: Repository<TipoLixo>,
    private readonly dataSource: DataSource,
    private readonly coletasGateway: ColetasGateway,
    @Optional()
    private readonly despachoService?: DespachoService,
  ) {}

  async findByEmailWithPassword(email: string): Promise<Administrador | null> {
    const emailNormalizado = email.trim().toLowerCase();
    return this.adminRepository
      .createQueryBuilder('admin')
      .addSelect('admin.senha')
      .where('LOWER(admin.email) = :email', { email: emailNormalizado })
      .getOne();
  }

  async findByIdOrNull(id: number): Promise<Administrador | null> {
    return this.adminRepository.findOne({ where: { id } });
  }

  /**
   * Invalida todos os tokens emitidos para o administrador (logout) — REC-08.
   */
  async bumpTokenVersion(id: number): Promise<void> {
    await this.adminRepository.increment({ id }, 'tokenVersion', 1);
  }

  async getMe(id: number): Promise<Administrador> {
    const admin = await this.adminRepository.findOne({ where: { id } });
    if (!admin) {
      throw new NotFoundException('Administrador não encontrado.');
    }
    return admin;
  }

  async updateMe(id: number, dto: UpdateAdminMeDto): Promise<Administrador> {
    const admin = await this.getMe(id);
    if (dto.nomeCompleto) {
      admin.nomeCompleto = dto.nomeCompleto.trim();
    }
    if (dto.senha) {
      // REC-09: trocar a senha exige a senha atual do titular.
      const { senha: senhaHash } = await this.adminRepository
        .createQueryBuilder('admin')
        .addSelect('admin.senha')
        .where('admin.id = :id', { id })
        .getOneOrFail();
      await assertSenhaAtual(senhaHash, dto.senhaAtual);
      admin.senha = await bcrypt.hash(dto.senha, SALT_ROUNDS);
      admin.tokenVersion = (admin.tokenVersion ?? 0) + 1;
    }
    return this.adminRepository.save(admin);
  }

  getPermissionsCatalog(actor: AuthenticatedUser) {
    const actorRank =
      actor.role === Role.SUPER_ADMIN
        ? ADMIN_LEVEL_RANK[AdminLevel.SUPER_ADMIN]
        : ADMIN_LEVEL_RANK[actor.adminNivel ?? AdminLevel.VISUALIZADOR];

    const assignableLevels = ASSIGNABLE_ADMIN_LEVELS.filter(
      (level) => ADMIN_LEVEL_RANK[level] < actorRank,
    );

    const availablePermissions =
      actor.role === Role.SUPER_ADMIN
        ? PERMISSION_CATALOG
        : PERMISSION_CATALOG.filter((item) => actor.permissoes?.includes(item.key));

    return {
      assignableLevels,
      defaultPermissionsByLevel: DEFAULT_PERMISSIONS_BY_LEVEL,
      catalog: availablePermissions,
      allCatalog: PERMISSION_CATALOG,
    };
  }

  async getDashboard() {
    const [
      usuarios,
      catadores,
      enderecos,
      veiculos,
      tiposLixoTotal,
      tiposLixoAtivos,
      administradoresTotal,
      administradoresAtivos,
      pedidosTotal,
      statusRows,
      ultimosPedidos,
    ] = await Promise.all([
      this.usuarioRepository.count(),
      this.catadorRepository.count(),
      this.enderecoRepository.count(),
      this.veiculoRepository.count(),
      this.tipoLixoRepository.count(),
      this.tipoLixoRepository.count({ where: { ativo: true } }),
      this.adminRepository.count(),
      this.adminRepository.count({ where: { ativo: true } }),
      this.pedidoRepository.count(),
      this.pedidoRepository
        .createQueryBuilder('pedido')
        .select('pedido.status', 'status')
        .addSelect('COUNT(*)', 'total')
        .groupBy('pedido.status')
        .getRawMany<{ status: StatusPedido; total: string }>(),
      this.pedidoRepository.find({
        where: { deletedAt: IsNull() },
        relations: ['usuario', 'catador', 'endereco', 'itens', 'itens.tipoLixo'],
        order: { criadoEm: 'DESC' },
        take: 10,
        withDeleted: true,
      }),
    ]);

    const pedidosPorStatus: Record<StatusPedido, number> = {
      [StatusPedido.PENDENTE]: 0,
      [StatusPedido.ACEITO]: 0,
      [StatusPedido.A_CAMINHO]: 0,
      [StatusPedido.EM_COLETA]: 0,
      [StatusPedido.CONCLUIDO]: 0,
      [StatusPedido.CANCELADO]: 0,
    };

    for (const row of statusRows) {
      pedidosPorStatus[row.status] = Number(row.total);
    }

    return {
      totais: {
        usuarios,
        catadores,
        enderecos,
        veiculos,
        tiposLixoTotal,
        tiposLixoAtivos,
        administradoresTotal,
        administradoresAtivos,
        pedidosTotal,
      },
      pedidosPorStatus,
      ultimosPedidos,
    };
  }

  async listUsuarios(
    opts: ListagemAdminOpcoes = {},
  ): Promise<Paginado<Usuario>> {
    const { busca, incluirRemovidos = false } = opts;
    const { skip, take } = resolverPaginacao(opts);
    const qb = this.usuarioRepository
      .createQueryBuilder('usuario')
      .leftJoinAndSelect('usuario.dadosUsuario', 'dadosUsuario')
      .leftJoinAndSelect('usuario.enderecos', 'enderecos')
      .orderBy('usuario.id', 'DESC');

    if (incluirRemovidos) {
      qb.withDeleted();
    }

    if (busca && busca.trim()) {
      // REC-18: curingas do LIKE escapados (a busca é sempre literal).
      const term = termoLikeContem(busca);
      qb.andWhere(
        "(LOWER(usuario.nomeCompleto) LIKE :term ESCAPE '\\' OR LOWER(dadosUsuario.emailUsuario) LIKE :term ESCAPE '\\')",
        { term },
      );
    }

    const [itens, total] = await qb.skip(skip).take(take).getManyAndCount();
    return { itens, total };
  }

  async getUsuario(id: number, incluirRemovidos = false): Promise<Usuario> {
    const qb = this.usuarioRepository
      .createQueryBuilder('usuario')
      .withDeleted()
      .leftJoinAndSelect(
        'usuario.dadosUsuario',
        'dadosUsuario',
        incluirRemovidos ? undefined : 'dadosUsuario.deletedAt IS NULL',
      )
      .leftJoinAndSelect(
        'usuario.enderecos',
        'enderecos',
        incluirRemovidos ? undefined : 'enderecos.deletedAt IS NULL',
      )
      .leftJoinAndSelect(
        'usuario.pedidos',
        'pedidos',
        incluirRemovidos ? undefined : 'pedidos.deletedAt IS NULL',
      )
      .leftJoinAndSelect('pedidos.endereco', 'pedidoEndereco')
      .leftJoinAndSelect(
        'pedidos.itens',
        'itens',
        incluirRemovidos ? undefined : 'itens.deletedAt IS NULL',
      )
      .leftJoinAndSelect('itens.tipoLixo', 'tipoLixo')
      .where('usuario.id = :id', { id });

    if (!incluirRemovidos) {
      qb.andWhere('usuario.deletedAt IS NULL');
    }

    const usuario = await qb.getOne();
    if (!usuario) {
      throw new NotFoundException('Morador não encontrado.');
    }
    return usuario;
  }

  async updateUsuario(id: number, dto: AdminUpdateUsuarioDto): Promise<Usuario> {
    const usuario = await this.usuarioRepository.findOne({
      where: { id },
      relations: ['dadosUsuario'],
    });
    if (!usuario) {
      throw new NotFoundException('Morador não encontrado.');
    }

    if (dto.nomeCompleto) {
      usuario.nomeCompleto = dto.nomeCompleto.trim();
    }

    let emailAlterado = false;
    await this.dataSource.transaction(async (manager) => {
      await manager.save(Usuario, usuario);

      if (usuario.dadosUsuario) {
        if (dto.email && dto.email.trim().toLowerCase() !== usuario.dadosUsuario.emailUsuario?.toLowerCase()) {
          const emailNorm = dto.email.trim().toLowerCase();
          const dupEmail = await this.dadosUsuarioRepository.findOne({
            where: { emailUsuario: ILike(escaparLike(emailNorm)) },
          });
          if (dupEmail && dupEmail.id !== usuario.dadosUsuario.id) {
            throw new ConflictException('E-mail já está em uso por outro morador.');
          }
          usuario.dadosUsuario.emailUsuario = emailNorm;
          emailAlterado = true;
          await manager.increment(Usuario, { id }, 'tokenVersion', 1);
        }
        if (dto.telefone !== undefined) {
          usuario.dadosUsuario.telefone = dto.telefone;
        }
        await manager.save(DadosUsuario, usuario.dadosUsuario);
      }
    });

    if (emailAlterado) {
      this.coletasGateway.disconnectUser(Role.USUARIO, id);
    }

    return this.getUsuario(id);
  }

  async removeUsuario(id: number): Promise<void> {
    const usuario = await this.usuarioRepository.findOne({ where: { id } });
    if (!usuario) {
      throw new NotFoundException('Morador não encontrado.');
    }

    await this.dataSource.transaction(async (manager) => {
      const emAndamento = await manager.count(Pedido, {
        where: {
          usuario: { id },
          status: In([StatusPedido.A_CAMINHO, StatusPedido.EM_COLETA]),
        },
      });
      if (emAndamento > 0) {
        throw new ConflictException(
          'Não é possível remover este morador enquanto houver uma coleta a caminho ou em andamento.',
        );
      }

      await manager
        .createQueryBuilder()
        .update(Pedido)
        .set({
          status: StatusPedido.CANCELADO,
          canceladoEm: new Date(),
          motivoCancelamento: 'Conta do morador removida pela administração',
        })
        .where('id_usuario = :id', { id })
        .andWhere('status IN (:...statuses)', {
          statuses: [StatusPedido.PENDENTE, StatusPedido.ACEITO],
        })
        .andWhere('deleted_at IS NULL')
        .execute();

      await manager.softDelete(DadosUsuario, { usuario: { id }, deletedAt: IsNull() });
      await manager.softDelete(EnderecoUsuario, { usuario: { id }, deletedAt: IsNull() });
      await manager.increment(Usuario, { id }, 'tokenVersion', 1);
      await manager.softDelete(Usuario, id);
    });

    this.coletasGateway.disconnectUser(Role.USUARIO, id);
  }

  async restaurarUsuario(id: number): Promise<Usuario> {
    const usuario = await this.usuarioRepository.findOne({
      where: { id },
      relations: ['dadosUsuario', 'enderecos'],
      withDeleted: true,
    });
    if (!usuario) {
      throw new NotFoundException('Morador não encontrado.');
    }
    if (!usuario.deletedAt) {
      throw new ConflictException('Este morador já está ativo.');
    }

    if (usuario.dadosUsuario?.emailUsuario) {
      const emailEmUso = await this.dadosUsuarioRepository.findOne({
        where: { emailUsuario: usuario.dadosUsuario.emailUsuario },
      });
      if (emailEmUso) {
        throw new ConflictException(
          'Não é possível restaurar este morador porque o e-mail já está em uso por outra conta ativa.',
        );
      }
    }

    const cutoffMs = usuario.deletedAt.getTime() - 100;
    const enderecosElegiveis = (usuario.enderecos ?? []).filter(
      (e) => e.deletedAt && e.deletedAt.getTime() >= cutoffMs,
    );

    await this.dataSource.transaction(async (manager) => {
      await manager.restore(Usuario, id);
      await manager.restore(DadosUsuario, { usuario: { id } });
      if (enderecosElegiveis.length > 0) {
        await manager.restore(
          EnderecoUsuario,
          enderecosElegiveis.map((e) => e.id),
        );
      }
    });

    return this.getUsuario(id);
  }

  async listEnderecos(opts: ListagemAdminOpcoes = {}): Promise<Paginado<EnderecoUsuario>> {
    const { skip, take } = resolverPaginacao(opts);
    const [itens, total] = await this.enderecoRepository.findAndCount({
      relations: ['usuario'],
      order: { id: 'DESC' },
      withDeleted: opts.incluirRemovidos ?? false,
      skip,
      take,
    });
    return { itens, total };
  }

  async removeEndereco(id: number): Promise<void> {
    const endereco = await this.enderecoRepository.findOne({ where: { id } });
    if (!endereco) {
      throw new NotFoundException('Endereço não encontrado.');
    }
    // REC-23: mesmo regra do morador — endereço de pedido em andamento não pode ser removido.
    const emUso = await this.pedidoRepository.count({
      where: {
        endereco: { id },
        status: In([
          StatusPedido.PENDENTE,
          StatusPedido.ACEITO,
          StatusPedido.A_CAMINHO,
          StatusPedido.EM_COLETA,
        ]),
      },
    });
    if (emUso > 0) {
      throw new ConflictException(
        'Este endereço está vinculado a um pedido de coleta em andamento e não pode ser removido.',
      );
    }
    await this.enderecoRepository.softRemove(endereco);
  }

  async restaurarEndereco(id: number): Promise<EnderecoUsuario> {
    const endereco = await this.enderecoRepository.findOne({
      where: { id },
      relations: ['usuario'],
      withDeleted: true,
    });
    if (!endereco) {
      throw new NotFoundException('Endereço não encontrado.');
    }
    if (!endereco.deletedAt) {
      throw new ConflictException('Este endereço já está ativo.');
    }
    if (endereco.usuario?.deletedAt) {
      throw new ConflictException('Restaure o morador antes de restaurar este endereço.');
    }

    await this.enderecoRepository.restore(id);
    const restaurado = await this.enderecoRepository.findOne({
      where: { id },
      relations: ['usuario'],
    });
    if (!restaurado) {
      throw new NotFoundException('Endereço não encontrado após restauração.');
    }
    return restaurado;
  }

  async listCatadores(opts: ListagemAdminOpcoes = {}): Promise<Paginado<Catador>> {
    const { busca, incluirRemovidos = false } = opts;
    const { skip, take } = resolverPaginacao(opts);
    const qb = this.catadorRepository
      .createQueryBuilder('catador')
      .leftJoinAndSelect('catador.dadosCatador', 'dadosCatador')
      .leftJoinAndSelect('catador.veiculos', 'veiculos')
      .orderBy('catador.id', 'DESC');

    if (incluirRemovidos) {
      qb.withDeleted();
    }

    if (busca && busca.trim()) {
      const term = termoLikeContem(busca);
      qb.andWhere(
        "(LOWER(catador.nomeCompleto) LIKE :term ESCAPE '\\' OR LOWER(dadosCatador.email) LIKE :term ESCAPE '\\')",
        { term },
      );
    }

    const [itens, total] = await qb.skip(skip).take(take).getManyAndCount();
    return { itens, total };
  }

  async getCatador(id: number, incluirRemovidos = false): Promise<Catador> {
    const qb = this.catadorRepository
      .createQueryBuilder('catador')
      .withDeleted()
      .leftJoinAndSelect(
        'catador.dadosCatador',
        'dadosCatador',
        incluirRemovidos ? undefined : 'dadosCatador.deletedAt IS NULL',
      )
      .leftJoinAndSelect(
        'catador.veiculos',
        'veiculos',
        incluirRemovidos ? undefined : 'veiculos.deletedAt IS NULL',
      )
      .leftJoinAndSelect(
        'catador.pedidos',
        'pedidos',
        incluirRemovidos ? undefined : 'pedidos.deletedAt IS NULL',
      )
      .leftJoinAndSelect('pedidos.endereco', 'pedidoEndereco')
      .where('catador.id = :id', { id });

    if (!incluirRemovidos) {
      qb.andWhere('catador.deletedAt IS NULL');
    }

    const catador = await qb.getOne();
    if (!catador) {
      throw new NotFoundException('Catador não encontrado.');
    }
    return catador;
  }

  async updateCatador(id: number, dto: AdminUpdateCatadorDto): Promise<Catador> {
    const catador = await this.catadorRepository.findOne({
      where: { id },
      relations: ['dadosCatador'],
    });
    if (!catador) {
      throw new NotFoundException('Catador não encontrado.');
    }

    if (dto.nomeCompleto) {
      catador.nomeCompleto = dto.nomeCompleto.trim();
    }

    let emailAlterado = false;
    await this.dataSource.transaction(async (manager) => {
      await manager.save(Catador, catador);

      if (catador.dadosCatador) {
        if (dto.email && dto.email.trim().toLowerCase() !== catador.dadosCatador.email?.toLowerCase()) {
          const emailNorm = dto.email.trim().toLowerCase();
          const dupEmail = await this.dadosCatadorRepository.findOne({
            where: { email: ILike(escaparLike(emailNorm)) },
          });
          if (dupEmail && dupEmail.id !== catador.dadosCatador.id) {
            throw new ConflictException('E-mail já está em uso por outro catador.');
          }
          catador.dadosCatador.email = emailNorm;
          emailAlterado = true;
          await manager.increment(Catador, { id }, 'tokenVersion', 1);
        }
        if (dto.telefone !== undefined) {
          catador.dadosCatador.telefone = dto.telefone;
        }
        await manager.save(DadosCatador, catador.dadosCatador);
      }
    });

    if (emailAlterado) {
      this.coletasGateway.disconnectUser(Role.CATADOR, id);
    }

    return this.getCatador(id);
  }

  async removeCatador(id: number): Promise<void> {
    const catador = await this.catadorRepository.findOne({ where: { id } });
    if (!catador) {
      throw new NotFoundException('Catador não encontrado.');
    }

    await this.dataSource.transaction(async (manager) => {
      const emAndamento = await manager.count(Pedido, {
        where: {
          catador: { id },
          status: In([StatusPedido.A_CAMINHO, StatusPedido.EM_COLETA]),
        },
      });
      if (emAndamento > 0) {
        throw new ConflictException(
          'Não é possível remover este catador enquanto houver uma coleta a caminho ou em andamento.',
        );
      }

      await manager
        .createQueryBuilder()
        .update(Pedido)
        .set({
          status: StatusPedido.PENDENTE,
          catador: null,
          aceitoEm: null,
        })
        .where('id_catador = :id', { id })
        .andWhere('status = :status', { status: StatusPedido.ACEITO })
        .andWhere('deleted_at IS NULL')
        .execute();

      await manager.softDelete(DadosCatador, { catador: { id }, deletedAt: IsNull() });
      await manager.softDelete(VeiculoCatador, { catador: { id }, deletedAt: IsNull() });
      await manager.softDelete(RecusaPedido, { catador: { id }, deletedAt: IsNull() });
      await manager.increment(Catador, { id }, 'tokenVersion', 1);
      await manager.softDelete(Catador, id);
    });

    this.coletasGateway.disconnectUser(Role.CATADOR, id);
  }

  async restaurarCatador(id: number): Promise<Catador> {
    const catador = await this.catadorRepository.findOne({
      where: { id },
      relations: ['dadosCatador', 'veiculos'],
      withDeleted: true,
    });
    if (!catador) {
      throw new NotFoundException('Catador não encontrado.');
    }
    if (!catador.deletedAt) {
      throw new ConflictException('Este catador já está ativo.');
    }

    if (catador.dadosCatador?.email) {
      const emailEmUso = await this.dadosCatadorRepository.findOne({
        where: { email: catador.dadosCatador.email },
      });
      if (emailEmUso) {
        throw new ConflictException(
          'Não é possível restaurar este catador porque o e-mail já está em uso por outra conta ativa.',
        );
      }
    }

    const cutoffMs = catador.deletedAt.getTime() - 100;

    await this.dataSource.transaction(async (manager) => {
      await manager.restore(Catador, id);
      await manager.restore(DadosCatador, { catador: { id } });

      const veiculosElegiveis = (catador.veiculos ?? []).filter(
        (v) => v.deletedAt && v.deletedAt.getTime() >= cutoffMs,
      );
      for (const veiculo of veiculosElegiveis) {
        const placaAtiva = await manager.findOne(VeiculoCatador, {
          where: { placa: veiculo.placa },
        });
        if (!placaAtiva) {
          await manager.restore(VeiculoCatador, veiculo.id);
        }
      }
    });

    return this.getCatador(id);
  }

  async listVeiculos(opts: ListagemAdminOpcoes = {}): Promise<Paginado<VeiculoCatador>> {
    const { skip, take } = resolverPaginacao(opts);
    const [itens, total] = await this.veiculoRepository.findAndCount({
      relations: ['catador'],
      order: { id: 'DESC' },
      withDeleted: opts.incluirRemovidos ?? false,
      skip,
      take,
    });
    return { itens, total };
  }

  async removeVeiculo(id: number): Promise<void> {
    const veiculo = await this.veiculoRepository.findOne({ where: { id } });
    if (!veiculo) {
      throw new NotFoundException('Veículo não encontrado.');
    }
    await this.veiculoRepository.softRemove(veiculo);
  }

  async restaurarVeiculo(id: number): Promise<VeiculoCatador> {
    const veiculo = await this.veiculoRepository.findOne({
      where: { id },
      relations: ['catador'],
      withDeleted: true,
    });
    if (!veiculo) {
      throw new NotFoundException('Veículo não encontrado.');
    }
    if (!veiculo.deletedAt) {
      throw new ConflictException('Este veículo já está ativo.');
    }
    if (veiculo.catador?.deletedAt) {
      throw new ConflictException('Restaure o catador antes de restaurar este veículo.');
    }

    const placaEmUso = await this.veiculoRepository.findOne({
      where: { placa: veiculo.placa },
    });
    if (placaEmUso) {
      throw new ConflictException(
        'Não é possível restaurar este veículo porque a placa já está cadastrada em outro veículo ativo.',
      );
    }

    await this.veiculoRepository.restore(id);
    const restaurado = await this.veiculoRepository.findOne({
      where: { id },
      relations: ['catador'],
    });
    if (!restaurado) {
      throw new NotFoundException('Veículo não encontrado após restauração.');
    }
    return restaurado;
  }

  async listPedidos(
    status?: StatusPedido,
    incluirRemovidos = false,
    paginacao: Paginacao = {},
  ): Promise<Paginado<Pedido>> {
    const { skip, take } = resolverPaginacao(paginacao);
    const qb = this.pedidoRepository
      .createQueryBuilder('pedido')
      .withDeleted()
      .leftJoinAndSelect('pedido.usuario', 'usuario')
      .leftJoinAndSelect('usuario.dadosUsuario', 'dadosUsuario')
      .leftJoinAndSelect('pedido.catador', 'catador')
      .leftJoinAndSelect('catador.dadosCatador', 'dadosCatador')
      .leftJoinAndSelect('pedido.endereco', 'endereco')
      .leftJoinAndSelect('pedido.itens', 'itens')
      .leftJoinAndSelect('itens.tipoLixo', 'tipoLixo')
      .orderBy('pedido.criadoEm', 'DESC')
      .addOrderBy('pedido.id', 'DESC');

    if (!incluirRemovidos) {
      qb.andWhere('pedido.deletedAt IS NULL');
    }

    if (status) {
      qb.andWhere('pedido.status = :status', { status });
    }

    const [pedidos, total] = await qb.skip(skip).take(take).getManyAndCount();
    return { itens: pedidos.map((p) => removerAvatarDoPedido(p)), total };
  }

  async getPedido(id: number, incluirRemovidos = false): Promise<Pedido> {
    return removerAvatarDoPedido(await this.carregarPedido(id, incluirRemovidos));
  }

  private async carregarPedido(id: number, incluirRemovidos = false): Promise<Pedido> {
    const pedido = await this.pedidoRepository.findOne({
      where: incluirRemovidos ? { id } : { id, deletedAt: IsNull() },
      relations: [
        'usuario',
        'usuario.dadosUsuario',
        'catador',
        'catador.dadosCatador',
        'endereco',
        'itens',
        'itens.tipoLixo',
        'recusas',
        'recusas.catador',
      ],
      withDeleted: true,
    });
    if (!pedido) {
      throw new NotFoundException('Pedido de coleta não encontrado.');
    }
    return pedido;
  }

  async removePedido(id: number): Promise<void> {
    const pedido = await this.pedidoRepository.findOne({ where: { id } });
    if (!pedido) {
      throw new NotFoundException('Pedido de coleta não encontrado.');
    }
    if (
      pedido.status === StatusPedido.A_CAMINHO ||
      pedido.status === StatusPedido.EM_COLETA
    ) {
      throw new ConflictException(
        'Não é possível remover uma coleta a caminho ou em andamento.',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      if (pedido.status === StatusPedido.PENDENTE || pedido.status === StatusPedido.ACEITO) {
        await manager.update(Pedido, id, {
          status: StatusPedido.CANCELADO,
          canceladoEm: new Date(),
          motivoCancelamento: pedido.motivoCancelamento || 'Removido pela administração',
        });
      }

      await manager.softDelete(ItemPedido, { pedido: { id }, deletedAt: IsNull() });
      await manager.softDelete(RecusaPedido, { pedido: { id }, deletedAt: IsNull() });
      await manager.softDelete(Pedido, id);
    });

    this.despachoService?.limparEstadoPedido(id);
  }

  async restaurarPedido(id: number): Promise<Pedido> {
    const pedido = await this.pedidoRepository.findOne({
      where: { id },
      withDeleted: true,
    });
    if (!pedido) {
      throw new NotFoundException('Pedido de coleta não encontrado.');
    }
    if (!pedido.deletedAt) {
      throw new ConflictException('Este pedido já está ativo.');
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.restore(Pedido, id);
      await manager.restore(ItemPedido, { pedido: { id } });
      await manager.restore(RecusaPedido, { pedido: { id } });
    });

    return this.getPedido(id);
  }

  async updatePedidoStatus(id: number, dto: AdminUpdatePedidoStatusDto): Promise<Pedido> {
    const pedido = await this.carregarPedido(id);
    const statusAtual = pedido.status;
    const novoStatus = dto.status;
    const catadorAnteriorId = pedido.catador?.id ?? null;

    // REC-11: transições válidas para a administração. Estados terminais não reabrem e
    // estados que dependem de catador (aceito/a_caminho/em_coleta/concluido) exigem um vinculado.
    const ATIVOS = [StatusPedido.ACEITO, StatusPedido.A_CAMINHO, StatusPedido.EM_COLETA];
    const permitidas: Record<StatusPedido, StatusPedido[]> = {
      [StatusPedido.PENDENTE]: [StatusPedido.CANCELADO],
      [StatusPedido.ACEITO]: [
        StatusPedido.A_CAMINHO,
        StatusPedido.EM_COLETA,
        StatusPedido.CONCLUIDO,
        StatusPedido.PENDENTE,
        StatusPedido.CANCELADO,
      ],
      [StatusPedido.A_CAMINHO]: [
        StatusPedido.ACEITO,
        StatusPedido.EM_COLETA,
        StatusPedido.CONCLUIDO,
        StatusPedido.PENDENTE,
        StatusPedido.CANCELADO,
      ],
      [StatusPedido.EM_COLETA]: [
        StatusPedido.ACEITO,
        StatusPedido.A_CAMINHO,
        StatusPedido.CONCLUIDO,
        StatusPedido.PENDENTE,
        StatusPedido.CANCELADO,
      ],
      [StatusPedido.CONCLUIDO]: [],
      [StatusPedido.CANCELADO]: [],
    };

    if (!permitidas[statusAtual].includes(novoStatus)) {
      throw new BadRequestException(
        `Transição de status inválida: "${statusAtual}" -> "${novoStatus}".`,
      );
    }
    if (
      (ATIVOS.includes(novoStatus) || novoStatus === StatusPedido.CONCLUIDO) &&
      !pedido.catador
    ) {
      throw new BadRequestException(
        `Não é possível definir o status "${novoStatus}" em um pedido sem catador vinculado.`,
      );
    }

    const agora = new Date();
    const campos: QueryDeepPartialEntity<Pedido> = { status: novoStatus };
    if (novoStatus === StatusPedido.PENDENTE) {
      campos.catador = null;
      campos.aceitoEm = null;
      campos.concluidoEm = null;
      campos.canceladoEm = null;
      campos.motivoCancelamento = null;
      campos.raioAtualKm = getDispatchConfig().wave1Km;
      campos.ultimaExpansaoEm = null;
    } else if (novoStatus === StatusPedido.ACEITO && !pedido.aceitoEm) {
      campos.aceitoEm = agora;
    } else if (novoStatus === StatusPedido.CONCLUIDO) {
      campos.concluidoEm = agora;
    } else if (novoStatus === StatusPedido.CANCELADO) {
      campos.canceladoEm = agora;
      campos.motivoCancelamento = dto.motivoCancelamento?.trim() || 'Cancelado pela administração';
    }

    // UPDATE condicional: evita sobrescrever uma transição concorrente (catador/morador).
    const resultado = await this.pedidoRepository
      .createQueryBuilder()
      .update(Pedido)
      .set(campos)
      .where('id = :id', { id })
      .andWhere('status = :statusAtual', { statusAtual })
      .andWhere('deleted_at IS NULL')
      .execute();

    if (resultado.affected !== 1) {
      throw new ConflictException(
        'O estado desta coleta mudou durante a operação. Atualize e tente novamente.',
      );
    }

    // Payload de eventos: pedido enxuto (sem dadosUsuario/dadosCatador), como nos fluxos normais.
    const paraEventos = await this.pedidoRepository.findOne({
      where: { id },
      relations: ['itens', 'itens.tipoLixo'],
    });
    if (paraEventos) {
      void this.despachoService
        ?.notificarAlteracaoAdministrativa(paraEventos, catadorAnteriorId)
        .catch(() => undefined);
    }
    return this.getPedido(id);
  }

  async listTiposLixo(opts: ListagemAdminOpcoes = {}): Promise<Paginado<TipoLixo>> {
    const { skip, take } = resolverPaginacao(opts);
    const [itens, total] = await this.tipoLixoRepository.findAndCount({
      order: { id: 'ASC' },
      withDeleted: opts.incluirRemovidos ?? false,
      skip,
      take,
    });
    return { itens, total };
  }

  async createTipoLixo(dto: CreateTipoLixoDto): Promise<TipoLixo> {
    const nomeNorm = dto.nome.trim();
    const existente = await this.tipoLixoRepository
      .createQueryBuilder('tipo')
      .where('LOWER(tipo.nome) = LOWER(:nome)', { nome: nomeNorm })
      .getOne();

    if (existente) {
      throw new ConflictException('Já existe um tipo de lixo com este nome.');
    }

    const novo = this.tipoLixoRepository.create({
      nome: nomeNorm,
      descricao: dto.descricao,
      ativo: true,
    });
    return this.tipoLixoRepository.save(novo);
  }

  async updateTipoLixo(id: number, dto: AdminUpdateTipoLixoDto): Promise<TipoLixo> {
    const tipo = await this.tipoLixoRepository.findOne({ where: { id } });
    if (!tipo) {
      throw new NotFoundException('Tipo de lixo não encontrado.');
    }

    if (dto.nome && dto.nome.trim().toLowerCase() !== tipo.nome.toLowerCase()) {
      const dup = await this.tipoLixoRepository
        .createQueryBuilder('t')
        .where('LOWER(t.nome) = LOWER(:nome)', { nome: dto.nome.trim() })
        .getOne();
      if (dup && dup.id !== id) {
        throw new ConflictException('Já existe um tipo de lixo com este nome.');
      }
      tipo.nome = dto.nome.trim();
    }

    if (dto.descricao !== undefined) {
      tipo.descricao = dto.descricao;
    }
    if (dto.ativo !== undefined) {
      tipo.ativo = dto.ativo;
    }

    return this.tipoLixoRepository.save(tipo);
  }

  async removeTipoLixo(id: number): Promise<void> {
    const tipo = await this.tipoLixoRepository.findOne({ where: { id } });
    if (!tipo) {
      throw new NotFoundException('Tipo de lixo não encontrado.');
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.update(TipoLixo, id, { ativo: false });
      await manager.softDelete(TipoLixo, id);
    });
  }

  async restaurarTipoLixo(id: number): Promise<TipoLixo> {
    const tipo = await this.tipoLixoRepository.findOne({
      where: { id },
      withDeleted: true,
    });
    if (!tipo) {
      throw new NotFoundException('Tipo de lixo não encontrado.');
    }
    if (!tipo.deletedAt) {
      throw new ConflictException('Este tipo de lixo já está ativo.');
    }

    const dup = await this.tipoLixoRepository
      .createQueryBuilder('t')
      .where('LOWER(t.nome) = LOWER(:nome)', { nome: tipo.nome.trim() })
      .getOne();
    if (dup && dup.id !== id) {
      throw new ConflictException(
        'Não é possível restaurar este tipo de lixo porque já existe outra categoria ativa com este nome.',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.restore(TipoLixo, id);
      await manager.update(TipoLixo, id, { ativo: true });
    });

    const restaurado = await this.tipoLixoRepository.findOne({ where: { id } });
    if (!restaurado) {
      throw new NotFoundException('Tipo de lixo não encontrado após restauração.');
    }
    return restaurado;
  }

  async listAdmins(opts: ListagemAdminOpcoes = {}): Promise<Paginado<Administrador>> {
    const { skip, take } = resolverPaginacao(opts);
    const [itens, total] = await this.adminRepository.findAndCount({
      order: { id: 'ASC' },
      withDeleted: opts.incluirRemovidos ?? false,
      skip,
      take,
    });
    return { itens, total };
  }

  async createAdmin(dto: CreateAdminDto, actor: AuthenticatedUser): Promise<Administrador> {
    if (dto.nivel === AdminLevel.SUPER_ADMIN) {
      throw new ForbiddenException('Não é permitido cadastrar um Super Administrador pela API.');
    }

    const actorRank = this.getActorRank(actor);
    const targetRank = ADMIN_LEVEL_RANK[dto.nivel];
    if (targetRank >= actorRank) {
      throw new ForbiddenException(
        'Você só pode cadastrar administradores com nível hierárquico inferior ao seu.',
      );
    }

    const emailNorm = dto.email.trim().toLowerCase();
    const existente = await this.adminRepository
      .createQueryBuilder('admin')
      .where('LOWER(admin.email) = :email', { email: emailNorm })
      .getOne();

    if (existente) {
      throw new ConflictException('Já existe um administrador cadastrado com este e-mail.');
    }

    const permissoesSolicitadas =
      dto.permissoes ?? DEFAULT_PERMISSIONS_BY_LEVEL[dto.nivel as Exclude<AdminLevel, AdminLevel.SUPER_ADMIN>];
    const permissoesValidadas = this.validateAssignablePermissions(permissoesSolicitadas, actor);

    const senhaHash = await bcrypt.hash(dto.senha, SALT_ROUNDS);
    const novoAdmin = this.adminRepository.create({
      nomeCompleto: dto.nomeCompleto.trim(),
      email: emailNorm,
      senha: senhaHash,
      nivel: dto.nivel,
      permissoes: permissoesValidadas,
      ativo: dto.ativo ?? true,
      criadoPorId: actor.id,
    });

    return this.adminRepository.save(novoAdmin);
  }

  async updateAdmin(
    id: number,
    dto: UpdateAdminDto,
    actor: AuthenticatedUser,
  ): Promise<Administrador> {
    const target = await this.adminRepository.findOne({ where: { id } });
    if (!target) {
      throw new NotFoundException('Administrador não encontrado.');
    }

    if (target.nivel === AdminLevel.SUPER_ADMIN) {
      throw new ForbiddenException('Não é permitido alterar ou remover o Super Administrador.');
    }

    if (target.id === actor.id) {
      throw new ForbiddenException(
        'Use /admin/api/me para atualizar seus próprios dados pessoais.',
      );
    }

    const actorRank = this.getActorRank(actor);
    if (ADMIN_LEVEL_RANK[target.nivel] >= actorRank) {
      throw new ForbiddenException(
        'Você não tem hierarquia suficiente para editar este administrador.',
      );
    }

    if (dto.nivel !== undefined) {
      if (dto.nivel === AdminLevel.SUPER_ADMIN) {
        throw new ForbiddenException('Não é permitido promover ninguém a Super Administrador.');
      }
      if (ADMIN_LEVEL_RANK[dto.nivel] >= actorRank) {
        throw new ForbiddenException(
          'Você só pode atribuir níveis hierárquicos inferiores ao seu.',
        );
      }
      target.nivel = dto.nivel;
    }

    let revogarSessoes = false;

    if (dto.email) {
      const emailNorm = dto.email.trim().toLowerCase();
      if (emailNorm !== target.email) {
        revogarSessoes = true;
      }
      const dup = await this.adminRepository
        .createQueryBuilder('admin')
        .where('LOWER(admin.email) = :email', { email: emailNorm })
        .getOne();
      if (dup && dup.id !== id) {
        throw new ConflictException('Este e-mail já está em uso por outro administrador.');
      }
      target.email = emailNorm;
    }

    if (dto.nomeCompleto) {
      target.nomeCompleto = dto.nomeCompleto.trim();
    }

    if (dto.senha) {
      target.senha = await bcrypt.hash(dto.senha, SALT_ROUNDS);
      revogarSessoes = true;
    }

    if (dto.permissoes !== undefined) {
      target.permissoes = this.validateAssignablePermissions(dto.permissoes, actor);
    }

    if (dto.ativo !== undefined) {
      if (dto.ativo === false && target.ativo) {
        revogarSessoes = true;
      }
      target.ativo = dto.ativo;
    }

    if (revogarSessoes) {
      target.tokenVersion = (target.tokenVersion ?? 0) + 1;
    }

    return this.adminRepository.save(target);
  }

  async removeAdmin(id: number, actor: AuthenticatedUser): Promise<void> {
    const target = await this.adminRepository.findOne({ where: { id } });
    if (!target) {
      throw new NotFoundException('Administrador não encontrado.');
    }

    if (target.nivel === AdminLevel.SUPER_ADMIN) {
      throw new ForbiddenException('Não é permitido alterar ou remover o Super Administrador.');
    }

    if (target.id === actor.id) {
      throw new BadRequestException('Você não pode excluir a sua própria conta.');
    }

    const actorRank = this.getActorRank(actor);
    if (ADMIN_LEVEL_RANK[target.nivel] >= actorRank) {
      throw new ForbiddenException(
        'Você não tem hierarquia suficiente para remover este administrador.',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.increment(Administrador, { id }, 'tokenVersion', 1);
      await manager.update(Administrador, id, { ativo: false });
      await manager.softDelete(Administrador, id);
    });
  }

  async restaurarAdmin(id: number, actor: AuthenticatedUser): Promise<Administrador> {
    const target = await this.adminRepository.findOne({
      where: { id },
      withDeleted: true,
    });
    if (!target) {
      throw new NotFoundException('Administrador não encontrado.');
    }
    if (!target.deletedAt) {
      throw new ConflictException('Este administrador já está ativo.');
    }

    if (target.nivel === AdminLevel.SUPER_ADMIN) {
      throw new ForbiddenException('Não é permitido alterar ou restaurar o Super Administrador.');
    }

    const actorRank = this.getActorRank(actor);
    if (ADMIN_LEVEL_RANK[target.nivel] >= actorRank) {
      throw new ForbiddenException(
        'Você não tem hierarquia suficiente para restaurar este administrador.',
      );
    }

    const emailDup = await this.adminRepository
      .createQueryBuilder('admin')
      .where('LOWER(admin.email) = LOWER(:email)', { email: target.email.trim().toLowerCase() })
      .getOne();
    if (emailDup && emailDup.id !== id) {
      throw new ConflictException(
        'Não é possível restaurar este administrador porque o e-mail já está em uso por outro administrador ativo.',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.restore(Administrador, id);
      await manager.update(Administrador, id, { ativo: true });
    });

    return this.getMe(id);
  }

  private getActorRank(actor: AuthenticatedUser): number {
    if (actor.role === Role.SUPER_ADMIN) {
      return ADMIN_LEVEL_RANK[AdminLevel.SUPER_ADMIN];
    }
    return ADMIN_LEVEL_RANK[actor.adminNivel ?? AdminLevel.VISUALIZADOR];
  }

  private validateAssignablePermissions(
    permissoes: AdminPermission[],
    actor: AuthenticatedUser,
  ): AdminPermission[] {
    const unicas = Array.from(new Set(permissoes));
    if (actor.role === Role.SUPER_ADMIN) {
      return unicas;
    }

    const actorPerms = new Set(actor.permissoes ?? []);
    const naoPermitidas = unicas.filter((p) => !actorPerms.has(p));
    if (naoPermitidas.length > 0) {
      throw new ForbiddenException(
        `Você não pode conceder permissões que não possui: ${naoPermitidas.join(', ')}`,
      );
    }

    return unicas;
  }
}
