import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { PaginacaoQueryDto } from '../common/dto/paginacao-query.dto';
import { responderPaginado } from '../common/util/paginacao-resposta.util';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../auth/enums/role.enum';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CancelarPedidoDto } from './dto/cancelar-pedido.dto';
import { CreatePedidoDto } from './dto/create-Pedido.dto';
import { FiltroPedidosDto } from './dto/filtro-pedidos.dto';
import { UpdateStatusPedidoDto } from './dto/update-status-pedido.dto';
import { PedidoService } from './pedido.service';

/**
 * Controller de Pedidos de Coleta (fluxo principal Morador <-> Catador).
 */
@ApiTags('Pedidos de Coleta')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('pedidos')
export class PedidoController {
  constructor(private readonly pedidoService: PedidoService) {}

  @Roles(Role.USUARIO)
  @Post()
  @ApiOperation({
    summary: 'Solicitar nova coleta de recicláveis (Morador)',
    description: 'Cria um pedido com status `pendente` vinculando um endereço do morador e os materiais.',
  })
  @ApiResponse({ status: 201, description: 'Pedido criado com sucesso.' })
  @ApiResponse({ status: 400, description: 'Itens inválidos ou duplicados.' })
  @ApiResponse({ status: 404, description: 'Endereço não encontrado (ou pertencente a outro morador).' })
  @ApiResponse({ status: 409, description: 'Limite de 3 pedidos pendentes simultâneos atingido.' })
  create(@Body() dto: CreatePedidoDto, @CurrentUser() user: AuthenticatedUser) {
    return this.pedidoService.create(dto, user.id);
  }

  @Roles(Role.USUARIO, Role.CATADOR)
  @Get('meus')
  @ApiOperation({
    summary: 'Listar meus pedidos / minhas coletas',
    description: 'Morador lista pedidos que criou; Catador lista coletas que aceitou/concluiu.',
  })
  @ApiResponse({ status: 200, description: 'Lista retornada com sucesso.' })
  async findMeus(
    @CurrentUser() user: AuthenticatedUser,
    @Query() filtro: FiltroPedidosDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return responderPaginado(res, await this.pedidoService.findMeusPedidos(user, filtro.status, filtro));
  }

  @Roles(Role.CATADOR)
  @Get('disponiveis')
  @ApiOperation({
    summary: 'Listar coletas disponíveis para aceite (Catador)',
    description: 'Retorna pedidos `pendente`, excluindo os que este catador já recusou.',
  })
  @ApiResponse({ status: 200, description: 'Lista de coletas disponíveis.' })
  async findDisponiveis(
    @CurrentUser() user: AuthenticatedUser,
    @Query() paginacao: PaginacaoQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return responderPaginado(res, await this.pedidoService.findDisponiveisParaCatador(user.id, paginacao));
  }

  @Roles(Role.USUARIO, Role.CATADOR)
  @Get(':id')
  @ApiOperation({ summary: 'Consultar detalhes de um pedido' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Detalhes do pedido.' })
  @ApiResponse({ status: 404, description: 'Pedido não encontrado (ou de outro morador).' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.pedidoService.findOneAutorizado(id, user);
  }

  @Roles(Role.CATADOR)
  @Post(':id/aceitar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Aceitar pedido de coleta (Catador)',
    description:
      'Executa lock transacional (`FOR UPDATE`) garantindo que apenas 1 catador aceite a coleta. Exige telefone e veículo cadastrados.',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Coleta aceita com sucesso.' })
  @ApiResponse({ status: 400, description: 'Catador sem telefone ou veículo cadastrado.' })
  @ApiResponse({ status: 404, description: 'Pedido não encontrado.' })
  @ApiResponse({ status: 409, description: 'Coleta já aceita por outro catador.' })
  aceitar(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.pedidoService.aceitar(id, user.id);
  }

  @Roles(Role.CATADOR)
  @Post(':id/recusar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Recusar pedido pendente (Catador)',
    description: 'Oculta o pedido apenas para este catador; continua `pendente` para outros.',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Recusa registrada.' })
  @ApiResponse({ status: 409, description: 'Pedido não está mais pendente.' })
  recusar(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.pedidoService.recusar(id, user.id);
  }

  @Roles(Role.CATADOR)
  @Patch(':id/status')
  @ApiOperation({
    summary: 'Atualizar status da coleta (Catador responsável)',
    description:
      'Transições válidas: `aceito -> a_caminho | pendente (desistência)`, `a_caminho -> em_coleta | cancelado`, `em_coleta -> concluido`.',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Status atualizado com sucesso.' })
  @ApiResponse({ status: 400, description: 'Transição de status inválida.' })
  @ApiResponse({ status: 404, description: 'Pedido inexistente ou não atribuído a este catador.' })
  atualizarStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateStatusPedidoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.pedidoService.atualizarStatusPorCatador(id, dto, user.id);
  }

  @Roles(Role.USUARIO)
  @Post(':id/cancelar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancelar pedido de coleta (Morador)',
    description: 'Permite cancelar o próprio pedido enquanto estiver `pendente` ou `aceito`.',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Pedido cancelado com sucesso.' })
  @ApiResponse({ status: 404, description: 'Pedido inexistente ou de outro morador.' })
  @ApiResponse({ status: 409, description: 'Pedido já em andamento ou finalizado.' })
  cancelar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CancelarPedidoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.pedidoService.cancelarPorUsuario(id, dto, user.id);
  }
}
