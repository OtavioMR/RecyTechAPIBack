import {
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Catador } from '../../catador/entity/catador.entity';
import { Pedido } from './pedido.entity';

/**
 * Registra que um catador específico recusou ou desistiu de um pedido.
 * Mantém o pedido `pendente` para outros catadores, ocultando-o apenas da fila deste catador.
 */
@Entity('recusas_pedido')
@Index('UQ_recusas_pedido_catador_active', ['pedido', 'catador'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
export class RecusaPedido {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Pedido, (pedido) => pedido.recusas, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_pedido' })
  pedido: Pedido;

  @ManyToOne(() => Catador, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_catador' })
  catador: Catador;

  @CreateDateColumn()
  criadoEm: Date;

  @DeleteDateColumn({ name: 'deleted_at', nullable: true })
  deletedAt: Date | null;
}
