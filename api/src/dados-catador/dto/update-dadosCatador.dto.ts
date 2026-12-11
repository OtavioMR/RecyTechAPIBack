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
 * Dados de contato editáveis pelo Catador autenticado (telefone obrigatório para aceitar coletas).
 */
export class UpdateDadosCatadorDto {
  @ApiPropertyOptional({ example: '(11) 99999-8888', description: 'Telefone de contato do catador' })
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'O telefone deve ter pelo menos 8 caracteres.' })
  @MaxLength(20)
  telefone?: string;

  @ApiPropertyOptional({ description: 'Senha atual (obrigatória ao alterar senha ou e-mail)' })
  @IsOptional()
  @IsString()
  @MaxLength(72)
  senhaAtual?: string;

  @ApiPropertyOptional({ example: 'carlos.contato@recytech.com', description: 'Novo e-mail de contato' })
  @ValidateIf((_, v) => v !== undefined)
  @NormalizarEmail()
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254)
  email?: string;
}
