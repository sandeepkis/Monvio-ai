import { MigrationInterface, QueryRunner } from 'typeorm';

export class UserNotificationPreferences1700000000013 implements MigrationInterface {
  name = 'UserNotificationPreferences1700000000013';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "notification_preferences" jsonb');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "users" DROP COLUMN IF EXISTS "notification_preferences"');
  }
}
