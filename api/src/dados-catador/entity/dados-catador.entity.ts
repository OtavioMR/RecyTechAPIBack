import { Column, Entity, JoinColumn, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Catador } from '../../catador/entity/catador.entity';

/**
 * Dados de contato do Catador (relação 1:1 com `Catador`, sem campo `cpf`).
 */
@Entity('dados_catador')
export class DadosCatador {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: true })
  telefone: string;

  @Column({ unique: true })
  email: string;

  @OneToOne(() => Catador, (catador) => catador.dadosCatador, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_catador' })
  catador: Catador;
}
