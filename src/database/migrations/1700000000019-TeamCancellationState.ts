import { MigrationInterface, QueryRunner } from 'typeorm';

export class TeamCancellationState1700000000019 implements MigrationInterface {
  name = 'TeamCancellationState1700000000019';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "team_accounts" ADD COLUMN IF NOT EXISTS "cancel_at_period_end" boolean NOT NULL DEFAULT false`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "team_accounts" DROP COLUMN IF EXISTS "cancel_at_period_end"`);
  }
}
