import { ForbiddenException, Injectable, NestMiddleware } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import { AUTH_SCOPE_HEADER, hasAuthCookie, parseScope, resolveCookieSettings } from '../../auth/sessao/auth-cookies';
import { isOriginAllowed, resolveCorsOrigin } from '../../realtime/socket-io.adapter';

const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Defesa CSRF em camadas para a sessão por cookie (além de `SameSite=Strict`):
 * 1. Requisição mutável com header `Origin` fora da allowlist → 403 (inclui login CSRF).
 * 2. Requisição mutável que carrega cookie de sessão sem `Authorization: Bearer` precisa do
 *    header customizado `X-Auth-Scope` (só enviável cross-origin após preflight CORS aprovado).
 * Requisições com Bearer não usam credencial ambiente e não são afetadas.
 */
@Injectable()
export class CsrfMiddleware implements NestMiddleware {
  constructor(private readonly config: ConfigService) {}

  use(req: Request, _res: Response, next: NextFunction): void {
    if (METODOS_SEGUROS.has(req.method)) return next();

    const origin = req.headers.origin;
    if (origin && !isOriginAllowed(origin, resolveCorsOrigin(this.config))) {
      throw new ForbiddenException('Origem não permitida.');
    }

    const bearer = /^Bearer\s+\S+/i.test(req.headers.authorization ?? '');
    if (!bearer && hasAuthCookie(req, resolveCookieSettings().secure) && !parseScope(req.headers[AUTH_SCOPE_HEADER])) {
      throw new ForbiddenException('Requisição sem proteção CSRF.');
    }
    next();
  }
}
