import { MigrationInterface, QueryRunner } from 'typeorm';

export class SubscriptionCancellationState1700000000018 implements MigrationInterface {
  name = 'SubscriptionCancellationState1700000000018';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD COLUMN IF NOT EXISTS "cancel_at_period_end" boolean NOT NULL DEFAULT false`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN IF EXISTS "cancel_at_period_end"`);
  }
}
