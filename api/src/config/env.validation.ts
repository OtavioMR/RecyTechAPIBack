import { DISABLED_PROVIDERS_ENV, PROVIDER_IDS, PROVIDER_URL_ENV } from '../geocoding/geocoding.constants';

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

  // Sessão por cookie HttpOnly (REC-07)
  const cookieSecure = str(config.COOKIE_SECURE).trim().toLowerCase();
  if (cookieSecure !== '' && cookieSecure !== 'true' && cookieSecure !== 'false') {
    throw new Error('COOKIE_SECURE deve ser "true" ou "false".');
  }
  const secure = cookieSecure === '' ? isProd : cookieSecure === 'true';
  if (isProd && !secure) {
    throw new Error('COOKIE_SECURE=false não é permitido em produção (cookies de sessão exigem HTTPS).');
  }
  const sameSite = str(config.COOKIE_SAMESITE).trim().toLowerCase();
  if (sameSite !== '' && !['strict', 'lax', 'none'].includes(sameSite)) {
    throw new Error('COOKIE_SAMESITE deve ser strict, lax ou none.');
  }
  if (sameSite === 'none' && !secure) {
    throw new Error('COOKIE_SAMESITE=none exige COOKIE_SECURE=true.');
  }
  const expiresIn = str(config.JWT_EXPIRES_IN).trim();
  if (expiresIn !== '') {
    const m = /^(\d+)\s*([smhd]?)$/i.exec(expiresIn);
    if (!m) throw new Error('JWT_EXPIRES_IN deve ser um número com unidade s, m, h ou d (ex.: 15m).');
    const mult: Record<string, number> = { '': 1, s: 1, m: 60, h: 3600, d: 86400 };
    if (isProd && Number(m[1]) * mult[m[2].toLowerCase()] > 3600) {
      throw new Error('JWT_EXPIRES_IN (access token) não pode passar de 1h em produção; a sessão é renovada por refresh token.');
    }
  }
  for (const key of ['SESSION_TTL_DAYS', 'SESSION_IDLE_DAYS']) {
    const v = str(config[key]).trim();
    if (v !== '' && !/^[1-9]\d{0,2}$/.test(v)) {
      throw new Error(`${key} deve ser um inteiro entre 1 e 999.`);
    }
  }

  const trustProxy = str(config.TRUST_PROXY).trim();
  if (trustProxy !== '' && !/^\d+$/.test(trustProxy)) {
    throw new Error('TRUST_PROXY deve ser um inteiro >= 0 (número de proxies confiáveis).');
  }

  // Geocodificação (REC-27): provedores só por HTTPS, sem credenciais embutidas, sem query/fragmento.
  for (const id of PROVIDER_IDS) {
    const key = PROVIDER_URL_ENV[id];
    const raw = str(config[key]).trim();
    if (raw === '') continue;
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new Error(`${key} deve ser uma URL válida.`);
    }
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && !isProd)) {
      throw new Error(`${key} deve usar https${isProd ? '' : ' (http só fora de produção)'}.`);
    }
    if (url.username || url.password || url.search || url.hash) {
      throw new Error(`${key} não pode conter credenciais, query string ou fragmento.`);
    }
  }
  const disabled = str(config[DISABLED_PROVIDERS_ENV]).trim();
  if (disabled !== '') {
    const invalid = disabled
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s !== '' && !(PROVIDER_IDS as string[]).includes(s));
    if (invalid.length > 0) {
      throw new Error(
        `${DISABLED_PROVIDERS_ENV} contém provedor desconhecido: ${invalid.join(', ')}. Válidos: ${PROVIDER_IDS.join(', ')}.`,
      );
    }
  }

  return config;
}
