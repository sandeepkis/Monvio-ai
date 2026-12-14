import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { parse } from 'dotenv';
import type { SubscriptionBilling, SubscriptionPlan } from './subscription.entity';

export type PaymentEnvironmentMode = 'test' | 'live';

@Injectable()
export class PaymentEnvironmentService {
  private activeMode: PaymentEnvironmentMode;

  constructor(private readonly config: ConfigService) {
    this.activeMode = this.defaultMode();
  }

  getActiveEnvironment() {
    return this.environmentSummary(this.activeMode);
  }

  setActiveEnvironment(mode: PaymentEnvironmentMode) {
    const summary = this.environmentSummary(mode);
    if (!summary.stripe.configured && !summary.paypal.configured) {
      throw new BadRequestException(`No ${mode} payment credentials are configured.`);
    }
    this.activeMode = mode;
    return this.getActiveEnvironment();
  }

  publishableKey() {
    return this.modeValue('STRIPE_PUBLISHABLE_KEY', 'stripe.publishableKey');
  }

  secretKey() {
    return this.modeValue('STRIPE_SECRET_KEY', 'stripe.secretKey');
  }

  webhookSecret() {
    return this.modeValue('STRIPE_WEBHOOK_SECRET', 'stripe.webhookSecret');
  }

  stripePriceId(plan: SubscriptionPlan, billing: SubscriptionBilling) {
    return this.modeValue(
      `STRIPE_PRICE_${plan.toUpperCase()}_${billing.toUpperCase()}`,
      `stripe.prices.${plan}.${billing}`,
    );
  }

  teamStripePriceId(plan: 'starter' | 'growth' | 'enterprise', billing: SubscriptionBilling) {
    return this.modeValue(
      `STRIPE_PRICE_TEAM_${plan.toUpperCase()}_${billing.toUpperCase()}`,
      `stripe.prices.team.${plan}.${billing}`,
    );
  }

  teamPriceCents(plan: 'starter' | 'growth' | 'enterprise', billing: SubscriptionBilling) {
    return this.config.get<number>(`stripe.amounts.team.${plan}.${billing}`) ?? 0;
  }

  paypalClientId() {
    return this.modeValue('PAYPAL_CLIENT_ID', 'paypal.clientId');
  }

  paypalClientSecret() {
    return this.modeValue('PAYPAL_CLIENT_SECRET', 'paypal.clientSecret');
  }

  paypalWebhookId() {
    return this.modeValue('PAYPAL_WEBHOOK_ID', 'paypal.webhookId');
  }

  paypalPlanId(plan: SubscriptionPlan, billing: SubscriptionBilling) {
    return this.modeValue(
      `PAYPAL_PLAN_${plan.toUpperCase()}_${billing.toUpperCase()}`,
      `paypal.plans.${plan}.${billing}`,
    );
  }

  paypalEnv() {
    return this.activeMode === 'live' ? 'live' : 'sandbox';
  }

  paypalPlans() {
    return {
      pro: {
        monthly: this.paypalPlanId('pro', 'monthly'),
        annual: this.paypalPlanId('pro', 'annual'),
      },
      premium: {
        monthly: this.paypalPlanId('premium', 'monthly'),
        annual: this.paypalPlanId('premium', 'annual'),
      },
    };
  }

  environmentSummary(mode: PaymentEnvironmentMode = this.activeMode) {
    const stripePublishableKey = this.modeValueFor(mode, 'STRIPE_PUBLISHABLE_KEY', 'stripe.publishableKey');
    const stripeSecretKey = this.modeValueFor(mode, 'STRIPE_SECRET_KEY', 'stripe.secretKey');
    const paypalClientId = this.modeValueFor(mode, 'PAYPAL_CLIENT_ID', 'paypal.clientId');
    const paypalClientSecret = this.modeValueFor(mode, 'PAYPAL_CLIENT_SECRET', 'paypal.clientSecret');
    return {
      active: mode,
      stripe: {
        configured: Boolean(stripePublishableKey && stripeSecretKey),
        credentialMode: this.stripeCredentialMode(stripePublishableKey, stripeSecretKey),
      },
      paypal: {
        configured: Boolean(paypalClientId && paypalClientSecret),
        credentialMode: mode,
        env: mode === 'live' ? 'live' : 'sandbox',
      },
    };
  }

  private defaultMode(): PaymentEnvironmentMode {
    const configured = (this.config.get<string>('PAYMENT_ENVIRONMENT') ?? '').trim().toLowerCase();
    if (configured === 'live' || configured === 'test') return configured;
    const publishableKey = this.config.get<string>('stripe.publishableKey') ?? '';
    const secretKey = this.config.get<string>('stripe.secretKey') ?? '';
    const paypalEnv = (this.config.get<string>('paypal.env') ?? '').trim().toLowerCase();
    return publishableKey.startsWith('pk_live_') || secretKey.startsWith('sk_live_') || paypalEnv === 'live'
      ? 'live'
      : 'test';
  }

  private modeValue(name: string, fallbackPath: string) {
    return this.modeValueFor(this.activeMode, name, fallbackPath);
  }

  private modeValueFor(mode: PaymentEnvironmentMode, name: string, fallbackPath: string) {
    const scoped = this.config.get<string>(`${this.envPrefix(mode)}_${name}`) ?? '';
    if (scoped) return scoped;
    const fileValue = this.modeFileValue(mode, name);
    if (fileValue && this.valueMatchesMode(fileValue, mode)) return fileValue;
    const fallback = this.config.get<string>(fallbackPath) ?? '';
    if (this.valueMatchesMode(fallback, mode)) return fallback;
    return '';
  }

  private modeFileValue(mode: PaymentEnvironmentMode, name: string) {
    const nodeEnv = process.env.NODE_ENV ?? this.config.get<string>('app.nodeEnv');
    if (nodeEnv !== 'development') return '';
    const file = resolve(process.cwd(), mode === 'live' ? '.env' : '.env.dev');
    try {
      if (!existsSync(file)) return '';
      const value = parse(readFileSync(file))[name] ?? '';
      return value.trim();
    } catch {
      return '';
    }
  }

  private envPrefix(mode: PaymentEnvironmentMode) {
    return mode === 'live' ? 'LIVE' : 'TEST';
  }

  private valueMatchesMode(value: string, mode: PaymentEnvironmentMode) {
    if (!value) return false;
    if (value.startsWith('pk_live_') || value.startsWith('sk_live_')) return mode === 'live';
    if (value.startsWith('pk_test_') || value.startsWith('sk_test_')) return mode === 'test';
    return true;
  }

  private stripeCredentialMode(publishableKey: string, secretKey: string) {
    if (publishableKey.startsWith('pk_live_') || secretKey.startsWith('sk_live_')) return 'live';
    if (publishableKey.startsWith('pk_test_') || secretKey.startsWith('sk_test_')) return 'test';
    return publishableKey || secretKey ? 'unknown' : 'missing';
  }
}
