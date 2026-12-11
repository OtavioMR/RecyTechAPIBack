import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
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
 * DTO validado para cadastro de endereço de coleta do Morador.
 */
export class CreateEnderecoUsuarioDto {
  @ApiProperty({ example: 'Rua das Flores', description: 'Nome da rua, avenida ou logradouro' })
  @IsString()
  @IsNotEmpty({ message: 'O logradouro é obrigatório.' })
  @MaxLength(150)
  logradouro: string;

  @ApiProperty({ example: '123', description: 'Número do imóvel' })
  @IsString()
  @IsNotEmpty({ message: 'O número é obrigatório.' })
  @MaxLength(20)
  numero: string;

  @ApiPropertyOptional({ example: 'Apto 42, Bloco B', description: 'Complemento opcional' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  complemento?: string;

  @ApiProperty({ example: 'Centro', description: 'Bairro' })
  @IsString()
  @IsNotEmpty({ message: 'O bairro é obrigatório.' })
  @MaxLength(100)
  bairro: string;

  @ApiProperty({ example: 'São Paulo', description: 'Cidade' })
  @IsString()
  @IsNotEmpty({ message: 'A cidade é obrigatória.' })
  @MaxLength(100)
  cidade: string;

  @ApiProperty({ example: 'SP', description: 'Sigla do estado (UF com 2 letras)' })
  @IsString()
  @Length(2, 2, { message: 'O estado deve ser a sigla UF com 2 caracteres (ex: SP).' })
  estado: string;

  @ApiProperty({ example: '01001-000', description: 'CEP no formato 00000-000 ou 00000000' })
  @IsString()
  @Matches(/^\d{5}-?\d{3}$/, { message: 'CEP inválido. Use o formato 00000-000 ou 00000000.' })
  cep: string;

  @ApiPropertyOptional({ example: 'Casa', description: 'Apelido curto para identificação rápida' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  apelido?: string;

  @ApiPropertyOptional({ example: true, description: 'Marca este endereço como favorito' })
  @ValidateIf((_, v) => v !== undefined)
  @IsBoolean()
  favorito?: boolean;

  @ApiPropertyOptional({ example: -23.55052, description: 'Latitude do local de coleta' })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({ example: -46.633308, description: 'Longitude do local de coleta' })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;
}
