import { MigrationInterface, QueryRunner } from "typeorm";

export class SessionTokenVersion1796959325632 implements MigrationInterface {
    name = 'SessionTokenVersion1796959325632'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "usuarios" ADD "token_version" integer NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "catadores" ADD "token_version" integer NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "administradores" ADD "token_version" integer NOT NULL DEFAULT '0'`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "administradores" DROP COLUMN "token_version"`);
        await queryRunner.query(`ALTER TABLE "catadores" DROP COLUMN "token_version"`);
        await queryRunner.query(`ALTER TABLE "usuarios" DROP COLUMN "token_version"`);
    }

}
