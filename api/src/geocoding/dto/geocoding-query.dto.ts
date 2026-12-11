import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { BRAZIL_BBOX, NO_CONTROL_CHARS, UFS } from '../geocoding.constants';

const CEP_REGEX = /^\d{5}-?\d{3}$/;
const SEM_CONTROLE = { message: 'Contém caracteres inválidos.' };

/**
 * O ValidationPipe global usa `enableImplicitConversion`, que transformaria arrays/objetos da query
 * (`?q=a&q=b`, `?q[x]=1`) em strings. Estes transforms leem o valor ORIGINAL e só aceitam string
 * pura; qualquer outro tipo segue intacto para falhar em `@IsString`/`@IsNumber`.
 */
type Ctx = { obj: Record<string, unknown>; key: string };
const trim = () =>
  Transform(({ obj, key }: Ctx) =>
    typeof obj[key] === 'string' ? obj[key].trim() : obj[key],
  );
const upper = () =>
  Transform(({ obj, key }: Ctx) =>
    typeof obj[key] === 'string' ? obj[key].trim().toUpperCase() : obj[key],
  );
/** Número decimal simples vindo da query; recusa arrays, objetos, hex, notação científica e "Infinity". */
const decimal = () =>
  Transform(({ obj, key }: Ctx) => {
    const v = obj[key];
    return typeof v === 'string' && /^-?\d{1,3}(\.\d{1,12})?$/.test(v.trim())
      ? Number(v)
      : NaN;
  });

export class PlacesQueryDto {
  @ApiProperty({
    example: 'Avenida Paulista',
    description: 'Texto da busca (2 a 120 caracteres)',
  })
  @trim()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  @Matches(NO_CONTROL_CHARS, SEM_CONTROLE)
  q: string;
}

export class ReverseQueryDto {
  @ApiProperty({ example: -23.5614 })
  @decimal()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(BRAZIL_BBOX.latMin)
  @Max(BRAZIL_BBOX.latMax)
  lat: number;

  @ApiProperty({ example: -46.6559 })
  @decimal()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(BRAZIL_BBOX.lngMin)
  @Max(BRAZIL_BBOX.lngMax)
  lng: number;
}

export class ForwardQueryDto {
  @ApiProperty({ example: 'Avenida Paulista' })
  @trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  @Matches(NO_CONTROL_CHARS, SEM_CONTROLE)
  logradouro: string;

  @ApiPropertyOptional({ example: '1578' })
  @IsOptional()
  @trim()
  @IsString()
  @MaxLength(20)
  @Matches(NO_CONTROL_CHARS, SEM_CONTROLE)
  numero?: string;

  @ApiPropertyOptional({ example: 'Bela Vista' })
  @IsOptional()
  @trim()
  @IsString()
  @MaxLength(100)
  @Matches(NO_CONTROL_CHARS, SEM_CONTROLE)
  bairro?: string;

  @ApiProperty({ example: 'São Paulo' })
  @trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(NO_CONTROL_CHARS, SEM_CONTROLE)
  cidade: string;

  @ApiProperty({ example: 'SP' })
  @upper()
  @IsIn(UFS as unknown as string[], {
    message: 'Estado inválido (use a sigla UF).',
  })
  estado: string;

  @ApiPropertyOptional({ example: '01310-200' })
  @IsOptional()
  @trim()
  @IsString()
  @Matches(CEP_REGEX, { message: 'CEP inválido.' })
  cep?: string;
}

export class CepParamDto {
  @ApiProperty({ example: '01310200' })
  @trim()
  @IsString()
  @Matches(CEP_REGEX, { message: 'CEP inválido.' })
  cep: string;
}

export class CepByStreetQueryDto {
  @ApiProperty({ example: 'SP' })
  @upper()
  @IsIn(UFS as unknown as string[], {
    message: 'Estado inválido (use a sigla UF).',
  })
  estado: string;

  @ApiProperty({ example: 'São Paulo' })
  @trim()
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  @Matches(NO_CONTROL_CHARS, SEM_CONTROLE)
  cidade: string;

  @ApiProperty({ example: 'Avenida Paulista' })
  @trim()
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  @Matches(NO_CONTROL_CHARS, SEM_CONTROLE)
  logradouro: string;
}
