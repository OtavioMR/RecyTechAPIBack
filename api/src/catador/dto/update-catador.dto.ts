import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Campos opcionais permitidos para atualização do perfil do Catador autenticado.
 */
export class UpdateCatadorDto {
  @ApiPropertyOptional({ example: 'Carlos Eduardo Souza' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  nomeCompleto?: string;

  @ApiPropertyOptional({ example: 'carlos.souza' })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  nomeUsuario?: string;

  @ApiPropertyOptional({ example: 'carlos.novo@recytech.com' })
  @IsOptional()
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  email?: string;

  @ApiPropertyOptional({ example: 'NovaSenha@123', description: 'Nova senha (mínimo 6 caracteres)' })
  @IsOptional()
  @IsString()
  @MinLength(6, { message: 'A senha deve ter pelo menos 6 caracteres.' })
  @MaxLength(100)
  senha?: string;
}
