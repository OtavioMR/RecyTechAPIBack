import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { Role } from '../../auth/enums/role.enum';
import { assertSenhaAtual } from '../../auth/senha-atual.util';
import { escaparLike } from '../../common/util/like.util';
import { ColetasGateway } from '../../realtime/coletas.gateway';
import { Usuario } from '../../Usuario/entity/usuario.entity';
import { UpdateDadosUsuarioDto } from '../dto/update-dados-usuario';
import { DadosUsuario } from '../entity/dados-usuario.entity';

/**
 * Serviço para consulta e atualização dos dados de contato do Morador autenticado.
 */
@Injectable()
export class DadosUsuarioService {
  constructor(
    @InjectRepository(DadosUsuario)
    private readonly dadosRepository: Repository<DadosUsuario>,
    @InjectRepository(Usuario)
    private readonly usuarioRepository: Repository<Usuario>,
    private readonly coletasGateway: ColetasGateway,
  ) {}

  /**
   * Retorna os dados de contato vinculados ao morador autenticado.
   */
  async findByUsuarioId(usuarioId: number): Promise<DadosUsuario> {
    const dados = await this.dadosRepository.findOne({
      where: { usuario: { id: usuarioId } },
    });

    if (!dados) {
      throw new NotFoundException('Dados de contato do morador não encontrados.');
    }

    return dados;
  }

  /**
   * Atualiza explicitamente telefone e/ou e-mail do morador logado,
   * prevenindo Mass Assignment e conflito de e-mails duplicados.
   */
  async updateDados(dto: UpdateDadosUsuarioDto, usuarioId: number): Promise<DadosUsuario> {
    const dados = await this.findByUsuarioId(usuarioId);

    const novoEmail = dto.emailUsuario?.trim().toLowerCase();
    const emailMudou =
      novoEmail !== undefined && novoEmail !== dados.emailUsuario?.trim().toLowerCase();
    if (emailMudou) {
      // REC-09: trocar o e-mail exige a senha atual do titular.
      const { senha: senhaHash } = await this.usuarioRepository
        .createQueryBuilder('u')
        .addSelect('u.senha')
        .where('u.id = :id', { id: usuarioId })
        .getOneOrFail();
      await assertSenhaAtual(senhaHash, dto.senhaAtual);

      const emailEmUso = await this.dadosRepository.findOne({
        where: { emailUsuario: ILike(escaparLike(novoEmail)) },
      });
      if (emailEmUso && emailEmUso.id !== dados.id) {
        throw new ConflictException('Este e-mail já está em uso por outra conta.');
      }
      dados.emailUsuario = novoEmail;
    }

    if (dto.telefone !== undefined) {
      dados.telefone = dto.telefone;
    }

    const salvo = await this.dadosRepository.save(dados);

    if (emailMudou) {
      await this.usuarioRepository.increment({ id: usuarioId }, 'tokenVersion', 1);
      this.coletasGateway.disconnectUser(Role.USUARIO, usuarioId);
    }

    return salvo;
  }
}
