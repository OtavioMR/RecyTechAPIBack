import { AppThrottlerGuard } from './login-throttler.guard';

describe('AppThrottlerGuard (REC-19)', () => {
  const guard = Object.create(AppThrottlerGuard.prototype) as AppThrottlerGuard;
  const tracker = (req: Record<string, unknown>): Promise<string> =>
    (guard as unknown as { getTracker(r: unknown): Promise<string> }).getTracker(req);

  it('rastreia login por ip:email em minúsculas', async () => {
    await expect(
      tracker({ ip: '1.2.3.4', method: 'POST', originalUrl: '/auth/login/usuario', body: { email: ' Ana@X.com ' } }),
    ).resolves.toBe('1.2.3.4:ana@x.com');
  });

  it('demais rotas (e login sem e-mail) são rastreadas apenas por IP', async () => {
    await expect(
      tracker({ ip: '1.2.3.4', method: 'GET', originalUrl: '/pedidos/meus', body: {} }),
    ).resolves.toBe('1.2.3.4');
    await expect(
      tracker({ ip: '1.2.3.4', method: 'POST', originalUrl: '/auth/login/admin', body: {} }),
    ).resolves.toBe('1.2.3.4');
  });
});
