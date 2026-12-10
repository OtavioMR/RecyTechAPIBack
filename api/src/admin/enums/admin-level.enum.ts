/**
 * Níveis hierárquicos de administração da plataforma RecyTech.
 * Apenas o `SUPER_ADMIN` (Owner) é semeado diretamente no banco de dados.
 */
export enum AdminLevel {
  SUPER_ADMIN = 'super_admin',
  ADMIN = 'admin',
  OPERADOR = 'operador',
  VISUALIZADOR = 'visualizador',
}

/**
 * Peso numérico da hierarquia administrativa.
 * Nenhum administrador pode criar, editar ou remover outro com peso >= ao seu.
 */
export const ADMIN_LEVEL_RANK: Record<AdminLevel, number> = {
  [AdminLevel.SUPER_ADMIN]: 100,
  [AdminLevel.ADMIN]: 50,
  [AdminLevel.OPERADOR]: 30,
  [AdminLevel.VISUALIZADOR]: 10,
};

/**
 * Níveis que podem ser atribuídos via API/painel (nunca `super_admin`).
 */
export const ASSIGNABLE_ADMIN_LEVELS: AdminLevel[] = [
  AdminLevel.ADMIN,
  AdminLevel.OPERADOR,
  AdminLevel.VISUALIZADOR,
];
