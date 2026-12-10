import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Dados necessários para cadastrar um novo Morador (Usuário).
 */
export class CreateUsuarioDto {
  @ApiProperty({ example: 'Maria Oliveira', description: 'Nome completo do morador' })
  @IsString()
  @IsNotEmpty({ message: 'O nome completo é obrigatório.' })
  @MaxLength(120)
  nomeCompleto: string;

  @ApiProperty({ example: 'maria.oliveira', description: 'Nome de usuário único' })
  @IsString()
  @IsNotEmpty({ message: 'O nome de usuário é obrigatório.' })
  @MinLength(3, { message: 'O nome de usuário deve ter pelo menos 3 caracteres.' })
  @MaxLength(50)
  nomeUsuario: string;

  @ApiProperty({ example: 'maria@recytech.com', description: 'E-mail único para login e contato' })
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @IsNotEmpty({ message: 'O e-mail é obrigatório.' })
  email: string;

  @ApiProperty({ example: 'Senha@123', description: 'Senha de acesso (mínimo 6 caracteres)' })
  @IsString()
  @MinLength(6, { message: 'A senha deve ter pelo menos 6 caracteres.' })
  @MaxLength(100)
  senha: string;
}
