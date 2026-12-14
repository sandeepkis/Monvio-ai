import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import type { Queue } from 'bull';
import { ConfigService } from '@nestjs/config';
import * as AWS from 'aws-sdk';
import * as nodemailer from 'nodemailer';

export type EmailJob =
  | { type: 'welcome';        to: string; fname: string }
  | { type: 'email-verification'; to: string; fname: string; code: string; expiresInMinutes: number }
  | { type: 'weekly-report';  to: string; fname: string; summary: WeeklySummaryData }
  | { type: 'streak-alert';   to: string; fname: string; streakDays: number }
  | { type: 'over-budget';    to: string; fname: string; category: string; amount: number }
  | { type: 'password-reset'; to: string; fname: string; resetUrl: string }
  | { type: 'team-invite'; to: string; fname: string; companyName: string; inviterName: string; inviteUrl: string; expiresAt: string }
  | { type: 'team-member-joined'; to: string; adminName: string; employeeName: string; employeeEmail: string; companyName: string }
  | { type: 'newsletter-campaign'; to: string; subject: string; body: string; unsubscribeToken: string }
  | { type: 'custom-invoice'; to: string; fname: string; invoice: InvoiceEmailData; invoiceUrl: string }
  | { type: 'admin-custom-invoice'; to: string; invoice: InvoiceEmailData; invoiceUrl: string };

export interface InvoiceEmailData {
  invoiceNumber: string; status: string; issuedAt: Date | string; customerName: string; customerEmail: string;
  companyName?: string | null; description: string; plan: string; billing: string; provider: string;
  quantity: number; subtotalCents: number; taxCents: number; discountCents: number; totalCents: number; currency: string;
  paymentReference?: string | null;
}

export interface WeeklySummaryData {
  weekStart: string; weekEnd: string;
  totalSpent: number; weekBudget: number; difference: number;
  topCategories: Array<{ category: string; total: number }>;
  savingsOpportunity: number;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly ses: AWS.SES | null;
  private readonly from: string;
  private readonly smtp: nodemailer.Transporter | null;
  private readonly smtpFrom: string;
  private readonly sendgridApiKey: string;
  private readonly sendgridFrom: string;
  private readonly fromName: string;
  private readonly adminEmail: string;
  private readonly provider: string;

