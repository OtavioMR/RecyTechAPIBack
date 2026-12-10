import { Exclude } from 'class-transformer';
import { Column, Entity, OneToMany, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { DadosUsuario } from '../../Dados-Usuario/entity/dados-usuario.entity';
import { EnderecoUsuario } from '../../endereco-usuario/entity/endereco-usuario.entity';
import { Pedido } from '../../pedido/entity/pedido.entity';

/**
 * Entidade que representa um Morador (gerador de resíduos recicláveis).
 * A coluna `senha` possui `select: false` e `@Exclude()` para jamais vazar em respostas JSON.
 */
@Entity('usuarios')
export class Usuario {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  nomeCompleto: string;

  @Column({ unique: true })
  nomeUsuario: string;

  @Exclude()
  @Column({ select: false })
  senha: string;

  @OneToOne(() => DadosUsuario, (dadosUsuario) => dadosUsuario.usuario)
  dadosUsuario: DadosUsuario;

  @OneToMany(() => EnderecoUsuario, (enderecoUsuario) => enderecoUsuario.usuario)
  enderecos: EnderecoUsuario[];

  @OneToMany(() => Pedido, (pedido) => pedido.usuario)
  pedidos: Pedido[];
}
