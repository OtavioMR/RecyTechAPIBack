import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNumber,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

/**
 * DTO para atualização da localização geográfica atual do Catador (GPS ou fallback por IP).
 */
export class UpdateLocalizacaoCatadorDto {
  @ApiProperty({ example: -23.55052, description: 'Latitude em graus decimais (-90 a 90).' })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude: number;

  @ApiProperty({ example: -46.633308, description: 'Longitude em graus decimais (-180 a 180).' })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude: number;

  @ApiPropertyOptional({ enum: ['gps', 'ip'], default: 'gps' })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['gps', 'ip'])
  fonte?: 'gps' | 'ip';
}
