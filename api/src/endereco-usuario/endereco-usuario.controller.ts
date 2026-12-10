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
import { CreateEnderecoUsuarioDto } from './dto/create-endereco-usuario.dto';
import { UpdateEnderecoUsuarioDto } from './dto/update-endereco-usuario.dto';
import { EnderecoUsuarioService } from './endereco-usuario.service';

/**
 * Controller de Endereços do Morador.
 * Todas as rotas exigem perfil `usuario` e validam propriedade do recurso.
 */
@ApiTags('Endereços do Morador')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.USUARIO)
@Controller('enderecos')
export class EnderecoUsuarioController {
  constructor(private readonly enderecoService: EnderecoUsuarioService) {}

  @Post()
  @ApiOperation({ summary: 'Cadastrar novo endereço de coleta' })
  @ApiResponse({ status: 201, description: 'Endereço cadastrado com sucesso.' })
  @ApiResponse({ status: 400, description: 'Dados de endereço inválidos.' })
  create(@Body() dto: CreateEnderecoUsuarioDto, @CurrentUser() user: AuthenticatedUser) {
    return this.enderecoService.create(dto, user.id);
  }

  @Get()
  @ApiOperation({ summary: 'Listar meus endereços cadastrados' })
  @ApiResponse({ status: 200, description: 'Lista de endereços do morador.' })
  findAllMine(@CurrentUser() user: AuthenticatedUser) {
    return this.enderecoService.findByUsuarioId(user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Buscar detalhes de um endereço meu' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Endereço encontrado.' })
  @ApiResponse({ status: 403, description: 'Endereço pertence a outro morador.' })
  @ApiResponse({ status: 404, description: 'Endereço não encontrado.' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.enderecoService.findOneByOwner(id, user.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Atualizar um endereço meu' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Endereço atualizado.' })
  @ApiResponse({ status: 403, description: 'Endereço pertence a outro morador.' })
  @ApiResponse({ status: 404, description: 'Endereço não encontrado.' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateEnderecoUsuarioDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.enderecoService.update(id, dto, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover um endereço meu' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 204, description: 'Endereço removido com sucesso.' })
  @ApiResponse({ status: 403, description: 'Endereço pertence a outro morador.' })
  @ApiResponse({ status: 404, description: 'Endereço não encontrado.' })
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.enderecoService.remove(id, user.id);
  }
}
