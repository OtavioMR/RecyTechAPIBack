import type { INestApplicationContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { ServerOptions } from 'socket.io';

export type CorsOriginPolicy = '*' | string[];

/** Resolve a política de origens (mesma do CORS HTTP) a partir do `ConfigService`. */
export function resolveCorsOrigin(config: ConfigService): CorsOriginPolicy {
  const raw = config.get<string>('CORS_ORIGIN') || '*';
  return raw === '*' ? '*' : raw.split(',').map((o) => o.trim().replace(/\/+$/, ''));
}

/**
 * `*` só é aceito fora de produção (`env.validation.ts`). Ali a origem é refletida: com cookies
 * `SameSite=Strict`, sites de terceiros não conseguem enviar a sessão mesmo sendo refletidos.
 */
export function isOriginAllowed(origin: string | undefined, policy: CorsOriginPolicy): boolean {
  if (!origin) return false;
  return policy === '*' || policy.includes(origin.replace(/\/+$/, ''));
}

/** Opção `origin` do pacote `cors` compatível com `credentials: true` (nunca `*` literal). */
export function corsOriginOption(policy: CorsOriginPolicy): true | string[] {
  return policy === '*' ? true : policy;
}

/**
 * Adapter Socket.IO que aplica o CORS configurado via `ConfigService`
 * (e não `process.env` lido no import do gateway) — REC-10.
 */
export class SocketIoAdapter extends IoAdapter {
  private readonly origin: CorsOriginPolicy;

  constructor(app: INestApplicationContext) {
    super(app);
    this.origin = resolveCorsOrigin(app.get(ConfigService));
  }

  override createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, {
      ...options,
      cors: { origin: corsOriginOption(this.origin), methods: ['GET', 'POST'], credentials: true },
    } as ServerOptions);
  }
}
