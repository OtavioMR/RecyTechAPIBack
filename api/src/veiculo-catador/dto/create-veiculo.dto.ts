import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * DTO validado para cadastro de veículo do Catador.
 */
export class CreateVeiculoCatadorDto {
  @ApiProperty({ example: 'ABC1D23', description: 'Placa única do veículo' })
  @IsString()
  @IsNotEmpty({ message: 'A placa é obrigatória.' })
  @MinLength(7)
  @MaxLength(10)
  placa: string;

  @ApiProperty({ example: 'Fiorino Furgão', description: 'Modelo do veículo' })
  @IsString()
  @IsNotEmpty({ message: 'O modelo é obrigatório.' })
  @MaxLength(80)
  modelo: string;

  @ApiProperty({ example: 'medio', description: 'Porte do veículo (ex: pequeno, medio, grande)' })
  @IsString()
  @IsNotEmpty({ message: 'O porte é obrigatório.' })
  @MaxLength(40)
  porte: string;
}
