import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Categorias de materiais recicláveis aceitas pela plataforma.
 */
@Entity('tipos_lixo')
export class TipoLixo {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  nome: string;

  @Column({ nullable: true })
  descricao: string;

  @Column({ default: true })
  ativo: boolean;
}
