import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { TipoLixoService } from './tipo-lixo.service';

/**
 * Controller de categorias de materiais recicláveis.
 */
@ApiTags('Tipos de Lixo')
@Controller('tipos-lixo')
export class TipoLixoController {
  constructor(private readonly tipoLixoService: TipoLixoService) {}

  @Get()
  @ApiOperation({
    summary: 'Listar categorias de lixo reciclável ativas',
    description: 'Retorna todas as categorias disponíveis para seleção ao criar um pedido.',
  })
  @ApiResponse({ status: 200, description: 'Lista de categorias retornada com sucesso.' })
  findAll() {
    return this.tipoLixoService.findAllAtivos();
  }
}
