import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Dados necessários para cadastrar um novo Catador.
 */
export class CreateCatadorDto {
  @ApiProperty({ example: 'Carlos Eduardo', description: 'Nome completo do catador' })
  @IsString()
  @IsNotEmpty({ message: 'O nome completo é obrigatório.' })
  @MaxLength(120)
  nomeCompleto: string;

  @ApiProperty({ example: 'carlos.catador', description: 'Nome de usuário único' })
  @IsString()
  @IsNotEmpty({ message: 'O nome de usuário é obrigatório.' })
  @MinLength(3)
  @MaxLength(50)
  nomeUsuario: string;

  @ApiProperty({ example: 'carlos.catador@recytech.com', description: 'E-mail único para login' })
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @IsNotEmpty({ message: 'O e-mail é obrigatório.' })
  email: string;

  @ApiProperty({ example: 'Senha@123', description: 'Senha de acesso (mínimo 6 caracteres)' })
  @IsString()
  @MinLength(6, { message: 'A senha deve ter pelo menos 6 caracteres.' })
  @MaxLength(100)
  senha: string;
}
