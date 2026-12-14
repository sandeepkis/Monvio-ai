import { MigrationInterface, QueryRunner } from 'typeorm';

export class AdminMarketing1700000000015 implements MigrationInterface {
  name = 'AdminMarketing1700000000015';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "newsletter_subscribers" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "email" varchar(255) NOT NULL UNIQUE,
      "status" varchar(20) NOT NULL DEFAULT 'active',
      "source" varchar(80) NOT NULL DEFAULT 'website',
      "unsubscribe_token" uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
      "created_at" timestamptz NOT NULL DEFAULT now(),
      "unsubscribed_at" timestamptz
    )`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_newsletter_subscribers_status" ON "newsletter_subscribers" ("status")`);
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "newsletter_campaigns" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "subject" varchar(180) NOT NULL,
      "body" text NOT NULL DEFAULT '',
      "status" varchar(20) NOT NULL DEFAULT 'draft',
      "recipient_count" integer NOT NULL DEFAULT 0,
      "sent_at" timestamptz,
      "created_at" timestamptz NOT NULL DEFAULT now(),
      "updated_at" timestamptz NOT NULL DEFAULT now()
    )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "newsletter_campaigns"');
    await queryRunner.query('DROP TABLE IF EXISTS "newsletter_subscribers"');
  }
}
