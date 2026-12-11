import {
  Body,
  Controller,
  Delete,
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
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { responderPaginado } from '../common/util/paginacao-resposta.util';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../auth/enums/role.enum';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { StatusPedido } from '../pedido/enums/status-pedido.enum';
import { CreateTipoLixoDto } from '../tipo-lixo/dto/create-tipo-lixo.dto';
import { AdminService } from './admin.service';
import { AdminUpdateCatadorDto } from './dto/admin-update-catador.dto';
import { AdminListBuscaQueryDto, AdminListQueryDto } from './dto/admin-list-query.dto';
import { AdminListPedidosQueryDto } from './dto/admin-list-pedidos-query.dto';
import { AdminUpdatePedidoStatusDto } from './dto/admin-update-pedido-status.dto';
import { AdminUpdateTipoLixoDto } from './dto/admin-update-tipo-lixo.dto';
import { AdminUpdateUsuarioDto } from './dto/admin-update-usuario.dto';
import { CreateAdminDto } from './dto/create-admin.dto';
import { UpdateAdminMeDto } from './dto/update-admin-me.dto';
import { UpdateAdminDto } from './dto/update-admin.dto';
import { AdminPermission } from './enums/admin-permission.enum';

/**
 * Controller exclusivo do Painel Administrativo RecyTech.
 * Exige perfil `admin` ou `super_admin` e valida permissões granulares por ação.
 */
@ApiTags('Administração')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Roles(Role.SUPER_ADMIN, Role.ADMIN)
@Controller('admin/api')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('me')
  @ApiOperation({ summary: 'Perfil do administrador autenticado' })
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.adminService.getMe(user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Atualizar dados pessoais do administrador autenticado' })
  updateMe(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateAdminMeDto) {
    return this.adminService.updateMe(user.id, dto);
  }

  @Get('permissoes')
  @ApiOperation({ summary: 'Catálogo de permissões e níveis atribuíveis ao administrador atual' })
  getPermissoes(@CurrentUser() user: AuthenticatedUser) {
    return this.adminService.getPermissionsCatalog(user);
  }

  @RequirePermissions(AdminPermission.DASHBOARD_VER)
  @Get('dashboard')
  @ApiOperation({ summary: 'Resumo executivo e métricas da plataforma' })
  getDashboard() {
    return this.adminService.getDashboard();
  }

  @RequirePermissions(AdminPermission.USUARIOS_VER)
  @Get('usuarios')
  @ApiQuery({ name: 'busca', required: false })
  @ApiQuery({ name: 'incluirRemovidos', required: false, type: Boolean })
  @ApiOperation({ summary: 'Listar todos os moradores cadastrados' })
  async listUsuarios(
    @Query() query: AdminListBuscaQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return responderPaginado(
      res,
      await this.adminService.listUsuarios({ ...query, incluirRemovidos: query.incluirRemovidos === 'true' }),
    );
  }

  @RequirePermissions(AdminPermission.USUARIOS_VER)
  @Get('usuarios/:id')
  @ApiParam({ name: 'id', type: Number })
  @ApiQuery({ name: 'incluirRemovidos', required: false, type: Boolean })
  @ApiOperation({ summary: 'Consultar detalhes completos de um morador' })
  getUsuario(
    @Param('id', ParseIntPipe) id: number,
    @Query('incluirRemovidos') incluirRemovidos?: string,
  ) {
    return this.adminService.getUsuario(id, incluirRemovidos === 'true');
  }

  @RequirePermissions(AdminPermission.USUARIOS_GERENCIAR)
  @Patch('usuarios/:id')
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Atualizar dados de um morador' })
  updateUsuario(@Param('id', ParseIntPipe) id: number, @Body() dto: AdminUpdateUsuarioDto) {
    return this.adminService.updateUsuario(id, dto);
  }

  @RequirePermissions(AdminPermission.USUARIOS_GERENCIAR)
  @Delete('usuarios/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Remover logicamente (soft delete) um morador' })
  removeUsuario(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.removeUsuario(id);
  }

  @RequirePermissions(AdminPermission.USUARIOS_GERENCIAR)
  @Post('usuarios/:id/restaurar')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Restaurar um morador removido logicamente' })
  restaurarUsuario(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.restaurarUsuario(id);
  }

  @RequirePermissions(AdminPermission.USUARIOS_VER)
  @Get('enderecos')
  @ApiQuery({ name: 'incluirRemovidos', required: false, type: Boolean })
  @ApiOperation({ summary: 'Listar todos os endereços cadastrados' })
  async listEnderecos(@Query() query: AdminListQueryDto, @Res({ passthrough: true }) res: Response) {
    return responderPaginado(
      res,
      await this.adminService.listEnderecos({ ...query, incluirRemovidos: query.incluirRemovidos === 'true' }),
    );
  }

  @RequirePermissions(AdminPermission.USUARIOS_GERENCIAR)
  @Delete('enderecos/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Remover logicamente (soft delete) um endereço' })
  removeEndereco(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.removeEndereco(id);
  }

  @RequirePermissions(AdminPermission.USUARIOS_GERENCIAR)
  @Post('enderecos/:id/restaurar')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Restaurar um endereço removido logicamente' })
  restaurarEndereco(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.restaurarEndereco(id);
  }

  @RequirePermissions(AdminPermission.CATADORES_VER)
  @Get('catadores')
  @ApiQuery({ name: 'busca', required: false })
  @ApiQuery({ name: 'incluirRemovidos', required: false, type: Boolean })
  @ApiOperation({ summary: 'Listar todos os catadores parceiros' })
  async listCatadores(
    @Query() query: AdminListBuscaQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return responderPaginado(
      res,
      await this.adminService.listCatadores({ ...query, incluirRemovidos: query.incluirRemovidos === 'true' }),
    );
  }

  @RequirePermissions(AdminPermission.CATADORES_VER)
  @Get('catadores/:id')
  @ApiParam({ name: 'id', type: Number })
  @ApiQuery({ name: 'incluirRemovidos', required: false, type: Boolean })
  @ApiOperation({ summary: 'Consultar detalhes completos de um catador' })
  getCatador(
    @Param('id', ParseIntPipe) id: number,
    @Query('incluirRemovidos') incluirRemovidos?: string,
  ) {
    return this.adminService.getCatador(id, incluirRemovidos === 'true');
  }

  @RequirePermissions(AdminPermission.CATADORES_GERENCIAR)
  @Patch('catadores/:id')
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Atualizar dados de um catador' })
  updateCatador(@Param('id', ParseIntPipe) id: number, @Body() dto: AdminUpdateCatadorDto) {
    return this.adminService.updateCatador(id, dto);
  }

  @RequirePermissions(AdminPermission.CATADORES_GERENCIAR)
  @Delete('catadores/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Remover logicamente (soft delete) um catador' })
  removeCatador(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.removeCatador(id);
  }

  @RequirePermissions(AdminPermission.CATADORES_GERENCIAR)
  @Post('catadores/:id/restaurar')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Restaurar um catador removido logicamente' })
  restaurarCatador(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.restaurarCatador(id);
  }

  @RequirePermissions(AdminPermission.CATADORES_VER)
  @Get('veiculos')
  @ApiQuery({ name: 'incluirRemovidos', required: false, type: Boolean })
  @ApiOperation({ summary: 'Listar todos os veículos cadastrados' })
  async listVeiculos(@Query() query: AdminListQueryDto, @Res({ passthrough: true }) res: Response) {
    return responderPaginado(
      res,
      await this.adminService.listVeiculos({ ...query, incluirRemovidos: query.incluirRemovidos === 'true' }),
    );
  }

  @RequirePermissions(AdminPermission.CATADORES_GERENCIAR)
  @Delete('veiculos/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Remover logicamente (soft delete) um veículo' })
  removeVeiculo(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.removeVeiculo(id);
  }

  @RequirePermissions(AdminPermission.CATADORES_GERENCIAR)
  @Post('veiculos/:id/restaurar')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Restaurar um veículo removido logicamente' })
  restaurarVeiculo(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.restaurarVeiculo(id);
  }

  @RequirePermissions(AdminPermission.PEDIDOS_VER)
  @Get('pedidos')
  @ApiQuery({ name: 'status', required: false, enum: StatusPedido })
  @ApiQuery({ name: 'incluirRemovidos', required: false, type: Boolean })
  @ApiOperation({ summary: 'Listar todas as coletas / chamadas da plataforma' })
  async listPedidos(
    @Query() query: AdminListPedidosQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return responderPaginado(
      res,
      await this.adminService.listPedidos(query.status, query.incluirRemovidos === 'true', query),
    );
  }

  @RequirePermissions(AdminPermission.PEDIDOS_VER)
  @Get('pedidos/:id')
  @ApiParam({ name: 'id', type: Number })
  @ApiQuery({ name: 'incluirRemovidos', required: false, type: Boolean })
  @ApiOperation({ summary: 'Consultar detalhes completos de uma coleta' })
  getPedido(
    @Param('id', ParseIntPipe) id: number,
    @Query('incluirRemovidos') incluirRemovidos?: string,
  ) {
    return this.adminService.getPedido(id, incluirRemovidos === 'true');
  }

  @RequirePermissions(AdminPermission.PEDIDOS_GERENCIAR)
  @Patch('pedidos/:id/status')
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Atualizar status de uma coleta administrativamente' })
  updatePedidoStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AdminUpdatePedidoStatusDto,
  ) {
    return this.adminService.updatePedidoStatus(id, dto);
  }

  @RequirePermissions(AdminPermission.PEDIDOS_GERENCIAR)
  @Delete('pedidos/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Remover logicamente (soft delete) uma coleta' })
  removePedido(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.removePedido(id);
  }

  @RequirePermissions(AdminPermission.PEDIDOS_GERENCIAR)
  @Post('pedidos/:id/restaurar')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Restaurar uma coleta removida logicamente' })
  restaurarPedido(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.restaurarPedido(id);
  }

  @RequirePermissions(AdminPermission.TIPOS_LIXO_VER)
  @Get('tipos-lixo')
  @ApiQuery({ name: 'incluirRemovidos', required: false, type: Boolean })
  @ApiOperation({ summary: 'Listar todas as categorias de lixo reciclável (ativas e inativas)' })
  async listTiposLixo(@Query() query: AdminListQueryDto, @Res({ passthrough: true }) res: Response) {
    return responderPaginado(
      res,
      await this.adminService.listTiposLixo({ ...query, incluirRemovidos: query.incluirRemovidos === 'true' }),
    );
  }

  @RequirePermissions(AdminPermission.TIPOS_LIXO_GERENCIAR)
  @Post('tipos-lixo')
  @ApiOperation({ summary: 'Criar nova categoria de lixo reciclável' })
  createTipoLixo(@Body() dto: CreateTipoLixoDto) {
    return this.adminService.createTipoLixo(dto);
  }

  @RequirePermissions(AdminPermission.TIPOS_LIXO_GERENCIAR)
  @Patch('tipos-lixo/:id')
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Editar ou ativar/desativar categoria de lixo' })
  updateTipoLixo(@Param('id', ParseIntPipe) id: number, @Body() dto: AdminUpdateTipoLixoDto) {
    return this.adminService.updateTipoLixo(id, dto);
  }

  @RequirePermissions(AdminPermission.TIPOS_LIXO_GERENCIAR)
  @Delete('tipos-lixo/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Remover logicamente (soft delete) categoria de lixo' })
  removeTipoLixo(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.removeTipoLixo(id);
  }

  @RequirePermissions(AdminPermission.TIPOS_LIXO_GERENCIAR)
  @Post('tipos-lixo/:id/restaurar')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Restaurar categoria de lixo removida logicamente' })
  restaurarTipoLixo(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.restaurarTipoLixo(id);
  }

  @RequirePermissions(AdminPermission.ADMINS_VER)
  @Get('administradores')
  @ApiQuery({ name: 'incluirRemovidos', required: false, type: Boolean })
  @ApiOperation({ summary: 'Listar equipe de administradores e suas permissões' })
  async listAdmins(@Query() query: AdminListQueryDto, @Res({ passthrough: true }) res: Response) {
    return responderPaginado(
      res,
      await this.adminService.listAdmins({ ...query, incluirRemovidos: query.incluirRemovidos === 'true' }),
    );
  }

  @RequirePermissions(AdminPermission.ADMINS_GERENCIAR)
  @Post('administradores')
  @ApiOperation({ summary: 'Cadastrar novo administrador subordinado' })
  @ApiResponse({ status: 201, description: 'Administrador criado.' })
  @ApiResponse({ status: 403, description: 'Hierarquia ou permissão insuficiente.' })
  createAdmin(@Body() dto: CreateAdminDto, @CurrentUser() user: AuthenticatedUser) {
    return this.adminService.createAdmin(dto, user);
  }

  @RequirePermissions(AdminPermission.ADMINS_GERENCIAR)
  @Patch('administradores/:id')
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Atualizar nível, permissões ou status de administrador subordinado' })
  updateAdmin(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAdminDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.adminService.updateAdmin(id, dto, user);
  }

  @RequirePermissions(AdminPermission.ADMINS_GERENCIAR)
  @Delete('administradores/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Remover logicamente (soft delete) administrador subordinado' })
  removeAdmin(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.adminService.removeAdmin(id, user);
  }

  @RequirePermissions(AdminPermission.ADMINS_GERENCIAR)
  @Post('administradores/:id/restaurar')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Restaurar administrador subordinado removido logicamente' })
  restaurarAdmin(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.adminService.restaurarAdmin(id, user);
  }
}
