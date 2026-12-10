import {
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Catador } from '../../catador/entity/catador.entity';
import { Pedido } from './pedido.entity';

/**
 * Registra que um catador específico recusou ou desistiu de um pedido.
 * Mantém o pedido `pendente` para outros catadores, ocultando-o apenas da fila deste catador.
 */
@Entity('recusas_pedido')
@Unique(['pedido', 'catador'])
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
}
