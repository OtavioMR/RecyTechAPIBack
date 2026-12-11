import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

/**
 * DTO validado para atualização parcial de veículo do Catador.
 */
export class UpdateVeiculoCatadorDto {
  @ApiPropertyOptional({ example: 'XYZ9K88' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MinLength(7)
  @MaxLength(10)
  placa?: string;

  @ApiPropertyOptional({ example: 'Saveiro Robust' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(80)
  modelo?: string;

  @ApiPropertyOptional({ example: 'medio' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(40)
  porte?: string;
}
