import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { UsuarioService } from '../Usuario/service/usuario.service';
import { AdminService } from '../admin/admin.service';
import { AdminLevel } from '../admin/enums/admin-level.enum';
import { ALL_ADMIN_PERMISSIONS } from '../admin/enums/admin-permission.enum';
import { CatadorService } from '../catador/catador.service';
import { ColetasGateway } from '../realtime/coletas.gateway';
import { Role } from './enums/role.enum';
import type { AuthenticatedUser } from './interfaces/authenticated-user.interface';
import type { JwtPayload } from './jwt.strategy';
import { papelDoRole } from './sessao/papel.util';
import { PapelSessao } from './sessao/sessao-auth.entity';
import { SessaoService } from './sessao/sessao.service';

/** Tokens emitidos para uma sessão. O refresh token só existe na criação/rotação. */
export interface TokensSessao {
  accessToken: string;
  refreshToken?: string;
}

/**
 * REC-15: hash bcrypt (custo 12) de uma senha inexistente. Quando a conta não existe ou está
 * inativa, a senha informada é comparada contra ele para que o tempo de resposta seja o mesmo
 * de uma conta real com senha errada (evita enumeração de contas por timing).
 */
const DUMMY_HASH = '$2b$12$5oJdqGUcdEdO7xAU/ZI6p.Npql5auAQSvQv470cIuPvYqgzQKOSDO';

/** Mensagem única para qualquer falha de credencial (não revela se a conta existe). */
const CREDENCIAIS_INVALIDAS = 'Credenciais inválidas';

