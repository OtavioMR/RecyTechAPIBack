import { Exclude } from 'class-transformer';
import {
  Column,
  CreateDateColumn,
  Entity,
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
export class Administrador {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  nomeCompleto: string;

  @Column({ unique: true })
  email: string;

  @Exclude()
  @Column({ select: false })
  senha: string;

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
}
