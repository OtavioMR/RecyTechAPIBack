import { SetMetadata } from '@nestjs/common';
import { AdminPermission } from '../../admin/enums/admin-permission.enum';

export const PERMISSIONS_KEY = 'permissions';

/**
 * Define as permissões granulares necessárias para acessar uma rota administrativa.
 */
export const RequirePermissions = (...permissions: AdminPermission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
