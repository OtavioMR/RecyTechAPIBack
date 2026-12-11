import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';

const HEALTH_CACHE_TTL_MS = 5_000;

export interface HealthCheckResponse {
  status: 'ok';
  database: 'connected';
  timestamp: string;
}

/**
 * Serviço raiz responsável por informações gerais da API e verificação de saúde (Health Check).
 */
@Injectable()
export class AppService {
  private healthCache: { expiresAt: number; ok: boolean } | null = null;

  constructor(private readonly dataSource: DataSource) {}

  /**
   * Retorna informações básicas de identificação da API na rota raiz.
   */
  getInfo() {
    return {
      nome: 'RecyTech API',
      descricao: 'Plataforma de coleta inteligente de resíduos recicláveis (modelo Uber/99)',
      documentacaoSwagger: '/api',
      healthCheck: '/health',
    };
  }

  /**
   * Verifica a conectividade ativa com o banco de dados PostgreSQL executando `SELECT 1` (resultado em cache por 5s).
   * Lança `503 Service Unavailable` caso o banco esteja inacessível.
   */
  async checkHealth(): Promise<HealthCheckResponse> {
    const now = Date.now();
    let ok: boolean;
    if (this.healthCache && this.healthCache.expiresAt > now) {
      ok = this.healthCache.ok;
    } else {
      try {
        await this.dataSource.query('SELECT 1');
        ok = true;
      } catch {
        ok = false;
      }
      this.healthCache = { ok, expiresAt: now + HEALTH_CACHE_TTL_MS };
    }

    if (!ok) {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'disconnected',
        timestamp: new Date().toISOString(),
      });
    }
    return { status: 'ok', database: 'connected', timestamp: new Date().toISOString() };
  }
}
