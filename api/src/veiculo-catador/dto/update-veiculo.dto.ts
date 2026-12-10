import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * DTO validado para atualização parcial de veículo do Catador.
 */
export class UpdateVeiculoCatadorDto {
  @ApiPropertyOptional({ example: 'XYZ9K88' })
  @IsOptional()
  @IsString()
  @MinLength(7)
  @MaxLength(10)
  placa?: string;

  @ApiPropertyOptional({ example: 'Saveiro Robust' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  modelo?: string;

  @ApiPropertyOptional({ example: 'medio' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  porte?: string;
}
