import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { IsNull, Repository } from 'typeorm';
import { NotificationsService } from '../notifications/notifications.service';
import { BillingInvoice } from './billing-invoice.entity';

type InvoiceInput = {
  externalInvoiceId: string; userId?: string | null; teamId?: string | null;
  customerName: string; customerEmail: string; companyName?: string | null;
  plan: string; billing: string; provider: 'stripe' | 'paypal'; description: string;
  quantity?: number; subtotalCents: number; taxCents?: number; discountCents?: number; totalCents: number;
  currency?: string; paymentReference?: string | null; paidAt?: Date | null; status?: 'paid' | 'payment_failed';
};

@Injectable()
export class BillingInvoicesService {
  constructor(
    @InjectRepository(BillingInvoice) private readonly invoiceRepo: Repository<BillingInvoice>,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
  ) {}

  async issue(input: InvoiceInput): Promise<BillingInvoice> {
    let invoice = await this.invoiceRepo.findOne({ where: { externalInvoiceId: input.externalInvoiceId } });
    if (!invoice) {
      const now = new Date();
      const date = now.toISOString().slice(0, 7).replace('-', '');
      invoice = this.invoiceRepo.create({
        ...input,
        quantity: Math.max(1, Math.floor(input.quantity || 1)),
        taxCents: Math.max(0, Math.round(input.taxCents || 0)),
        discountCents: Math.max(0, Math.round(input.discountCents || 0)),
        subtotalCents: Math.max(0, Math.round(input.subtotalCents)),
        totalCents: Math.max(0, Math.round(input.totalCents)),
        currency: (input.currency || 'USD').toUpperCase().slice(0, 3),
        status: input.status || 'paid',
        invoiceNumber: `MON-${date}-${randomBytes(3).toString('hex').toUpperCase()}`,
        accessToken: randomBytes(32).toString('hex'),
        paidAt: input.status === 'payment_failed' ? null : input.paidAt ?? now,
      });
      invoice = await this.invoiceRepo.save(invoice);
    } else if (invoice.status !== (input.status || 'paid')) {
      Object.assign(invoice, input, {
        status: input.status || 'paid',
        subtotalCents: Math.max(0, Math.round(input.subtotalCents)),
        taxCents: Math.max(0, Math.round(input.taxCents || 0)),
        discountCents: Math.max(0, Math.round(input.discountCents || 0)),
        totalCents: Math.max(0, Math.round(input.totalCents)),
        paidAt: input.status === 'payment_failed' ? null : input.paidAt ?? new Date(),
      });
      invoice = await this.invoiceRepo.save(invoice);
    }

    await this.notifications.queueCustomInvoice(
      invoice.customerEmail,
      invoice.customerName,
      this.publicInvoice(invoice),
      this.invoiceUrl(invoice.accessToken),
      `${invoice.id}-${invoice.status}`,
    );
    return invoice;
  }

  async listForUser(userId: string, email: string) {
    const rows = await this.invoiceRepo.find({
      where: [{ userId }, { customerEmail: email.trim().toLowerCase(), userId: IsNull() }],
      order: { paidAt: 'DESC', createdAt: 'DESC' },
      take: 100,
    });
    return rows.map((row) => ({ ...this.publicInvoice(row), invoiceUrl: this.invoiceUrl(row.accessToken) }));
  }

  async getPublic(token: string) {
    const row = await this.invoiceRepo.findOne({ where: { accessToken: token } });
    if (!row) throw new NotFoundException('Invoice not found.');
    return this.publicInvoice(row);
  }

  async listForTeam(teamId: string) {
    const rows = await this.invoiceRepo.find({ where: { teamId }, order: { paidAt: 'DESC' }, take: 100 });
    return rows.map((row) => ({
      invoiceNumber: row.invoiceNumber,
      date: row.paidAt ?? row.createdAt,
      amt: new Intl.NumberFormat('en-US', { style: 'currency', currency: row.currency }).format(row.totalCents / 100),
      status: row.status,
      url: this.invoiceUrl(row.accessToken),
    }));
  }

  publicInvoice(invoice: BillingInvoice) {
    return {
      invoiceNumber: invoice.invoiceNumber,
      status: invoice.status,
      issuedAt: invoice.paidAt ?? invoice.createdAt,
      customerName: invoice.customerName,
      customerEmail: invoice.customerEmail,
      companyName: invoice.companyName,
      description: invoice.description,
      plan: invoice.plan,
      billing: invoice.billing,
      provider: invoice.provider,
      quantity: invoice.quantity,
      subtotalCents: invoice.subtotalCents,
      taxCents: invoice.taxCents,
      discountCents: invoice.discountCents,
      totalCents: invoice.totalCents,
      currency: invoice.currency,
    };
  }

  invoiceUrl(token: string) {
    const base = (this.config.get<string>('app.frontendUrl') || 'https://monivo.ai').replace(/\/$/, '');
    return `${base}/invoice.html?token=${encodeURIComponent(token)}`;
  }
}
