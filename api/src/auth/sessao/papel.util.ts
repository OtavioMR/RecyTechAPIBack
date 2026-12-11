import { Role } from '../enums/role.enum';
import { PapelSessao } from './sessao-auth.entity';

export function papelDoRole(role: Role | string): PapelSessao {
  if (role === Role.USUARIO) return PapelSessao.USUARIO;
  if (role === Role.CATADOR) return PapelSessao.CATADOR;
  return PapelSessao.ADMIN;
}
