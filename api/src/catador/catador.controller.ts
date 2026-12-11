import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { instanceToPlain } from 'class-transformer';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { STRICT_THROTTLE } from '../common/throttle.constants';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../auth/enums/role.enum';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Catador } from './entity/catador.entity';
import { CatadorService } from './catador.service';
import { CreateCatadorDto } from './dto/create-catador.dto';
import { UpdateCatadorDto } from './dto/update-catador.dto';
import { UpdateLocalizacaoCatadorDto } from './dto/update-localizacao-catador.dto';

/**
 * Controller de Catadores.
 * Rotas autenticadas operam exclusivamente sobre o perfil do catador logado (`/me`).
 */
@ApiTags('Catadores')
@Controller('catadores')
export class CatadorController {
  constructor(private readonly catadorService: CatadorService) {}

  @Post()
  @Throttle(STRICT_THROTTLE)
  @ApiOperation({
    summary: 'Cadastrar novo catador',
    description: 'Cria uma conta de catador parceiro com nome, usuário, e-mail e senha.',
  })
  @ApiResponse({ status: 201, description: 'Catador cadastrado com sucesso.' })
  @ApiResponse({ status: 400, description: 'Dados inválidos.' })
  @ApiResponse({ status: 409, description: 'E-mail ou nome de usuário já cadastrado.' })
  @ApiResponse({ status: 429, description: 'Muitas tentativas de cadastro.' })
  create(@Body() dto: CreateCatadorDto) {
    return this.catadorService.create(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.CATADOR)
  @Get('me')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Meu perfil de catador' })
  @ApiResponse({ status: 200, description: 'Perfil do catador retornado com sucesso.' })
  @ApiResponse({ status: 401, description: 'Não autenticado.' })
  @ApiResponse({ status: 403, description: 'Acesso restrito a catadores.' })
  async getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.comLocalizacaoDoDono(await this.catadorService.findOne(user.id));
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.CATADOR)
  @Patch('me')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Atualizar meu perfil de catador' })
  @ApiResponse({ status: 200, description: 'Perfil atualizado com sucesso.' })
  @ApiResponse({ status: 409, description: 'E-mail ou nome de usuário já em uso.' })
  async updateProfile(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateCatadorDto) {
    return this.comLocalizacaoDoDono(await this.catadorService.update(user.id, dto));
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.CATADOR)
  @Patch('me/localizacao')
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Atualizar localização atual do catador',
    description: 'Recebe coordenadas GPS ou aproximadas por IP para despacho por proximidade.',
  })
  @ApiResponse({ status: 200, description: 'Localização atualizada com sucesso.' })
  updateLocalizacao(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateLocalizacaoCatadorDto,
  ) {
    return this.catadorService.atualizarLocalizacao(user.id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.CATADOR)
  @Delete('me')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Encerrar minha conta de catador (soft delete)',
    description:
      'Desativa logicamente a conta e seus veículos, devolve coletas apenas aceitas para a fila e preserva o histórico.',
  })
  @ApiResponse({ status: 204, description: 'Conta encerrada com sucesso.' })
  @ApiResponse({ status: 409, description: 'Conta possui coleta a caminho ou em andamento.' })
  removeProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.catadorService.remove(user.id);
  }

  /**
   * A localização do catador é `@Exclude()` na entidade; somente o próprio dono
   * (rotas `/me`) a recebe, de forma explícita.
   */
  private comLocalizacaoDoDono(catador: Catador) {
    return {
      ...instanceToPlain(catador),
      latitude: catador.latitude ?? null,
      longitude: catador.longitude ?? null,
      localizacaoFonte: catador.localizacaoFonte ?? null,
      localizacaoAtualizadaEm: catador.localizacaoAtualizadaEm ?? null,
    };
  }
}
