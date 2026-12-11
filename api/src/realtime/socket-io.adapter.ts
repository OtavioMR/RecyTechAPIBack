import type { INestApplicationContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { ServerOptions } from 'socket.io';

/** Resolve a política de origens (mesma do CORS HTTP) a partir do `ConfigService`. */
export function resolveCorsOrigin(config: ConfigService): '*' | string[] {
  const raw = config.get<string>('CORS_ORIGIN') || '*';
  return raw === '*' ? '*' : raw.split(',').map((o) => o.trim());
}

/**
 * Adapter Socket.IO que aplica o CORS configurado via `ConfigService`
 * (e não `process.env` lido no import do gateway) — REC-10.
 */
export class SocketIoAdapter extends IoAdapter {
  private readonly origin: '*' | string[];

  constructor(app: INestApplicationContext) {
    super(app);
    this.origin = resolveCorsOrigin(app.get(ConfigService));
  }

  override createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, {
      ...options,
      cors: { origin: this.origin, methods: ['GET', 'POST'] },
    } as ServerOptions);
  }
}
