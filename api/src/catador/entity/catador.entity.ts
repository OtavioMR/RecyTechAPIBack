import { Exclude } from 'class-transformer';
import { Column, DeleteDateColumn, Entity, OneToMany, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { DadosCatador } from '../../dados-catador/entity/dados-catador.entity';
import { Pedido } from '../../pedido/entity/pedido.entity';
import { VeiculoCatador } from '../../veiculo-catador/entity/veiculo.entity';

/**
 * Entidade que representa um Catador parceiro responsável pelas coletas.
 * A coluna `senha` possui `select: false` e `@Exclude()` para proteção de credenciais.
 */
@Entity('catadores')
export class Catador {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  nomeCompleto: string;

  @Column({ type: 'text', nullable: true })
  avatarUrl: string | null;

  @Exclude()
  @Column({ type: 'double precision', nullable: true })
  latitude: number | null;

  @Exclude()
  @Column({ type: 'double precision', nullable: true })
  longitude: number | null;

  @Exclude()
  @Column({ name: 'localizacao_fonte', type: 'varchar', length: 10, nullable: true })
  localizacaoFonte: 'gps' | 'ip' | null;

  @Exclude()
  @Column({ name: 'localizacao_atualizada_em', type: 'timestamp', nullable: true })
  localizacaoAtualizadaEm: Date | null;

  @Exclude()
  @Column({ select: false })
  senha: string;

  /** Versão da sessão: incrementada em logout/troca de senha ou e-mail/desativação (REC-08). */
  @Exclude()
  @Column({ name: 'token_version', type: 'int', default: 0 })
  tokenVersion: number;

  @OneToOne(() => DadosCatador, (dadosCatador) => dadosCatador.catador)
  dadosCatador: DadosCatador;

  @OneToMany(() => VeiculoCatador, (veiculo) => veiculo.catador)
  veiculos: VeiculoCatador[];

  @OneToMany(() => Pedido, (pedido) => pedido.catador)
  pedidos: Pedido[];

  @DeleteDateColumn({ name: 'deleted_at', nullable: true })
  deletedAt: Date | null;
}
