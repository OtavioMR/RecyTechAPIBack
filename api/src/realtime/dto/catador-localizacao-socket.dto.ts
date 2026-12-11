import {
  IsIn,
  IsNumber,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

/**
 * Payload do evento Socket.IO `catador:localizacao` (validado manualmente no gateway).
 */
export class CatadorLocalizacaoSocketDto {
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-90)
  @Max(90)
  latitude: number;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-180)
  @Max(180)
  longitude: number;

  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['gps', 'ip'])
  fonte?: 'gps' | 'ip';
}
