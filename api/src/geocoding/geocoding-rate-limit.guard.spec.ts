import { ExecutionContext, HttpException } from '@nestjs/common';
import { GeocodingRateLimitGuard } from './geocoding-rate-limit.guard';

function ctx(user: unknown, setHeader = jest.fn()): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
      getResponse: () => ({ setHeader }),
    }),
  } as unknown as ExecutionContext;
}

describe('GeocodingRateLimitGuard (REC-27)', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'production';
  });
  afterEach(() => {
    process.env.NODE_ENV = 'test';
    jest.useRealTimers();
  });

  it('permite 60/min por conta, bloqueia a 61ª com Retry-After e isola contas/papéis', () => {
    const guard = new GeocodingRateLimitGuard();
    const setHeader = jest.fn();
    const a = { id: 1, role: 'usuario' };
    for (let i = 0; i < 60; i++)
      expect(guard.canActivate(ctx(a, setHeader))).toBe(true);
    expect(() => guard.canActivate(ctx(a, setHeader))).toThrow(HttpException);
    expect(setHeader).toHaveBeenCalledWith(
      'Retry-After',
      expect.stringMatching(/^\d+$/),
    );
    // mesmo id em outro papel e outro usuário não são afetados
    expect(guard.canActivate(ctx({ id: 1, role: 'catador' }))).toBe(true);
    expect(guard.canActivate(ctx({ id: 2, role: 'usuario' }))).toBe(true);
  });

  it('libera novamente depois da janela', () => {
    jest.useFakeTimers();
    const guard = new GeocodingRateLimitGuard();
    const a = { id: 9, role: 'usuario' };
    for (let i = 0; i < 60; i++) guard.canActivate(ctx(a));
    expect(() => guard.canActivate(ctx(a))).toThrow();
    jest.advanceTimersByTime(61_000);
    expect(guard.canActivate(ctx(a))).toBe(true);
  });

  it('sem usuário autenticado nega', () => {
    expect(() =>
      new GeocodingRateLimitGuard().canActivate(ctx(undefined)),
    ).toThrow(HttpException);
  });
});
