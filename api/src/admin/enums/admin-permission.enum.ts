import { AdminLevel } from './admin-level.enum';

/**
 * Permissões granulares que controlam o acesso de cada administrador no painel e na API.
 */
export enum AdminPermission {
  DASHBOARD_VER = 'dashboard:ver',
  USUARIOS_VER = 'usuarios:ver',
  USUARIOS_GERENCIAR = 'usuarios:gerenciar',
  CATADORES_VER = 'catadores:ver',
  CATADORES_GERENCIAR = 'catadores:gerenciar',
  PEDIDOS_VER = 'pedidos:ver',
  PEDIDOS_GERENCIAR = 'pedidos:gerenciar',
  TIPOS_LIXO_VER = 'tipos_lixo:ver',
  TIPOS_LIXO_GERENCIAR = 'tipos_lixo:gerenciar',
  ADMINS_VER = 'admins:ver',
  ADMINS_GERENCIAR = 'admins:gerenciar',
}

export const ALL_ADMIN_PERMISSIONS: AdminPermission[] = Object.values(AdminPermission);

export const DEFAULT_PERMISSIONS_BY_LEVEL: Record<Exclude<AdminLevel, AdminLevel.SUPER_ADMIN>, AdminPermission[]> = {
  [AdminLevel.ADMIN]: [
    AdminPermission.DASHBOARD_VER,
    AdminPermission.USUARIOS_VER,
    AdminPermission.USUARIOS_GERENCIAR,
    AdminPermission.CATADORES_VER,
    AdminPermission.CATADORES_GERENCIAR,
    AdminPermission.PEDIDOS_VER,
    AdminPermission.PEDIDOS_GERENCIAR,
    AdminPermission.TIPOS_LIXO_VER,
    AdminPermission.TIPOS_LIXO_GERENCIAR,
    AdminPermission.ADMINS_VER,
  ],
  [AdminLevel.OPERADOR]: [
    AdminPermission.DASHBOARD_VER,
    AdminPermission.USUARIOS_VER,
    AdminPermission.CATADORES_VER,
    AdminPermission.PEDIDOS_VER,
    AdminPermission.PEDIDOS_GERENCIAR,
    AdminPermission.TIPOS_LIXO_VER,
  ],
  [AdminLevel.VISUALIZADOR]: [
    AdminPermission.DASHBOARD_VER,
    AdminPermission.USUARIOS_VER,
    AdminPermission.CATADORES_VER,
    AdminPermission.PEDIDOS_VER,
    AdminPermission.TIPOS_LIXO_VER,
  ],
};

export interface PermissionCatalogItem {
  key: AdminPermission;
  label: string;
  description: string;
  category: string;
}

export const PERMISSION_CATALOG: PermissionCatalogItem[] = [
  {
    key: AdminPermission.DASHBOARD_VER,
    label: 'Ver Dashboard',
    description: 'Visualizar métricas gerais e resumo de coletas.',
    category: 'Visão Geral',
  },
  {
    key: AdminPermission.USUARIOS_VER,
    label: 'Ver Moradores',
    description: 'Listar e consultar moradores e endereços cadastrados.',
    category: 'Moradores',
  },
  {
    key: AdminPermission.USUARIOS_GERENCIAR,
    label: 'Gerenciar Moradores',
    description: 'Editar dados ou remover contas de moradores.',
    category: 'Moradores',
  },
  {
    key: AdminPermission.CATADORES_VER,
    label: 'Ver Catadores',
    description: 'Listar e consultar catadores parceiros e veículos.',
    category: 'Catadores',
  },
  {
    key: AdminPermission.CATADORES_GERENCIAR,
    label: 'Gerenciar Catadores',
    description: 'Editar dados ou remover contas de catadores.',
    category: 'Catadores',
  },
  {
    key: AdminPermission.PEDIDOS_VER,
    label: 'Ver Coletas',
    description: 'Visualizar todas as chamadas/pedidos de coleta e detalhes.',
    category: 'Coletas',
  },
  {
    key: AdminPermission.PEDIDOS_GERENCIAR,
    label: 'Gerenciar Coletas',
    description: 'Alterar status ou cancelar pedidos de coleta.',
    category: 'Coletas',
  },
  {
    key: AdminPermission.TIPOS_LIXO_VER,
    label: 'Ver Tipos de Lixo',
    description: 'Visualizar categorias de materiais recicláveis.',
    category: 'Tipos de Lixo',
  },
  {
    key: AdminPermission.TIPOS_LIXO_GERENCIAR,
    label: 'Gerenciar Tipos de Lixo',
    description: 'Criar, editar, ativar/desativar ou remover categorias de lixo.',
    category: 'Tipos de Lixo',
  },
  {
    key: AdminPermission.ADMINS_VER,
    label: 'Ver Administradores',
    description: 'Visualizar a equipe de administradores e suas permissões.',
    category: 'Administração',
  },
  {
    key: AdminPermission.ADMINS_GERENCIAR,
    label: 'Gerenciar Administradores',
    description: 'Criar, editar permissões ou remover administradores subordinados.',
    category: 'Administração',
  },
];
