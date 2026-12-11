import { MigrationInterface, QueryRunner } from 'typeorm';

export class TeamAccounts1700000000008 implements MigrationInterface {
  name = 'TeamAccounts1700000000008';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "team_accounts" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "company_name" varchar(160) NOT NULL,
        "admin_name" varchar(160) NOT NULL,
        "admin_email" varchar(255) NOT NULL,
        "plan" varchar(20) NOT NULL DEFAULT 'starter',
        "billing" varchar(20) NOT NULL DEFAULT 'monthly',
        "status" varchar(20) NOT NULL DEFAULT 'lead',
        "seat_count" integer NOT NULL DEFAULT 5,
        "price_per_seat_cents" integer NOT NULL DEFAULT 1200,
        "sender_name" varchar(160),
        "notes" text,
        "current_period_end" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "team_members" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "team_id" uuid NOT NULL,
        "email" varchar(255) NOT NULL,
        "name" varchar(160),
        "status" varchar(20) NOT NULL DEFAULT 'pending',
        "streak_days" integer NOT NULL DEFAULT 0,
        "joined_at" timestamptz,
        "invited_at" timestamptz,
        "invite_expires_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "fk_team_members_team" FOREIGN KEY ("team_id") REFERENCES "team_accounts" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "idx_team_members_team_email" ON "team_members" ("team_id", "email")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_team_members_team_email"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "team_members"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "team_accounts"`);
  }
}
