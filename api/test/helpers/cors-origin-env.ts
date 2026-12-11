/**
 * Importado ANTES do AppModule nas suítes que testam a allowlist de origens: o ConfigModule
 * captura o ambiente no import, então a variável precisa existir antes dele.
 */
export const ORIGEM_E2E = 'http://app.recytech.test';
process.env.CORS_ORIGIN = ORIGEM_E2E;
