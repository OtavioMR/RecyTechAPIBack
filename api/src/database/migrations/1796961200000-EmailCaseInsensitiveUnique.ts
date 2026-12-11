import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * REC-16: unicidade de e-mail case-insensitive. Cria índices únicos funcionais em LOWER(email),
 * com a mesma condição parcial (registros não removidos) dos índices únicos já existentes.
 *
 * NÃO altera dados: se já existirem e-mails que só diferem por maiúsculas/minúsculas entre contas
 * ativas, a migration aborta listando os conflitos para resolução manual.
 */
const ALVOS = [
    { tabela: 'dados_usuario', coluna: 'emailUsuario', indice: 'UQ_dados_usuario_email_lower_active', rotulo: 'moradores' },
    { tabela: 'dados_catador', coluna: 'email', indice: 'UQ_dados_catador_email_lower_active', rotulo: 'catadores' },
    { tabela: 'administradores', coluna: 'email', indice: 'UQ_administradores_email_lower_active', rotulo: 'administradores' },
] as const;

export class EmailCaseInsensitiveUnique1796961200000 implements MigrationInterface {
    name = 'EmailCaseInsensitiveUnique1796961200000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const conflitos: string[] = [];
        for (const alvo of ALVOS) {
            const linhas = (await queryRunner.query(
                `SELECT LOWER("${alvo.coluna}") AS "email", ARRAY_AGG("id" ORDER BY "id") AS "ids" FROM "${alvo.tabela}" WHERE "deleted_at" IS NULL GROUP BY LOWER("${alvo.coluna}") HAVING COUNT(*) > 1`,
            )) as Array<{ email: string; ids: number[] }>;
            for (const l of linhas) {
                conflitos.push(`${alvo.rotulo} (${alvo.tabela}): "${l.email}" -> ids ${l.ids.join(', ')}`);
            }
        }
        if (conflitos.length > 0) {
            throw new Error(
                `Migration abortada: existem e-mails duplicados que diferem apenas por maiúsculas/minúsculas entre contas ativas. ` +
                    `Corrija manualmente (altere ou remova as contas excedentes) e execute a migration novamente. Nenhum dado foi modificado.\n` +
                    conflitos.join('\n'),
            );
        }

        for (const alvo of ALVOS) {
            await queryRunner.query(
                `CREATE UNIQUE INDEX "${alvo.indice}" ON "${alvo.tabela}" (LOWER("${alvo.coluna}")) WHERE "deleted_at" IS NULL`,
            );
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const alvo of [...ALVOS].reverse()) {
            await queryRunner.query(`DROP INDEX "public"."${alvo.indice}"`);
        }
    }

}
