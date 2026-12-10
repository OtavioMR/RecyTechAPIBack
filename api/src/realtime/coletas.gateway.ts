import { Logger } from '@nestjs/common';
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

export interface OnlineCatadorPresence {
  catadorId: number;
  socketIds: Set<string>;
  latitude: number | null;
  longitude: number | null;
  fonte: 'gps' | 'ip' | null;
  updatedAt: Date | null;
}

interface LocalizacaoSocketPayload {
  latitude?: number;
  longitude?: number;
  fonte?: 'gps' | 'ip';
}

const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';

/**
 * Gateway Socket.IO autenticado por JWT para acompanhamento e despacho em tempo real
 * no namespace `/coletas`.
 */
@WebSocketGateway({
  namespace: '/coletas',
  cors: {
    origin: CORS_ORIGIN === '*' ? '*' : CORS_ORIGIN.split(',').map((o) => o.trim()),
    credentials: true,
  },
})
export class ColetasGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(ColetasGateway.name);
  private readonly onlineCatadores = new Map<number, OnlineCatadorPresence>();

  constructor(
    private readonly jwtService: JwtService,
    @InjectRepository(Catador)
    private readonly catadorRepository: Repository<Catador>,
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

      client.data.userId = payload.sub;
      client.data.role = payload.role;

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
    }
  }

  @SubscribeMessage('catador:localizacao')
  async handleCatadorLocalizacao(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: LocalizacaoSocketPayload,
  ): Promise<void> {
    if (client.data?.role !== Role.CATADOR || !client.data?.userId) {
      return;
    }

    const lat = Number(body?.latitude);
    const lng = Number(body?.longitude);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return;
    }

    const fonte: 'gps' | 'ip' = body?.fonte === 'ip' ? 'ip' : 'gps';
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

    await this.catadorRepository.update(catadorId, {
      latitude: lat,
      longitude: lng,
      localizacaoFonte: fonte,
      localizacaoAtualizadaEm: agora,
    });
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
