import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

export interface HealthCheckResponse {
  status: 'ok';
  database: 'connected';
  environment: string;
  uptime: number;
  timestamp: string;
}

/**
 * Serviço raiz responsável por informações gerais da API e verificação de saúde (Health Check).
 */
@Injectable()
export class AppService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Retorna informações básicas de identificação da API na rota raiz.
   */
  getInfo() {
    return {
      nome: 'RecyTech API',
      descricao: 'Plataforma de coleta inteligente de resíduos recicláveis (modelo Uber/99)',
      documentacaoSwagger: '/api',
      healthCheck: '/health',
      painelAdmin: '/admin',
    };
  }

  /**
   * Verifica a conectividade ativa com o banco de dados PostgreSQL executando `SELECT 1`.
   * Lança `503 Service Unavailable` caso o banco esteja inacessível.
   */
  async checkHealth(): Promise<HealthCheckResponse> {
    try {
      await this.dataSource.query('SELECT 1');
      return {
        status: 'ok',
        database: 'connected',
        environment: this.configService.get<string>('NODE_ENV', 'development'),
        uptime: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      };
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'disconnected',
        timestamp: new Date().toISOString(),
      });
    }
  }
}
