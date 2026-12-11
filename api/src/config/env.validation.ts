export const NODE_ENVS = ['development', 'test', 'production'] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];

/** Valor de exemplo publicado em `.env.example`: jamais aceito como segredo real. */
export const EXAMPLE_JWT_SECRET = 'recytech_super_secret_jwt_key_change_in_prod';
export const MIN_JWT_SECRET_LENGTH = 32;

/**
 * Valida as variáveis de ambiente no boot (fail-fast).
 * Em `production` qualquer violação de segurança aborta a inicialização;
 * em `development`/`test` segredos fracos geram apenas aviso.
 */
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const required = ['DB_HOST', 'DB_PORT', 'DB_USERNAME', 'DB_PASSWORD', 'DB_DATABASE', 'JWT_SECRET'];
  for (const key of required) {
    if (str(config[key]).trim() === '') {
      throw new Error(`Variável de ambiente obrigatória ausente: ${key}`);
    }
  }

  const nodeEnv = str(config.NODE_ENV).trim() || 'development';
  if (!(NODE_ENVS as readonly string[]).includes(nodeEnv)) {
    throw new Error(`NODE_ENV inválido: "${nodeEnv}". Use: ${NODE_ENVS.join(' | ')}.`);
  }
  const isProd = nodeEnv === 'production';

  const secret = str(config.JWT_SECRET);
  const secretProblems: string[] = [];
  if (secret.length < MIN_JWT_SECRET_LENGTH) {
    secretProblems.push(`JWT_SECRET deve ter no mínimo ${MIN_JWT_SECRET_LENGTH} caracteres`);
  }
  if (secret === EXAMPLE_JWT_SECRET) {
    secretProblems.push('JWT_SECRET não pode ser o valor de exemplo do .env.example');
  }
  if (secretProblems.length > 0) {
    const msg = secretProblems.join('; ');
    if (isProd) throw new Error(msg);
    if (nodeEnv !== 'test') console.warn(`[env] AVISO (apenas fora de produção): ${msg}.`);
  }

  if (isProd) {
    const cors = str(config.CORS_ORIGIN).trim();
    if (!cors || cors === '*' || cors.split(',').some((o) => o.trim() === '*')) {
      throw new Error('CORS_ORIGIN deve ser definido com origens explícitas (nunca "*") em produção.');
    }
  }

  const trustProxy = str(config.TRUST_PROXY).trim();
  if (trustProxy !== '' && !/^\d+$/.test(trustProxy)) {
    throw new Error('TRUST_PROXY deve ser um inteiro >= 0 (número de proxies confiáveis).');
  }

  return config;
}
