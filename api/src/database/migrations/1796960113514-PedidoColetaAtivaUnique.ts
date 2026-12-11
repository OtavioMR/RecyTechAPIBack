import { MigrationInterface, QueryRunner } from "typeorm";

export class PedidoColetaAtivaUnique1796960113514 implements MigrationInterface {
    name = 'PedidoColetaAtivaUnique1796960113514'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // REC-11: NÃO altera dados. Se já houver catador com mais de 1 coleta ativa, aborta
        // para que a resolução seja manual (decidir qual coleta mantém o catador).
        const violacoes: Array<{ id_catador: number; total: string }> = await queryRunner.query(
            `SELECT "id_catador", COUNT(*) AS "total" FROM "pedidos" WHERE "id_catador" IS NOT NULL AND "deleted_at" IS NULL AND "status" IN ('aceito', 'a_caminho', 'em_coleta') GROUP BY "id_catador" HAVING COUNT(*) > 1`,
        );
        if (violacoes.length > 0) {
            const ids = violacoes.map((v) => v.id_catador).join(', ');
            throw new Error(
                `Migration abortada: ${violacoes.length} catador(es) possuem mais de uma coleta ativa (aceito/a_caminho/em_coleta) em "pedidos" (id_catador: ${ids}). ` +
                    `Resolva manualmente (conclua/cancele/devolva as coletas excedentes) e execute a migration novamente. Nenhum dado foi modificado.`,
            );
        }

        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_pedidos_catador_coleta_ativa" ON "pedidos" ("id_catador") WHERE "id_catador" IS NOT NULL AND "deleted_at" IS NULL AND "status" IN ('aceito', 'a_caminho', 'em_coleta')`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."UQ_pedidos_catador_coleta_ativa"`);
    }

}
