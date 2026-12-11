import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * REC-19: guard global do throttler. Em rotas de login (`POST /auth/login/*`) o rastreador
 * passa a ser `ip:email` (minúsculo), limitando tentativas por conta alvo e não apenas por IP.
 * As demais rotas continuam rastreadas por IP.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected getTracker(req: Record<string, any>): Promise<string> {
    const ip: string = req.ip ?? req.ips?.[0] ?? 'unknown';
    const path: string = req.originalUrl ?? req.url ?? '';
    const body = req.body as { email?: unknown } | undefined;
    if (
      req.method === 'POST' &&
      path.split('?')[0].replace(/\/+$/, '').startsWith('/auth/login/') &&
      typeof body?.email === 'string'
    ) {
      return Promise.resolve(`${ip}:${body.email.trim().toLowerCase()}`);
    }
    return Promise.resolve(ip);
  }
}
