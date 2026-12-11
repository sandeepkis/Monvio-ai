import { MigrationInterface, QueryRunner } from 'typeorm';

export class EmailVerificationFields1700000000001 implements MigrationInterface {
  name = 'EmailVerificationFields1700000000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN IF NOT EXISTS "email_verification_code_hash" TEXT,
      ADD COLUMN IF NOT EXISTS "email_verification_expires_at" TIMESTAMPTZ
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      DROP COLUMN IF EXISTS "email_verification_expires_at",
      DROP COLUMN IF EXISTS "email_verification_code_hash"
    `);
  }
}