/**
 * Serviço de autenticação JWT para Moradores (`usuario`) e Catadores (`catador`).
 * Unifica mensagens de erro em `401 Unauthorized` para impedir enumeração de contas.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly usuarioService: UsuarioService,
    private readonly catadorService: CatadorService,
    private readonly adminService: AdminService,
    private readonly jwtService: JwtService,
    private readonly coletasGateway: ColetasGateway,
    private readonly sessaoService: SessaoService,
  ) {}

  /** Cria a sessão no servidor e assina o access token curto vinculado a ela (`sid`). */
  private async emitir(role: Role, contaId: number, tokenVersion: number): Promise<TokensSessao> {
    const { sessao, refreshToken } = await this.sessaoService.criar(papelDoRole(role), contaId, tokenVersion);
    return { accessToken: this.assinar(role, contaId, tokenVersion, sessao.id), refreshToken };
  }

  private assinar(role: Role, contaId: number, tokenVersion: number, sid: string): string {
    const payload: JwtPayload = { sub: contaId, role, tv: tokenVersion, sid };
    return this.jwtService.sign(payload);
  }

  /**
   * Autentica um Morador (`usuario`) por e-mail e senha e emite o token JWT.
   */
  async loginUsuario(email: string, senha: string) {
    const dadosUsuario = await this.usuarioService.findByEmailWithPassword(email);

    const hash = dadosUsuario?.usuario?.senha ?? DUMMY_HASH;
    const senhaValida = await bcrypt.compare(senha, hash);
    if (!dadosUsuario?.usuario || !senhaValida) {
      throw new UnauthorizedException(CREDENCIAIS_INVALIDAS);
    }

    const tokens = await this.emitir(Role.USUARIO, dadosUsuario.usuario.id, dadosUsuario.usuario.tokenVersion ?? 0);

    return {
      tokens,
      usuario: {
        id: dadosUsuario.usuario.id,
        nomeCompleto: dadosUsuario.usuario.nomeCompleto,
        email: dadosUsuario.emailUsuario,
        avatarUrl: dadosUsuario.usuario.avatarUrl ?? null,
        role: Role.USUARIO,
      },
    };
  }

  /**
   * Autentica um Catador (`catador`) por e-mail e senha e emite o token JWT.
   * IMPORTANTE: O `sub` do token deve sempre gravar `dadosCatador.catador.id`
   * (e nunca `dadosCatador.id`), evitando colisão e sequestro de conta (API2:2023).
   */
  async loginCatador(email: string, senha: string) {
    const dadosCatador = await this.catadorService.findByEmailWithPassword(email);

    const hash = dadosCatador?.catador?.senha ?? DUMMY_HASH;
    const senhaValida = await bcrypt.compare(senha, hash);
    if (!dadosCatador?.catador || !senhaValida) {
      throw new UnauthorizedException(CREDENCIAIS_INVALIDAS);
    }

    const tokens = await this.emitir(Role.CATADOR, dadosCatador.catador.id, dadosCatador.catador.tokenVersion ?? 0);

    return {
      tokens,
      catador: {
        id: dadosCatador.catador.id,
        nomeCompleto: dadosCatador.catador.nomeCompleto,
        email: dadosCatador.email,
        avatarUrl: dadosCatador.catador.avatarUrl ?? null,
        role: Role.CATADOR,
      },
    };
  }

  /**
   * Autentica um Administrador ou Super Administrador e emite o token JWT.
   */
  async loginAdmin(email: string, senha: string) {
    const admin = await this.adminService.findByEmailWithPassword(email);

    const contaAtiva = !!admin && admin.ativo;
    const senhaValida = await bcrypt.compare(senha, contaAtiva ? admin.senha : DUMMY_HASH);
    if (!contaAtiva || !senhaValida) {
      throw new UnauthorizedException(CREDENCIAIS_INVALIDAS);
    }

    const role = admin.nivel === AdminLevel.SUPER_ADMIN ? Role.SUPER_ADMIN : Role.ADMIN;
    const permissoes =
      admin.nivel === AdminLevel.SUPER_ADMIN ? [...ALL_ADMIN_PERMISSIONS] : admin.permissoes;

    const tokens = await this.emitir(role, admin.id, admin.tokenVersion ?? 0);

    return {
      tokens,
      administrador: {
        id: admin.id,
        nomeCompleto: admin.nomeCompleto,
        email: admin.email,
        nivel: admin.nivel,
        permissoes,
        ativo: admin.ativo,
        role,
      },
    };
  }

  /**
   * Renova o access token a partir do refresh token (rotação de uso único).
   * A conta precisa continuar existindo/ativa e com o mesmo `tokenVersion` da sessão
   * (troca de senha, desativação ou logout global derrubam a sessão).
   */
  async refresh(refreshToken: string, escopo: 'user' | 'admin'): Promise<TokensSessao> {
    const rotacao = await this.sessaoService.rotacionar(refreshToken);
    const { sessao } = rotacao;

    const escopoSessao = sessao.papel === PapelSessao.ADMIN ? 'admin' : 'user';
    if (escopoSessao !== escopo) {
      throw new UnauthorizedException('Sessão inválida para este escopo.');
    }

    const conta = await this.carregarConta(sessao.papel, sessao.contaId);
    if (!conta || conta.tokenVersion !== sessao.tokenVersion) {
      await this.sessaoService.revogar(sessao.id, 'conta_alterada');
      throw new UnauthorizedException('Sessão encerrada. Faça login novamente.');
    }

    const accessToken = this.assinar(conta.role, sessao.contaId, sessao.tokenVersion, sessao.id);
    return rotacao.tipo === 'rotacionado' ? { accessToken, refreshToken: rotacao.refreshToken } : { accessToken };
  }

  private async carregarConta(papel: PapelSessao, id: number): Promise<{ role: Role; tokenVersion: number } | null> {
    if (papel === PapelSessao.USUARIO) {
      const u = await this.usuarioService.findByIdOrNull(id);
      return u ? { role: Role.USUARIO, tokenVersion: u.tokenVersion } : null;
    }
    if (papel === PapelSessao.CATADOR) {
      const c = await this.catadorService.findByIdOrNull(id);
      return c ? { role: Role.CATADOR, tokenVersion: c.tokenVersion } : null;
    }
    const a = await this.adminService.findByIdOrNull(id);
    if (!a || !a.ativo) return null;
    return { role: a.nivel === AdminLevel.SUPER_ADMIN ? Role.SUPER_ADMIN : Role.ADMIN, tokenVersion: a.tokenVersion };
  }

  /**
   * Logout desta sessão: revoga no servidor a sessão do access token (mesmo expirado, desde que
   * a assinatura seja válida) e/ou a do refresh token, e derruba os sockets dela.
   * Retorna `false` se nenhuma credencial válida foi apresentada.
   */
  async logoutSessao(accessToken: string | null, refreshToken: string | null): Promise<boolean> {
    const sids = new Set<string>();

    if (accessToken) {
      try {
        const payload = await this.jwtService.verifyAsync<JwtPayload>(accessToken, { ignoreExpiration: true });
        if (payload.sid) sids.add(payload.sid);
      } catch {
        // assinatura inválida: ignora
      }
    }
    if (refreshToken) {
      const sessao = await this.sessaoService.buscarPorRefresh(refreshToken);
      if (sessao) sids.add(sessao.id);
    }

    for (const sid of sids) {
      await this.sessaoService.revogar(sid, 'logout');
      this.coletasGateway.disconnectSession(sid);
    }
    return sids.size > 0;
  }

  /**
   * Logout global: revoga todos os tokens e sessões da conta (incrementa `tokenVersion`)
   * e derruba todos os sockets abertos (REC-08 / REC-10).
   */
  async logoutTodas(user: AuthenticatedUser): Promise<void> {
    if (user.role === Role.USUARIO) {
      await this.usuarioService.bumpTokenVersion(user.id);
    } else if (user.role === Role.CATADOR) {
      await this.catadorService.bumpTokenVersion(user.id);
    } else {
      await this.adminService.bumpTokenVersion(user.id);
    }
    await this.sessaoService.revogarTodas(papelDoRole(user.role), user.id, 'logout_global');
    this.coletasGateway.disconnectUser(user.role, user.id);
  }
}
