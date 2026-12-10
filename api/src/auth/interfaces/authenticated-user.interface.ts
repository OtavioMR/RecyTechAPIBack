import { AdminLevel } from '../../admin/enums/admin-level.enum';
import { AdminPermission } from '../../admin/enums/admin-permission.enum';
import { Role } from '../enums/role.enum';

/**
 * Representa o usuário autenticado injetado em `request.user` pela `JwtStrategy`.
 */
export interface AuthenticatedUser {
  id: number;
  nomeCompleto: string;
  nomeUsuario: string;
  role: Role;
  email?: string;
  adminNivel?: AdminLevel;
  permissoes?: AdminPermission[];
}
