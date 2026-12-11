import { MigrationInterface, QueryRunner } from 'typeorm';

export class PlanFeatures1700000000007 implements MigrationInterface {
  name = 'PlanFeatures1700000000007';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "plan_features" (
        "plan" varchar(20) PRIMARY KEY,
        "features" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "updated_at" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "plan_features"');
  }
}
