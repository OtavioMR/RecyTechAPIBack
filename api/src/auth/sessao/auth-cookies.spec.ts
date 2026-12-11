import { cookieNames, hasAuthCookie, parseCookies, parseDurationMs, resolveCookieSettings } from './auth-cookies';

describe('auth-cookies', () => {
  it('converte durações', () => {
    expect(parseDurationMs('15m', 0)).toBe(900_000);
    expect(parseDurationMs('1h', 0)).toBe(3_600_000);
    expect(parseDurationMs('900', 0)).toBe(900_000);
    expect(parseDurationMs('abc', 42)).toBe(42);
  });

  it('usa prefixos __Host-/__Secure- quando Secure e isola escopos', () => {
    expect(cookieNames('user', true)).toEqual({ access: '__Host-recytech_at', refresh: '__Secure-recytech_rt' });
    expect(cookieNames('admin', false)).toEqual({ access: 'recytech_adm_at', refresh: 'recytech_adm_rt' });
  });

  it('Secure e SameSite=Strict por padrão em produção', () => {
    expect(resolveCookieSettings({ NODE_ENV: 'production' } as NodeJS.ProcessEnv)).toMatchObject({
      secure: true,
      sameSite: 'strict',
      accessTtlMs: 900_000,
    });
  });

  it('faz parse do header Cookie sem sobrescrever a primeira ocorrência', () => {
    expect(parseCookies('a=1; b=x%20y; a=2; c')).toEqual({ a: '1', b: 'x y' });
    expect(hasAuthCookie({ headers: { cookie: 'recytech_rt=abc' } } as never, false)).toBe(true);
    expect(hasAuthCookie({ headers: { cookie: 'outro=1' } } as never, false)).toBe(false);
  });
});
