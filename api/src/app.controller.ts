import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { AppService, HealthCheckResponse } from './app.service';

/**
 * Controller raiz para status da aplicação e monitoramento (Health Check).
 */
@ApiTags('Sistema')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  /**
   * Rota raiz informativa da API.
   */
  @Get()
  @SkipThrottle()
  @ApiOperation({ summary: 'Informações da API', description: 'Retorna nome, descrição e links principais da API.' })
  @ApiResponse({ status: 200, description: 'Informações retornadas com sucesso.' })
  getInfo() {
    return this.appService.getInfo();
  }

  /**
   * Endpoint de Health Check para Docker, balanceadores e monitoramento.
   */
  @Get('health')
  @SkipThrottle()
  @ApiOperation({
    summary: 'Health Check da aplicação e do banco',
    description: 'Valida se o servidor NestJS e a conexão com o PostgreSQL estão saudáveis.',
  })
  @ApiResponse({ status: 200, description: 'Aplicação e banco de dados operacionais.' })
  @ApiResponse({ status: 503, description: 'Banco de dados indisponível.' })
  checkHealth(): Promise<HealthCheckResponse> {
    return this.appService.checkHealth();
  }
}
