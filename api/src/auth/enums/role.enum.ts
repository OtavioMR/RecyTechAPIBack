/**
 * Papéis de acesso suportados pela plataforma RecyTech.
 * Utilizados no payload do JWT e na validação do `RolesGuard`.
 */
export enum Role {
  USUARIO = 'usuario',
  CATADOR = 'catador',
  ADMIN = 'admin',
  SUPER_ADMIN = 'super_admin',
}
