import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/** Limite padrão por página (mantém o contrato de array das telas atuais). */
export const LIMITE_PADRAO = 100;
/** Limite máximo aceito por página (REC-18). */
export const LIMITE_MAXIMO = 100;

/**
 * Paginação por query string (`?page=1&limit=100`). As listagens continuam retornando arrays;
 * o total de registros vai no header `X-Total-Count`.
 */
export class PaginacaoQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: LIMITE_MAXIMO, default: LIMITE_PADRAO })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(LIMITE_MAXIMO)
  limit?: number;
}

export interface Paginacao {
  page?: number;
  limit?: number;
}

export interface Paginado<T> {
  itens: T[];
  total: number;
}

/** Converte a paginação opcional em `skip`/`take` seguros. */
export function resolverPaginacao(p?: Paginacao): { skip: number; take: number } {
  const take = Math.min(Math.max(p?.limit ?? LIMITE_PADRAO, 1), LIMITE_MAXIMO);
  const page = Math.max(p?.page ?? 1, 1);
  return { skip: (page - 1) * take, take };
}
