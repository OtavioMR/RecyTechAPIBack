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
import { STRICT_THROTTLE } from '../../common/throttle.constants';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { Role } from '../../auth/enums/role.enum';
import { RolesGuard } from '../../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { CreateUsuarioDto } from '../dto/create-usuario.dto';
import { UpdateUsuarioDto } from '../dto/update-usuario.dto';
import { UsuarioService } from '../service/usuario.service';

/**
 * Controller de Moradores (Usuários).
 * Rotas autenticadas operam exclusivamente sobre o próprio usuário do token (`/me`),
 * eliminando riscos de BOLA/IDOR.
 */
@ApiTags('Moradores (Usuários)')
@Controller('usuarios')
export class UsuarioController {
  constructor(private readonly usuarioService: UsuarioService) {}

  /**
   * Cadastra um novo morador na plataforma.
   */
  @Post()
  @Throttle(STRICT_THROTTLE)
  @ApiOperation({
    summary: 'Cadastrar novo morador',
    description: 'Cria uma conta de morador com nome completo, usuário, e-mail e senha.',
  })
  @ApiResponse({ status: 201, description: 'Morador cadastrado com sucesso.' })
  @ApiResponse({ status: 400, description: 'Dados inválidos.' })
  @ApiResponse({ status: 409, description: 'E-mail ou nome de usuário já cadastrado.' })
  @ApiResponse({ status: 429, description: 'Muitas tentativas de cadastro.' })
  create(@Body() dto: CreateUsuarioDto) {
    return this.usuarioService.create(dto);
  }

  /**
   * Retorna o perfil completo do morador autenticado.
   */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.USUARIO)
  @Get('me')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Meu perfil de morador' })
  @ApiResponse({ status: 200, description: 'Perfil retornado com sucesso.' })
  @ApiResponse({ status: 401, description: 'Não autenticado.' })
  @ApiResponse({ status: 403, description: 'Acesso restrito a moradores.' })
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.usuarioService.findOne(user.id);
  }

  /**
   * Atualiza os dados do morador autenticado.
   */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.USUARIO)
  @Patch('me')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Atualizar meu perfil de morador' })
  @ApiResponse({ status: 200, description: 'Perfil atualizado com sucesso.' })
  @ApiResponse({ status: 400, description: 'Dados inválidos.' })
  @ApiResponse({ status: 401, description: 'Não autenticado.' })
  @ApiResponse({ status: 403, description: 'Acesso restrito a moradores.' })
  @ApiResponse({ status: 409, description: 'E-mail ou nome de usuário já em uso.' })
  updateProfile(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateUsuarioDto) {
    return this.usuarioService.update(user.id, dto);
  }

  /**
   * Encerra logicamente (soft delete) a conta do morador autenticado.
   */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.USUARIO)
  @Delete('me')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Encerrar minha conta de morador (soft delete)',
    description:
      'Desativa logicamente a conta e seus endereços, cancela pedidos pendentes/aceitos e preserva o histórico de coletas.',
  })
  @ApiResponse({ status: 204, description: 'Conta encerrada com sucesso.' })
  @ApiResponse({ status: 401, description: 'Não autenticado.' })
  @ApiResponse({ status: 403, description: 'Acesso restrito a moradores.' })
  @ApiResponse({ status: 409, description: 'Conta possui coleta a caminho ou em andamento.' })
  removeProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.usuarioService.remove(user.id);
  }
}
