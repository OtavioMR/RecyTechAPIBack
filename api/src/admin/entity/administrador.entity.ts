import { Exclude } from 'class-transformer';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AdminLevel } from '../enums/admin-level.enum';
import { AdminPermission } from '../enums/admin-permission.enum';

/**
 * Entidade que representa um Administrador da plataforma RecyTech.
 * Suporta hierarquia (`super_admin`, `admin`, `operador`, `visualizador`)
 * e permissões granulares em JSONB.
 */
@Entity('administradores')
// REC-16: índice único funcional em LOWER(email) criado por migration (o TypeORM não modela expressões).
@Index('UQ_administradores_email_lower_active', { synchronize: false })
@Index('UQ_administradores_email_active', ['email'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
export class Administrador {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  nomeCompleto: string;

  @Column()
  email: string;

  @Exclude()
  @Column({ select: false })
  senha: string;

  /** Versão da sessão: incrementada em logout/troca de senha ou e-mail/desativação (REC-08). */
  @Exclude()
  @Column({ name: 'token_version', type: 'int', default: 0 })
  tokenVersion: number;

  @Column({
    type: 'enum',
    enum: AdminLevel,
    default: AdminLevel.VISUALIZADOR,
  })
  nivel: AdminLevel;

  @Column({
    type: 'jsonb',
    default: () => "'[]'",
  })
  permissoes: AdminPermission[];

  @Column({ default: true })
  ativo: boolean;

  @Column({ type: 'int', nullable: true })
  criadoPorId: number | null;

  @CreateDateColumn()
  criadoEm: Date;

  @UpdateDateColumn()
  atualizadoEm: Date;

  @DeleteDateColumn({ name: 'deleted_at', nullable: true })
  deletedAt: Date | null;
}
