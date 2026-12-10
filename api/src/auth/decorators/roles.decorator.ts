import { SetMetadata } from '@nestjs/common';
import { Role } from '../enums/role.enum';

export const ROLES_KEY = 'roles';

/**
 * Decorator que restringe o acesso a uma rota ou controller aos papéis informados.
 * Deve ser usado em conjunto com `JwtAuthGuard` e `RolesGuard`.
 */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
