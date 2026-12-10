import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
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

    if (dto.emailUsuario !== undefined && dto.emailUsuario !== dados.emailUsuario) {
      const emailEmUso = await this.dadosRepository.findOne({
        where: { emailUsuario: dto.emailUsuario },
      });
      if (emailEmUso && emailEmUso.id !== dados.id) {
        throw new ConflictException('Este e-mail já está em uso por outra conta.');
      }
      dados.emailUsuario = dto.emailUsuario;
    }

    if (dto.telefone !== undefined) {
      dados.telefone = dto.telefone;
    }

    return this.dadosRepository.save(dados);
  }
}
