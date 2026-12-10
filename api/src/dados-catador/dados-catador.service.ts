import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UpdateDadosCatadorDto } from './dto/update-dadosCatador.dto';
import { DadosCatador } from './entity/dados-catador.entity';

/**
 * Serviço para consulta e atualização dos dados de contato do Catador autenticado.
 */
@Injectable()
export class DadosCatadorService {
  constructor(
    @InjectRepository(DadosCatador)
    private readonly dadosRepository: Repository<DadosCatador>,
  ) {}

  /**
   * Retorna os dados de contato vinculados ao catador autenticado.
   */
  async findByCatadorId(catadorId: number): Promise<DadosCatador> {
    const dados = await this.dadosRepository.findOne({
      where: { catador: { id: catadorId } },
    });

    if (!dados) {
      throw new NotFoundException('Dados de contato do catador não encontrados.');
    }

    return dados;
  }

  /**
   * Atualiza telefone e/ou e-mail do catador autenticado de forma explícita.
   */
  async atualizarDados(dto: UpdateDadosCatadorDto, catadorId: number): Promise<DadosCatador> {
    const dados = await this.findByCatadorId(catadorId);

    if (dto.email !== undefined && dto.email !== dados.email) {
      const emailEmUso = await this.dadosRepository.findOne({
        where: { email: dto.email },
      });
      if (emailEmUso && emailEmUso.id !== dados.id) {
        throw new ConflictException('Este e-mail já está em uso por outro catador.');
      }
      dados.email = dto.email;
    }

    if (dto.telefone !== undefined) {
      dados.telefone = dto.telefone;
    }

    return this.dadosRepository.save(dados);
  }
}
