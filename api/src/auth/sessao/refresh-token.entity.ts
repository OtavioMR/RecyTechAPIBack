import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn, Unique } from 'typeorm';
import { SessaoAuth } from './sessao-auth.entity';

/**
 * Refresh token opaco de uso único. Só o hash SHA-256 é persistido; um token já usado
 * reapresentado fora da janela de concorrência revoga a sessão inteira (detecção de reuso).
 */
@Entity('refresh_tokens')
@Unique('UQ_refresh_tokens_token_hash', ['tokenHash'])
export class RefreshToken {
  /** UUID gerado pela aplicação (`crypto.randomUUID`), sem depender de extensão do PostgreSQL. */
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'PK_refresh_tokens_id' })
  id: string;

  @Index('IDX_refresh_tokens_sessao')
  @Column({ name: 'sessao_id', type: 'uuid' })
  sessaoId: string;

  @ManyToOne(() => SessaoAuth, (s) => s.tokens, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sessao_id', foreignKeyConstraintName: 'FK_refresh_tokens_sessao' })
  sessao: SessaoAuth;

  @Column({ name: 'token_hash', type: 'char', length: 64 })
  tokenHash: string;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;

  @Column({ name: 'usado_em', type: 'timestamptz', nullable: true })
  usadoEm: Date | null;
}
