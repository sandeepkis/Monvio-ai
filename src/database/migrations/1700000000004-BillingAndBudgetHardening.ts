import { MigrationInterface, QueryRunner } from 'typeorm';

export class BillingAndBudgetHardening1700000000004 implements MigrationInterface {
  name = 'BillingAndBudgetHardening1700000000004';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN IF NOT EXISTS "trial_ends_at" TIMESTAMPTZ
    `);
    await queryRunner.query(`
      UPDATE "users"
      SET "trial_ends_at" = "created_at" + INTERVAL '7 days'
      WHERE "trial_ends_at" IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "budget_categories"
      ADD COLUMN IF NOT EXISTS "base_amount" NUMERIC(10,2) NOT NULL DEFAULT 0
    `);
    await queryRunner.query(`
      UPDATE "budget_categories"
      SET "base_amount" = "amount"
      WHERE "base_amount" = 0 AND "amount" <> 0
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_budget_categories_user_cat"
      ON "budget_categories" ("user_id", "cat_id")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_subscriptions_stripe_subscription"
      ON "subscriptions" ("stripe_subscription_id")
      WHERE "stripe_subscription_id" IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_subscriptions_paypal_subscription"
      ON "subscriptions" ("paypal_subscription_id")
      WHERE "paypal_subscription_id" IS NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "subscriptions"
      ADD CONSTRAINT "fk_subscriptions_user"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP CONSTRAINT IF EXISTS "fk_subscriptions_user"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_subscriptions_paypal_subscription"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_subscriptions_stripe_subscription"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_budget_categories_user_cat"`);
    await queryRunner.query(`ALTER TABLE "budget_categories" DROP COLUMN IF EXISTS "base_amount"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "trial_ends_at"`);
  }
}
