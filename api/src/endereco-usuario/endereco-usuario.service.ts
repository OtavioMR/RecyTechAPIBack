import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { Pedido } from '../pedido/entity/pedido.entity';
import { StatusPedido } from '../pedido/enums/status-pedido.enum';
import { Usuario } from '../Usuario/entity/usuario.entity';
import { CreateEnderecoUsuarioDto } from './dto/create-endereco-usuario.dto';
import { UpdateEnderecoUsuarioDto } from './dto/update-endereco-usuario.dto';
import { EnderecoUsuario } from './entity/endereco-usuario.entity';

/** REC-23: pedidos nestes status dependem do endereço (o catador está sendo procurado ou a caminho). */
export const STATUS_PEDIDO_COM_ENDERECO_EM_USO = [
  StatusPedido.PENDENTE,
  StatusPedido.ACEITO,
  StatusPedido.A_CAMINHO,
  StatusPedido.EM_COLETA,
];

/** Campos que definem ONDE é a coleta; alterá-los com pedido ativo é bloqueado. */
const CAMPOS_DE_LOCALIZACAO = [
  'logradouro',
  'numero',
  'complemento',
  'bairro',
  'cidade',
  'estado',
  'cep',
  'latitude',
  'longitude',
] as const;

/**
 * Serviço para gerenciamento dos endereços de coleta do Morador,
 * garantindo isolamento estrito de propriedade (BOLA/IDOR protection).
 */
@Injectable()
export class EnderecoUsuarioService {
  constructor(
    @InjectRepository(EnderecoUsuario)
    private readonly enderecoRepository: Repository<EnderecoUsuario>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Cadastra um novo endereço associado ao morador autenticado.
   */
  async create(dto: CreateEnderecoUsuarioDto, usuarioId: number): Promise<EnderecoUsuario> {
    const endereco = this.enderecoRepository.create({
      logradouro: dto.logradouro,
      numero: dto.numero,
      complemento: dto.complemento,
      bairro: dto.bairro,
      cidade: dto.cidade,
      estado: dto.estado.toUpperCase(),
      cep: dto.cep,
      apelido: dto.apelido?.trim() || null,
      favorito: dto.favorito ?? false,
      latitude: dto.latitude ?? null,
      longitude: dto.longitude ?? null,
      usuario: { id: usuarioId } as Usuario,
    });

    return this.enderecoRepository.save(endereco);
  }

  /**
   * Lista todos os endereços pertencentes ao morador autenticado.
   */
  async findByUsuarioId(usuarioId: number): Promise<EnderecoUsuario[]> {
    return this.enderecoRepository.find({
      where: { usuario: { id: usuarioId } },
      order: { favorito: 'DESC', id: 'ASC' },
    });
  }

  /**
   * Busca um endereço pelo ID validando que pertence ao morador autenticado.
   */
  async findOneByOwner(id: number, usuarioId: number): Promise<EnderecoUsuario> {
    const endereco = await this.enderecoRepository.findOne({
      where: { id },
      relations: ['usuario'],
    });

    if (!endereco) {
      throw new NotFoundException('Endereço não encontrado.');
    }

    // REC-15: endereço de outro morador é indistinguível de endereço inexistente (404).
    if (endereco.usuario.id !== usuarioId) {
      throw new NotFoundException('Endereço não encontrado.');
    }

    return endereco;
  }

  /**
   * Atualiza explicitamente os campos permitidos de um endereço do morador.
   */
  async update(
    id: number,
    dto: UpdateEnderecoUsuarioDto,
    usuarioId: number,
  ): Promise<EnderecoUsuario> {
    return this.dataSource.transaction(async (manager) => {
      const endereco = await this.travarEnderecoDoDono(manager, id, usuarioId);

      const anterior = { ...endereco };
      if (dto.logradouro !== undefined) endereco.logradouro = dto.logradouro;
      if (dto.numero !== undefined) endereco.numero = dto.numero;
      if (dto.complemento !== undefined) endereco.complemento = dto.complemento;
      if (dto.bairro !== undefined) endereco.bairro = dto.bairro;
      if (dto.cidade !== undefined) endereco.cidade = dto.cidade;
      if (dto.estado !== undefined) endereco.estado = dto.estado.toUpperCase();
      if (dto.cep !== undefined) endereco.cep = dto.cep;
      if (dto.apelido !== undefined) endereco.apelido = dto.apelido?.trim() || null;
      if (dto.favorito !== undefined) endereco.favorito = dto.favorito;
      if (dto.latitude !== undefined) endereco.latitude = dto.latitude;
      if (dto.longitude !== undefined) endereco.longitude = dto.longitude;

      // REC-23: só alterar a localização é bloqueado; apelido/favorito são livres (o pedido tem snapshot).
      const alterouLocalizacao = CAMPOS_DE_LOCALIZACAO.some(
        (campo) => (anterior[campo] ?? null) !== (endereco[campo] ?? null),
      );
      if (alterouLocalizacao) {
        await this.assertSemPedidoAtivo(manager, id, 'alterado');
      }

      return manager.save(EnderecoUsuario, endereco);
    });
  }

  /**
   * Remove logicamente (soft delete) um endereço pertencente ao morador autenticado,
   * preservando o histórico de pedidos vinculados.
   */
  async remove(id: number, usuarioId: number): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const endereco = await this.travarEnderecoDoDono(manager, id, usuarioId);
      await this.assertSemPedidoAtivo(manager, id, 'removido');
      await manager.softRemove(EnderecoUsuario, endereco);
    });
  }

  /**
   * Carrega o endereço do dono com lock de escrita (serializa com a criação de pedidos, que
   * trava a mesma linha) e responde 404 quando não existe ou pertence a outro morador.
   */
  private async travarEnderecoDoDono(
    manager: EntityManager,
    id: number,
    usuarioId: number,
  ): Promise<EnderecoUsuario> {
    const endereco = await manager
      .createQueryBuilder(EnderecoUsuario, 'endereco')
      .setLock('pessimistic_write')
      .where('endereco.id = :id', { id })
      .andWhere('endereco.id_usuario = :usuarioId', { usuarioId })
      .getOne();
    if (!endereco) {
      throw new NotFoundException('Endereço não encontrado.');
    }
    return endereco;
  }

  /** REC-23: 409 se o endereço estiver vinculado a pedido pendente/aceito/a caminho/em coleta. */
  private async assertSemPedidoAtivo(
    manager: EntityManager,
    enderecoId: number,
    acao: 'alterado' | 'removido',
  ): Promise<void> {
    const emUso = await manager.count(Pedido, {
      where: {
        endereco: { id: enderecoId },
        status: In(STATUS_PEDIDO_COM_ENDERECO_EM_USO),
      },
    });
    if (emUso > 0) {
      throw new ConflictException(
        `Este endereço está vinculado a um pedido de coleta em andamento e não pode ser ${acao}. Conclua ou cancele o pedido antes.`,
      );
    }
  }
}
