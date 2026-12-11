import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { DataSource, ILike, In, IsNull, Repository } from 'typeorm';
import { Role } from '../auth/enums/role.enum';
import { escaparLike } from '../common/util/like.util';
import { assertSenhaAtual } from '../auth/senha-atual.util';
import { DadosCatador } from '../dados-catador/entity/dados-catador.entity';
import { Pedido } from '../pedido/entity/pedido.entity';
import { RecusaPedido } from '../pedido/entity/recusa-pedido.entity';
import { StatusPedido } from '../pedido/enums/status-pedido.enum';
import { ColetasGateway } from '../realtime/coletas.gateway';
import { VeiculoCatador } from '../veiculo-catador/entity/veiculo.entity';
import { CreateCatadorDto } from './dto/create-catador.dto';
import { UpdateCatadorDto } from './dto/update-catador.dto';
import { UpdateLocalizacaoCatadorDto } from './dto/update-localizacao-catador.dto';
import { Catador } from './entity/catador.entity';

const SALT_ROUNDS = 12;

/**
 * Serviço responsável pelo ciclo de vida dos Catadores,
 * com cadastro atômico em transação e hashing assíncrono seguro.
 */
@Injectable()
export class CatadorService {
  constructor(
    @InjectRepository(Catador)
    private readonly catadorRepository: Repository<Catador>,
    @InjectRepository(DadosCatador)
    private readonly dadosCatadorRepository: Repository<DadosCatador>,
    private readonly dataSource: DataSource,
    private readonly coletasGateway: ColetasGateway,
  ) {}

  /**
   * Cadastra um novo Catador e seu registro `DadosCatador` (1:1) em uma única transação.
   */
  async create(dto: CreateCatadorDto) {
    // REC-16: e-mail sempre normalizado; comparação case-insensitive.
    const email = dto.email.trim().toLowerCase();
    if (await this.emailEmUso(email)) {
      throw new ConflictException('Este e-mail já está cadastrado.');
    }

    const senhaHash = await bcrypt.hash(dto.senha, SALT_ROUNDS);

    return this.dataSource.transaction(async (manager) => {
      const novoCatador = manager.create(Catador, {
        nomeCompleto: dto.nomeCompleto,
        senha: senhaHash,
      });
      const catadorSalvo = await manager.save(Catador, novoCatador);

      const novosDados = manager.create(DadosCatador, {
        email,
        catador: catadorSalvo,
      });
      const dadosSalvos = await manager.save(DadosCatador, novosDados);

      return {
        id: catadorSalvo.id,
        nomeCompleto: catadorSalvo.nomeCompleto,
        email: dadosSalvos.email,
        avatarUrl: catadorSalvo.avatarUrl ?? null,
      };
    });
  }

  /**
   * Retorna o perfil completo do catador com seus dados de contato e veículos.
   */
  async findOne(id: number): Promise<Catador> {
    const catador = await this.catadorRepository.findOne({
      where: { id },
      relations: ['dadosCatador', 'veiculos'],
    });

    if (!catador) {
      throw new NotFoundException('Catador não encontrado.');
    }

    return catador;
  }

  /**
   * Busca leve utilizada pela `JwtStrategy` para validar o token sem lançar `404`.
   */
  async findByIdOrNull(id: number): Promise<Catador | null> {
    return this.catadorRepository.findOne({
      where: { id },
      relations: ['dadosCatador'],
    });
  }

  /**
   * Invalida todos os tokens emitidos para o catador (logout) — REC-08.
   */
  async bumpTokenVersion(id: number): Promise<void> {
    await this.catadorRepository.increment({ id }, 'tokenVersion', 1);
  }

  /**
   * Busca os dados do catador pelo e-mail selecionando explicitamente `catador.senha`
   * apenas para validação no fluxo de login.
   */
  async findByEmailWithPassword(email: string): Promise<DadosCatador | null> {
    return this.dadosCatadorRepository
      .createQueryBuilder('dados')
      .innerJoinAndSelect('dados.catador', 'catador')
      .addSelect('catador.senha')
      .where('LOWER(dados.email) = :email', { email: email.trim().toLowerCase() })
      .getOne();
  }

