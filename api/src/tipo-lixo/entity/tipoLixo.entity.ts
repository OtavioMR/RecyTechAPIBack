import { Column, DeleteDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Categorias de materiais recicláveis aceitas pela plataforma.
 */
@Entity('tipos_lixo')
@Index('UQ_tipos_lixo_nome_active', ['nome'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
export class TipoLixo {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  nome: string;

  @Column({ nullable: true })
  descricao: string;

  @Column({ default: true })
  ativo: boolean;

  @DeleteDateColumn({ name: 'deleted_at', nullable: true })
  deletedAt: Date | null;
}
