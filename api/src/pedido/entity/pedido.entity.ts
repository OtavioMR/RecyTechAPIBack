import { Exclude } from 'class-transformer';
import {
  AfterLoad,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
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
import type { EnderecoSnapshot } from '../endereco-snapshot';
import { RecusaPedido } from './recusa-pedido.entity';

/**
 * Pedido de coleta de recicláveis criado por um Morador e atendido por um Catador.
 */
@Entity('pedidos')
// REC-11: no máximo 1 coleta ativa por catador (garantia final no banco, além do lock no `aceitar`).
@Index('UQ_pedidos_catador_coleta_ativa', ['catador'], {
  unique: true,
  where: `"id_catador" IS NOT NULL AND "deleted_at" IS NULL AND "status" IN ('aceito', 'a_caminho', 'em_coleta')`,
})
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

  /**
   * REC-23: snapshot do endereço gravado na criação. Quando presente, `endereco` é substituído
   * por ele ao carregar o pedido; pedidos antigos (`null`) continuam usando a relação.
   */
  @Exclude()
  @Column({ name: 'endereco_snapshot', type: 'jsonb', nullable: true })
  enderecoSnapshot: EnderecoSnapshot | null;

  @OneToMany(() => ItemPedido, (itemPedido) => itemPedido.pedido, { cascade: true })
  itens: ItemPedido[];

  @OneToMany(() => RecusaPedido, (recusa) => recusa.pedido)
  recusas: RecusaPedido[];

  @DeleteDateColumn({ name: 'deleted_at', nullable: true })
  deletedAt: Date | null;

  /** Leituras do pedido passam a refletir o endereço como era na criação (REC-23). */
  @AfterLoad()
  protected aplicarSnapshotEndereco(): void {
    if (this.enderecoSnapshot) {
      this.endereco = Object.assign(new EnderecoUsuario(), this.enderecoSnapshot, {
        deletedAt: null,
      });
    }
  }
}
