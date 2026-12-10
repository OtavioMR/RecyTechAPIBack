import { Column, Entity, JoinColumn, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Usuario } from '../../Usuario/entity/usuario.entity';

/**
 * Dados de contato do Morador (sem CPF, conforme diretriz de privacidade/LGPD do produto).
 */
@Entity('dados_usuario')
export class DadosUsuario {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: true })
  telefone: string;

  @Column({ unique: true })
  emailUsuario: string;

  @OneToOne(() => Usuario, (usuario) => usuario.dadosUsuario, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_usuario' })
  usuario: Usuario;
}
