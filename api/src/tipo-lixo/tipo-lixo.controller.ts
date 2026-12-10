import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateTipoLixoDto } from './dto/create-tipo-lixo.dto';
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

  @UseGuards(JwtAuthGuard)
  @Post()
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Cadastrar nova categoria de lixo reciclável' })
  @ApiResponse({ status: 201, description: 'Categoria criada com sucesso.' })
  @ApiResponse({ status: 400, description: 'Dados inválidos.' })
  @ApiResponse({ status: 401, description: 'Não autenticado.' })
  @ApiResponse({ status: 409, description: 'Categoria já existente.' })
  create(@Body() dto: CreateTipoLixoDto) {
    return this.tipoLixoService.create(dto);
  }
}
