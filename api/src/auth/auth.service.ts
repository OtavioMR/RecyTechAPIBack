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
  ) {}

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

    const payload = {
      sub: dadosUsuario.usuario.id,
      role: Role.USUARIO,
      tv: dadosUsuario.usuario.tokenVersion ?? 0,
    };
    const access_token = this.jwtService.sign(payload);

    return {
      access_token,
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

    const payload = {
      sub: dadosCatador.catador.id,
      role: Role.CATADOR,
      tv: dadosCatador.catador.tokenVersion ?? 0,
    };
    const access_token = this.jwtService.sign(payload);

    return {
      access_token,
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

    const payload = { sub: admin.id, role, tv: admin.tokenVersion ?? 0 };
    const access_token = this.jwtService.sign(payload);

    return {
      access_token,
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
   * Revoga no servidor todos os tokens da conta autenticada (incrementa `tokenVersion`)
   * e derruba os sockets abertos (REC-08 / REC-10).
   */
  async logout(user: AuthenticatedUser): Promise<void> {
    if (user.role === Role.USUARIO) {
      await this.usuarioService.bumpTokenVersion(user.id);
    } else if (user.role === Role.CATADOR) {
      await this.catadorService.bumpTokenVersion(user.id);
    } else {
      await this.adminService.bumpTokenVersion(user.id);
    }
    this.coletasGateway.disconnectUser(user.role, user.id);
  }
}