  constructor(
    @InjectQueue('notifications') private queue: Queue<EmailJob>,
    private configService: ConfigService,
  ) {
    this.from = configService.get<string>('notifications.fromEmail') ?? 'noreply@monivo.ai';
    this.provider = configService.get<string>('notifications.provider') || (configService.get<string>('app.nodeEnv') === 'development' ? 'smtp' : configService.get<string>('app.nodeEnv') === 'production' ? 'sendgrid' : 'ses');
    this.sendgridApiKey = configService.get<string>('notifications.sendgridApiKey') ?? '';
    this.sendgridFrom = configService.get<string>('notifications.sendgridFromEmail') ?? this.from;
    this.fromName = configService.get<string>('notifications.fromName') ?? 'MONIVO';
    this.adminEmail = configService.get<string>('notifications.adminEmail') ?? '';
    const smtpHost = configService.get<string>('notifications.smtpHost') ?? '';
    const smtpUser = configService.get<string>('notifications.smtpUser') ?? '';
    const smtpPassword = configService.get<string>('notifications.smtpPassword') ?? '';
    const smtpPort = configService.get<number>('notifications.smtpPort') ?? 587;
    const smtpSecure = configService.get<boolean>('notifications.smtpSecure') ?? false;
    this.smtpFrom = configService.get<string>('notifications.smtpFromEmail') ?? this.from;
    this.smtp = smtpHost
      ? nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpSecure,
        ...(smtpUser ? { auth: { user: smtpUser, pass: smtpPassword } } : {}),
      })
      : null;
    const region = configService.get<string>('notifications.sesRegion') ?? 'us-east-1';
    const hasAwsCreds =
      !!configService.get<string>('aws.accessKeyId') ||
      !!process.env.AWS_EXECUTION_ENV ||
      !!process.env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI ||
      !!process.env.AWS_CONTAINER_CREDENTIALS_FULL_URI;

    if (hasAwsCreds) {
      this.ses = new AWS.SES({ region });
    } else {
      this.ses = null;
      if (!this.smtp) {
        this.logger.warn('SMTP and AWS SES are not configured — email delivery is disabled.');
      }
    }
  }

  async queueEmailVerification(
    to: string,
    fname: string,
    code: string,
    expiresInMinutes: number,
  ): Promise<void> {
    await this.queue.add(
      { type: 'email-verification', to, fname, code, expiresInMinutes },
      { attempts: 3, backoff: 5000 },
    );
  }

  async queueWeeklyReport(to: string, fname: string, summary: WeeklySummaryData): Promise<void> {
    await this.queue.add({ type: 'weekly-report', to, fname, summary }, { attempts: 3, backoff: 10000 });
  }

  async queueStreakAlert(to: string, fname: string, streakDays: number): Promise<void> {
    await this.queue.add({ type: 'streak-alert', to, fname, streakDays }, { attempts: 3, backoff: 5000 });
  }

  async queuePasswordReset(to: string, fname: string, resetUrl: string): Promise<void> {
    await this.queue.add({ type: 'password-reset', to, fname, resetUrl }, { attempts: 3, backoff: 5000 });
  }

  isEmailDeliveryConfigured(): boolean {
    return this.provider === 'smtp' ? Boolean(this.smtp) : this.provider === 'sendgrid' ? Boolean(this.sendgridApiKey) : Boolean(this.ses);
  }

  async queueCustomInvoice(to: string, fname: string, invoice: InvoiceEmailData, invoiceUrl: string, eventId: string): Promise<void> {
    const eventKey = `${eventId}-${invoice.status}`;
    await this.queue.add({ type: 'custom-invoice', to, fname, invoice, invoiceUrl }, { attempts: 5, backoff: { type: 'exponential', delay: 5000 }, jobId: `custom-invoice-user-${eventKey}` });
    if (this.adminEmail) await this.queue.add({ type: 'admin-custom-invoice', to: this.adminEmail, invoice, invoiceUrl }, { attempts: 5, backoff: { type: 'exponential', delay: 5000 }, jobId: `custom-invoice-admin-${eventKey}` });
  }

  async queueWelcome(to: string, fname: string): Promise<void> {
    await this.queue.add({ type: 'welcome', to, fname }, { attempts: 3, backoff: 5000 });
  }

  async queueTeamInvite(to: string, fname: string, companyName: string, inviterName: string, inviteUrl: string, expiresAt: Date): Promise<void> {
    await this.queue.add({
      type: 'team-invite', to, fname, companyName, inviterName, inviteUrl, expiresAt: expiresAt.toISOString(),
    }, { attempts: 3, backoff: 5000 });
  }

  async queueTeamMemberJoined(to: string, adminName: string, employeeName: string, employeeEmail: string, companyName: string, eventId: string): Promise<void> {
    await this.queue.add({
      type: 'team-member-joined', to, adminName, employeeName, employeeEmail, companyName,
    }, { attempts: 3, backoff: 5000, jobId: `team-member-joined-${eventId}` });
  }

  async queueOverBudget(to: string, fname: string, category: string, amount: number): Promise<void> {
    await this.queue.add(
      { type: 'over-budget', to, fname, category, amount },
      { attempts: 3, backoff: 5000 },
    );
  }

  async queueNewsletterCampaign(to: string, subject: string, body: string, unsubscribeToken: string): Promise<void> {
    await this.queue.add({ type: 'newsletter-campaign', to, subject, body, unsubscribeToken }, { attempts: 3, backoff: 5000 });
  }


  async send(job: EmailJob): Promise<void> {
    if (!this.isEmailDeliveryConfigured()) {
      this.logger.warn(`Email delivery provider "${this.provider}" is not configured; suppressed ${job.type} → ${job.to}`);
      throw new Error(`Email delivery provider "${this.provider}" is not configured.`);
    }
    const { subject, html } = this.buildEmail(job);
    try {
      if (this.provider === 'smtp' && this.smtp) {
        await this.smtp.sendMail({
          from: `${this.fromName} <${this.smtpFrom}>`,
          to: job.to,
          subject,
          html,
        });
        this.logger.log(`Sent ${job.type} via SMTP → ${job.to}`);
        return;
      }
      if (this.provider === 'sendgrid' && this.sendgridApiKey) {
        const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
          method: 'POST',
          headers: { Authorization: `Bearer ${this.sendgridApiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ personalizations: [{ to: [{ email: job.to }] }], from: { email: this.sendgridFrom, name: this.fromName }, subject, content: [{ type: 'text/html', value: html }] }),
        });
        if (!response.ok) throw new Error(`SendGrid returned HTTP ${response.status}: ${(await response.text()).slice(0, 400)}`);
        this.logger.log(`Sent ${job.type} via SendGrid → ${job.to}`);
        return;
      }
      if (this.provider !== 'ses' || !this.ses) throw new Error(`Configured email provider "${this.provider}" is unavailable.`);
      await this.ses.sendEmail({
        Source: `MONIVO <${this.from}>`,
        Destination: { ToAddresses: [job.to] },
        Message: {
          Subject: { Data: subject, Charset: 'UTF-8' },
          Body: { Html: { Data: html, Charset: 'UTF-8' } },
        },
      }).promise();
      this.logger.log(`Sent ${job.type} → ${job.to}`);
    } catch (e) {
      this.logger.error(`Failed ${job.type} → ${job.to}`, e);
      throw e;
    }
  }

  private buildEmail(job: EmailJob): { subject: string; html: string } {
    switch (job.type) {
      case 'welcome':
        return { subject: 'Welcome to MONIVO', html: this.welcomeTemplate(job.fname) };
      case 'email-verification':
        return {
          subject: 'Verify your MONIVO email',
          html: this.emailVerificationTemplate(job.fname, job.code, job.expiresInMinutes),
        };
      case 'weekly-report':
        return { subject: `Your week with money - ${job.summary.weekStart}`, html: this.weeklyTemplate(job.fname, job.summary) };
      case 'streak-alert':
        return { subject: `${job.streakDays}-day streak - keep it going`, html: this.streakTemplate(job.fname, job.streakDays) };
      case 'over-budget':
        return { subject: `Heads up: ${job.category} is over budget`, html: this.overBudgetTemplate(job.fname, job.category, job.amount) };
      case 'password-reset':
        return { subject: 'Reset your MONIVO password', html: this.passwordResetTemplate(job.fname, job.resetUrl) };
      case 'team-invite':
        return {
          subject: `You're invited to ${job.companyName} on MONIVO`,
          html: this.teamInviteTemplate(job),
        };
      case 'team-member-joined':
        return {
          subject: `${job.employeeName} joined ${job.companyName}`,
          html: this.teamMemberJoinedTemplate(job),
        };
      case 'newsletter-campaign':
        return {
          subject: job.subject.replace(/[\r\n]+/g, ' ').trim().slice(0, 180),
          html: this.newsletterTemplate(job.body, job.unsubscribeToken),
        };
      case 'custom-invoice':
        return { subject: job.invoice.status === 'paid' ? `MONIVO invoice ${job.invoice.invoiceNumber}` : `MONIVO invoice ${job.invoice.invoiceNumber} needs payment`, html: this.customInvoiceEmail(job.fname, job.invoice, job.invoiceUrl) };
      case 'admin-custom-invoice':
        return { subject: `MONIVO invoice ${job.invoice.status}: ${job.invoice.invoiceNumber}`, html: this.customInvoiceEmail(job.invoice.customerName, job.invoice, job.invoiceUrl) };
    }
  }

  private base(content: string): string {
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<style>
  body{font-family:Arial,Helvetica,sans-serif;background:#f2efe8;color:#24231f;margin:0;padding:0;-webkit-text-size-adjust:100%}
  table{border-collapse:collapse}
  .email-card{width:100%;max-width:600px;background:#fffefa;border:1px solid #e5e0d3;border-radius:18px;overflow:hidden}
  .email-inner{padding:36px 40px}
  .logo{color:#201f1b;font-size:22px;font-weight:700;letter-spacing:.04em;margin-bottom:28px}
  h2{color:#201f1b;font-size:25px;line-height:1.25;font-weight:600;margin:0 0 12px}
  p{color:#55534c;font-size:15px;line-height:1.65;margin:0 0 16px}
  .card{background:#f7f4ec;border:1px solid #e9e4d8;border-radius:12px;padding:18px 20px;margin:18px 0}
  .teal{color:#117c59}.gray{color:#77736a;font-size:13px}
  .btn{display:inline-block;background:#c9a84c;color:#17150e!important;padding:13px 22px;border-radius:999px;text-decoration:none;font-weight:700;margin-top:8px}
  .row{display:table;width:100%;padding:9px 0;border-bottom:1px solid #e5e0d3;font-size:14px;color:#34322c}
  .row span,.row strong{display:table-cell;vertical-align:top}
  .row span:last-child,.row strong:last-child{text-align:right;padding-left:12px}
  @media only screen and (max-width:600px){.email-inner{padding:28px 22px}.logo{margin-bottom:22px}h2{font-size:22px}}
</style></head>
<body style="margin:0;padding:0;background:#f2efe8;color:#24231f;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f2efe8" style="width:100%;background:#f2efe8">
    <tr><td align="center" style="padding:28px 14px">
      <table role="presentation" class="email-card" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#fffefa" style="width:100%;max-width:600px;background:#fffefa;border:1px solid #e5e0d3;border-radius:18px">
        <tr><td class="email-inner" style="padding:36px 40px;font-family:Arial,Helvetica,sans-serif;color:#24231f;line-height:1.65">
          <div class="logo" style="color:#201f1b;font-size:22px;font-weight:700;letter-spacing:.04em;margin:0 0 28px">MONIVO <span style="color:#c9a84c">+</span></div>
          ${content}
          <p class="gray" style="border-top:1px solid #e5e0d3;padding-top:18px;margin:28px 0 0;color:#77736a;font-size:13px">Thoughtful money habits, made daily.<br><a href="https://monivo.ai" style="color:#8c722e;text-decoration:none">monivo.ai</a></p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
  }

  private welcomeTemplate(fname: string): string {
    const url = this.configService.get<string>('app.frontendUrl') ?? 'https://monivo.ai';
    return this.base(`
      <h2>Welcome, ${this.escapeHtml(fname)}</h2>
      <p>Your daily spending intelligence is ready. Every day, MONIVO tells you one number: how much you can safely spend today.</p>
      <a href="${this.escapeHtml(url)}" class="btn">Open MONIVO</a>`);
  }

  private emailVerificationTemplate(fname: string, code: string, expiresInMinutes: number): string {
    return this.base(`
      <h2>Verify your email</h2>
      <p>Hi ${this.escapeHtml(fname)}, enter this code in MONIVO to finish setting up your account.</p>
      <div class="card" style="text-align:center">
        <div style="font-size:32px;letter-spacing:.22em;font-weight:700;color:#C9A84C">${this.escapeHtml(code)}</div>
      </div>
      <p>This code expires in ${expiresInMinutes} minutes.</p>
      <p class="gray" style="margin-top:24px;">If you did not create a MONIVO account, you can safely ignore this email.</p>`);
  }

  private weeklyTemplate(fname: string, s: WeeklySummaryData): string {
    const url = this.configService.get<string>('app.frontendUrl') ?? 'https://monivo.ai';
    const color = s.difference > 0 ? '#E05252' : '#2DC98A';
    const sign  = s.difference > 0 ? '+' : '';
    const rows  = s.topCategories.map(c =>
      `<div class="row"><span style="text-transform:capitalize">${this.escapeHtml(c.category)}</span><span>$${c.total.toFixed(0)}</span></div>`
    ).join('');
    return this.base(`
      <h2>Your week with money</h2>
      <p class="gray">${s.weekStart} to ${s.weekEnd}</p>
      <div class="card">
        <div class="row"><span>Spent</span><span>$${s.totalSpent.toFixed(0)}</span></div>
        <div class="row"><span>Budget</span><span>$${s.weekBudget.toFixed(0)}</span></div>
        <div class="row"><span>Difference</span><span style="color:${color}">${sign}$${Math.abs(s.difference).toFixed(0)}</span></div>
      </div>
      ${rows ? `<div class="card">${rows}</div>` : ''}
      <a href="${this.escapeHtml(url)}" class="btn">View full report</a>`);
  }

  private streakTemplate(fname: string, days: number): string {
    const url = this.configService.get<string>('app.frontendUrl') ?? 'https://monivo.ai';
    return this.base(`
      <h2>${days}-day streak</h2>
      <p>Logging every day is the single most powerful financial habit. You are still here.</p>
      <a href="${this.escapeHtml(url)}" class="btn">Log today</a>`);
  }

  private overBudgetTemplate(fname: string, category: string, amount: number): string {
    const url = this.configService.get<string>('app.frontendUrl') ?? 'https://monivo.ai';
    return this.base(`
      <h2>Heads up, ${this.escapeHtml(fname)}</h2>
      <p>Your <strong>${this.escapeHtml(category)}</strong> spending is $${amount.toFixed(0)} over budget this month.</p>
      <a href="${this.escapeHtml(url)}" class="btn">Review budget</a>`);
  }

  private passwordResetTemplate(fname: string, resetUrl: string): string {
    return this.base(`
      <h2>Reset your password</h2>
      <p>Hi ${this.escapeHtml(fname)}, we received a request to reset your MONIVO password.</p>
      <p>Click the button below. This link expires in 30 minutes.</p>
      <a href="${this.escapeHtml(resetUrl)}" class="btn">Reset password</a>
      <p class="gray" style="margin-top:24px;">If you did not request this, you can safely ignore this email. Your password has not changed.</p>`);
  }

  private teamInviteTemplate(job: Extract<EmailJob, { type: 'team-invite' }>): string {
    return this.base(`<h2>You're invited, ${this.escapeHtml(job.fname || 'there')}</h2>
      <p>${this.escapeHtml(job.inviterName)} invited you to join <strong>${this.escapeHtml(job.companyName)}</strong> on MONIVO.</p>
      <p>Create or sign in to your MONIVO account using <strong>${this.escapeHtml(job.to)}</strong>, the email address this invitation was sent to. Verify that email to activate your team seat.</p>
      <a href="${this.escapeHtml(job.inviteUrl)}" class="btn">Accept team invitation</a>
      <p class="gray">This invitation expires ${this.escapeHtml(new Date(job.expiresAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }))} UTC.</p>`);
  }

  private teamMemberJoinedTemplate(job: Extract<EmailJob, { type: 'team-member-joined' }>): string {
    return this.base(`<h2>Team member joined</h2>
      <p>Hello ${this.escapeHtml(job.adminName || 'team admin')}, <strong>${this.escapeHtml(job.employeeName)}</strong> (${this.escapeHtml(job.employeeEmail)}) accepted the invitation and activated a seat in <strong>${this.escapeHtml(job.companyName)}</strong>.</p>`);
  }

  private newsletterTemplate(body: string, unsubscribeToken: string): string {
    const frontendUrl = (this.configService.get<string>('app.frontendUrl') ?? 'https://monivo.ai').replace(/\/$/, '');
    const unsubscribeUrl = `${frontendUrl}/newsletter.html?unsubscribe=${encodeURIComponent(unsubscribeToken)}`;
    const safeBody = this.escapeHtml(body).replace(/\r?\n/g, '<br>');
    return this.base(`<div style="line-height:1.7">${safeBody}</div>
      <p class="gray" style="margin-top:28px">You receive this because you opted in to MONIVO updates. <a href="${this.escapeHtml(unsubscribeUrl)}">Unsubscribe</a>.</p>`);
  }

  private customInvoiceEmail(name: string, invoice: InvoiceEmailData, invoiceUrl: string): string {
    const money = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: invoice.currency }).format(cents / 100);
    const isPaid = invoice.status === 'paid';
    return this.base(`<h2>MONIVO invoice</h2><p>Hello ${this.escapeHtml(name || 'there')}, your custom MONIVO invoice is ${isPaid ? 'ready' : 'available'}.</p>
      <div class="card"><div class="row"><span>Invoice</span><span>${this.escapeHtml(invoice.invoiceNumber)}</span></div>
      <div class="row"><span>Issued</span><span>${this.escapeHtml(new Date(invoice.issuedAt).toLocaleDateString('en-US'))}</span></div>
      <div class="row"><span>Bill to</span><span>${this.escapeHtml(invoice.customerName)} · ${this.escapeHtml(invoice.customerEmail)}</span></div>
      ${invoice.companyName ? `<div class="row"><span>Company</span><span>${this.escapeHtml(invoice.companyName)}</span></div>` : ''}
      <div class="row"><span>${this.escapeHtml(invoice.description)} × ${invoice.quantity}</span><span>${money(invoice.subtotalCents)}</span></div>
      ${invoice.discountCents ? `<div class="row"><span>Discount</span><span>−${money(invoice.discountCents)}</span></div>` : ''}
      <div class="row"><span>Tax</span><span>${money(invoice.taxCents)}</span></div>
      <div class="row"><strong>${isPaid ? 'Total paid' : 'Amount due'}</strong><strong>${money(invoice.totalCents)}</strong></div>
      <div class="row"><span>Payment method</span><span>${this.escapeHtml(invoice.provider)}</span></div></div>
      <a href="${this.escapeHtml(invoiceUrl)}" class="btn">View printable MONIVO invoice</a>
      <p class="gray">This invoice was issued by MONIVO. ${isPaid ? `Payment was processed by ${this.escapeHtml(invoice.provider)}.` : 'Please update your payment method in MONIVO to settle the invoice.'}</p>`);
  }

  private escapeHtml(value: string): string {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char] ?? char);
  }
}
