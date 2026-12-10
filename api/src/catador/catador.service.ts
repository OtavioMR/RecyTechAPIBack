import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { DataSource, Repository } from 'typeorm';
import { DadosCatador } from '../dados-catador/entity/dados-catador.entity';
import { CreateCatadorDto } from './dto/create-catador.dto';
import { UpdateCatadorDto } from './dto/update-catador.dto';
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
  ) {}

  /**
   * Cadastra um novo Catador e seu registro `DadosCatador` (1:1) em uma única transação.
   */
  async create(dto: CreateCatadorDto) {
    const usuarioExistente = await this.catadorRepository.findOne({
      where: { nomeUsuario: dto.nomeUsuario },
    });
    if (usuarioExistente) {
      throw new ConflictException('Este nome de usuário já está em uso.');
    }

    const emailExistente = await this.dadosCatadorRepository.findOne({
      where: { email: dto.email },
    });
    if (emailExistente) {
      throw new ConflictException('Este e-mail já está cadastrado.');
    }

    const senhaHash = await bcrypt.hash(dto.senha, SALT_ROUNDS);

    return this.dataSource.transaction(async (manager) => {
      const novoCatador = manager.create(Catador, {
        nomeCompleto: dto.nomeCompleto,
        nomeUsuario: dto.nomeUsuario,
        senha: senhaHash,
      });
      const catadorSalvo = await manager.save(Catador, novoCatador);

      const novosDados = manager.create(DadosCatador, {
        email: dto.email,
        catador: catadorSalvo,
      });
      const dadosSalvos = await manager.save(DadosCatador, novosDados);

      return {
        id: catadorSalvo.id,
        nomeCompleto: catadorSalvo.nomeCompleto,
        nomeUsuario: catadorSalvo.nomeUsuario,
        email: dadosSalvos.email,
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
    return this.catadorRepository.findOne({ where: { id } });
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
      .where('dados.email = :email', { email })
      .getOne();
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

    if (dto.nomeUsuario && dto.nomeUsuario !== catador.nomeUsuario) {
      const existente = await this.catadorRepository.findOne({
        where: { nomeUsuario: dto.nomeUsuario },
      });
      if (existente && existente.id !== id) {
        throw new ConflictException('Este nome de usuário já está em uso.');
      }
      catador.nomeUsuario = dto.nomeUsuario;
    }

    if (dto.nomeCompleto) {
      catador.nomeCompleto = dto.nomeCompleto;
    }

    if (dto.senha) {
      catador.senha = await bcrypt.hash(dto.senha, SALT_ROUNDS);
    }

    if (dto.email && catador.dadosCatador && dto.email !== catador.dadosCatador.email) {
      const emailExistente = await this.dadosCatadorRepository.findOne({
        where: { email: dto.email },
      });
      if (emailExistente && emailExistente.id !== catador.dadosCatador.id) {
        throw new ConflictException('Este e-mail já está em uso.');
      }
      catador.dadosCatador.email = dto.email;
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.save(Catador, catador);
      if (dto.email && catador.dadosCatador) {
        await manager.save(DadosCatador, catador.dadosCatador);
      }
    });

    return this.findOne(id);
  }

  /**
   * Remove a conta do Catador autenticado (dados e veículos são removidos via CASCADE).
   */
  async remove(id: number): Promise<void> {
    const catador = await this.catadorRepository.findOne({ where: { id } });
    if (!catador) {
      throw new NotFoundException('Catador não encontrado.');
    }
    await this.catadorRepository.delete(id);
  }
}
