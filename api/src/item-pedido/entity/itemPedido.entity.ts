import { Column, DeleteDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Pedido } from '../../pedido/entity/pedido.entity';
import { TipoLixo } from '../../tipo-lixo/entity/tipoLixo.entity';
import { QuantidadeItem } from '../enums/quantidade-item.enum';

/**
 * Item individual de um pedido de coleta (tipo de material + volume estimado).
 */
@Entity('itens_pedido')
export class ItemPedido {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'enum', enum: QuantidadeItem })
  quantidade: QuantidadeItem;

  @ManyToOne(() => TipoLixo, { eager: true })
  @JoinColumn({ name: 'id_tipo_lixo' })
  tipoLixo: TipoLixo;

  @ManyToOne(() => Pedido, (pedido) => pedido.itens, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_pedido' })
  pedido: Pedido;

  @DeleteDateColumn({ name: 'deleted_at', nullable: true })
  deletedAt: Date | null;
}
