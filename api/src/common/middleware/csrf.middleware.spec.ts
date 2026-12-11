import { ForbiddenException } from '@nestjs/common';
import { CsrfMiddleware } from './csrf.middleware';

describe('CsrfMiddleware', () => {
  const config = { get: jest.fn().mockReturnValue('https://app.recytech.com') };
  const mw = new CsrfMiddleware(config as never);
  const run = (method: string, headers: Record<string, string>) => {
    const next = jest.fn();
    mw.use({ method, headers } as never, {} as never, next);
    return next;
  };

  it('libera métodos seguros', () => {
    expect(run('GET', { cookie: 'recytech_at=x', origin: 'https://evil.com' })).toHaveBeenCalled();
  });

  it('bloqueia origem fora da allowlist (inclui login CSRF)', () => {
    expect(() => run('POST', { origin: 'https://evil.com' })).toThrow(ForbiddenException);
  });

  it('exige X-Auth-Scope quando a autenticação é por cookie', () => {
    expect(() => run('POST', { cookie: 'recytech_at=x', origin: 'https://app.recytech.com' })).toThrow(ForbiddenException);
    expect(
      run('POST', { cookie: 'recytech_at=x', origin: 'https://app.recytech.com', 'x-auth-scope': 'user' }),
    ).toHaveBeenCalled();
  });

  it('não afeta clientes Bearer nem requisições sem cookie', () => {
    expect(run('PATCH', { cookie: 'recytech_at=x', authorization: 'Bearer abc' })).toHaveBeenCalled();
    expect(run('POST', {})).toHaveBeenCalled();
  });
});
