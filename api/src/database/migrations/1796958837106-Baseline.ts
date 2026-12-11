import { MigrationInterface, QueryRunner } from "typeorm";

export class Baseline1796958837106 implements MigrationInterface {
    name = 'Baseline1796958837106'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Baseline idempotente: bancos criados anteriormente via `synchronize` já possuem o schema.
        // Nesse caso nada é executado e a migration apenas é registrada como aplicada.
        if (await queryRunner.hasTable('usuarios')) {
            return;
        }
        await queryRunner.query(`CREATE TABLE "dados_catador" ("id" SERIAL NOT NULL, "telefone" character varying, "email" character varying NOT NULL, "deleted_at" TIMESTAMP, "id_catador" integer, CONSTRAINT "REL_2d8324a8fc2c7077361d680810" UNIQUE ("id_catador"), CONSTRAINT "PK_0e1a3d75c5e4ea86cf693661313" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_dados_catador_email_active" ON "dados_catador" ("email") WHERE "deleted_at" IS NULL`);
        await queryRunner.query(`CREATE TABLE "dados_usuario" ("id" SERIAL NOT NULL, "telefone" character varying, "emailUsuario" character varying NOT NULL, "deleted_at" TIMESTAMP, "id_usuario" integer, CONSTRAINT "REL_1c251fdf3721adea7aa624fb3c" UNIQUE ("id_usuario"), CONSTRAINT "PK_4f157da7b2f5d79d1a1db659703" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_dados_usuario_email_active" ON "dados_usuario" ("emailUsuario") WHERE "deleted_at" IS NULL`);
        await queryRunner.query(`CREATE TABLE "usuarios" ("id" SERIAL NOT NULL, "nomeCompleto" character varying NOT NULL, "avatarUrl" text, "senha" character varying NOT NULL, "deleted_at" TIMESTAMP, CONSTRAINT "PK_d7281c63c176e152e4c531594a8" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "enderecos_usuario" ("id" SERIAL NOT NULL, "logradouro" character varying NOT NULL, "numero" character varying NOT NULL, "complemento" character varying, "bairro" character varying NOT NULL, "cidade" character varying NOT NULL, "estado" character varying(2) NOT NULL, "cep" character varying NOT NULL, "apelido" character varying(40), "favorito" boolean NOT NULL DEFAULT false, "latitude" double precision, "longitude" double precision, "deleted_at" TIMESTAMP, "id_usuario" integer, CONSTRAINT "PK_702a2d47c2a196c1c8596dbf2b5" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "tipos_lixo" ("id" SERIAL NOT NULL, "nome" character varying NOT NULL, "descricao" character varying, "ativo" boolean NOT NULL DEFAULT true, "deleted_at" TIMESTAMP, CONSTRAINT "PK_bd7af8c0caa95901e739d358346" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_tipos_lixo_nome_active" ON "tipos_lixo" ("nome") WHERE "deleted_at" IS NULL`);
        await queryRunner.query(`CREATE TYPE "public"."itens_pedido_quantidade_enum" AS ENUM('pouco', 'medio', 'muito')`);
        await queryRunner.query(`CREATE TABLE "itens_pedido" ("id" SERIAL NOT NULL, "quantidade" "public"."itens_pedido_quantidade_enum" NOT NULL, "deleted_at" TIMESTAMP, "id_tipo_lixo" integer, "id_pedido" integer, CONSTRAINT "PK_34ba752329a604381e367c431ff" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "recusas_pedido" ("id" SERIAL NOT NULL, "criadoEm" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, "id_pedido" integer, "id_catador" integer, CONSTRAINT "PK_e6c3c08b5587bf566db562cc4c3" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_recusas_pedido_catador_active" ON "recusas_pedido" ("id_pedido", "id_catador") WHERE "deleted_at" IS NULL`);
        await queryRunner.query(`CREATE TYPE "public"."pedidos_status_enum" AS ENUM('pendente', 'aceito', 'a_caminho', 'em_coleta', 'concluido', 'cancelado')`);
        await queryRunner.query(`CREATE TABLE "pedidos" ("id" SERIAL NOT NULL, "status" "public"."pedidos_status_enum" NOT NULL DEFAULT 'pendente', "observacao" character varying(300), "motivoCancelamento" character varying(300), "raio_atual_km" double precision NOT NULL DEFAULT '6', "ultima_expansao_em" TIMESTAMP, "criadoEm" TIMESTAMP NOT NULL DEFAULT now(), "aceitoEm" TIMESTAMP, "concluidoEm" TIMESTAMP, "canceladoEm" TIMESTAMP, "deleted_at" TIMESTAMP, "id_usuario" integer, "id_catador" integer, "id_endereco" integer, CONSTRAINT "PK_ebb5680ed29a24efdc586846725" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "catadores" ("id" SERIAL NOT NULL, "nomeCompleto" character varying NOT NULL, "avatarUrl" text, "latitude" double precision, "longitude" double precision, "localizacao_fonte" character varying(10), "localizacao_atualizada_em" TIMESTAMP, "senha" character varying NOT NULL, "deleted_at" TIMESTAMP, CONSTRAINT "PK_209ca0986777006f69bf36b4661" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "veiculos_catador" ("id" SERIAL NOT NULL, "placa" character varying NOT NULL, "modelo" character varying NOT NULL, "porte" character varying NOT NULL, "deleted_at" TIMESTAMP, "id_catador" integer, CONSTRAINT "PK_e5ee7dfe1026357aaa1f7f886d3" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_veiculos_catador_placa_active" ON "veiculos_catador" ("placa") WHERE "deleted_at" IS NULL`);
        await queryRunner.query(`CREATE TYPE "public"."administradores_nivel_enum" AS ENUM('super_admin', 'admin', 'operador', 'visualizador')`);
        await queryRunner.query(`CREATE TABLE "administradores" ("id" SERIAL NOT NULL, "nomeCompleto" character varying NOT NULL, "email" character varying NOT NULL, "senha" character varying NOT NULL, "nivel" "public"."administradores_nivel_enum" NOT NULL DEFAULT 'visualizador', "permissoes" jsonb NOT NULL DEFAULT '[]', "ativo" boolean NOT NULL DEFAULT true, "criadoPorId" integer, "criadoEm" TIMESTAMP NOT NULL DEFAULT now(), "atualizadoEm" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_6956c0b545649bba08e4099c81a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_administradores_email_active" ON "administradores" ("email") WHERE "deleted_at" IS NULL`);
        await queryRunner.query(`ALTER TABLE "dados_catador" ADD CONSTRAINT "FK_2d8324a8fc2c7077361d680810a" FOREIGN KEY ("id_catador") REFERENCES "catadores"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "dados_usuario" ADD CONSTRAINT "FK_1c251fdf3721adea7aa624fb3cb" FOREIGN KEY ("id_usuario") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "enderecos_usuario" ADD CONSTRAINT "FK_c1679a3ea050894edb91e4e1947" FOREIGN KEY ("id_usuario") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "itens_pedido" ADD CONSTRAINT "FK_8c66fcd87dd8fdd351677a5a263" FOREIGN KEY ("id_tipo_lixo") REFERENCES "tipos_lixo"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "itens_pedido" ADD CONSTRAINT "FK_925d27f1c550084b22e755d79e2" FOREIGN KEY ("id_pedido") REFERENCES "pedidos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "recusas_pedido" ADD CONSTRAINT "FK_d6c48ac6d7be0c872efe38baaef" FOREIGN KEY ("id_pedido") REFERENCES "pedidos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "recusas_pedido" ADD CONSTRAINT "FK_55f652f5f6f7ce7b7e7ade76954" FOREIGN KEY ("id_catador") REFERENCES "catadores"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "pedidos" ADD CONSTRAINT "FK_c73ff005045831d7826467e645d" FOREIGN KEY ("id_usuario") REFERENCES "usuarios"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "pedidos" ADD CONSTRAINT "FK_c32e040ce9ea1f4615bf0b46ab2" FOREIGN KEY ("id_catador") REFERENCES "catadores"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "pedidos" ADD CONSTRAINT "FK_e9a0df18711b4171f6e1253ba26" FOREIGN KEY ("id_endereco") REFERENCES "enderecos_usuario"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "veiculos_catador" ADD CONSTRAINT "FK_93cad60799c4a8f348b2d47d5d3" FOREIGN KEY ("id_catador") REFERENCES "catadores"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "veiculos_catador" DROP CONSTRAINT "FK_93cad60799c4a8f348b2d47d5d3"`);
        await queryRunner.query(`ALTER TABLE "pedidos" DROP CONSTRAINT "FK_e9a0df18711b4171f6e1253ba26"`);
        await queryRunner.query(`ALTER TABLE "pedidos" DROP CONSTRAINT "FK_c32e040ce9ea1f4615bf0b46ab2"`);
        await queryRunner.query(`ALTER TABLE "pedidos" DROP CONSTRAINT "FK_c73ff005045831d7826467e645d"`);
        await queryRunner.query(`ALTER TABLE "recusas_pedido" DROP CONSTRAINT "FK_55f652f5f6f7ce7b7e7ade76954"`);
        await queryRunner.query(`ALTER TABLE "recusas_pedido" DROP CONSTRAINT "FK_d6c48ac6d7be0c872efe38baaef"`);
        await queryRunner.query(`ALTER TABLE "itens_pedido" DROP CONSTRAINT "FK_925d27f1c550084b22e755d79e2"`);
        await queryRunner.query(`ALTER TABLE "itens_pedido" DROP CONSTRAINT "FK_8c66fcd87dd8fdd351677a5a263"`);
        await queryRunner.query(`ALTER TABLE "enderecos_usuario" DROP CONSTRAINT "FK_c1679a3ea050894edb91e4e1947"`);
        await queryRunner.query(`ALTER TABLE "dados_usuario" DROP CONSTRAINT "FK_1c251fdf3721adea7aa624fb3cb"`);
        await queryRunner.query(`ALTER TABLE "dados_catador" DROP CONSTRAINT "FK_2d8324a8fc2c7077361d680810a"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_administradores_email_active"`);
        await queryRunner.query(`DROP TABLE "administradores"`);
        await queryRunner.query(`DROP TYPE "public"."administradores_nivel_enum"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_veiculos_catador_placa_active"`);
        await queryRunner.query(`DROP TABLE "veiculos_catador"`);
        await queryRunner.query(`DROP TABLE "catadores"`);
        await queryRunner.query(`DROP TABLE "pedidos"`);
        await queryRunner.query(`DROP TYPE "public"."pedidos_status_enum"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_recusas_pedido_catador_active"`);
        await queryRunner.query(`DROP TABLE "recusas_pedido"`);
        await queryRunner.query(`DROP TABLE "itens_pedido"`);
        await queryRunner.query(`DROP TYPE "public"."itens_pedido_quantidade_enum"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_tipos_lixo_nome_active"`);
        await queryRunner.query(`DROP TABLE "tipos_lixo"`);
        await queryRunner.query(`DROP TABLE "enderecos_usuario"`);
        await queryRunner.query(`DROP TABLE "usuarios"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_dados_usuario_email_active"`);
        await queryRunner.query(`DROP TABLE "dados_usuario"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_dados_catador_email_active"`);
        await queryRunner.query(`DROP TABLE "dados_catador"`);
    }

}
