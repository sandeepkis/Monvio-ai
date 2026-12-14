import { MigrationInterface, QueryRunner } from 'typeorm';

export class BillingInvoices1700000000016 implements MigrationInterface {
  name = 'BillingInvoices1700000000016';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "billing_invoices" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "invoice_number" varchar(40) NOT NULL UNIQUE,
      "access_token" varchar(64) NOT NULL UNIQUE,
      "external_invoice_id" varchar(255) NOT NULL UNIQUE,
      "user_id" uuid,
      "team_id" uuid,
      "customer_name" varchar(255) NOT NULL,
      "customer_email" varchar(255) NOT NULL,
      "company_name" varchar(160),
      "plan" varchar(20) NOT NULL,
      "billing" varchar(20) NOT NULL,
      "provider" varchar(20) NOT NULL,
      "status" varchar(20) NOT NULL DEFAULT 'paid',
      "description" varchar(500) NOT NULL,
      "quantity" integer NOT NULL DEFAULT 1,
      "subtotal_cents" integer NOT NULL,
      "tax_cents" integer NOT NULL DEFAULT 0,
      "discount_cents" integer NOT NULL DEFAULT 0,
      "total_cents" integer NOT NULL,
      "currency" varchar(3) NOT NULL DEFAULT 'USD',
      "payment_reference" varchar(255),
      "paid_at" timestamptz,
      "created_at" timestamptz NOT NULL DEFAULT now()
    )`);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS "idx_billing_invoices_team_id" ON "billing_invoices" ("team_id")');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS "idx_billing_invoices_user_date" ON "billing_invoices" ("user_id", "paid_at" DESC)');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "billing_invoices"');
  }
}
