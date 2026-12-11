import type { Response } from 'express';
import type { Paginado } from '../dto/paginacao-query.dto';

export const HEADER_TOTAL = 'X-Total-Count';

/** Escreve `X-Total-Count` e devolve apenas o array (contrato original das listagens). */
export function responderPaginado<T>(res: Response, resultado: Paginado<T>): T[] {
  res.setHeader(HEADER_TOTAL, String(resultado.total));
  return resultado.itens;
}
