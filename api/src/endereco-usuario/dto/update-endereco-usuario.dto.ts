import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

/**
 * DTO validado para atualização parcial de um endereço do Morador.
 */
export class UpdateEnderecoUsuarioDto {
  @ApiPropertyOptional({ example: 'Avenida Paulista' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(150)
  logradouro?: string;

  @ApiPropertyOptional({ example: '1000' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(20)
  numero?: string;

  @ApiPropertyOptional({ example: 'Casa 2' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  complemento?: string;

  @ApiPropertyOptional({ example: 'Bela Vista' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  bairro?: string;

  @ApiPropertyOptional({ example: 'São Paulo' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  cidade?: string;

  @ApiPropertyOptional({ example: 'SP' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Length(2, 2, { message: 'O estado deve ter exatamente 2 caracteres (UF).' })
  estado?: string;

  @ApiPropertyOptional({ example: '01310-100' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Matches(/^\d{5}-?\d{3}$/, { message: 'CEP inválido. Use o formato 00000-000 ou 00000000.' })
  cep?: string;

  @ApiPropertyOptional({ example: 'Trabalho' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  apelido?: string;

  @ApiPropertyOptional({ example: true })
  @ValidateIf((_, v) => v !== undefined)
  @IsBoolean()
  favorito?: boolean;

  @ApiPropertyOptional({ example: -23.55052 })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({ example: -46.633308 })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;
}
