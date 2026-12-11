import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { IsAvatarDataUrl } from '../../common/validators/avatar-data-url.validator';

/**
 * Campos opcionais permitidos para atualização do perfil do Catador autenticado.
 */
export class UpdateCatadorDto {
  @ApiPropertyOptional({ example: 'Carlos Eduardo Souza' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(120)
  nomeCompleto?: string;

  @ApiPropertyOptional({ example: 'carlos.novo@recytech.com' })
  @ValidateIf((_, v) => v !== undefined)
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  email?: string;

  @ApiPropertyOptional({ example: 'NovaSenha@123', description: 'Nova senha (mínimo 6 caracteres)' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MinLength(6, { message: 'A senha deve ter pelo menos 6 caracteres.' })
  @MaxLength(100)
  senha?: string;

  @ApiPropertyOptional({ description: 'Senha atual (obrigatória ao alterar senha ou e-mail)' })
  @IsOptional()
  @IsString()
  @MaxLength(72)
  senhaAtual?: string;

  @ApiPropertyOptional({
    description: 'Foto de perfil em Data URL (JPEG/PNG/WEBP, até ~700 KB) ou null para remover',
    nullable: true,
  })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @IsAvatarDataUrl()
  avatarUrl?: string | null;
}
