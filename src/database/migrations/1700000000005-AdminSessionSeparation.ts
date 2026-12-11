import { MigrationInterface, QueryRunner } from 'typeorm';

export class AdminSessionSeparation1700000000005 implements MigrationInterface {
  name = 'AdminSessionSeparation1700000000005';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN IF NOT EXISTS "admin_refresh_token_hash" TEXT
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      DROP COLUMN IF EXISTS "admin_refresh_token_hash"
    `);
  }
}
