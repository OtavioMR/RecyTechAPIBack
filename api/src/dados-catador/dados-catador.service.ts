import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { Role } from '../auth/enums/role.enum';
import { assertSenhaAtual } from '../auth/senha-atual.util';
import { escaparLike } from '../common/util/like.util';
import { Catador } from '../catador/entity/catador.entity';
import { ColetasGateway } from '../realtime/coletas.gateway';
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
    @InjectRepository(Catador)
    private readonly catadorRepository: Repository<Catador>,
    private readonly coletasGateway: ColetasGateway,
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

    const novoEmail = dto.email?.trim().toLowerCase();
    const emailMudou = novoEmail !== undefined && novoEmail !== dados.email?.trim().toLowerCase();
    if (emailMudou) {
      // REC-09: trocar o e-mail exige a senha atual do titular.
      const { senha: senhaHash } = await this.catadorRepository
        .createQueryBuilder('c')
        .addSelect('c.senha')
        .where('c.id = :id', { id: catadorId })
        .getOneOrFail();
      await assertSenhaAtual(senhaHash, dto.senhaAtual);

      const emailEmUso = await this.dadosRepository.findOne({
        where: { email: ILike(escaparLike(novoEmail)) },
      });
      if (emailEmUso && emailEmUso.id !== dados.id) {
        throw new ConflictException('Este e-mail já está em uso por outro catador.');
      }
      dados.email = novoEmail;
    }

    if (dto.telefone !== undefined) {
      dados.telefone = dto.telefone;
    }

    const salvo = await this.dadosRepository.save(dados);

    if (emailMudou) {
      await this.catadorRepository.increment({ id: catadorId }, 'tokenVersion', 1);
      this.coletasGateway.disconnectUser(Role.CATADOR, catadorId);
    }

    return salvo;
  }
}