  /** Existe catador ativo com este e-mail (comparação case-insensitive)? Opcionalmente ignora um registro. */
  private async emailEmUso(email: string, ignorarDadosId?: number): Promise<boolean> {
    // ILIKE sem curingas (escapados) == igualdade case-insensitive.
    const existente = await this.dadosCatadorRepository.findOne({
      where: { email: ILike(escaparLike(email.trim())) },
    });
    return !!existente && existente.id !== ignorarDadosId;
  }

  /**
   * Atualiza os dados cadastrais do Catador autenticado de forma atômica.
   */
  async update(id: number, dto: UpdateCatadorDto): Promise<Catador> {
    const catador = await this.catadorRepository.findOne({
      where: { id },
      relations: ['dadosCatador'],
    });

    if (!catador) {
      throw new NotFoundException('Catador não encontrado.');
    }

    // REC-09: trocar senha ou e-mail exige a senha atual do titular.
    const novoEmail = dto.email?.trim().toLowerCase();
    const emailMudou = !!novoEmail && novoEmail !== catador.dadosCatador?.email?.trim().toLowerCase();
    const credenciaisMudaram = !!dto.senha || emailMudou;
    if (credenciaisMudaram) {
      const { senha: senhaHash } = await this.catadorRepository
        .createQueryBuilder('c')
        .addSelect('c.senha')
        .where('c.id = :id', { id })
        .getOneOrFail();
      await assertSenhaAtual(senhaHash, dto.senhaAtual);
    }

    if (dto.nomeCompleto) {
      catador.nomeCompleto = dto.nomeCompleto;
    }

    if (dto.avatarUrl !== undefined) {
      catador.avatarUrl = dto.avatarUrl;
    }

    if (dto.senha) {
      catador.senha = await bcrypt.hash(dto.senha, SALT_ROUNDS);
    }

    if (novoEmail && catador.dadosCatador && emailMudou) {
      if (await this.emailEmUso(novoEmail, catador.dadosCatador.id)) {
        throw new ConflictException('Este e-mail já está em uso.');
      }
      catador.dadosCatador.email = novoEmail;
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.save(Catador, catador);
      if (dto.email && catador.dadosCatador) {
        await manager.save(DadosCatador, catador.dadosCatador);
      }
      if (credenciaisMudaram) {
        await manager.increment(Catador, { id }, 'tokenVersion', 1);
      }
    });

    if (credenciaisMudaram) {
      this.coletasGateway.disconnectUser(Role.CATADOR, id);
    }

    return this.findOne(id);
  }

  /**
   * Atualiza a última localização conhecida do Catador (GPS ou IP).
   */
  async atualizarLocalizacao(id: number, dto: UpdateLocalizacaoCatadorDto) {
    const agora = new Date();
    const fonte = dto.fonte ?? 'gps';
    const result = await this.catadorRepository.update(id, {
      latitude: dto.latitude,
      longitude: dto.longitude,
      localizacaoFonte: fonte,
      localizacaoAtualizadaEm: agora,
    });

    if (!result.affected) {
      throw new NotFoundException('Catador não encontrado.');
    }

    // REC-20: o despacho usa a posição em memória; sem isso o REST deixava a posição antiga valendo.
    this.coletasGateway.syncCatadorLocationInMemory(id, dto.latitude, dto.longitude, fonte);

    return {
      latitude: dto.latitude,
      longitude: dto.longitude,
      localizacaoFonte: fonte,
      localizacaoAtualizadaEm: agora,
    };
  }

  /**
   * Remove logicamente (soft delete) a conta do Catador autenticado,
   * devolvendo pedidos apenas aceitos para a fila pendente e preservando histórico.
   */
  async remove(id: number): Promise<void> {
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
          'Não é possível encerrar a conta enquanto houver uma coleta a caminho ou em andamento.',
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
}
