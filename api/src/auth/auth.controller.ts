import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { LoginAdminDto } from './dto/loginAdmin.dto';
import { LoginCatadorDto } from './dto/loginCatador.dto';
import { LoginUsuarioDto } from './dto/loginUsuario.dto';
import type { AuthenticatedUser } from './interfaces/authenticated-user.interface';
import { JwtAuthGuard } from './jwt-auth.guard';

const AUTH_THROTTLE_LIMIT = process.env.NODE_ENV === 'test' ? 10_000 : 10;

/**
 * Controller de autenticação (login de moradores/catadores e consulta do usuário autenticado).
 */
@ApiTags('Autenticação')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * Autentica um Morador (Usuário) e retorna seu token JWT.
   */
  @Post('login/usuario')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Login de Morador (Usuário)',
    description: 'Autentica um morador por e-mail e senha e retorna o token JWT.',
  })
  @ApiResponse({ status: 200, description: 'Login realizado com sucesso.' })
  @ApiResponse({ status: 400, description: 'Payload inválido.' })
  @ApiResponse({ status: 401, description: 'Credenciais inválidas.' })
  @ApiResponse({ status: 429, description: 'Muitas tentativas de login.' })
  async loginUsuario(@Body() dto: LoginUsuarioDto) {
    return this.authService.loginUsuario(dto.email, dto.senha);
  }

  /**
   * Autentica um Catador e retorna seu token JWT.
   */
  @Post('catador/login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Login de Catador',
    description: 'Autentica um catador por e-mail e senha e retorna o token JWT.',
  })
  @ApiResponse({ status: 200, description: 'Login realizado com sucesso.' })
  @ApiResponse({ status: 400, description: 'Payload inválido.' })
  @ApiResponse({ status: 401, description: 'Credenciais inválidas.' })
  @ApiResponse({ status: 429, description: 'Muitas tentativas de login.' })
  async loginCatador(@Body() dto: LoginCatadorDto) {
    return this.authService.loginCatador(dto.email, dto.senha);
  }

  /**
   * Alias padronizado para login de catador (`POST /auth/login/catador`).
   */
  @Post('login/catador')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Login de Catador (rota padronizada)',
    description: 'Autentica um catador por e-mail e senha e retorna o token JWT.',
  })
  @ApiResponse({ status: 200, description: 'Login realizado com sucesso.' })
  @ApiResponse({ status: 401, description: 'Credenciais inválidas.' })
  async loginCatadorPadrao(@Body() dto: LoginCatadorDto) {
    return this.authService.loginCatador(dto.email, dto.senha);
  }

  /**
   * Autentica um Administrador ou Super Administrador e retorna seu token JWT.
   */
  @Post('login/admin')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Login de Administrador',
    description: 'Autentica um administrador (ou Super Administrador) por e-mail e senha e retorna o token JWT.',
  })
  @ApiResponse({ status: 200, description: 'Login realizado com sucesso.' })
  @ApiResponse({ status: 401, description: 'Credenciais inválidas.' })
  async loginAdmin(@Body() dto: LoginAdminDto) {
    return this.authService.loginAdmin(dto.email, dto.senha);
  }

  /**
   * Encerra a sessão no servidor: invalida todos os tokens emitidos para a conta.
   */
  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @SkipThrottle()
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Logout (revoga os tokens da conta)',
    description:
      'Incrementa a versão da sessão da conta autenticada (morador, catador ou administrador), invalidando todos os tokens emitidos e derrubando as conexões WebSocket.',
  })
  @ApiResponse({ status: 204, description: 'Sessão encerrada.' })
  @ApiResponse({ status: 401, description: 'Token ausente ou inválido.' })
  async logout(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    await this.authService.logout(user);
  }

  /**
   * Retorna os dados básicos e o papel do usuário/catador autenticado pelo token JWT.
   */
  @UseGuards(JwtAuthGuard)
  @Get('me')
  @SkipThrottle()
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Perfil do token atual',
    description: 'Retorna o ID, nome e papel (`usuario` ou `catador`) do token Bearer enviado.',
  })
  @ApiResponse({ status: 200, description: 'Dados do usuário autenticado.' })
  @ApiResponse({ status: 401, description: 'Token ausente ou inválido.' })
  me(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }
}
