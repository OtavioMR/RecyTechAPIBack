import { MigrationInterface, QueryRunner } from "typeorm";

export class PedidoEnderecoSnapshot1796961164602 implements MigrationInterface {
    name = 'PedidoEnderecoSnapshot1796961164602'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "pedidos" ADD "endereco_snapshot" jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "pedidos" DROP COLUMN "endereco_snapshot"`);
    }

}
