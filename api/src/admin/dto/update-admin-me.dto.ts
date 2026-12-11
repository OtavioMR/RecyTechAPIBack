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
  nomeCompleto?: string;

  @ApiPropertyOptional({ minLength: 6 })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MinLength(6)
  @MaxLength(100)
  senha?: string;

  @ApiPropertyOptional({ description: 'Senha atual (obrigatória ao alterar senha ou e-mail)' })
  @IsOptional()
  @IsString()
  @MaxLength(72)
  senhaAtual?: string;
}
