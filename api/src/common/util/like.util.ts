/**
 * REC-18: escapa os curingas do LIKE/ILIKE (`\`, `%` e `_`) para que a busca do usuário
 * seja sempre tratada como texto literal. Use junto com `ESCAPE '\'` na cláusula.
 */
export function escaparLike(valor: string): string {
  return valor.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Monta o termo `%valor%` (minúsculo e com curingas escapados) para `LOWER(col) LIKE :term ESCAPE '\'`. */
export function termoLikeContem(busca: string): string {
  return `%${escaparLike(busca.trim().toLowerCase())}%`;
}
