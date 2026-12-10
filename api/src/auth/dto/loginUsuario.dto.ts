import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

/**
 * DTO de autenticação para Moradores (Usuários).
 */
export class LoginUsuarioDto {
  @ApiProperty({ example: 'maria@recytech.com', description: 'E-mail cadastrado do morador' })
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @IsNotEmpty({ message: 'O e-mail é obrigatório.' })
  email: string;

  @ApiProperty({ example: 'Senha@123', description: 'Senha do morador' })
  @IsString({ message: 'A senha deve ser um texto.' })
  @IsNotEmpty({ message: 'A senha é obrigatória.' })
  senha: string;
}
