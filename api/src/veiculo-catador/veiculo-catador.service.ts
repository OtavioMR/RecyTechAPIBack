import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Catador } from '../catador/entity/catador.entity';
import { CreateVeiculoCatadorDto } from './dto/create-veiculo.dto';
import { UpdateVeiculoCatadorDto } from './dto/update-veiculo.dto';
import { VeiculoCatador } from './entity/veiculo.entity';

/**
 * Serviço para gerenciamento dos veículos do Catador autenticado,
 * com validação de unicidade de placa e isolamento por proprietário.
 */
@Injectable()
export class VeiculoCatadorService {
  constructor(
    @InjectRepository(VeiculoCatador)
    private readonly veiculoRepository: Repository<VeiculoCatador>,
  ) {}

  /**
   * Cadastra um novo veículo para o catador autenticado.
   */
  async create(dto: CreateVeiculoCatadorDto, catadorId: number): Promise<VeiculoCatador> {
    const placaNormalizada = dto.placa.trim().toUpperCase();

    const placaExistente = await this.veiculoRepository.findOne({
      where: { placa: placaNormalizada },
    });
    if (placaExistente) {
      throw new ConflictException('Já existe um veículo cadastrado com esta placa.');
    }

    const veiculo = this.veiculoRepository.create({
      placa: placaNormalizada,
      modelo: dto.modelo,
      porte: dto.porte,
      catador: { id: catadorId } as Catador,
    });

    return this.veiculoRepository.save(veiculo);
  }

  /**
   * Lista todos os veículos pertencentes ao catador autenticado.
   */
  async findByCatadorId(catadorId: number): Promise<VeiculoCatador[]> {
    return this.veiculoRepository.find({
      where: { catador: { id: catadorId } },
      order: { id: 'ASC' },
    });
  }

  /**
   * Busca um veículo específico garantindo que ele pertence ao catador autenticado.
   */
  async findOneByOwner(id: number, catadorId: number): Promise<VeiculoCatador> {
    const veiculo = await this.veiculoRepository.findOne({
      where: { id },
      relations: ['catador'],
    });

    if (!veiculo) {
      throw new NotFoundException('Veículo não encontrado.');
    }

    if (veiculo.catador.id !== catadorId) {
      // REC-15: veículo de outro catador é indistinguível de veículo inexistente (404).
      throw new NotFoundException('Veículo não encontrado.');
    }

    return veiculo;
  }

  /**
   * Atualiza os dados de um veículo do catador autenticado.
   */
  async update(
    id: number,
    dto: UpdateVeiculoCatadorDto,
    catadorId: number,
  ): Promise<VeiculoCatador> {
    const veiculo = await this.findOneByOwner(id, catadorId);

    if (dto.placa !== undefined) {
      const placaNormalizada = dto.placa.trim().toUpperCase();
      if (placaNormalizada !== veiculo.placa) {
        const placaExistente = await this.veiculoRepository.findOne({
          where: { placa: placaNormalizada },
        });
        if (placaExistente && placaExistente.id !== id) {
          throw new ConflictException('Já existe outro veículo cadastrado com esta placa.');
        }
        veiculo.placa = placaNormalizada;
      }
    }

    if (dto.modelo !== undefined) veiculo.modelo = dto.modelo;
    if (dto.porte !== undefined) veiculo.porte = dto.porte;

    return this.veiculoRepository.save(veiculo);
  }

  /**
   * Remove logicamente (soft delete) um veículo pertencente ao catador autenticado.
   */
  async remove(id: number, catadorId: number): Promise<void> {
    const veiculo = await this.findOneByOwner(id, catadorId);
    await this.veiculoRepository.softRemove(veiculo);
  }
}
