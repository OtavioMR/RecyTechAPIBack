import { ApiProperty } from '@nestjs/swagger';
import { NormalizarEmail } from '../../common/transformers/normalizar-email.transform';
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

  @ApiProperty({ example: 'carlos.catador@recytech.com', description: 'E-mail único para login' })
  @NormalizarEmail()
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @IsNotEmpty({ message: 'O e-mail é obrigatório.' })
  @MaxLength(254)
  email: string;

  @ApiProperty({ example: 'Senha@123', description: 'Senha de acesso (8 a 72 caracteres)' })
  @IsString()
  @MinLength(8, { message: 'A senha deve ter pelo menos 8 caracteres.' })
  @MaxLength(72, { message: 'A senha deve ter no máximo 72 caracteres.' })
  senha: string;
}
