import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('billing_invoices')
export class BillingInvoice {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'invoice_number', type: 'varchar', length: 40, unique: true }) invoiceNumber: string;
  @Column({ name: 'access_token', type: 'varchar', length: 64, unique: true }) accessToken: string;
  @Column({ name: 'external_invoice_id', type: 'varchar', length: 255, unique: true }) externalInvoiceId: string;
  @Column({ name: 'user_id', type: 'uuid', nullable: true }) userId: string | null;
  @Index() @Column({ name: 'team_id', type: 'uuid', nullable: true }) teamId: string | null;
  @Column({ name: 'customer_name', type: 'varchar', length: 255 }) customerName: string;
  @Column({ name: 'customer_email', type: 'varchar', length: 255 }) customerEmail: string;
  @Column({ name: 'company_name', type: 'varchar', length: 160, nullable: true }) companyName: string | null;
  @Column({ type: 'varchar', length: 20 }) plan: string;
  @Column({ type: 'varchar', length: 20 }) billing: string;
  @Column({ type: 'varchar', length: 20 }) provider: 'stripe' | 'paypal';
  @Column({ type: 'varchar', length: 20, default: 'paid' }) status: string;
  @Column({ type: 'varchar', length: 500 }) description: string;
  @Column({ type: 'int', default: 1 }) quantity: number;
  @Column({ name: 'subtotal_cents', type: 'int' }) subtotalCents: number;
  @Column({ name: 'tax_cents', type: 'int', default: 0 }) taxCents: number;
  @Column({ name: 'discount_cents', type: 'int', default: 0 }) discountCents: number;
  @Column({ name: 'total_cents', type: 'int' }) totalCents: number;
  @Column({ type: 'varchar', length: 3, default: 'USD' }) currency: string;
  @Column({ name: 'payment_reference', type: 'varchar', length: 255, nullable: true }) paymentReference: string | null;
  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true }) paidAt: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}
