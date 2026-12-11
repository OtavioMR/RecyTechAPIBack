import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { NormalizarEmail } from '../../common/transformers/normalizar-email.transform';

/**
 * DTO de autenticação para Moradores (Usuários).
 */
export class LoginUsuarioDto {
  @ApiProperty({ example: 'maria@recytech.com', description: 'E-mail cadastrado do morador' })
  @NormalizarEmail()
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254)
  @IsNotEmpty({ message: 'O e-mail é obrigatório.' })
  email: string;

  @ApiProperty({ example: 'Senha@123', description: 'Senha do morador' })
  @IsString({ message: 'A senha deve ser um texto.' })
  @IsNotEmpty({ message: 'A senha é obrigatória.' })
  // Teto histórico de 100 (o cadastro agora limita a 72): evita hash de entrada gigante sem trancar contas antigas.
  @MaxLength(100)
  senha: string;
}
