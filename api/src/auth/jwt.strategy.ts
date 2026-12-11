import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsuarioService } from '../Usuario/service/usuario.service';
import { AdminService } from '../admin/admin.service';
import { AdminLevel } from '../admin/enums/admin-level.enum';
import { ALL_ADMIN_PERMISSIONS } from '../admin/enums/admin-permission.enum';
import { CatadorService } from '../catador/catador.service';
import { JWT_ALGORITHM, JWT_ISSUER } from './jwt.constants';
import { Role } from './enums/role.enum';
import { AuthenticatedUser } from './interfaces/authenticated-user.interface';

export interface JwtPayload {
  sub: number;
  role: Role;
  /** Versão da sessão (`tokenVersion` da conta no momento da emissão). */
  tv: number;
  exp?: number;
}

/**
 * Estratégia Passport JWT responsável por validar o token Bearer
 * e popular `request.user` com o perfil e ID corretos.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly usuarioService: UsuarioService,
    private readonly catadorService: CatadorService,
    private readonly adminService: AdminService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      algorithms: [JWT_ALGORITHM],
      issuer: JWT_ISSUER,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
    });
  }

  /**
   * Valida o payload decodificado e garante que a conta ainda existe no banco.
   * Converte qualquer conta ausente em `401 Unauthorized` (nunca `404`).
   */
  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    if (payload.role === Role.USUARIO) {
      const usuario = await this.usuarioService.findByIdOrNull(payload.sub);
      if (!usuario) {
        throw new UnauthorizedException('Token inválido ou usuário não encontrado.');
      }
      this.assertTokenVersion(payload, usuario.tokenVersion);

      return {
        id: usuario.id,
        nomeCompleto: usuario.nomeCompleto,
        email: usuario.dadosUsuario?.emailUsuario,
        avatarUrl: usuario.avatarUrl ?? null,
        role: Role.USUARIO,
      };
    }

    if (payload.role === Role.CATADOR) {
      const catador = await this.catadorService.findByIdOrNull(payload.sub);
      if (!catador) {
        throw new UnauthorizedException('Token inválido ou catador não encontrado.');
      }
      this.assertTokenVersion(payload, catador.tokenVersion);

      return {
        id: catador.id,
        nomeCompleto: catador.nomeCompleto,
        email: catador.dadosCatador?.email,
        avatarUrl: catador.avatarUrl ?? null,
        role: Role.CATADOR,
      };
    }

    if (payload.role === Role.ADMIN || payload.role === Role.SUPER_ADMIN) {
      const admin = await this.adminService.findByIdOrNull(payload.sub);
      if (!admin || !admin.ativo) {
        throw new UnauthorizedException('Token inválido ou administrador inativo.');
      }
      this.assertTokenVersion(payload, admin.tokenVersion);

      const role = admin.nivel === AdminLevel.SUPER_ADMIN ? Role.SUPER_ADMIN : Role.ADMIN;
      const permissoes =
        admin.nivel === AdminLevel.SUPER_ADMIN ? [...ALL_ADMIN_PERMISSIONS] : admin.permissoes;

      return {
        id: admin.id,
        nomeCompleto: admin.nomeCompleto,
        email: admin.email,
        role,
        adminNivel: admin.nivel,
        permissoes,
      };
    }

    throw new UnauthorizedException('Papel de usuário inválido no token.');
  }

  /** Rejeita tokens revogados (logout, troca de senha/e-mail, desativação) — REC-08. */
  private assertTokenVersion(payload: JwtPayload, tokenVersion: number): void {
    if (payload.tv !== tokenVersion) {
      throw new UnauthorizedException('Sessão encerrada. Faça login novamente.');
    }
  }
}
