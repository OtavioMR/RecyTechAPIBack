import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Usuario } from '../Usuario/entity/usuario.entity';
import { CreateEnderecoUsuarioDto } from './dto/create-endereco-usuario.dto';
import { UpdateEnderecoUsuarioDto } from './dto/update-endereco-usuario.dto';
import { EnderecoUsuario } from './entity/endereco-usuario.entity';

/**
 * Serviço para gerenciamento dos endereços de coleta do Morador,
 * garantindo isolamento estrito de propriedade (BOLA/IDOR protection).
 */
@Injectable()
export class EnderecoUsuarioService {
  constructor(
    @InjectRepository(EnderecoUsuario)
    private readonly enderecoRepository: Repository<EnderecoUsuario>,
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

    if (endereco.usuario.id !== usuarioId) {
      throw new ForbiddenException('Você não tem permissão para acessar este endereço.');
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
    const endereco = await this.findOneByOwner(id, usuarioId);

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

    return this.enderecoRepository.save(endereco);
  }

  /**
   * Remove logicamente (soft delete) um endereço pertencente ao morador autenticado,
   * preservando o histórico de pedidos vinculados.
   */
  async remove(id: number, usuarioId: number): Promise<void> {
    const endereco = await this.findOneByOwner(id, usuarioId);
    await this.enderecoRepository.softRemove(endereco);
  }
}
