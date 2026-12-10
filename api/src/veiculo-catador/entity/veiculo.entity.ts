import { Column, DeleteDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Catador } from '../../catador/entity/catador.entity';

/**
 * Veículo cadastrado por um Catador (necessário ao menos 1 para aceitar coletas).
 */
@Entity('veiculos_catador')
@Index('UQ_veiculos_catador_placa_active', ['placa'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
export class VeiculoCatador {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  placa: string;

  @Column()
  modelo: string;

  @Column()
  porte: string;

  @ManyToOne(() => Catador, (catador) => catador.veiculos, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_catador' })
  catador: Catador;

  @DeleteDateColumn({ name: 'deleted_at', nullable: true })
  deletedAt: Date | null;
}
