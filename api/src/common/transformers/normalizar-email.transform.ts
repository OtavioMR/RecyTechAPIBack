import { Transform } from 'class-transformer';

/**
 * REC-16: normaliza e-mails (trim + minúsculas) antes da validação, para que
 * `Maria@X.com` e `maria@x.com` sejam sempre a mesma conta.
 */
export function NormalizarEmail(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );
}
