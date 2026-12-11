import { Column, CreateDateColumn, Entity, Index, OneToMany, PrimaryColumn } from 'typeorm';
import { RefreshToken } from './refresh-token.entity';

/** Grupo de conta da sessão (admin e super admin compartilham a tabela `administradores`). */
export enum PapelSessao {
  USUARIO = 'usuario',
  CATADOR = 'catador',
  ADMIN = 'admin',
}

/**
 * Sessão de login (família de refresh tokens). Revogar a sessão invalida imediatamente o access
 * token (`sid`) e todos os refresh tokens dela. Não guarda IP nem user-agent (minimização LGPD).
 */
@Entity('sessoes_auth')
@Index('IDX_sessoes_auth_conta', ['papel', 'contaId'])
export class SessaoAuth {
  /** UUID gerado pela aplicação (`crypto.randomUUID`), sem depender de extensão do PostgreSQL. */
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'PK_sessoes_auth_id' })
  id: string;

  @Column({ type: 'varchar', length: 16 })
  papel: PapelSessao;

  @Column({ name: 'conta_id', type: 'int' })
  contaId: number;

  /** `tokenVersion` da conta na criação: troca de senha/logout global invalida a sessão. */
  @Column({ name: 'token_version', type: 'int' })
  tokenVersion: number;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;

  /** Expiração absoluta da sessão (não renovável). */
  @Column({ name: 'expira_em', type: 'timestamptz' })
  expiraEm: Date;

  /** Última renovação; usada para expiração por inatividade. */
  @Column({ name: 'ultimo_uso_em', type: 'timestamptz' })
  ultimoUsoEm: Date;

  @Column({ name: 'revogado_em', type: 'timestamptz', nullable: true })
  revogadoEm: Date | null;

  @Column({ name: 'motivo_revogacao', type: 'varchar', length: 32, nullable: true })
  motivoRevogacao: string | null;

  @OneToMany(() => RefreshToken, (t) => t.sessao)
  tokens: RefreshToken[];
}
