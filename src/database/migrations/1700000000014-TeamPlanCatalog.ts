import { MigrationInterface, QueryRunner } from 'typeorm';

export class TeamPlanCatalog1700000000014 implements MigrationInterface {
  name = 'TeamPlanCatalog1700000000014';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "team_plan_catalog" (
        "plan" varchar(20) PRIMARY KEY,
        "monthly_price_cents" integer NOT NULL,
        "annual_price_cents" integer NOT NULL,
        "test_stripe_price_monthly_id" varchar(255),
        "test_stripe_price_annual_id" varchar(255),
        "live_stripe_price_monthly_id" varchar(255),
        "live_stripe_price_annual_id" varchar(255),
        "min_seats" integer NOT NULL DEFAULT 1,
        "max_seats" integer NOT NULL DEFAULT 10000,
        "features" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "updated_at" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`ALTER TABLE "team_plan_catalog" ADD COLUMN IF NOT EXISTS "test_stripe_price_monthly_id" varchar(255)`);
    await queryRunner.query(`ALTER TABLE "team_plan_catalog" ADD COLUMN IF NOT EXISTS "test_stripe_price_annual_id" varchar(255)`);
    await queryRunner.query(`ALTER TABLE "team_plan_catalog" ADD COLUMN IF NOT EXISTS "live_stripe_price_monthly_id" varchar(255)`);
    await queryRunner.query(`ALTER TABLE "team_plan_catalog" ADD COLUMN IF NOT EXISTS "live_stripe_price_annual_id" varchar(255)`);
    await queryRunner.query(`
      INSERT INTO "team_plan_catalog" ("plan", "monthly_price_cents", "annual_price_cents", "min_seats", "max_seats", "features")
      VALUES
        ('starter', 1200, 9600, 1, 24, '["core_app","income","budget","entries","streak","goals","reports"]'::jsonb),
        ('growth', 1000, 8400, 25, 99, '["core_app","income","budget","entries","streak","goals","reports","ai_recommendations","subscription_detector","bill_calendar","receipt_ocr","true_cost_full"]'::jsonb),
        ('enterprise', 1200, 8400, 100, 10000, '["core_app","income","budget","entries","streak","goals","reports","ai_recommendations","bank_sync","subscription_detector","bill_calendar","receipt_ocr","true_cost_full","couples_household"]'::jsonb)
      ON CONFLICT ("plan") DO NOTHING
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "team_plan_catalog"');
  }
}
