import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateAdminMeDto {
  @ApiPropertyOptional({ example: 'Maria Exemplo' })
  @IsOptional()
  @IsString()
  @MinLength(3)
  nomeCompleto?: string;

  @ApiPropertyOptional({ minLength: 6 })
  @IsOptional()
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
