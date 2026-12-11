import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import {
  limiteGeocodingPorUsuario,
  USER_RATE_WINDOW_MS,
} from './geocoding.constants';

/**
 * Orçamento de geocodificação por conta autenticada (janela deslizante em memória, sem persistência).
 * Complementa o throttler por IP: um IP compartilhado (NAT) não esgota o limite de todos, e um
 * mesmo usuário trocando de IP não escapa dele. Deve rodar DEPOIS de `JwtAuthGuard`.
 */
@Injectable()
export class GeocodingRateLimitGuard implements CanActivate {
  private readonly hits = new Map<string, number[]>();
  private lastSweep = 0;

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { user?: AuthenticatedUser }>();
    const user = req.user;
    // Sem usuário autenticado o JwtAuthGuard já teria negado; por segurança, nega também aqui.
    if (!user)
      throw new HttpException('Não autenticado.', HttpStatus.UNAUTHORIZED);

    const now = Date.now();
    const key = `${user.role}:${user.id}`;
    const window = (this.hits.get(key) ?? []).filter(
      (t) => now - t < USER_RATE_WINDOW_MS,
    );

    if (window.length >= limiteGeocodingPorUsuario()) {
      const retryAfter = Math.max(
        1,
        Math.ceil((window[0] + USER_RATE_WINDOW_MS - now) / 1000),
      );
      http.getResponse<Response>().setHeader('Retry-After', String(retryAfter));
      this.hits.set(key, window);
      throw new HttpException(
        'Muitas consultas de localização. Aguarde um instante.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    window.push(now);
    this.hits.set(key, window);
    this.sweep(now);
    return true;
  }

  /** Evita crescimento ilimitado do mapa: descarta chaves ociosas a cada janela. */
  private sweep(now: number): void {
    if (now - this.lastSweep < USER_RATE_WINDOW_MS) return;
    this.lastSweep = now;
    for (const [key, times] of this.hits) {
      if (times.every((t) => now - t >= USER_RATE_WINDOW_MS))
        this.hits.delete(key);
    }
  }
}
