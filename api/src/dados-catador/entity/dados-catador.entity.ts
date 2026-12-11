import { Column, DeleteDateColumn, Entity, Index, JoinColumn, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Catador } from '../../catador/entity/catador.entity';

/**
 * Dados de contato do Catador (relação 1:1 com `Catador`, sem campo `cpf`).
 */
@Entity('dados_catador')
// REC-16: índice único funcional em LOWER(email) criado por migration (o TypeORM não modela expressões).
@Index('UQ_dados_catador_email_lower_active', { synchronize: false })
@Index('UQ_dados_catador_email_active', ['email'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
export class DadosCatador {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: true })
  telefone: string;

  @Column()
  email: string;

  @OneToOne(() => Catador, (catador) => catador.dadosCatador, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_catador' })
  catador: Catador;

  @DeleteDateColumn({ name: 'deleted_at', nullable: true })
  deletedAt: Date | null;
}
