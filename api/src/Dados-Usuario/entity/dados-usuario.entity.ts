import { Column, DeleteDateColumn, Entity, Index, JoinColumn, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Usuario } from '../../Usuario/entity/usuario.entity';

/**
 * Dados de contato do Morador (sem CPF, conforme diretriz de privacidade/LGPD do produto).
 */
@Entity('dados_usuario')
// REC-16: índice único funcional em LOWER(email) criado por migration (o TypeORM não modela expressões).
@Index('UQ_dados_usuario_email_lower_active', { synchronize: false })
@Index('UQ_dados_usuario_email_active', ['emailUsuario'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
export class DadosUsuario {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: true })
  telefone: string;

  @Column()
  emailUsuario: string;

  @OneToOne(() => Usuario, (usuario) => usuario.dadosUsuario, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_usuario' })
  usuario: Usuario;

  @DeleteDateColumn({ name: 'deleted_at', nullable: true })
  deletedAt: Date | null;
}
