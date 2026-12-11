import { MigrationInterface, QueryRunner } from 'typeorm';

export class UserFeatureOverrides1700000000006 implements MigrationInterface {
  name = 'UserFeatureOverrides1700000000006';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN IF NOT EXISTS "feature_overrides" JSONB
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      DROP COLUMN IF EXISTS "feature_overrides"
    `);
  }
}
