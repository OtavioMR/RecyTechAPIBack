import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class UpdateAdminMeDto {
  @ApiPropertyOptional({ example: 'Maria Exemplo' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  nomeCompleto?: string;

  @ApiPropertyOptional({ minLength: 12, maxLength: 72 })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MinLength(12, { message: 'A senha do administrador deve ter pelo menos 12 caracteres.' })
  @MaxLength(72, { message: 'A senha deve ter no máximo 72 caracteres.' })
  senha?: string;

  @ApiPropertyOptional({ description: 'Senha atual (obrigatória ao alterar senha ou e-mail)' })
  @IsOptional()
  @IsString()
  @MaxLength(72)
  senhaAtual?: string;
}
