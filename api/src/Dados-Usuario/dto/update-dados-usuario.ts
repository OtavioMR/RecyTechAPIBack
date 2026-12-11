import { ApiPropertyOptional } from '@nestjs/swagger';
import { NormalizarEmail } from '../../common/transformers/normalizar-email.transform';
import {
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

/**
 * Dados de contato editáveis pelo Morador autenticado.
 */
export class UpdateDadosUsuarioDto {
  @ApiPropertyOptional({ example: '(11) 98765-4321', description: 'Telefone de contato para a coleta' })
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'O telefone deve ter pelo menos 8 caracteres.' })
  @MaxLength(20)
  telefone?: string;

  @ApiPropertyOptional({ description: 'Senha atual (obrigatória ao alterar o e-mail)' })
  @IsOptional()
  @IsString()
  @MaxLength(72)
  senhaAtual?: string;

  @ApiPropertyOptional({ example: 'maria.contato@recytech.com', description: 'Novo e-mail do morador' })
  @ValidateIf((_, v) => v !== undefined)
  @NormalizarEmail()
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254)
  emailUsuario?: string;
}
