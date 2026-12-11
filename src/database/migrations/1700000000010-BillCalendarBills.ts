import { MigrationInterface, QueryRunner } from 'typeorm';

export class BillCalendarBills1700000000010 implements MigrationInterface {
  name = 'BillCalendarBills1700000000010';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "bill_calendar_bills" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "name" varchar(80) NOT NULL,
        "amount" numeric(10,2) NOT NULL,
        "day" integer NOT NULL,
        "cat" varchar(40) NOT NULL DEFAULT 'other',
        "icon" varchar(12) NOT NULL DEFAULT '📦',
        "recur" varchar(30) NOT NULL DEFAULT 'monthly',
        "paid" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS "idx_bill_calendar_bills_user_day" ON "bill_calendar_bills" ("user_id", "day")');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS "idx_bill_calendar_bills_user_day"');
    await queryRunner.query('DROP TABLE IF EXISTS "bill_calendar_bills"');
  }
}
