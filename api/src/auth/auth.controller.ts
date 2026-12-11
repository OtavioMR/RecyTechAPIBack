import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { STRICT_THROTTLE } from '../common/throttle.constants';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { LoginAdminDto } from './dto/loginAdmin.dto';
import { LoginCatadorDto } from './dto/loginCatador.dto';
import { LoginUsuarioDto } from './dto/loginUsuario.dto';
import type { AuthenticatedUser } from './interfaces/authenticated-user.interface';
import { JwtAuthGuard } from './jwt-auth.guard';
import { TokensSessao } from './auth.service';
import { extrairAccessToken } from './jwt.strategy';
import {
  AUTH_SCOPE_HEADER,
  type AuthScope,
  clearSessionCookies,
  cookieNames,
  parseCookies,
  parseScope,
  resolveCookieSettings,
  setSessionCookies,
} from './sessao/auth-cookies';

/** Renovação: limite por IP mais folgado que o login (várias abas/usuários atrás de NAT). */
const REFRESH_THROTTLE = {
  default: {
    limit: () => (process.env.NODE_ENV === 'test' && process.env.E2E_THROTTLE_STRICT !== 'true' ? 10_000 : 30),
    ttl: 60_000,
  },
} as const;

/**
 * Grava os cookies HttpOnly da sessão. Para o SPA (`X-Auth-Scope` presente) os tokens
 * nunca aparecem no corpo; clientes de API/Swagger recebem `access_token` (contrato anterior).
 */
function responderLogin<T extends { tokens: TokensSessao }>(req: Request, res: Response, scope: AuthScope, result: T) {
  const { tokens, ...dados } = result;
  setSessionCookies(res, scope, resolveCookieSettings(), tokens);
  return parseScope(req.headers[AUTH_SCOPE_HEADER]) ? dados : { access_token: tokens.accessToken, ...dados };
}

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
  @Throttle(STRICT_THROTTLE)
  @ApiOperation({
    summary: 'Login de Morador (Usuário)',
    description: 'Autentica um morador por e-mail e senha e retorna o token JWT.',
  })
  @ApiResponse({ status: 200, description: 'Login realizado com sucesso.' })
  @ApiResponse({ status: 400, description: 'Payload inválido.' })
  @ApiResponse({ status: 401, description: 'Credenciais inválidas.' })
  @ApiResponse({ status: 429, description: 'Muitas tentativas de login.' })
  async loginUsuario(@Body() dto: LoginUsuarioDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return responderLogin(req, res, 'user', await this.authService.loginUsuario(dto.email, dto.senha));
  }

  /**
   * Autentica um Catador (`POST /auth/login/catador`). A rota duplicada `/auth/catador/login` foi removida (REC-19).
   */
  @Post('login/catador')
  @HttpCode(HttpStatus.OK)
  @Throttle(STRICT_THROTTLE)
  @ApiOperation({
    summary: 'Login de Catador',
    description: 'Autentica um catador por e-mail e senha e retorna o token JWT.',
  })
  @ApiResponse({ status: 200, description: 'Login realizado com sucesso.' })
  @ApiResponse({ status: 401, description: 'Credenciais inválidas.' })
  @ApiResponse({ status: 429, description: 'Muitas tentativas de login.' })
  async loginCatador(@Body() dto: LoginCatadorDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return responderLogin(req, res, 'user', await this.authService.loginCatador(dto.email, dto.senha));
  }

  /**
   * Autentica um Administrador ou Super Administrador e retorna seu token JWT.
   */
  @Post('login/admin')
  @HttpCode(HttpStatus.OK)
  @Throttle(STRICT_THROTTLE)
  @ApiOperation({
    summary: 'Login de Administrador',
    description: 'Autentica um administrador (ou Super Administrador) por e-mail e senha e retorna o token JWT.',
  })
  @ApiResponse({ status: 200, description: 'Login realizado com sucesso.' })
  @ApiResponse({ status: 401, description: 'Credenciais inválidas.' })
  async loginAdmin(@Body() dto: LoginAdminDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return responderLogin(req, res, 'admin', await this.authService.loginAdmin(dto.email, dto.senha));
  }

  /**
   * Renova a sessão a partir do cookie de refresh do escopo (`X-Auth-Scope`), rotacionando-o.
   */
  @Post('refresh')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle(REFRESH_THROTTLE)
  @ApiOperation({
    summary: 'Renovar sessão (cookie HttpOnly)',
    description:
      'Usa o refresh token do cookie HttpOnly do escopo `X-Auth-Scope` (`user` | `admin`), emite novo access token em cookie e rotaciona o refresh token. Reuso de refresh token já rotacionado revoga a sessão.',
  })
  @ApiResponse({ status: 204, description: 'Sessão renovada (cookies atualizados).' })
  @ApiResponse({ status: 401, description: 'Sessão ausente, expirada, revogada ou reutilizada.' })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const settings = resolveCookieSettings();
    const scope = parseScope(req.headers[AUTH_SCOPE_HEADER]) ?? 'user';
    const refreshToken = parseCookies(req.headers.cookie)[cookieNames(scope, settings.secure).refresh];
    if (!refreshToken) {
      throw new UnauthorizedException('Sessão ausente.');
    }
    try {
      setSessionCookies(res, scope, settings, await this.authService.refresh(refreshToken, scope));
    } catch (err) {
      // Só uma recusa explícita (401) encerra a sessão no navegador. Falha transitória (banco fora do
      // ar, 5xx) mantém os cookies: a transação foi revertida e o refresh token continua válido.
      if (err instanceof UnauthorizedException) clearSessionCookies(res, scope, settings);
      throw err;
    }
  }

  /**
   * Encerra a sessão atual no servidor (access token e/ou cookie de refresh) e limpa os cookies.
   */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle(REFRESH_THROTTLE)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Logout (revoga a sessão atual)',
    description:
      'Revoga no servidor a sessão do access token (Bearer ou cookie) e do refresh token do escopo, mesmo com o access token expirado, derrubando os WebSockets dessa sessão e limpando os cookies.',
  })
  @ApiResponse({ status: 204, description: 'Sessão encerrada.' })
  @ApiResponse({ status: 401, description: 'Nenhuma sessão válida informada.' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const settings = resolveCookieSettings();
    const scope = parseScope(req.headers[AUTH_SCOPE_HEADER]) ?? 'user';
    const accessToken = extrairAccessToken(req, settings.secure);
    const refreshToken = parseCookies(req.headers.cookie)[cookieNames(scope, settings.secure).refresh] ?? null;
    clearSessionCookies(res, scope, settings);
    const revogou = await this.authService.logoutSessao(accessToken, refreshToken);
    if (!revogou) {
      throw new UnauthorizedException('Nenhuma sessão válida informada.');
    }
  }

  /**
   * Encerra todas as sessões da conta em todos os dispositivos.
   */
  @UseGuards(JwtAuthGuard)
  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @SkipThrottle()
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Logout global (todas as sessões)',
    description: 'Incrementa a versão da sessão da conta, revoga todas as sessões e derruba todos os WebSockets.',
  })
  @ApiResponse({ status: 204, description: 'Todas as sessões encerradas.' })
  @ApiResponse({ status: 401, description: 'Token ausente ou inválido.' })
  async logoutAll(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.authService.logoutTodas(user);
    clearSessionCookies(res, parseScope(req.headers[AUTH_SCOPE_HEADER]) ?? 'user', resolveCookieSettings());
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
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { sessaoId, ...perfil } = user;
    return perfil;
  }
}
