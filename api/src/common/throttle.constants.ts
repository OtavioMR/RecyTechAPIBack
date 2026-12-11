/**
 * REC-19: limites estritos de rotas públicas sensíveis (login e cadastro): 5 requisições por minuto.
 *
 * Em `NODE_ENV=test` ficam praticamente desligados (as suítes E2E criam muitas contas do mesmo IP),
 * a menos que a suíte de throttling ligue `E2E_THROTTLE_STRICT=true` antes de subir a aplicação.
 * O valor é resolvido a cada requisição (o `@Throttle` aceita função).
 */
export const STRICT_THROTTLE_TTL_MS = 60_000;
export const STRICT_THROTTLE_LIMIT = 5;

export function limiteThrottleEstrito(): number {
  if (process.env.NODE_ENV === 'test' && process.env.E2E_THROTTLE_STRICT !== 'true') {
    return 10_000;
  }
  return STRICT_THROTTLE_LIMIT;
}

export const STRICT_THROTTLE = {
  default: { limit: limiteThrottleEstrito, ttl: STRICT_THROTTLE_TTL_MS },
} as const;
