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
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../auth/enums/role.enum';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateVeiculoCatadorDto } from './dto/create-veiculo.dto';
import { UpdateVeiculoCatadorDto } from './dto/update-veiculo.dto';
import { VeiculoCatadorService } from './veiculo-catador.service';

/**
 * Controller de Veículos do Catador.
 * Todas as rotas exigem perfil `catador` e validam propriedade do veículo.
 */
@ApiTags('Veículos do Catador')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.CATADOR)
@Controller('veiculos')
export class VeiculoCatadorController {
  constructor(private readonly veiculoService: VeiculoCatadorService) {}

  @Post()
  @ApiOperation({ summary: 'Cadastrar novo veículo' })
  @ApiResponse({ status: 201, description: 'Veículo cadastrado com sucesso.' })
  @ApiResponse({ status: 400, description: 'Dados inválidos.' })
  @ApiResponse({ status: 409, description: 'Placa já cadastrada.' })
  create(@Body() dto: CreateVeiculoCatadorDto, @CurrentUser() user: AuthenticatedUser) {
    return this.veiculoService.create(dto, user.id);
  }

  @Get()
  @ApiOperation({ summary: 'Listar meus veículos' })
  @ApiResponse({ status: 200, description: 'Lista de veículos do catador.' })
  findAllMine(@CurrentUser() user: AuthenticatedUser) {
    return this.veiculoService.findByCatadorId(user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Buscar detalhes de um veículo meu' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Veículo encontrado.' })
  @ApiResponse({ status: 403, description: 'Veículo pertence a outro catador.' })
  @ApiResponse({ status: 404, description: 'Veículo não encontrado.' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.veiculoService.findOneByOwner(id, user.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Atualizar um veículo meu' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Veículo atualizado.' })
  @ApiResponse({ status: 409, description: 'Placa já cadastrada em outro veículo.' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateVeiculoCatadorDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.veiculoService.update(id, dto, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover um veículo meu' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 204, description: 'Veículo removido com sucesso.' })
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.veiculoService.remove(id, user.id);
  }
}
