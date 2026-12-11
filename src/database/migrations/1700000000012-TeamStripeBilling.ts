import { MigrationInterface, QueryRunner } from 'typeorm';

export class TeamStripeBilling1700000000012 implements MigrationInterface {
  name = 'TeamStripeBilling1700000000012';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "team_accounts"
        ADD COLUMN IF NOT EXISTS "stripe_customer_id" varchar(255),
        ADD COLUMN IF NOT EXISTS "stripe_subscription_id" varchar(255),
        ADD COLUMN IF NOT EXISTS "stripe_price_id" varchar(255)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_team_accounts_stripe_subscription"
      ON "team_accounts" ("stripe_subscription_id")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS "idx_team_accounts_stripe_subscription"');
    await queryRunner.query(`
      ALTER TABLE "team_accounts"
        DROP COLUMN IF EXISTS "stripe_customer_id",
        DROP COLUMN IF EXISTS "stripe_subscription_id",
        DROP COLUMN IF EXISTS "stripe_price_id"
    `);
  }
}
