import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { UsuarioService } from '../Usuario/service/usuario.service';
import { AdminService } from '../admin/admin.service';
import { AdminLevel } from '../admin/enums/admin-level.enum';
import { ALL_ADMIN_PERMISSIONS } from '../admin/enums/admin-permission.enum';
import { CatadorService } from '../catador/catador.service';
import { Role } from './enums/role.enum';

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
  ) {}

  /**
   * Autentica um Morador (`usuario`) por e-mail e senha e emite o token JWT.
   */
  async loginUsuario(email: string, senha: string) {
    const dadosUsuario = await this.usuarioService.findByEmailWithPassword(email);

    if (!dadosUsuario || !dadosUsuario.usuario) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const senhaValida = await bcrypt.compare(senha, dadosUsuario.usuario.senha);
    if (!senhaValida) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const payload = { sub: dadosUsuario.usuario.id, role: Role.USUARIO };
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

    if (!dadosCatador || !dadosCatador.catador) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const senhaValida = await bcrypt.compare(senha, dadosCatador.catador.senha);
    if (!senhaValida) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const payload = { sub: dadosCatador.catador.id, role: Role.CATADOR };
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

    if (!admin || !admin.ativo) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const senhaValida = await bcrypt.compare(senha, admin.senha);
    if (!senhaValida) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const role = admin.nivel === AdminLevel.SUPER_ADMIN ? Role.SUPER_ADMIN : Role.ADMIN;
    const permissoes =
      admin.nivel === AdminLevel.SUPER_ADMIN ? [...ALL_ADMIN_PERMISSIONS] : admin.permissoes;

    const payload = { sub: admin.id, role };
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
}
