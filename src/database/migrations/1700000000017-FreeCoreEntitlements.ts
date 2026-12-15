import { MigrationInterface, QueryRunner } from 'typeorm';

export class FreeCoreEntitlements1700000000017 implements MigrationInterface {
  name = 'FreeCoreEntitlements1700000000017';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO "plan_features" ("plan", "features")
      VALUES ('free', '["core_app","income","budget","entries","streak","goals","reports"]'::jsonb)
      ON CONFLICT ("plan") DO UPDATE SET "features" = EXCLUDED."features", "updated_at" = now()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "plan_features" WHERE "plan" = 'free'`);
  }
}
