import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHmac, timingSafeEqual } from 'crypto';
import { In, Repository } from 'typeorm';
import { ConfirmPaypalSubscriptionDto, ConfirmStripeSubscriptionDto, CreateSubscriptionDto } from './payments.dto';
import { Subscription, SubscriptionBilling, SubscriptionPlan } from './subscription.entity';
import { User } from '../users/user.entity';
import {
  AccessPlan,
  ACCESS_PLANS,
  FEATURE_CATALOG,
  FEATURE_KEYS,
  FeatureKey,
  featureAllowedForPlan,
} from './feature-access';
import { PlanFeature } from './plan-feature.entity';
import { PaymentEnvironmentService } from './payment-environment.service';
import { TeamAccount } from '../teams/team-account.entity';
import { TeamMember } from '../teams/team-member.entity';
import { TeamPlanCatalog, TeamPlanKey } from './team-plan.entity';
import { BillingInvoicesService } from './billing-invoices.service';

type StripeObject = Record<string, any>;
type PaymentObject = Record<string, any>;

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(Subscription)
    private readonly subscriptionRepo: Repository<Subscription>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(PlanFeature)
    private readonly planFeatureRepo: Repository<PlanFeature>,
    @InjectRepository(TeamAccount)
    private readonly teamRepo: Repository<TeamAccount>,
    @InjectRepository(TeamMember)
    private readonly teamMemberRepo: Repository<TeamMember>,
    @InjectRepository(TeamPlanCatalog)
    private readonly teamPlanRepo: Repository<TeamPlanCatalog>,
    private readonly paymentEnv: PaymentEnvironmentService,
    private readonly billingInvoices: BillingInvoicesService,
  ) {}

  async getPublicConfig() {
    const publishableKey = this.paymentEnv.publishableKey();
    const paypalClientId = this.paymentEnv.paypalClientId();
    const paypalPlans = this.paymentEnv.paypalPlans();
    const stripeConfigured = Boolean(
      publishableKey &&
      this.paymentEnv.secretKey() &&
      this.paymentEnv.webhookSecret() &&
      this.priceIdFor('pro', 'monthly') &&
      this.priceIdFor('pro', 'annual') &&
      this.priceIdFor('premium', 'monthly') &&
      this.priceIdFor('premium', 'annual')
    );
    return {
      publishableKey,
      configured: stripeConfigured,
      environment: this.paymentEnv.getActiveEnvironment().active,
      paypal: {
        clientId: paypalClientId,
        env: this.paymentEnv.paypalEnv(),
        configured: Boolean(paypalClientId && this.paymentEnv.paypalClientSecret()),
        plans: paypalPlans,
      },
      plans: { ...this.publicPrices(), team: await this.publicTeamPrices() },
    };
  }

  async createSubscription(user: User, dto: CreateSubscriptionDto, idempotencyKey?: string) {
    const secretKey = this.requireSecretKey();
    const publishableKey = this.paymentEnv.publishableKey();
    if (!publishableKey) throw new ServiceUnavailableException('Stripe publishable key is not configured.');

    const priceId = this.priceIdFor(dto.plan, dto.billing);
    if (!priceId) {
      throw new ServiceUnavailableException(`Stripe price ID is not configured for ${dto.plan} ${dto.billing}.`);
    }

    const normalizedEmail = user.email.trim().toLowerCase();
    const name = this.displayNameFor(user, dto.name);
    const active = await this.subscriptionRepo.findOne({
      where: { userId: user.id, status: In(['active', 'trialing']) },
      order: { createdAt: 'DESC' },
    });
    if (active) {
      throw new ConflictException('This account already has an active subscription.');
    }

    const safeKey = this.normalizeIdempotencyKey(idempotencyKey);
    const customer = await this.stripePost('/v1/customers', secretKey, {
      email: normalizedEmail,
      name,
      'metadata[user_id]': user.id,
    }, safeKey ? `${safeKey}:customer` : undefined);

    const subscription = await this.stripePost('/v1/subscriptions', secretKey, {
      customer: customer.id,
      'items[0][price]': priceId,
      payment_behavior: 'default_incomplete',
      'payment_settings[save_default_payment_method]': 'on_subscription',
      'expand[0]': 'latest_invoice.confirmation_secret',
      'expand[1]': 'latest_invoice.payment_intent',
      'metadata[plan]': dto.plan,
      'metadata[billing]': dto.billing,
      'metadata[user_id]': user.id,
    }, safeKey ? `${safeKey}:subscription` : undefined);

    const clientSecret =
      subscription.latest_invoice?.confirmation_secret?.client_secret ??
      subscription.latest_invoice?.payment_intent?.client_secret;
    if (!clientSecret) {
      this.logger.error(`Stripe subscription ${subscription.id} did not return a payment intent client secret.`);
      throw new InternalServerErrorException('Stripe did not return a payment intent.');
    }

    const existing = await this.subscriptionRepo.findOne({
      where: { stripeSubscriptionId: subscription.id },
    });
    await this.subscriptionRepo.save(this.subscriptionRepo.create({
      id: existing?.id,
      userId: user.id,
      email: normalizedEmail,
      name,
      plan: dto.plan,
      billing: dto.billing,
      status: subscription.status ?? 'incomplete',
      paymentProvider: 'stripe',
      stripeCustomerId: customer.id,
      stripeSubscriptionId: subscription.id,
      stripePriceId: priceId,
      currentPeriodEnd: this.stripePeriodEnd(subscription),
    }));

    return {
      publishableKey,
      clientSecret,
      customerId: customer.id,
      subscriptionId: subscription.id,
    };
  }

  async confirmPaypalSubscription(user: User, dto: ConfirmPaypalSubscriptionDto) {
    const planId = this.paypalPlanIdFor(dto.plan, dto.billing);
    if (!planId) {
      throw new ServiceUnavailableException(`PayPal plan ID is not configured for ${dto.plan} ${dto.billing}.`);
    }

    const paypalSubscription = await this.paypalGet(`/v1/billing/subscriptions/${encodeURIComponent(dto.subscriptionId)}`);
    if (paypalSubscription.plan_id !== planId) {
      throw new BadRequestException('PayPal subscription plan does not match checkout selection.');
    }

    const status = String(paypalSubscription.status ?? 'unknown').toLowerCase();
    if (status !== 'active') {
      throw new BadRequestException(`PayPal subscription is ${paypalSubscription.status ?? 'not active'}. Please wait until it is active before continuing.`);
    }

    const currentPeriodEnd = this.paypalNextBillingDate(paypalSubscription);
    const normalizedEmail = user.email.trim().toLowerCase();
    const name = this.displayNameFor(user, dto.name);
    const existing = await this.subscriptionRepo.findOne({
      where: { paypalSubscriptionId: paypalSubscription.id },
    });
    await this.subscriptionRepo.save(this.subscriptionRepo.create({
      id: existing?.id,
      userId: user.id,
      email: normalizedEmail,
      name,
      plan: dto.plan,
      billing: dto.billing,
      status,
      paymentProvider: 'paypal',
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      stripePriceId: null,
      paypalSubscriptionId: paypalSubscription.id,
      paypalPlanId: planId,
      currentPeriodEnd,
    }));
    return {
      subscriptionId: paypalSubscription.id,
      status,
      planId,
    };
  }

  async confirmStripeSubscription(user: User, dto: ConfirmStripeSubscriptionDto) {
    const existing = await this.subscriptionRepo.findOne({
      where: { stripeSubscriptionId: dto.subscriptionId, userId: user.id },
    });
    if (!existing) throw new BadRequestException('Stripe subscription is not linked to this account.');

    const subscription = await this.stripeGet(
      `/v1/subscriptions/${encodeURIComponent(dto.subscriptionId)}?expand[]=latest_invoice`,
      this.requireSecretKey(),
    );
    const status = subscription.status ?? existing.status;
    const stripePlan = this.stripePlanForPrice(this.stripePriceId(subscription));
    await this.subscriptionRepo.update(
      { id: existing.id },
      {
        status,
        currentPeriodEnd: this.stripePeriodEnd(subscription),
        cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
        ...(stripePlan ?? {}),
      },
    );
    if (!this.isStripeSubscriptionActive(status)) {
      throw new BadRequestException(`Stripe subscription is ${status}. Payment is not active yet.`);
    }

    return {
      subscriptionId: dto.subscriptionId,
      status,
      plan: stripePlan?.plan ?? existing.plan,
      billing: stripePlan?.billing ?? existing.billing,
      provider: 'stripe',
    };
  }

  async getCurrentSubscription(userId: string) {
    const access = await this.resolveAccessPlan(userId);
    if (access.team) {
      return {
        plan: access.team.plan,
        status: access.team.status,
        trialEndsAt: access.user?.trialEndsAt ?? null,
        subscription: {
          provider: 'stripe_team',
          plan: access.team.plan,
          billing: access.team.billing,
          status: access.team.status,
          currentPeriodEnd: access.team.currentPeriodEnd,
          cancelAtPeriodEnd: access.team.cancelAtPeriodEnd,
          companyName: access.team.companyName,
        },
      };
    }
    if (!access.subscription || !this.isStripeSubscriptionActive(access.subscription.status)) {
      return {
        plan: access.plan,
        status: access.plan === 'trial' ? 'trialing' : access.subscription?.status ?? 'none',
        trialEndsAt: access.user?.trialEndsAt ?? null,
        subscription: access.subscription ? {
          provider: access.subscription.paymentProvider,
          plan: access.subscription.plan,
          billing: access.subscription.billing,
          status: access.subscription.status,
          currentPeriodEnd: access.subscription.currentPeriodEnd,
          cancelAtPeriodEnd: access.subscription.cancelAtPeriodEnd,
        } : null,
      };
    }
    return {
      plan: access.subscription.plan,
      status: access.subscription.status,
      trialEndsAt: access.user?.trialEndsAt ?? null,
      subscription: {
        provider: access.subscription.paymentProvider,
        plan: access.subscription.plan,
        billing: access.subscription.billing,
        status: access.subscription.status,
        currentPeriodEnd: access.subscription.currentPeriodEnd,
        cancelAtPeriodEnd: access.subscription.cancelAtPeriodEnd,
      },
    };
  }

  async refreshCurrentSubscription(userId: string) {
    const access = await this.resolveAccessPlan(userId);
    let team = access.team;
    if (!team && access.user?.email) {
      const email = access.user.email.trim().toLowerCase();
      team = await this.teamRepo.findOne({ where: { adminEmail: email }, order: { createdAt: 'DESC' } });
      if (!team) {
        const member = await this.teamMemberRepo.findOne({ where: { email, status: In(['active', 'pending']) }, order: { createdAt: 'DESC' } });
        if (member) team = await this.teamRepo.findOne({ where: { id: member.teamId } });
      }
    }
    if (team?.stripeSubscriptionId) {
      const subscription = await this.stripeGet(
        `/v1/subscriptions/${encodeURIComponent(team.stripeSubscriptionId)}`,
        this.requireSecretKey(),
      );
      await this.syncTeamSubscription(subscription);
    } else if (access.subscription?.stripeSubscriptionId) {
      const subscription = await this.stripeGet(
        `/v1/subscriptions/${encodeURIComponent(access.subscription.stripeSubscriptionId)}`,
        this.requireSecretKey(),
      );
      await this.syncSubscription(subscription);
    }
    return this.getCurrentSubscription(userId);
  }

  async getEntitlements(userId: string) {
    const access = await this.resolveAccessPlan(userId);
    const planFeatures = await this.getPlanFeatureMap();
    const features = FEATURE_KEYS.reduce((map, key) => {
      const definition = FEATURE_CATALOG[key];
      const override = this.featureOverride(access.user, key);
      const baseAllowed = this.featureAllowedByPlanMap(key, access.plan, planFeatures);
      map[key] = {
        allowed: this.featureAllowedForUser(key, access.plan, access.user, planFeatures),
        baseAllowed,
        override,
        label: definition.label,
        description: definition.description,
        requiredPlans: this.plansForFeature(key, planFeatures),
      };
      return map;
    }, {} as Record<FeatureKey, {
      allowed: boolean;
      baseAllowed: boolean;
      override: 'allow' | 'deny' | null;
      label: string;
      description: string;
      requiredPlans: AccessPlan[];
    }>);

    return {
      plan: access.plan,
      status: access.team?.status ?? access.subscription?.status ?? (access.plan === 'trial' ? 'trialing' : 'none'),
      trialEndsAt: access.user?.trialEndsAt ?? null,
      features,
    };
  }

  async getFeatureCatalog() {
    const features = FEATURE_KEYS.map((key) => FEATURE_CATALOG[key]);
    const plans = await this.getPlanFeatureMap();

    return { plans, features, teamPlans: await this.getTeamPlanCatalog() };
  }

  async getTeamPlanCatalog() {
    const configured = await this.teamPlanRepo.find();
    const byPlan = new Map(configured.map((row) => [row.plan, row]));
    const paymentEnvironment = this.paymentEnv.getActiveEnvironment().active;
    const defaults: Record<TeamPlanKey, Omit<TeamPlanCatalog, 'updatedAt'>> = {
      starter: { plan: 'starter', monthlyPriceCents: 1200, annualPriceCents: 9600, testStripePriceMonthlyId: null, testStripePriceAnnualId: null, liveStripePriceMonthlyId: null, liveStripePriceAnnualId: null, minSeats: 1, maxSeats: 24, features: ['core_app', 'income', 'budget', 'entries', 'streak', 'goals', 'reports'] },
      growth: { plan: 'growth', monthlyPriceCents: 1000, annualPriceCents: 8400, testStripePriceMonthlyId: null, testStripePriceAnnualId: null, liveStripePriceMonthlyId: null, liveStripePriceAnnualId: null, minSeats: 25, maxSeats: 99, features: ['core_app', 'income', 'budget', 'entries', 'streak', 'goals', 'reports', 'ai_recommendations', 'subscription_detector', 'bill_calendar', 'receipt_ocr', 'true_cost_full'] },
      enterprise: { plan: 'enterprise', monthlyPriceCents: 1200, annualPriceCents: 8400, testStripePriceMonthlyId: null, testStripePriceAnnualId: null, liveStripePriceMonthlyId: null, liveStripePriceAnnualId: null, minSeats: 100, maxSeats: 10000, features: FEATURE_KEYS },
    };
    return (Object.keys(defaults) as TeamPlanKey[]).reduce((map, plan) => {
      const row = byPlan.get(plan) ?? defaults[plan];
      map[plan] = {
        plan,
        monthlyPriceCents: Number(row.monthlyPriceCents),
        annualPriceCents: Number(row.annualPriceCents),
        minSeats: Number(row.minSeats),
        maxSeats: Number(row.maxSeats),
        features: this.uniqueFeatures(row.features ?? []),
        stripePriceIds: {
          monthly: (paymentEnvironment === 'live' ? row.liveStripePriceMonthlyId : row.testStripePriceMonthlyId) || this.paymentEnv.teamStripePriceId(plan, 'monthly'),
          annual: (paymentEnvironment === 'live' ? row.liveStripePriceAnnualId : row.testStripePriceAnnualId) || this.paymentEnv.teamStripePriceId(plan, 'annual'),
        },
        paymentEnvironment,
      };
      return map;
    }, {} as Record<TeamPlanKey, Record<string, unknown>>);
  }

  async updateTeamPlanCatalog(plan: TeamPlanKey, dto: { monthlyPriceCents: number; annualPriceCents: number; minSeats: number; maxSeats: number; features: FeatureKey[]; stripePriceMonthlyId?: string | null; stripePriceAnnualId?: string | null }) {
    if (!['starter', 'growth', 'enterprise'].includes(plan)) throw new BadRequestException('Unknown team plan.');
    if (dto.minSeats < 1 || dto.maxSeats < dto.minSeats || dto.maxSeats > 10000) throw new BadRequestException('Seat limits must be between 1 and 10,000, with max seats at least min seats.');
    if (dto.monthlyPriceCents < 0 || dto.annualPriceCents < 0) throw new BadRequestException('Team plan prices cannot be negative.');
    for (const priceId of [dto.stripePriceMonthlyId, dto.stripePriceAnnualId]) {
      if (priceId && !/^price_[A-Za-z0-9]+$/.test(priceId)) throw new BadRequestException('Stripe price IDs must start with price_.');
    }
    const environment = this.paymentEnv.getActiveEnvironment().active;
    const priceIdFields = environment === 'live'
      ? { liveStripePriceMonthlyId: dto.stripePriceMonthlyId ?? null, liveStripePriceAnnualId: dto.stripePriceAnnualId ?? null }
      : { testStripePriceMonthlyId: dto.stripePriceMonthlyId ?? null, testStripePriceAnnualId: dto.stripePriceAnnualId ?? null };
    await this.teamPlanRepo.save(this.teamPlanRepo.create({
      plan,
      monthlyPriceCents: dto.monthlyPriceCents,
      annualPriceCents: dto.annualPriceCents,
      minSeats: dto.minSeats,
      maxSeats: dto.maxSeats,
      features: this.uniqueFeatures(dto.features ?? []),
      ...priceIdFields,
    }));
    return this.getFeatureCatalog();
  }

  private async publicTeamPrices() {
    const catalog = await this.getTeamPlanCatalog();
    return {
      ...Object.fromEntries(Object.entries(catalog).map(([plan, row]: [string, any]) => [plan, {
        monthly: row.monthlyPriceCents / 100,
        annual: row.annualPriceCents / 1200,
        priceIds: row.stripePriceIds,
        minSeats: row.minSeats,
        maxSeats: row.maxSeats,
        features: row.features,
      }])),
      quantityMinimum: 1,
      billingUnit: 'per seat',
    };
  }

  async updatePlanFeatures(plan: AccessPlan, features: FeatureKey[]) {
    if (!ACCESS_PLANS.includes(plan)) {
      throw new BadRequestException('Unknown plan.');
    }
    const cleanFeatures = this.uniqueFeatures(features);
    await this.planFeatureRepo.save(this.planFeatureRepo.create({ plan, features: cleanFeatures }));
    return this.getFeatureCatalog();
  }

  async getPlanFeatureMap(): Promise<Record<AccessPlan, FeatureKey[]>> {
    const plans = ACCESS_PLANS.reduce((map, plan) => {
      map[plan] = FEATURE_KEYS.filter((feature) => featureAllowedForPlan(feature, plan));
      return map;
    }, {} as Record<AccessPlan, FeatureKey[]>);
    plans.free = FEATURE_KEYS.filter((feature) => featureAllowedForPlan(feature, 'free'));
    const rows = await this.planFeatureRepo.find();
    for (const row of rows) {
      if (ACCESS_PLANS.includes(row.plan)) {
        if (row.plan === 'free') continue;
        plans[row.plan] = this.uniqueFeatures(row.features ?? []);
      }
    }
    const teamPlans = await this.getTeamPlanCatalog();
    for (const plan of ['starter', 'growth', 'enterprise'] as const) plans[plan] = teamPlans[plan].features as FeatureKey[];

    return plans;
  }

  async getFeatureAccess(userId: string, feature: FeatureKey) {
    const access = await this.resolveAccessPlan(userId);
    const planFeatures = await this.getPlanFeatureMap();
    const definition = FEATURE_CATALOG[feature];
    const override = this.featureOverride(access.user, feature);
    return {
      allowed: this.featureAllowedForUser(feature, access.plan, access.user, planFeatures),
      baseAllowed: this.featureAllowedByPlanMap(feature, access.plan, planFeatures),
      override,
      plan: access.plan,
      feature,
      requiredPlans: this.plansForFeature(feature, planFeatures),
    };
  }

  async createBillingPortal(userId: string, returnUrl?: string) {
    const subscription = await this.subscriptionRepo.findOne({
      where: { userId, paymentProvider: 'stripe' },
      order: { createdAt: 'DESC' },
    });
    if (!subscription?.stripeCustomerId) {
      throw new BadRequestException('No Stripe subscription is linked to this account.');
    }
    const safeReturnUrl = this.billingReturnUrl(returnUrl);
    const session = await this.stripePost('/v1/billing_portal/sessions', this.requireSecretKey(), {
      customer: subscription.stripeCustomerId,
      return_url: safeReturnUrl,
    });
    return { url: session.url };
  }

  private billingReturnUrl(returnUrl?: string): string {
    const configuredBase = this.config.get<string>('app.frontendUrl') ?? 'http://localhost:3000';
    const fallback = new URL('/', configuredBase);
    if (!returnUrl) return fallback.toString();
    try {
      const candidate = new URL(returnUrl);
      if (candidate.origin !== fallback.origin || candidate.username || candidate.password) return fallback.toString();
      candidate.searchParams.set('billing', 'return');
      return candidate.toString();
    } catch {
      return fallback.toString();
    }
  }

  private async resolveAccessPlan(userId: string): Promise<{
    plan: AccessPlan;
    subscription: Subscription | null;
    user: User | null;
    team: TeamAccount | null;
  }> {
    const [subscription, user] = await Promise.all([
      this.subscriptionRepo.findOne({
        where: { userId },
        order: { createdAt: 'DESC' },
      }),
      this.userRepo.findOne({ where: { id: userId } }),
    ]);
    if (user?.email) {
      const email = user.email.trim().toLowerCase();
      const billableStates = In(['active', 'trialing']);
      const ownedTeam = await this.teamRepo.findOne({
        where: { adminEmail: email, status: billableStates },
        order: { createdAt: 'DESC' },
      });
      if (ownedTeam) return { plan: ownedTeam.plan, subscription, user, team: ownedTeam };

      const member = await this.teamMemberRepo.findOne({
        where: { email, status: In(['active', 'pending']) },
        order: { createdAt: 'DESC' },
      });
      if (member && (!member.inviteExpiresAt || member.inviteExpiresAt.getTime() > Date.now())) {
        const team = await this.teamRepo.findOne({
          where: { id: member.teamId, status: billableStates },
        });
        if (team) {
          return { plan: team.plan, subscription, user, team };
        }
      }
    }
    if (subscription && this.isStripeSubscriptionActive(subscription.status)) {
      return { plan: subscription.plan, subscription, user, team: null };
    }
    const trialEndsAt = user?.trialEndsAt ?? null;
    const trialActive = Boolean(trialEndsAt && trialEndsAt.getTime() > Date.now());
    return { plan: trialActive ? 'trial' : 'free', subscription, user, team: null };
  }

  private featureAllowedForUser(
    feature: FeatureKey,
    plan: AccessPlan,
    user: User | null,
    planFeatures: Record<AccessPlan, FeatureKey[]>,
  ): boolean {
    const override = this.featureOverride(user, feature);
    if (override === 'allow') return true;
    if (override === 'deny') return false;
    return this.featureAllowedByPlanMap(feature, plan, planFeatures);
  }

  private featureOverride(user: User | null, feature: FeatureKey): 'allow' | 'deny' | null {
    const overrides = user?.featureOverrides;
    if (overrides?.deny?.includes(feature)) return 'deny';
    if (overrides?.allow?.includes(feature)) return 'allow';
    return null;
  }

  private featureAllowedByPlanMap(feature: FeatureKey, plan: AccessPlan, planFeatures: Record<AccessPlan, FeatureKey[]>): boolean {
    return planFeatures[plan]?.includes(feature) ?? false;
  }

  private plansForFeature(feature: FeatureKey, planFeatures: Record<AccessPlan, FeatureKey[]>): AccessPlan[] {
    return ACCESS_PLANS.filter((plan) => planFeatures[plan]?.includes(feature));
  }

  private uniqueFeatures(features: FeatureKey[]): FeatureKey[] {
    return [...new Set(features)].filter((feature) => FEATURE_KEYS.includes(feature));
  }

  async cancelCurrentSubscription(userId: string) {
    const subscription = await this.subscriptionRepo.findOne({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
    if (!subscription || ['cancelled', 'canceled'].includes(subscription.status)) {
      throw new BadRequestException('No active subscription is linked to this account.');
    }

    if (subscription.paymentProvider === 'paypal') {
      if (!subscription.paypalSubscriptionId) {
        throw new BadRequestException('No PayPal subscription is linked to this account.');
      }
      await this.paypalPost(`/v1/billing/subscriptions/${encodeURIComponent(subscription.paypalSubscriptionId)}/cancel`, {
        reason: 'Cancelled by customer from MONIVO dashboard.',
      });
      await this.subscriptionRepo.update({ id: subscription.id }, { status: 'cancelled' });
      return { status: 'cancelled', provider: 'paypal' };
    }

    if (!subscription.stripeSubscriptionId) {
      throw new BadRequestException('No Stripe subscription is linked to this account.');
    }
    const updated = await this.stripePost(
      `/v1/subscriptions/${encodeURIComponent(subscription.stripeSubscriptionId)}`,
      this.requireSecretKey(),
      { cancel_at_period_end: 'true' },
    );
    await this.subscriptionRepo.update(
      { id: subscription.id },
      {
        status: updated.status ?? subscription.status,
        currentPeriodEnd: this.stripePeriodEnd(updated) ?? subscription.currentPeriodEnd,
        cancelAtPeriodEnd: Boolean(updated.cancel_at_period_end),
      },
    );
    return {
      status: updated.status ?? subscription.status,
      cancelAtPeriodEnd: Boolean(updated.cancel_at_period_end),
      provider: 'stripe',
    };
  }

  async handleWebhook(rawBody: Buffer, signature: string | undefined) {
    const secret = this.paymentEnv.webhookSecret();
    if (!secret) throw new ServiceUnavailableException('Stripe webhook secret is not configured.');
    if (!signature) throw new UnauthorizedException('Missing Stripe signature.');

    const event = this.verifyWebhook(rawBody, signature, secret);
    const object = event.data?.object as StripeObject | undefined;
    if (!object) throw new BadRequestException('Invalid Stripe webhook payload.');

    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        await this.activateTeamFromCheckout(object);
        break;
      case 'invoice.payment_succeeded':
      case 'invoice.paid':
        await this.markInvoicePaid(object);
        break;
      case 'invoice.payment_failed':
        await this.markInvoiceStatus(object, 'past_due');
        break;
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        if (!(await this.syncTeamSubscription(object))) {
          await this.syncSubscription(object);
        }
        break;
      default:
        this.logger.debug(`Ignored Stripe event ${event.type}`);
    }

    return { received: true };
  }

  private async activateTeamFromCheckout(session: StripeObject) {
    const teamId = session.metadata?.team_id ?? session.client_reference_id;
    if (!teamId) return;
    const team = await this.teamRepo.findOne({ where: { id: teamId } });
    if (!team) {
      this.logger.warn(`Stripe checkout completed for unknown team ${teamId}`);
      return;
    }
    if (session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') return;
    team.status = 'active';
    team.stripeCustomerId = typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null;
    team.stripeSubscriptionId = typeof session.subscription === 'string'
      ? session.subscription
      : session.subscription?.id ?? team.stripeSubscriptionId;
    await this.teamRepo.save(team);
  }

  private async syncTeamSubscription(subscription: StripeObject): Promise<boolean> {
    const teamId = subscription.metadata?.team_id;
    if (!teamId) return false;
    const team = await this.teamRepo.findOne({ where: { id: teamId } });
    if (!team) return true;

    const state = String(subscription.status ?? '').toLowerCase();
    if (state === 'active') team.status = 'active';
    else if (state === 'trialing') team.status = 'trialing';
    else if (state === 'past_due' || state === 'unpaid') team.status = 'past_due';
    else if (state === 'canceled' || state === 'incomplete_expired') team.status = 'cancelled';
    else team.status = 'pending_payment';

    team.stripeCustomerId = typeof subscription.customer === 'string'
      ? subscription.customer
      : subscription.customer?.id ?? team.stripeCustomerId;
    team.stripeSubscriptionId = subscription.id ?? team.stripeSubscriptionId;
    const item = subscription.items?.data?.[0];
    const priceId = item?.price?.id ?? item?.plan?.id;
    if (priceId) team.stripePriceId = priceId;
    const quantity = Number(item?.quantity ?? subscription.metadata?.seat_count);
    if (Number.isInteger(quantity) && quantity >= 1) team.seatCount = quantity;
    const plan = subscription.metadata?.team_plan;
    if (['starter', 'growth', 'enterprise'].includes(plan)) team.plan = plan;
    const billing = subscription.metadata?.billing;
    if (billing === 'monthly' || billing === 'annual') team.billing = billing;
    team.currentPeriodEnd = this.stripePeriodEnd(subscription) ?? team.currentPeriodEnd;
    team.cancelAtPeriodEnd = Boolean(subscription.cancel_at_period_end);
    await this.teamRepo.save(team);
    return true;
  }

  async handlePaypalWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ) {
    const event = JSON.parse(rawBody.toString('utf8')) as PaymentObject;
    await this.verifyPaypalWebhook(rawBody, headers, event);
    const resource = event.resource as PaymentObject | undefined;
    if (!resource?.id) throw new BadRequestException('Invalid PayPal webhook payload.');

    const statusByEvent: Record<string, string> = {
      'BILLING.SUBSCRIPTION.ACTIVATED': 'active',
      'BILLING.SUBSCRIPTION.UPDATED': String(resource.status ?? 'unknown').toLowerCase(),
      'BILLING.SUBSCRIPTION.SUSPENDED': 'suspended',
      'BILLING.SUBSCRIPTION.CANCELLED': 'cancelled',
      'BILLING.SUBSCRIPTION.EXPIRED': 'expired',
      'PAYMENT.SALE.DENIED': 'past_due',
    };
    const status = statusByEvent[String(event.event_type)];
    if (status) {
      const subscriptionId = String(
        resource.billing_agreement_id ?? resource.id,
      );
      await this.subscriptionRepo.update(
        { paypalSubscriptionId: subscriptionId },
        {
          status,
          currentPeriodEnd: this.paypalNextBillingDate(resource),
        },
      );
    }
    if (event.event_type === 'PAYMENT.SALE.COMPLETED' || event.event_type === 'PAYMENT.SALE.DENIED') {
      const subscriptionId = String(resource.billing_agreement_id ?? '');
      const subscription = subscriptionId
        ? await this.subscriptionRepo.findOne({ where: { paypalSubscriptionId: subscriptionId } })
        : null;
      if (subscription) {
        const money = resource.amount ?? {};
        const amount = money.value ?? money.total;
        const currency = money.currency_code ?? money.currency ?? 'USD';
        const totalCents = amount == null ? 0 : Math.round(Number(amount) * 100);
        await this.billingInvoices.issue({
          externalInvoiceId: `paypal:${resource.id}`,
          userId: subscription.userId,
          customerName: subscription.name || subscription.email,
          customerEmail: subscription.email,
          plan: subscription.plan,
          billing: subscription.billing,
          provider: 'paypal',
          description: `MONIVO ${subscription.plan} ${subscription.billing} subscription`,
          quantity: 1,
          subtotalCents: totalCents,
          totalCents,
          currency: String(currency).toUpperCase(),
          paymentReference: String(resource.id),
          paidAt: resource.create_time ? new Date(resource.create_time) : null,
          status: event.event_type === 'PAYMENT.SALE.COMPLETED' ? 'paid' : 'payment_failed',
        });
      }
    }
    return { received: true };
  }

  private async markInvoicePaid(invoice: StripeObject) {
    return this.markInvoiceStatus(invoice, 'active');
  }

  private async markInvoiceStatus(invoice: StripeObject, status: string) {
    const subscriptionId = typeof invoice.subscription === 'string'
      ? invoice.subscription
      : invoice.subscription?.id ?? invoice.parent?.subscription_details?.subscription;
    if (!subscriptionId) return;

    const [subscription, linkedTeam] = await Promise.all([
      this.subscriptionRepo.findOne({ where: { stripeSubscriptionId: subscriptionId } }),
      this.teamRepo.findOne({ where: { stripeSubscriptionId: subscriptionId } }),
    ]);
    const teamId = invoice.subscription_details?.metadata?.team_id ?? invoice.parent?.subscription_details?.metadata?.team_id;
    const customerId = typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id;
    const team = linkedTeam
      || (teamId ? await this.teamRepo.findOne({ where: { id: teamId } }) : null)
      || (customerId ? await this.teamRepo.findOne({ where: { stripeCustomerId: customerId } }) : null);
    if (subscription) {
      if (status === 'active' && subscription.stripeSubscriptionId) {
        const latest = await this.stripeGet(
          `/v1/subscriptions/${encodeURIComponent(subscription.stripeSubscriptionId)}`,
          this.requireSecretKey(),
        );
        await this.syncSubscription(latest);
      } else {
        await this.subscriptionRepo.update({ id: subscription.id }, { status });
      }
      if (status === 'active' || status === 'past_due') {
        const customerName = subscription.name || subscription.email;
        const lines = Array.isArray(invoice.lines?.data) ? invoice.lines.data : [];
        const description = lines.map((line: StripeObject) => line.description).filter(Boolean).join('; ') || `MONIVO ${subscription.plan} ${subscription.billing} subscription`;
        const taxCents = Array.isArray(invoice.total_tax_amounts)
          ? invoice.total_tax_amounts.reduce((sum: number, tax: StripeObject) => sum + Number(tax.amount || 0), 0)
          : Math.max(0, Number(invoice.amount_paid ?? invoice.total ?? 0) - Number(invoice.subtotal_excluding_tax ?? invoice.subtotal ?? invoice.amount_paid ?? 0));
        const totalCents = Number(invoice.amount_paid ?? invoice.total ?? 0);
        await this.billingInvoices.issue({
          externalInvoiceId: `stripe:${invoice.id || subscriptionId}`,
          userId: subscription.userId,
          customerName,
          customerEmail: subscription.email,
          plan: subscription.plan,
          billing: subscription.billing,
          provider: 'stripe',
          description,
          quantity: lines.reduce((sum: number, line: StripeObject) => sum + Number(line.quantity || 0), 0) || 1,
          subtotalCents: Number(invoice.subtotal_excluding_tax ?? invoice.subtotal ?? totalCents),
          taxCents,
          discountCents: Math.max(0, Number(invoice.subtotal_excluding_tax ?? invoice.subtotal ?? 0) + taxCents - totalCents),
          totalCents,
          currency: String(invoice.currency || 'usd').toUpperCase(),
          paymentReference: String(invoice.payment_intent ?? invoice.charge ?? ''),
          paidAt: invoice.status_transitions?.paid_at ? new Date(Number(invoice.status_transitions.paid_at) * 1000) : null,
          status: status === 'active' ? 'paid' : 'payment_failed',
        });
      }
    }
    if (team) {
      if (!team.stripeSubscriptionId) team.stripeSubscriptionId = subscriptionId;
      if (status === 'active') {
        const latest = await this.stripeGet(
          `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`,
          this.requireSecretKey(),
        );
        await this.syncTeamSubscription({
          ...latest,
          metadata: { ...(latest.metadata ?? {}), team_id: team.id },
        });
      } else {
        if (status === 'past_due') team.status = 'past_due';
        await this.teamRepo.save(team);
      }
      if (status === 'active' || status === 'past_due') {
        const lines = Array.isArray(invoice.lines?.data) ? invoice.lines.data : [];
        const description = lines.map((line: StripeObject) => line.description).filter(Boolean).join('; ') || `MONIVO ${team.plan} team subscription`;
        const totalCents = Number(invoice.amount_paid ?? invoice.total ?? 0);
        const taxCents = Array.isArray(invoice.total_tax_amounts)
          ? invoice.total_tax_amounts.reduce((sum: number, tax: StripeObject) => sum + Number(tax.amount || 0), 0)
          : Math.max(0, totalCents - Number(invoice.subtotal_excluding_tax ?? invoice.subtotal ?? totalCents));
        await this.billingInvoices.issue({
          externalInvoiceId: `stripe:${invoice.id || subscriptionId}`,
          teamId: team.id,
          customerName: team.adminName,
          customerEmail: team.adminEmail,
          companyName: team.companyName,
          plan: team.plan,
          billing: team.billing,
          provider: 'stripe',
          description,
          quantity: team.seatCount,
          subtotalCents: Number(invoice.subtotal_excluding_tax ?? invoice.subtotal ?? totalCents),
          taxCents,
          discountCents: Math.max(0, Number(invoice.subtotal_excluding_tax ?? invoice.subtotal ?? 0) + taxCents - totalCents),
          totalCents,
          currency: String(invoice.currency || 'usd').toUpperCase(),
          paymentReference: String(invoice.payment_intent ?? invoice.charge ?? ''),
          paidAt: invoice.status_transitions?.paid_at ? new Date(Number(invoice.status_transitions.paid_at) * 1000) : null,
          status: status === 'active' ? 'paid' : 'payment_failed',
        });
      }
    }
  }

  private async syncSubscription(subscription: StripeObject) {
    if (!subscription.id) return;
    const stripePlan = this.stripePlanForPrice(this.stripePriceId(subscription));
    await this.subscriptionRepo.update(
      { stripeSubscriptionId: subscription.id },
      {
        status: subscription.status ?? 'unknown',
        currentPeriodEnd: this.stripePeriodEnd(subscription),
        cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
        stripePriceId: this.stripePriceId(subscription) ?? undefined,
        ...(stripePlan ?? {}),
      },
    );
  }

  private stripePriceId(subscription: StripeObject): string | undefined {
    const item = subscription.items?.data?.[0];
    const value = item?.price?.id ?? item?.plan?.id;
    return typeof value === 'string' ? value : undefined;
  }

  private stripePlanForPrice(priceId?: string): { plan: SubscriptionPlan; billing: SubscriptionBilling } | undefined {
    if (!priceId) return undefined;
    for (const plan of ['pro', 'premium'] as const) {
      for (const billing of ['monthly', 'annual'] as const) {
        if (this.priceIdFor(plan, billing) === priceId) return { plan, billing };
      }
    }
    return undefined;
  }

  private isStripeSubscriptionActive(status: unknown) {
    return ['active', 'trialing'].includes(String(status ?? '').toLowerCase());
  }

  private requireSecretKey() {
    const secretKey = this.paymentEnv.secretKey();
    if (!secretKey) throw new ServiceUnavailableException('Stripe secret key is not configured.');
    return secretKey;
  }

  private priceIdFor(plan: SubscriptionPlan, billing: SubscriptionBilling) {
    return this.paymentEnv.stripePriceId(plan, billing);
  }

  private paypalPlanIdFor(plan: SubscriptionPlan, billing: SubscriptionBilling) {
    return this.paymentEnv.paypalPlanId(plan, billing);
  }

  private paypalPlans() {
    return this.paymentEnv.paypalPlans();
  }

  private publicPrices() {
    return {
      pro: {
        monthly: (this.config.get<number>('stripe.amounts.pro.monthly') ?? 400) / 100,
        annual: (this.config.get<number>('stripe.amounts.pro.annual') ?? 3600) / 100,
      },
      premium: {
        monthly: (this.config.get<number>('stripe.amounts.premium.monthly') ?? 800) / 100,
        annual: (this.config.get<number>('stripe.amounts.premium.annual') ?? 7200) / 100,
      },
      team: {
        starter: {
          monthly: (this.paymentEnv.teamPriceCents('starter', 'monthly') ?? 1200) / 100,
          annual: (this.paymentEnv.teamPriceCents('starter', 'annual') ?? 9600) / 1200,
          priceIds: {
            monthly: this.paymentEnv.teamStripePriceId('starter', 'monthly'),
            annual: this.paymentEnv.teamStripePriceId('starter', 'annual'),
          },
        },
        growth: {
          monthly: (this.paymentEnv.teamPriceCents('growth', 'monthly') ?? 1000) / 100,
          annual: (this.paymentEnv.teamPriceCents('growth', 'annual') ?? 8400) / 1200,
          priceIds: {
            monthly: this.paymentEnv.teamStripePriceId('growth', 'monthly'),
            annual: this.paymentEnv.teamStripePriceId('growth', 'annual'),
          },
        },
        enterprise: {
          monthly: (this.paymentEnv.teamPriceCents('enterprise', 'monthly') ?? 1200) / 100,
          annual: (this.paymentEnv.teamPriceCents('enterprise', 'annual') ?? 8400) / 1200,
          priceIds: {
            monthly: this.paymentEnv.teamStripePriceId('enterprise', 'monthly'),
            annual: this.paymentEnv.teamStripePriceId('enterprise', 'annual'),
          },
        },
        quantityMinimum: 1,
        billingUnit: 'per seat',
      },
    };
  }

  private async stripePost(
    path: string,
    secretKey: string,
    data: Record<string, string>,
    idempotencyKey?: string,
  ) {
    const body = new URLSearchParams();
    Object.entries(data).forEach(([key, value]) => body.append(key, value));

    const response = await fetch(`https://api.stripe.com${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body,
    });

    const payload = await response.json() as StripeObject;
    if (!response.ok) {
      const message = payload.error?.message ?? 'Stripe API request failed.';
      this.logger.error(`Stripe ${path} failed: ${message}`);
      throw new BadRequestException(message);
    }
    return payload;
  }

  private async stripeGet(path: string, secretKey: string) {
    const response = await fetch(`https://api.stripe.com${path}`, {
      headers: {
        Authorization: `Bearer ${secretKey}`,
      },
    });

    const payload = await response.json() as StripeObject;
    if (!response.ok) {
      const message = payload.error?.message ?? 'Stripe API request failed.';
      this.logger.error(`Stripe ${path} failed: ${message}`);
      throw new BadRequestException(message);
    }
    return payload;
  }

  private async paypalGet(path: string) {
    const token = await this.paypalAccessToken();
    const response = await fetch(`${this.paypalBaseUrl()}${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });
    const payload = await response.json() as PaymentObject;
    if (!response.ok) {
      const message = payload.message ?? payload.error_description ?? 'PayPal API request failed.';
      this.logger.error(`PayPal ${path} failed: ${message}`);
      throw new BadRequestException(message);
    }
    return payload;
  }

  private async verifyPaypalWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
    event: PaymentObject,
  ) {
    const webhookId = this.paymentEnv.paypalWebhookId();
    if (!webhookId) throw new ServiceUnavailableException('PayPal webhook ID is not configured.');
    const value = (name: string) => {
      const header = headers[name] ?? headers[name.toLowerCase()];
      return Array.isArray(header) ? header[0] : header;
    };
    const verification = await this.paypalPost('/v1/notifications/verify-webhook-signature', {
      auth_algo: value('paypal-auth-algo'),
      cert_url: value('paypal-cert-url'),
      transmission_id: value('paypal-transmission-id'),
      transmission_sig: value('paypal-transmission-sig'),
      transmission_time: value('paypal-transmission-time'),
      webhook_id: webhookId,
      webhook_event: event,
    });
    if (verification.verification_status !== 'SUCCESS') {
      this.logger.warn(`Rejected PayPal webhook (${rawBody.length} bytes).`);
      throw new UnauthorizedException('Invalid PayPal webhook signature.');
    }
  }

  private async paypalPost(path: string, data: PaymentObject) {
    const token = await this.paypalAccessToken();
    const response = await fetch(`${this.paypalBaseUrl()}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });
    const payload = await response.json() as PaymentObject;
    if (!response.ok) {
      this.logger.error(`PayPal ${path} failed: ${payload.message ?? response.statusText}`);
      throw new BadRequestException(payload.message ?? 'PayPal API request failed.');
    }
    return payload;
  }

  private async paypalAccessToken() {
    const clientId = this.paymentEnv.paypalClientId();
    const clientSecret = this.paymentEnv.paypalClientSecret();
    if (!clientId || !clientSecret) throw new ServiceUnavailableException('PayPal credentials are not configured.');

    const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const response = await fetch(`${this.paypalBaseUrl()}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ grant_type: 'client_credentials' }),
    });
    const payload = await response.json() as PaymentObject;
    if (!response.ok || !payload.access_token) {
      const message = payload.error_description ?? payload.message ?? 'Could not authenticate with PayPal.';
      this.logger.error(`PayPal auth failed: ${message}`);
      throw new ServiceUnavailableException(message);
    }
    return String(payload.access_token);
  }

  private paypalBaseUrl() {
    return this.paymentEnv.paypalEnv() === 'live'
      ? 'https://api-m.paypal.com'
      : 'https://api-m.sandbox.paypal.com';
  }

  private paypalNextBillingDate(subscription: PaymentObject) {
    const nextDate = subscription.billing_info?.next_billing_time;
    return nextDate ? new Date(nextDate) : null;
  }

  private verifyWebhook(rawBody: Buffer, signature: string, secret: string) {
    const timestamp = this.signaturePart(signature, 't');
    const expected = this.signatureParts(signature, 'v1');
    if (!timestamp || expected.length === 0) throw new UnauthorizedException('Invalid Stripe signature.');
    if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) {
      throw new UnauthorizedException('Expired Stripe signature.');
    }

    const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
    const digest = createHmac('sha256', secret).update(signedPayload).digest('hex');
    const digestBuffer = Buffer.from(digest, 'hex');
    const valid = expected.some((candidate) => {
      const expectedBuffer = Buffer.from(candidate, 'hex');
      return digestBuffer.length === expectedBuffer.length && timingSafeEqual(digestBuffer, expectedBuffer);
    });
    if (!valid) {
      throw new UnauthorizedException('Invalid Stripe signature.');
    }

    return JSON.parse(rawBody.toString('utf8')) as StripeObject;
  }

  private signaturePart(signature: string, key: string) {
    return this.signatureParts(signature, key)[0];
  }

  private signatureParts(signature: string, key: string) {
    return signature
      .split(',')
      .map((part) => part.split('='))
      .filter(([partKey]) => partKey === key)
      .map(([, value]) => value)
      .filter(Boolean);
  }

  private stripePeriodEnd(subscription: StripeObject) {
    const itemPeriodEnd = subscription.items?.data?.[0]?.current_period_end;
    return this.dateFromUnix(subscription.current_period_end ?? itemPeriodEnd);
  }

  private dateFromUnix(value: number | undefined) {
    return value ? new Date(value * 1000) : null;
  }

  private normalizeIdempotencyKey(value?: string) {
    if (!value) return undefined;
    const normalized = value.trim();
    if (!/^[A-Za-z0-9:_-]{16,200}$/.test(normalized)) {
      throw new BadRequestException('Invalid idempotency key.');
    }
    return normalized;
  }

  private displayNameFor(user: User, fallback?: string) {
    const fullName = `${user.fname ?? ''} ${user.lname ?? ''}`.trim();
    return fullName || fallback?.trim() || user.email;
  }
}
