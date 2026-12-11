import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * REC-07/REC-08: sessões no servidor + refresh tokens rotativos (apenas hash SHA-256).
 * Só cria tabelas novas; não altera dados existentes.
 */
export class SessoesAuthRefreshTokens1796970000000 implements MigrationInterface {
    name = 'SessoesAuthRefreshTokens1796970000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "sessoes_auth" ("id" uuid NOT NULL, "papel" character varying(16) NOT NULL, "conta_id" integer NOT NULL, "token_version" integer NOT NULL, "criado_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "expira_em" TIMESTAMP WITH TIME ZONE NOT NULL, "ultimo_uso_em" TIMESTAMP WITH TIME ZONE NOT NULL, "revogado_em" TIMESTAMP WITH TIME ZONE, "motivo_revogacao" character varying(32), CONSTRAINT "PK_sessoes_auth_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_sessoes_auth_conta" ON "sessoes_auth" ("papel", "conta_id") `);
        await queryRunner.query(`CREATE TABLE "refresh_tokens" ("id" uuid NOT NULL, "sessao_id" uuid NOT NULL, "token_hash" character(64) NOT NULL, "criado_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "usado_em" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_refresh_tokens_token_hash" UNIQUE ("token_hash"), CONSTRAINT "PK_refresh_tokens_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_refresh_tokens_sessao" ON "refresh_tokens" ("sessao_id") `);
        await queryRunner.query(`ALTER TABLE "refresh_tokens" ADD CONSTRAINT "FK_refresh_tokens_sessao" FOREIGN KEY ("sessao_id") REFERENCES "sessoes_auth"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "refresh_tokens" DROP CONSTRAINT "FK_refresh_tokens_sessao"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_refresh_tokens_sessao"`);
        await queryRunner.query(`DROP TABLE "refresh_tokens"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_sessoes_auth_conta"`);
        await queryRunner.query(`DROP TABLE "sessoes_auth"`);
    }
}
