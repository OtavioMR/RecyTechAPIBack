import type { CookieOptions, Request, Response } from 'express';

/** Escopo da sessão no navegador: Morador/Catador (`user`) ou Painel Administrativo (`admin`). */
export type AuthScope = 'user' | 'admin';

/**
 * Header enviado pelo SPA em toda requisição. Além de escolher o cookie do escopo, é um header
 * customizado: força preflight CORS em chamadas cross-origin (defesa CSRF).
 */
export const AUTH_SCOPE_HEADER = 'x-auth-scope';

export function parseScope(value: unknown): AuthScope | null {
  return value === 'user' || value === 'admin' ? value : null;
}

/** Converte `900`, `15m`, `1h`, `7d` em milissegundos. */
export function parseDurationMs(value: string | undefined, fallbackMs: number): number {
  const match = /^(\d+)\s*([smhd]?)$/i.exec((value ?? '').trim());
  if (!match) return fallbackMs;
  const n = Number(match[1]);
  const unit = { '': 1000, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[match[2].toLowerCase()]!;
  return n * unit;
}

export interface CookieSettings {
  secure: boolean;
  sameSite: 'strict' | 'lax' | 'none';
  accessTtlMs: number;
  sessionTtlMs: number;
}

/** Lê a configuração de cookies do ambiente (validada em `env.validation.ts`). */
export function resolveCookieSettings(env: NodeJS.ProcessEnv = process.env): CookieSettings {
  const isProd = env.NODE_ENV === 'production';
  const secureRaw = (env.COOKIE_SECURE ?? '').trim().toLowerCase();
  const secure = secureRaw === '' ? isProd : secureRaw === 'true';
  const sameSiteRaw = (env.COOKIE_SAMESITE ?? 'strict').trim().toLowerCase();
  const sameSite = (['strict', 'lax', 'none'].includes(sameSiteRaw) ? sameSiteRaw : 'strict') as CookieSettings['sameSite'];
  return {
    secure,
    sameSite,
    accessTtlMs: parseDurationMs(env.JWT_EXPIRES_IN, 15 * 60_000),
    sessionTtlMs: Number(env.SESSION_TTL_DAYS || 30) * 86_400_000,
  };
}

/** Path do cookie de refresh: só trafega para `/auth/refresh` e `/auth/logout`. */
export const REFRESH_COOKIE_PATH = '/auth';

/**
 * Nomes dos cookies. Com `Secure`, usa prefixos `__Host-` (sem Domain, Path=/) e `__Secure-`,
 * que o navegador impede de serem sobrescritos por subdomínios ou por HTTP.
 */
export function cookieNames(scope: AuthScope, secure: boolean): { access: string; refresh: string } {
  const base = scope === 'admin' ? 'recytech_adm' : 'recytech';
  return secure
    ? { access: `__Host-${base}_at`, refresh: `__Secure-${base}_rt` }
    : { access: `${base}_at`, refresh: `${base}_rt` };
}

/** Parser mínimo do header `Cookie` (evita dependência extra). */
export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const raw = part.slice(idx + 1).trim();
    if (!key || key in out) continue;
    try {
      out[key] = decodeURIComponent(raw);
    } catch {
      out[key] = raw;
    }
  }
  return out;
}

/** Verdadeiro se a requisição carrega algum cookie de sessão (usado pela defesa CSRF). */
export function hasAuthCookie(req: Request, secure: boolean): boolean {
  const cookies = parseCookies(req.headers.cookie);
  return (['user', 'admin'] as const).some((scope) => {
    const names = cookieNames(scope, secure);
    return Boolean(cookies[names.access] || cookies[names.refresh]);
  });
}

function baseOptions(settings: CookieSettings): CookieOptions {
  return { httpOnly: true, secure: settings.secure, sameSite: settings.sameSite };
}

export function setSessionCookies(
  res: Response,
  scope: AuthScope,
  settings: CookieSettings,
  tokens: { accessToken: string; refreshToken?: string },
): void {
  const names = cookieNames(scope, settings.secure);
  res.cookie(names.access, tokens.accessToken, {
    ...baseOptions(settings),
    path: '/',
    maxAge: settings.accessTtlMs,
  });
  if (tokens.refreshToken) {
    res.cookie(names.refresh, tokens.refreshToken, {
      ...baseOptions(settings),
      path: REFRESH_COOKIE_PATH,
      maxAge: settings.sessionTtlMs,
    });
  }
}

export function clearSessionCookies(res: Response, scope: AuthScope, settings: CookieSettings): void {
  const names = cookieNames(scope, settings.secure);
  res.clearCookie(names.access, { ...baseOptions(settings), path: '/' });
  res.clearCookie(names.refresh, { ...baseOptions(settings), path: REFRESH_COOKIE_PATH });
}
