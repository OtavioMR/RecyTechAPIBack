import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { DataSource, In, IsNull, Repository } from 'typeorm';
import { DadosUsuario } from '../../Dados-Usuario/entity/dados-usuario.entity';
import { EnderecoUsuario } from '../../endereco-usuario/entity/endereco-usuario.entity';
import { Pedido } from '../../pedido/entity/pedido.entity';
import { StatusPedido } from '../../pedido/enums/status-pedido.enum';
import { Role } from '../../auth/enums/role.enum';
import { assertSenhaAtual } from '../../auth/senha-atual.util';
import { ColetasGateway } from '../../realtime/coletas.gateway';
import { CreateUsuarioDto } from '../dto/create-usuario.dto';
import { UpdateUsuarioDto } from '../dto/update-usuario.dto';
import { Usuario } from '../entity/usuario.entity';

const SALT_ROUNDS = 12;

/**
 * Serviço responsável pelo ciclo de vida dos Moradores (`Usuario`),
 * garantindo hashing assíncrono seguro e cadastros atômicos em transação.
 */
@Injectable()
export class UsuarioService {
  constructor(
    @InjectRepository(Usuario)
    private readonly usuarioRepository: Repository<Usuario>,
    @InjectRepository(DadosUsuario)
    private readonly dadosUsuarioRepository: Repository<DadosUsuario>,
    private readonly dataSource: DataSource,
    private readonly coletasGateway: ColetasGateway,
  ) {}

  /**
   * Cadastra um novo Morador e seus dados de contato dentro de uma única transação SQL,
   * evitando usuários órfãos sem e-mail em caso de falha parcial.
   */
  async create(dto: CreateUsuarioDto) {
    const emailExistente = await this.dadosUsuarioRepository.findOne({
      where: { emailUsuario: dto.email },
    });
    if (emailExistente) {
      throw new ConflictException('Este e-mail já está cadastrado.');
    }

    const senhaHash = await bcrypt.hash(dto.senha, SALT_ROUNDS);

    return this.dataSource.transaction(async (manager) => {
      const novoUsuario = manager.create(Usuario, {
        nomeCompleto: dto.nomeCompleto,
        senha: senhaHash,
      });
      const usuarioSalvo = await manager.save(Usuario, novoUsuario);

      const novosDados = manager.create(DadosUsuario, {
        emailUsuario: dto.email,
        usuario: usuarioSalvo,
      });
      const dadosSalvos = await manager.save(DadosUsuario, novosDados);

      return {
        id: usuarioSalvo.id,
        nomeCompleto: usuarioSalvo.nomeCompleto,
        email: dadosSalvos.emailUsuario,
        avatarUrl: usuarioSalvo.avatarUrl ?? null,
      };
    });
  }

  /**
   * Busca um Morador pelo ID com seus dados de contato e endereços.
   */
  async findOne(id: number): Promise<Usuario> {
    const usuario = await this.usuarioRepository.findOne({
      where: { id },
      relations: ['dadosUsuario', 'enderecos'],
    });

    if (!usuario) {
      throw new NotFoundException('Usuário não encontrado.');
    }

    return usuario;
  }

  /**
   * Busca leve utilizada pela `JwtStrategy` para validar o token sem lançar `404`.
   */
  async findByIdOrNull(id: number): Promise<Usuario | null> {
    return this.usuarioRepository.findOne({
      where: { id },
      relations: ['dadosUsuario'],
    });
  }

  /**
   * Invalida todos os tokens emitidos para o morador (logout) — REC-08.
   */
  async bumpTokenVersion(id: number): Promise<void> {
    await this.usuarioRepository.increment({ id }, 'tokenVersion', 1);
  }

  /**
   * Busca os dados do usuário pelo e-mail selecionando explicitamente `usuario.senha`
   * apenas para validação no fluxo de login.
   */
  async findByEmailWithPassword(email: string): Promise<DadosUsuario | null> {
    return this.dadosUsuarioRepository
      .createQueryBuilder('dados')
      .innerJoinAndSelect('dados.usuario', 'usuario')
      .addSelect('usuario.senha')
      .where('dados.emailUsuario = :email', { email })
      .getOne();
  }

  /**
   * Atualiza os dados cadastrais do Morador autenticado de forma segura e atômica.
   */
  async update(id: number, dto: UpdateUsuarioDto): Promise<Usuario> {
    const usuario = await this.usuarioRepository.findOne({
      where: { id },
      relations: ['dadosUsuario'],
    });

    if (!usuario) {
      throw new NotFoundException('Usuário não encontrado.');
    }

    // REC-09: trocar senha ou e-mail exige a senha atual do titular.
    const emailMudou = !!dto.email && dto.email !== usuario.dadosUsuario?.emailUsuario;
    const credenciaisMudaram = !!dto.senha || emailMudou;
    if (credenciaisMudaram) {
      const { senha: senhaHash } = await this.usuarioRepository
        .createQueryBuilder('u')
        .addSelect('u.senha')
        .where('u.id = :id', { id })
        .getOneOrFail();
      await assertSenhaAtual(senhaHash, dto.senhaAtual);
    }

    if (dto.nomeCompleto) {
      usuario.nomeCompleto = dto.nomeCompleto;
    }

    if (dto.avatarUrl !== undefined) {
      usuario.avatarUrl = dto.avatarUrl;
    }

    if (dto.senha) {
      usuario.senha = await bcrypt.hash(dto.senha, SALT_ROUNDS);
    }

    if (dto.email && usuario.dadosUsuario && dto.email !== usuario.dadosUsuario.emailUsuario) {
      const emailExistente = await this.dadosUsuarioRepository.findOne({
        where: { emailUsuario: dto.email },
      });
      if (emailExistente && emailExistente.id !== usuario.dadosUsuario.id) {
        throw new ConflictException('Este e-mail já está em uso.');
      }
      usuario.dadosUsuario.emailUsuario = dto.email;
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.save(Usuario, usuario);
      if (dto.email && usuario.dadosUsuario) {
        await manager.save(DadosUsuario, usuario.dadosUsuario);
      }
      if (credenciaisMudaram) {
        await manager.increment(Usuario, { id }, 'tokenVersion', 1);
      }
    });

    if (credenciaisMudaram) {
      this.coletasGateway.disconnectUser(Role.USUARIO, id);
    }

    return this.findOne(id);
  }

  /**
   * Remove logicamente (soft delete) a conta do Morador autenticado,
   * preservando o histórico de pedidos e cancelando pedidos ainda não iniciados.
   */
  async remove(id: number): Promise<void> {
    const usuario = await this.usuarioRepository.findOne({ where: { id } });
    if (!usuario) {
      throw new NotFoundException('Usuário não encontrado.');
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
          'Não é possível encerrar a conta enquanto houver uma coleta a caminho ou em andamento.',
        );
      }

      await manager
        .createQueryBuilder()
        .update(Pedido)
        .set({
          status: StatusPedido.CANCELADO,
          canceladoEm: new Date(),
          motivoCancelamento: 'Conta do morador encerrada',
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
}
