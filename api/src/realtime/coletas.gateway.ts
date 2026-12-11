import { Logger } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { Repository } from 'typeorm';
import { Role } from '../auth/enums/role.enum';
import type { JwtPayload } from '../auth/jwt.strategy';
import { Catador } from '../catador/entity/catador.entity';
import { Usuario } from '../Usuario/entity/usuario.entity';
import { CatadorLocalizacaoSocketDto } from './dto/catador-localizacao-socket.dto';

export interface OnlineCatadorPresence {
  catadorId: number;
  socketIds: Set<string>;
  latitude: number | null;
  longitude: number | null;
  fonte: 'gps' | 'ip' | null;
  updatedAt: Date | null;
}

/** Intervalo mínimo entre gravações SQL da localização de um mesmo catador (REC-10). */
export const LOCALIZACAO_DB_THROTTLE_MS = 5_000;
/** Maior atraso suportado por `setTimeout` (~24,8 dias). */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/**
 * Gateway Socket.IO autenticado por JWT para acompanhamento e despacho em tempo real
 * no namespace `/coletas`.
 */
// CORS do Socket.IO é configurado por `SocketIoAdapter` (via ConfigService), não aqui.
@WebSocketGateway({ namespace: '/coletas' })
export class ColetasGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(ColetasGateway.name);
  private readonly onlineCatadores = new Map<number, OnlineCatadorPresence>();
  /** Último UPDATE SQL de localização por catador (throttle). */
  private readonly lastLocalizacaoDbWrite = new Map<number, number>();
  /** Timers de expiração do JWT por socket. */
  private readonly expiryTimers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly jwtService: JwtService,
    @InjectRepository(Catador)
    private readonly catadorRepository: Repository<Catador>,
    @InjectRepository(Usuario)
    private readonly usuarioRepository: Repository<Usuario>,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    const token = this.extractToken(client);
    if (!token) {
      client.disconnect(true);
      return;
    }

    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(token);
      if (payload.role !== Role.USUARIO && payload.role !== Role.CATADOR) {
        client.disconnect(true);
        return;
      }

      // Conta precisa existir (não removida) e a sessão não pode ter sido revogada (tv).
      const conta =
        payload.role === Role.USUARIO
          ? await this.usuarioRepository.findOne({
              where: { id: payload.sub },
              select: ['id', 'tokenVersion'],
            })
          : await this.catadorRepository.findOne({
              where: { id: payload.sub },
              select: ['id', 'tokenVersion'],
            });
      if (!conta || payload.tv !== conta.tokenVersion) {
        this.logger.debug(`Conexão WebSocket rejeitada (conta inválida/sessão revogada): ${client.id}`);
        client.disconnect(true);
        return;
      }

      // O cliente pode ter desconectado durante as consultas assíncronas.
      if (client.disconnected) {
        return;
      }

      client.data.userId = payload.sub;
      client.data.role = payload.role;
      this.scheduleExpiry(client, payload.exp);

      if (payload.role === Role.USUARIO) {
        await client.join(`usuario:${payload.sub}`);
        return;
      }

      await client.join(`catador:${payload.sub}`);
      await client.join('catadores:online');

      let presence = this.onlineCatadores.get(payload.sub);
      if (!presence) {
        const catador = await this.catadorRepository.findOne({
          where: { id: payload.sub },
          select: ['id', 'latitude', 'longitude', 'localizacaoFonte', 'localizacaoAtualizadaEm'],
        });

        presence = {
          catadorId: payload.sub,
          socketIds: new Set<string>(),
          latitude: catador?.latitude ?? null,
          longitude: catador?.longitude ?? null,
          fonte: catador?.localizacaoFonte ?? null,
          updatedAt: catador?.localizacaoAtualizadaEm ?? null,
        };
        this.onlineCatadores.set(payload.sub, presence);
      }

      presence.socketIds.add(client.id);
    } catch {
      this.logger.debug(`Conexão WebSocket rejeitada (token inválido): ${client.id}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    const timer = this.expiryTimers.get(client.id);
    if (timer) {
      clearTimeout(timer);
      this.expiryTimers.delete(client.id);
    }

    const userId = client.data?.userId as number | undefined;
    const role = client.data?.role as Role | undefined;

    if (role !== Role.CATADOR || !userId) {
      return;
    }

    const presence = this.onlineCatadores.get(userId);
    if (!presence) {
      return;
    }

    presence.socketIds.delete(client.id);
    if (presence.socketIds.size === 0) {
      this.onlineCatadores.delete(userId);
      this.lastLocalizacaoDbWrite.delete(userId);
    }
  }

  /**
   * Derruba todas as conexões de uma conta (logout, troca de senha/e-mail, desativação/exclusão).
   */
  disconnectUser(role: Role | string, id: number): void {
    if (!this.server) return;
    let room: string;
    if (role === Role.USUARIO) {
      room = `usuario:${id}`;
    } else if (role === Role.CATADOR) {
      room = `catador:${id}`;
    } else {
      return; // admins não usam o WebSocket
    }
    this.server.in(room).disconnectSockets(true);
    if (role === Role.CATADOR) {
      this.onlineCatadores.delete(id);
      this.lastLocalizacaoDbWrite.delete(id);
    }
  }

  private scheduleExpiry(client: Socket, exp: number | undefined): void {
    if (typeof exp !== 'number') return;
    const ms = Math.min(Math.max(exp * 1000 - Date.now(), 0), MAX_TIMEOUT_MS);
    const timer = setTimeout(() => {
      this.expiryTimers.delete(client.id);
      client.disconnect(true);
    }, ms);
    timer.unref?.();
    this.expiryTimers.set(client.id, timer);
  }

  @SubscribeMessage('catador:localizacao')
  async handleCatadorLocalizacao(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: unknown,
  ): Promise<void> {
    if (client.data?.role !== Role.CATADOR || !client.data?.userId) {
      return;
    }

    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return;
    }
    const dto = plainToInstance(CatadorLocalizacaoSocketDto, body);
    if (validateSync(dto, { whitelist: true }).length > 0) {
      return;
    }

    const lat = dto.latitude;
    const lng = dto.longitude;
    const fonte: 'gps' | 'ip' = dto.fonte === 'ip' ? 'ip' : 'gps';
    const catadorId = client.data.userId as number;
    const agora = new Date();

    const existing = this.onlineCatadores.get(catadorId);
    if (existing) {
      existing.latitude = lat;
      existing.longitude = lng;
      existing.fonte = fonte;
      existing.updatedAt = agora;
    } else {
      this.onlineCatadores.set(catadorId, {
        catadorId,
        socketIds: new Set([client.id]),
        latitude: lat,
        longitude: lng,
        fonte,
        updatedAt: agora,
      });
    }

    // Throttle: no máximo 1 UPDATE SQL a cada 5s por catador (a posição em memória é sempre atualizada).
    const ultimo = this.lastLocalizacaoDbWrite.get(catadorId) ?? 0;
    if (agora.getTime() - ultimo < LOCALIZACAO_DB_THROTTLE_MS) {
      return;
    }
    this.lastLocalizacaoDbWrite.set(catadorId, agora.getTime());

    try {
      await this.catadorRepository.update(catadorId, {
        latitude: lat,
        longitude: lng,
        localizacaoFonte: fonte,
        localizacaoAtualizadaEm: agora,
      });
    } catch (error) {
      this.logger.warn(`Falha ao gravar localização do catador ${catadorId}: ${String(error)}`);
    }
  }

  /**
   * Atualiza a presença em memória quando o catador envia localização via REST.
   */
  syncCatadorLocationInMemory(
    catadorId: number,
    latitude: number,
    longitude: number,
    fonte: 'gps' | 'ip',
  ): void {
    const existing = this.onlineCatadores.get(catadorId);
    if (!existing) {
      return;
    }
    existing.latitude = latitude;
    existing.longitude = longitude;
    existing.fonte = fonte;
    existing.updatedAt = new Date();
  }

  getOnlineCatadores(): OnlineCatadorPresence[] {
    return Array.from(this.onlineCatadores.values());
  }

  emitToUsuario(usuarioId: number, event: string, payload: unknown): void {
    this.server?.to(`usuario:${usuarioId}`).emit(event, payload);
  }

  emitToCatador(catadorId: number, event: string, payload: unknown): void {
    this.server?.to(`catador:${catadorId}`).emit(event, payload);
  }

  emitToOnlineCatadores(event: string, payload: unknown, excludeCatadorId?: number): void {
    if (!this.server) return;
    if (excludeCatadorId) {
      this.server
        .to('catadores:online')
        .except(`catador:${excludeCatadorId}`)
        .emit(event, payload);
      return;
    }
    this.server.to('catadores:online').emit(event, payload);
  }

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) {
      return authToken.replace(/^Bearer\s+/i, '').trim();
    }

    const headerAuth = client.handshake.headers?.authorization;
    if (typeof headerAuth === 'string' && headerAuth.trim()) {
      return headerAuth.replace(/^Bearer\s+/i, '').trim();
    }

    return null;
  }
}
