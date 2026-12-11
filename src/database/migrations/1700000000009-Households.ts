import { MigrationInterface, QueryRunner } from 'typeorm';

export class Households1700000000009 implements MigrationInterface {
  name = 'Households1700000000009';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "households" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "name" varchar(160) NOT NULL,
        "owner_user_id" uuid NOT NULL,
        "daily_budget" numeric(10,2) NOT NULL DEFAULT 230,
        "merge_strategy" varchar(20) NOT NULL DEFAULT 'combined',
        "status" varchar(20) NOT NULL DEFAULT 'active',
        "settings" jsonb,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "fk_households_owner" FOREIGN KEY ("owner_user_id") REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "household_members" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "household_id" uuid NOT NULL,
        "user_id" uuid,
        "email" varchar(255) NOT NULL,
        "name" varchar(160) NOT NULL,
        "initials" varchar(10) NOT NULL,
        "role" varchar(20) NOT NULL DEFAULT 'partner',
        "status" varchar(20) NOT NULL DEFAULT 'invited',
        "spent_today" numeric(10,2) NOT NULL DEFAULT 0,
        "joined_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "fk_household_members_household" FOREIGN KEY ("household_id") REFERENCES "households" ("id") ON DELETE CASCADE,
        CONSTRAINT "fk_household_members_user" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "household_invites" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "household_id" uuid NOT NULL,
        "email" varchar(255) NOT NULL,
        "name" varchar(160),
        "token" varchar(80) NOT NULL UNIQUE,
        "status" varchar(20) NOT NULL DEFAULT 'pending',
        "expires_at" timestamptz NOT NULL,
        "accepted_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "fk_household_invites_household" FOREIGN KEY ("household_id") REFERENCES "households" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "household_entries" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "household_id" uuid NOT NULL,
        "member_id" uuid NOT NULL,
        "user_id" uuid,
        "amount" numeric(10,2) NOT NULL,
        "category" varchar(100) NOT NULL,
        "note" varchar(500) NOT NULL DEFAULT '',
        "entry_date" date NOT NULL,
        "entry_ts" bigint NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "fk_household_entries_household" FOREIGN KEY ("household_id") REFERENCES "households" ("id") ON DELETE CASCADE,
        CONSTRAINT "fk_household_entries_member" FOREIGN KEY ("member_id") REFERENCES "household_members" ("id") ON DELETE CASCADE,
        CONSTRAINT "fk_household_entries_user" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_household_members_household_user" ON "household_members" ("household_id", "user_id")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_household_entries_household_date" ON "household_entries" ("household_id", "entry_date")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_household_entries_household_date"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_household_members_household_user"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "household_entries"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "household_invites"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "household_members"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "households"`);
  }
}
