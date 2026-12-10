import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Catador } from '../../catador/entity/catador.entity';
import { EnderecoUsuario } from '../../endereco-usuario/entity/endereco-usuario.entity';
import { ItemPedido } from '../../item-pedido/entity/itemPedido.entity';
import { Usuario } from '../../Usuario/entity/usuario.entity';
import { StatusPedido } from '../enums/status-pedido.enum';
import { RecusaPedido } from './recusa-pedido.entity';

/**
 * Pedido de coleta de recicláveis criado por um Morador e atendido por um Catador.
 */
@Entity('pedidos')
export class Pedido {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'enum', enum: StatusPedido, default: StatusPedido.PENDENTE })
  status: StatusPedido;

  @Column({ type: 'varchar', length: 300, nullable: true })
  observacao: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  motivoCancelamento: string | null;

  @Column({ name: 'raio_atual_km', type: 'double precision', default: 6 })
  raioAtualKm: number;

  @Column({ name: 'ultima_expansao_em', type: 'timestamp', nullable: true })
  ultimaExpansaoEm: Date | null;

  @CreateDateColumn()
  criadoEm: Date;

  @Column({ type: 'timestamp', nullable: true })
  aceitoEm: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  concluidoEm: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  canceladoEm: Date | null;

  @ManyToOne(() => Usuario, (usuario) => usuario.pedidos, { eager: true })
  @JoinColumn({ name: 'id_usuario' })
  usuario: Usuario;

  @ManyToOne(() => Catador, (catador) => catador.pedidos, { eager: true, nullable: true })
  @JoinColumn({ name: 'id_catador' })
  catador: Catador | null;

  @ManyToOne(() => EnderecoUsuario, { eager: true })
  @JoinColumn({ name: 'id_endereco' })
  endereco: EnderecoUsuario;

  @OneToMany(() => ItemPedido, (itemPedido) => itemPedido.pedido, { cascade: true })
  itens: ItemPedido[];

  @OneToMany(() => RecusaPedido, (recusa) => recusa.pedido)
  recusas: RecusaPedido[];

  @DeleteDateColumn({ name: 'deleted_at', nullable: true })
  deletedAt: Date | null;
}
