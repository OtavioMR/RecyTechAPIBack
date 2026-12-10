import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Catador } from '../../catador/entity/catador.entity';

/**
 * Veículo cadastrado por um Catador (necessário ao menos 1 para aceitar coletas).
 */
@Entity('veiculos_catador')
export class VeiculoCatador {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  placa: string;

  @Column()
  modelo: string;

  @Column()
  porte: string;

  @ManyToOne(() => Catador, (catador) => catador.veiculos, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_catador' })
  catador: Catador;
}
