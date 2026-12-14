import { BadRequestException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { IsDateString, IsIn, IsOptional } from 'class-validator';
import { IsArray } from 'class-validator';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Repository } from 'typeorm';
import { Subscription } from '../payments/subscription.entity';
import type { SubscriptionBilling, SubscriptionPlan } from '../payments/subscription.entity';
import { ACCESS_PLANS, AccessPlan, FEATURE_KEYS, FeatureKey } from '../payments/feature-access';
import { PaymentsService } from '../payments/payments.service';
import { PaymentEnvironmentMode, PaymentEnvironmentService } from '../payments/payment-environment.service';
import { UpdateTeamAccountDto } from '../teams/teams.dto';
import { TeamsService } from '../teams/teams.service';
import { TeamPlanKey } from '../payments/team-plan.entity';
import { User } from '../users/user.entity';
import { NewsletterSubscriber } from './newsletter-subscriber.entity';
import { NewsletterCampaign } from './newsletter-campaign.entity';
import { NotificationsService } from '../notifications/notifications.service';

export class AdminUpdateSubscriptionDto {
  @IsIn(['pro', 'premium'])
  @IsOptional()
  plan?: SubscriptionPlan;

  @IsIn(['monthly', 'annual'])
  @IsOptional()
  billing?: SubscriptionBilling;

  @IsIn(['active', 'inactive', 'trialing', 'incomplete', 'past_due', 'cancelled', 'canceled', 'suspended', 'expired'])
  @IsOptional()
  status?: string;

  @IsDateString()
  @IsOptional()
  currentPeriodEnd?: string;
}

export class AdminUpsertUserSubscriptionDto extends AdminUpdateSubscriptionDto {}

export class AdminUpdateFeatureOverridesDto {
  @IsArray()
  @IsIn(FEATURE_KEYS, { each: true })
  @IsOptional()
  allow?: FeatureKey[];

  @IsArray()
  @IsIn(FEATURE_KEYS, { each: true })
  @IsOptional()
  deny?: FeatureKey[];
}

export class AdminUpdatePlanFeaturesDto {
  @IsArray()
  @IsIn(FEATURE_KEYS, { each: true })
  features: FeatureKey[];
}

export class AdminPaymentEnvironmentDto {
  @IsIn(['test', 'live'])
  mode: PaymentEnvironmentMode;
}

@Injectable()
export class AdminService {
  constructor(
    private readonly config: ConfigService,
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Subscription) private readonly subscriptionRepo: Repository<Subscription>,
    private readonly paymentsService: PaymentsService,
    private readonly paymentEnv: PaymentEnvironmentService,
    private readonly teamsService: TeamsService,
    @InjectRepository(NewsletterSubscriber) private readonly newsletterSubscriberRepo: Repository<NewsletterSubscriber>,
    @InjectRepository(NewsletterCampaign) private readonly newsletterCampaignRepo: Repository<NewsletterCampaign>,
    private readonly notifications: NotificationsService,
  ) {}

  async subscribeNewsletter(dto: { email: string; consent: boolean; source?: string }) {
    if (dto.consent !== true) throw new BadRequestException('Newsletter consent is required.');
    const email = dto.email.trim().toLowerCase();
    let subscriber = await this.newsletterSubscriberRepo.findOne({ where: { email } });
    if (subscriber) {
      subscriber.status = 'active';
      subscriber.unsubscribedAt = null;
      subscriber.source = (dto.source || 'website').slice(0, 80);
    } else {
      subscriber = this.newsletterSubscriberRepo.create({ email, status: 'active', source: (dto.source || 'website').slice(0, 80), unsubscribedAt: null });
    }
    await this.newsletterSubscriberRepo.save(subscriber);
    return { subscribed: true, message: 'You are subscribed to the MONIVO newsletter.' };
  }

  async unsubscribeNewsletter(token: string) {
    const subscriber = await this.newsletterSubscriberRepo.findOne({ where: { unsubscribeToken: token } });
    if (!subscriber) throw new NotFoundException('This unsubscribe link is invalid or expired.');
    subscriber.status = 'unsubscribed';
    subscriber.unsubscribedAt = new Date();
    await this.newsletterSubscriberRepo.save(subscriber);
    return { unsubscribed: true };
  }

  async newsletterData() {
    const [activeSubscribers, unsubscribedSubscribers, subscribers, campaigns] = await Promise.all([
      this.newsletterSubscriberRepo.count({ where: { status: 'active' } }),
      this.newsletterSubscriberRepo.count({ where: { status: 'unsubscribed' } }),
      this.newsletterSubscriberRepo.find({ order: { createdAt: 'DESC' }, take: 200 }),
      this.newsletterCampaignRepo.find({ order: { createdAt: 'DESC' }, take: 100 }),
    ]);
    return {
      activeSubscribers,
      unsubscribedSubscribers,
      subscribers: subscribers.map(({ id, email, status, source, createdAt, unsubscribedAt }) => ({ id, email, status, source, createdAt, unsubscribedAt })),
      campaigns,
      emailDeliveryConfigured: this.notifications.isEmailDeliveryConfigured(),
    };
  }

  async campaigns() {
    return this.newsletterCampaignRepo.find({ order: { createdAt: 'DESC' }, take: 100 });
  }

  async createCampaign(dto: { subject: string; body: string }) {
    const campaign = this.newsletterCampaignRepo.create({ subject: dto.subject.trim(), body: dto.body.trim(), status: 'draft', recipientCount: 0, sentAt: null });
    return this.newsletterCampaignRepo.save(campaign);
  }

  async updateCampaign(id: string, dto: { subject: string; body: string }) {
    const campaign = await this.newsletterCampaignRepo.findOne({ where: { id } });
    if (!campaign) throw new NotFoundException('Campaign not found.');
    if (campaign.status !== 'draft') throw new BadRequestException('Only draft campaigns can be edited.');
    campaign.subject = dto.subject.trim();
    campaign.body = dto.body.trim();
    return this.newsletterCampaignRepo.save(campaign);
  }

  async queueCampaign(id: string) {
    if (!this.notifications.isEmailDeliveryConfigured()) throw new ServiceUnavailableException('Email delivery is not configured. Configure SES or SMTP before sending a campaign.');
    const campaign = await this.newsletterCampaignRepo.findOne({ where: { id } });
    if (!campaign) throw new NotFoundException('Campaign not found.');
    if (campaign.status !== 'draft') throw new BadRequestException('Only draft campaigns can be queued.');
    const audience = await this.newsletterSubscriberRepo.find({ where: { status: 'active' }, order: { createdAt: 'ASC' }, take: 10000 });
    if (!audience.length) throw new BadRequestException('There are no opted-in newsletter subscribers yet.');
    let queued = 0;
    try {
      for (const subscriber of audience) {
        await this.notifications.queueNewsletterCampaign(subscriber.email, campaign.subject, campaign.body, subscriber.unsubscribeToken);
        queued += 1;
      }
      campaign.status = 'queued';
      campaign.recipientCount = queued;
      campaign.sentAt = new Date();
      return await this.newsletterCampaignRepo.save(campaign);
    } catch (error) {
      campaign.status = 'failed';
      campaign.recipientCount = queued;
      await this.newsletterCampaignRepo.save(campaign);
      throw new ServiceUnavailableException(`Campaign queue stopped after ${queued} of ${audience.length} messages. Check delivery status before retrying.`);
    }
  }

  assertAdmin(email: string) {
    const admins = (this.config.get<string>('admin.emails') ?? '')
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean);
    if (!admins.includes(email.toLowerCase())) {
      throw new ForbiddenException('Admin access required.');
    }
  }

  async summary() {
    const [users, activeUsers, trialUsers, activeSubscriptions, incompleteSubscriptions, teamAccounts] = await Promise.all([
      this.userRepo.count(),
      this.userRepo.count({ where: { isActive: true } }),
      this.userRepo.count({ where: { emailVerified: false } }),
      this.subscriptionRepo.count({ where: { status: 'active' } }),
      this.subscriptionRepo.count({ where: { status: 'incomplete' } }),
      this.teamsService.listAccounts(100),
    ]);
    const [signupTrend, subscriptionTrend] = await Promise.all([
      this.monthlyCountSeries('users'),
      this.monthlyCountSeries('subscriptions'),
    ]);

    const revenueRows = await this.subscriptionRepo
      .createQueryBuilder('subscription')
      .select('subscription.plan', 'plan')
      .addSelect('subscription.billing', 'billing')
      .addSelect('COUNT(*)', 'count')
      .where('subscription.status = :status', { status: 'active' })
      .groupBy('subscription.plan')
      .addGroupBy('subscription.billing')
      .getRawMany<{ plan: string; billing: string; count: string }>();

    return {
      users,
      activeUsers,
      unverifiedUsers: trialUsers,
      activeSubscriptions,
      incompleteSubscriptions,
      teamAccounts: teamAccounts.length,
      activeTeamAccounts: teamAccounts.filter((team) => team.status === 'active').length,
      teamSeats: teamAccounts.reduce((sum, team) => sum + Number(team.seatCount || 0), 0),
      teamUsedSeats: teamAccounts.reduce((sum, team) => sum + Number(team.usedSeats || 0), 0),
      teamMrr: teamAccounts
        .filter((team) => team.status === 'active')
        .reduce((sum, team) => sum + Number(team.monthlyAmount || 0), 0),
      subscriptionMix: revenueRows.map((row) => ({
        plan: row.plan,
        billing: row.billing,
        count: Number(row.count),
      })),
      signupTrend,
      subscriptionTrend,
    };
  }

  async users(limit = 50) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const users = await this.userRepo.find({
      order: { createdAt: 'DESC' },
      take: safeLimit,
    });
    return users.map((user) => ({
      id: user.id,
      email: user.email,
      fname: user.fname,
      lname: user.lname,
      initials: user.initials,
      emailVerified: user.emailVerified,
      isActive: user.isActive,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    }));
  }

  async userEntitlements(userId: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    const entitlements = await this.paymentsService.getEntitlements(userId);
    return {
      user: {
        id: user.id,
        email: user.email,
        fname: user.fname,
        lname: user.lname,
        emailVerified: user.emailVerified,
        isActive: user.isActive,
      },
      ...entitlements,
    };
  }

  async updateUserFeatureOverrides(userId: string, dto: AdminUpdateFeatureOverridesDto) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    const allow = this.uniqueFeatures(dto.allow ?? []);
    const deny = this.uniqueFeatures(dto.deny ?? []).filter((feature) => !allow.includes(feature));
    user.featureOverrides = { allow, deny };
    await this.userRepo.save(user);
    return this.userEntitlements(userId);
  }

  async updatePlanFeatures(plan: AccessPlan, dto: AdminUpdatePlanFeaturesDto) {
    if (!ACCESS_PLANS.includes(plan)) throw new NotFoundException('Plan not found');
    return this.paymentsService.updatePlanFeatures(plan, dto.features ?? []);
  }

  async updateTeamPlan(plan: TeamPlanKey, dto: { monthlyPriceCents: number; annualPriceCents: number; minSeats: number; maxSeats: number; features: FeatureKey[]; stripePriceMonthlyId?: string | null; stripePriceAnnualId?: string | null }) {
    return this.paymentsService.updateTeamPlanCatalog(plan, dto);
  }

  async teams(limit = 50) {
    return this.teamsService.listAccounts(limit);
  }

  async teamPortal(teamId?: string) {
    return this.teamsService.getPortal(teamId);
  }

  async updateTeam(teamId: string, dto: UpdateTeamAccountDto) {
    return this.teamsService.updateAccount(teamId, dto);
  }

  async subscriptions(limit = 50) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const subscriptions = await this.subscriptionRepo.find({
      order: { createdAt: 'DESC' },
      take: safeLimit,
    });
    return Promise.all(subscriptions.map(async (subscription) => ({
      ...subscription,
      entitlements: subscription.userId
        ? await this.paymentsService.getEntitlements(subscription.userId)
        : null,
    })));
  }

  async updateSubscription(id: string, dto: AdminUpdateSubscriptionDto) {
    const subscription = await this.subscriptionRepo.findOne({ where: { id } });
    if (!subscription) throw new NotFoundException('Subscription not found');
    const providerManaged = subscription.paymentProvider !== 'admin' && Boolean(subscription.stripeSubscriptionId || subscription.paypalSubscriptionId);
    if (providerManaged && (
      (dto.plan !== undefined && dto.plan !== subscription.plan) ||
      (dto.billing !== undefined && dto.billing !== subscription.billing) ||
      (dto.status !== undefined && dto.status !== subscription.status) ||
      dto.currentPeriodEnd !== undefined
    )) {
      throw new BadRequestException('This subscription is managed by its payment provider. Update it in Stripe or PayPal; webhook events will sync app access.');
    }
    if (dto.plan !== undefined) subscription.plan = dto.plan;
    if (dto.billing !== undefined) subscription.billing = dto.billing;
    if (dto.status !== undefined) subscription.status = dto.status;
    if (dto.currentPeriodEnd !== undefined) subscription.currentPeriodEnd = new Date(dto.currentPeriodEnd);
    const saved = await this.subscriptionRepo.save(subscription);
    return {
      subscription: saved,
      entitlements: saved.userId ? await this.paymentsService.getEntitlements(saved.userId) : null,
    };
  }

  async upsertUserSubscription(userId: string, dto: AdminUpsertUserSubscriptionDto) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    let subscription = await this.subscriptionRepo.findOne({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
    if (!subscription) {
      subscription = this.subscriptionRepo.create({
        userId,
        email: user.email,
        name: [user.fname, user.lname].filter(Boolean).join(' ') || user.email,
        plan: dto.plan ?? 'pro',
        billing: dto.billing ?? 'monthly',
        status: dto.status ?? 'active',
        paymentProvider: 'admin',
        stripeCustomerId: null,
        stripeSubscriptionId: null,
        stripePriceId: null,
        paypalSubscriptionId: null,
        paypalPlanId: null,
        currentPeriodEnd: dto.currentPeriodEnd ? new Date(dto.currentPeriodEnd) : null,
      });
    } else {
      if (dto.plan !== undefined) subscription.plan = dto.plan;
      if (dto.billing !== undefined) subscription.billing = dto.billing;
      if (dto.status !== undefined) subscription.status = dto.status;
      if (dto.currentPeriodEnd !== undefined) subscription.currentPeriodEnd = new Date(dto.currentPeriodEnd);
    }
    const saved = await this.subscriptionRepo.save(subscription);
    return {
      subscription: saved,
      entitlements: await this.paymentsService.getEntitlements(userId),
    };
  }

  private uniqueFeatures(features: FeatureKey[]): FeatureKey[] {
    return [...new Set(features)].filter((feature) => FEATURE_KEYS.includes(feature));
  }

  async revenue() {
    const rows = await this.subscriptionRepo
      .createQueryBuilder('subscription')
      .select('subscription.plan', 'plan')
      .addSelect('subscription.billing', 'billing')
      .addSelect('subscription.paymentProvider', 'provider')
      .addSelect('subscription.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('subscription.plan')
      .addGroupBy('subscription.billing')
      .addGroupBy('subscription.paymentProvider')
      .addGroupBy('subscription.status')
      .getRawMany<{ plan: string; billing: string; provider: string; status: string; count: string }>();

    return rows.map((row) => ({
      plan: row.plan,
      billing: row.billing,
      provider: row.provider ?? 'stripe',
      status: row.status,
      count: Number(row.count),
    }));
  }

  async events(limit = 50) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const [users, subscriptions, teams] = await Promise.all([
      this.userRepo.find({ order: { createdAt: 'DESC' }, take: Math.ceil(safeLimit / 2) }),
      this.subscriptionRepo.find({ order: { createdAt: 'DESC' }, take: Math.ceil(safeLimit / 2) }),
      this.teamsService.listAccounts(Math.ceil(safeLimit / 3)),
    ]);

    return [
      ...users.map((user) => ({
        type: 'user.created',
        actor: user.email,
        message: `User account created: ${user.email}`,
        createdAt: user.createdAt,
      })),
      ...subscriptions.map((subscription) => ({
        type: 'subscription.created',
        actor: subscription.email,
        message: `${subscription.paymentProvider ?? 'stripe'} ${subscription.plan} ${subscription.billing} subscription is ${subscription.status}`,
        createdAt: subscription.createdAt,
      })),
      ...teams.map((team) => ({
        type: 'team.account',
        actor: team.adminEmail,
        message: `${team.companyName} team account is ${team.status} with ${team.seatCount} seats`,
        createdAt: team.createdAt,
      })),
    ]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, safeLimit);
  }

  async system() {
    const checks: Record<string, string> = {};
    try {
      await this.dataSource.query('SELECT 1');
      checks.postgres = 'ok';
    } catch {
      checks.postgres = 'error';
    }

    const paymentEnvironment = this.paymentEnv.getActiveEnvironment();

    return {
      status: Object.values(checks).every((check) => check === 'ok') ? 'ok' : 'degraded',
      checks,
      environment: this.config.get<string>('app.nodeEnv') ?? process.env.NODE_ENV ?? 'unknown',
      apiPrefix: this.config.get<string>('app.apiPrefix') ?? 'api/v1',
      frontendUrl: this.config.get<string>('app.frontendUrl') ?? '',
      paymentEnvironment: paymentEnvironment.active,
      payments: {
        stripe: paymentEnvironment.stripe,
        paypal: paymentEnvironment.paypal,
      },
      adminEmailsConfigured: Boolean(this.config.get<string>('admin.emails')),
      timestamp: new Date().toISOString(),
    };
  }

  setPaymentEnvironment(mode: PaymentEnvironmentMode) {
    return this.paymentEnv.setActiveEnvironment(mode);
  }

  async section(section: string) {
    const normalized = section.trim().toLowerCase();
    const [summary, revenue, system] = await Promise.all([
      this.summary(),
      this.revenue(),
      this.system(),
    ]);
    const mrr = revenue
      .filter((row) => row.status === 'active')
      .reduce((sum, row) => sum + this.planMrr(row.plan, row.billing) * row.count, 0);
    const totalMrr = mrr + summary.teamMrr;

    switch (normalized) {
      case 'dashboard':
        return {
          section: normalized,
          connected: true,
          title: 'Dashboard',
          metrics: [
            { label: 'Total users', value: summary.users },
            { label: 'Active users', value: summary.activeUsers },
            { label: 'Active subscriptions', value: summary.activeSubscriptions },
            { label: 'MRR estimate', value: totalMrr, format: 'currency' },
          ],
          tables: [
            { title: 'Subscription mix', columns: ['Plan', 'Billing', 'Count'], rows: summary.subscriptionMix.map((row) => [row.plan, row.billing, row.count]) },
          ],
        };
      case 'revenue':
      case 'investor':
      case 'unit-economics':
        return {
          section: normalized,
          connected: true,
          title: normalized === 'revenue' ? 'Revenue' : 'Financial Overview',
          metrics: [
            { label: 'MRR estimate', value: totalMrr, format: 'currency' },
            { label: 'ARR run rate', value: totalMrr * 12, format: 'currency' },
            { label: 'Active subscriptions', value: summary.activeSubscriptions },
            { label: 'Team MRR', value: summary.teamMrr, format: 'currency' },
          ],
          tables: [
            { title: 'Revenue by plan/provider', columns: ['Plan', 'Billing', 'Provider', 'Status', 'Count'], rows: revenue.map((row) => [row.plan, row.billing, row.provider, row.status, row.count]) },
          ],
        };
      case 'teams': {
        const teams = await this.teamsService.listAccounts(100);
        return {
          section: normalized,
          connected: true,
          title: 'Teams',
          metrics: [
            { label: 'Team accounts', value: teams.length },
            { label: 'Active teams', value: teams.filter((team) => team.status === 'active').length },
            { label: 'Seats sold', value: teams.reduce((sum, team) => sum + Number(team.seatCount || 0), 0) },
            { label: 'Team MRR', value: teams.filter((team) => team.status === 'active').reduce((sum, team) => sum + Number(team.monthlyAmount || 0), 0), format: 'currency' },
          ],
          tables: [
            {
              title: 'Team accounts',
              columns: ['Company', 'Admin', 'Plan', 'Status', 'Seats', 'Active', 'Pending', 'MRR', 'Created'],
              rows: teams.map((team) => [
                team.companyName,
                `${team.adminName} <${team.adminEmail}>`,
                team.plan,
                team.status,
                `${team.usedSeats}/${team.seatCount}`,
                team.activeMembers,
                team.pendingInvites,
                `$${Number(team.monthlyAmount || 0).toLocaleString()}`,
                team.createdAt,
              ]),
            },
          ],
        };
      }
      case 'users':
        return {
          section: normalized,
          connected: true,
          title: 'User Management',
          metrics: [
            { label: 'Total users', value: summary.users },
            { label: 'Active users', value: summary.activeUsers },
            { label: 'Unverified users', value: summary.unverifiedUsers },
            { label: 'Admin allowlist', value: system.adminEmailsConfigured ? 'Configured' : 'Missing' },
          ],
          tables: [
            { title: 'Recent users', columns: ['Email', 'Name', 'Verified', 'Active', 'Created'], rows: (await this.users(25)).map((user) => [user.email, [user.fname, user.lname].filter(Boolean).join(' ') || user.initials || '-', user.emailVerified ? 'Yes' : 'No', user.isActive ? 'Active' : 'Disabled', user.createdAt]) },
          ],
        };
      case 'subscriptions':
        return {
          section: normalized,
          connected: true,
          title: 'Subscriptions & Pricing',
          metrics: [
            { label: 'Active', value: summary.activeSubscriptions },
            { label: 'Incomplete', value: summary.incompleteSubscriptions },
            { label: 'Stripe configured', value: system.payments.stripe.configured ? 'Yes' : 'No' },
            { label: 'PayPal configured', value: system.payments.paypal.configured ? 'Yes' : 'No' },
          ],
          tables: [
            { title: 'Recent subscriptions', columns: ['Email', 'Plan', 'Billing', 'Status', 'Provider', 'Created'], rows: (await this.subscriptions(25)).map((sub) => [sub.email, sub.plan, sub.billing, sub.status, sub.paymentProvider ?? 'stripe', sub.createdAt]) },
          ],
        };
      case 'health':
      case 'settings':
        return {
          section: normalized,
          connected: true,
          title: normalized === 'health' ? 'System Health' : 'Settings',
          metrics: [
            { label: 'System status', value: system.status },
            { label: 'Postgres', value: system.checks.postgres ?? 'unknown' },
            { label: 'Stripe', value: system.payments.stripe.configured ? 'Configured' : 'Missing' },
            { label: 'PayPal', value: system.payments.paypal.configured ? 'Configured' : 'Missing' },
          ],
          tables: [
            { title: 'Runtime configuration', columns: ['Key', 'Value'], rows: [['Environment', system.environment], ['API prefix', system.apiPrefix], ['Frontend URL', system.frontendUrl], ['Admin allowlist', system.adminEmailsConfigured ? 'Configured' : 'Missing']] },
          ],
        };
      case 'events':
        return {
          section: normalized,
          connected: true,
          title: 'Event Log',
          metrics: [
            { label: 'Total users', value: summary.users },
            { label: 'Subscriptions', value: summary.activeSubscriptions + summary.incompleteSubscriptions },
            { label: 'System status', value: system.status },
            { label: 'Last refresh', value: new Date().toISOString() },
          ],
          tables: [
            { title: 'Recent events', columns: ['Time', 'Type', 'Actor', 'Message'], rows: (await this.events(50)).map((event) => [event.createdAt, event.type, event.actor, event.message]) },
          ],
        };
      case 'funnel':
      case 'engagement':
      case 'behavior':
        return this.productAnalyticsSection(normalized, summary);
      case 'newsletter':
      case 'campaigns':
      case 'social':
      case 'paid-ads':
        return this.marketingSection(normalized, summary, totalMrr);
      case 'ai-features':
      case 'ai-logs':
        const featureCatalog = await this.paymentsService.getFeatureCatalog();
        const aiFeatureRows = [
          ['AI assistant', 'ai_recommendations', this.config.get<string>('ai.anthropicApiKey') ? 'Connected' : 'Calculated fallback'],
          ['Receipt Logging', 'receipt_ocr', 'Live module: /receipt-logging'],
          ['Couples Mode', 'couples_household', 'Live module: /couples'],
          ['True Cost Converter', 'true_cost_full', 'Live module: /true-cost'],
          ['Bill Calendar', 'bill_calendar', 'Live module: /bill-calendar'],
        ];
        return {
          section: normalized,
          connected: true,
          title: normalized === 'ai-features' ? 'AI Feature Manager' : 'AI Usage Logs',
          metrics: [
            { label: 'Anthropic key', value: this.config.get<string>('ai.anthropicApiKey') ? 'Configured' : 'Missing' },
            { label: 'Fallback mode', value: this.config.get<string>('ai.anthropicApiKey') ? 'Off' : 'On' },
            { label: 'Active users', value: summary.activeUsers },
            { label: 'Feature catalog', value: `${featureCatalog.features.length} features` },
          ],
          tables: [
            { title: 'Dynamic feature modules', columns: ['Capability', 'Entitlement key', 'Status'], rows: aiFeatureRows },
            { title: 'Plan feature counts', columns: ['Plan', 'Enabled features'], rows: Object.entries(featureCatalog.plans).map(([plan, features]) => [plan, String(features.length)]) },
          ],
        };
      default:
        return {
          section: normalized,
          connected: false,
          title: this.titleize(normalized),
          metrics: [
            { label: 'Status', value: 'Not connected' },
            { label: 'Live data policy', value: 'No demo data in live mode' },
          ],
          tables: [
            { title: 'Backend work needed', columns: ['Item', 'Status'], rows: [['Database entity', 'Missing'], ['Admin API', 'Placeholder only'], ['Audit-safe actions', 'Missing']] },
          ],
        };
    }
  }

  async exportSectionCsv(section: string) {
    const data = await this.section(section);
    const rows: Array<Array<string | number | boolean | Date | null | undefined>> = [
      ['Section', data.title || data.section],
      ['Connected', data.connected ? 'yes' : 'no'],
      [],
      ['Metric', 'Value'],
      ...((data.metrics || []).map((metric) => [metric.label, metric.value])),
      [],
    ];

    for (const table of data.tables || []) {
      rows.push([table.title]);
      rows.push(table.columns || []);
      for (const row of table.rows || []) rows.push(row);
      rows.push([]);
    }

    return rows.map((row) => row.map((cell) => this.csvCell(cell)).join(',')).join('\n');
  }

  private async productAnalyticsSection(section: string, summary: Awaited<ReturnType<AdminService['summary']>>) {
    const [entries, goals, plaidItems, entries30] = await Promise.all([
      this.safeCount('entries'),
      this.safeCount('goals'),
      this.safeCount('plaid_items'),
      this.safeScalar(
        `SELECT COUNT(*)::int AS count FROM entries WHERE created_at >= NOW() - INTERVAL '30 days'`,
        'count',
      ),
    ]);

    return {
      section,
      connected: true,
      title: this.titleize(section),
      metrics: [
        { label: 'Total entries', value: entries },
        { label: 'Entries 30d', value: entries30 },
        { label: 'Goals', value: goals },
        { label: 'Linked banks', value: plaidItems },
      ],
      tables: [
        { title: 'Product usage', columns: ['Metric', 'Value'], rows: [['Total users', summary.users], ['Active users', summary.activeUsers], ['Transaction entries', entries], ['Goals created', goals], ['Plaid items', plaidItems]] },
      ],
      charts: section === 'funnel'
        ? [{ title: 'New account signups', subtitle: 'Monthly account creation trend from the live database. Conversion events are not tracked yet.', series: summary.signupTrend, color: '#1D9E75' }]
        : [],
    };
  }

  private async marketingSection(
    section: string,
    summary: Awaited<ReturnType<AdminService['summary']>>,
    totalMrr: number,
  ) {
    const [newUsers30, activeSubs30, newTeams30] = await Promise.all([
      this.safeScalar(
        `SELECT COUNT(*)::int AS count FROM users WHERE created_at >= NOW() - INTERVAL '30 days'`,
        'count',
      ),
      this.safeScalar(
        `SELECT COUNT(*)::int AS count FROM subscriptions WHERE created_at >= NOW() - INTERVAL '30 days' AND status IN ('active','trialing')`,
        'count',
      ),
      this.safeScalar(
        `SELECT COUNT(*)::int AS count FROM team_accounts WHERE created_at >= NOW() - INTERVAL '30 days'`,
        'count',
      ),
    ]);
    return {
      section,
      connected: true,
      title: this.titleize(section),
      metrics: [
        { label: 'New account signups (30d)', value: newUsers30 },
        { label: 'New subscriptions (30d)', value: activeSubs30 },
        { label: 'New team accounts (30d)', value: newTeams30 },
        { label: 'Current MRR estimate', value: totalMrr, format: 'currency' },
      ],
      tables: [
        {
          title: 'Marketing source of truth',
          columns: ['Metric', 'Live value'],
          rows: [
            ['Total users', summary.users],
            ['Active individual subscriptions', summary.activeSubscriptions],
            ['Team accounts', summary.teamAccounts],
            ['Team seats sold', summary.teamSeats],
            ['Team seats used', summary.teamUsedSeats],
          ],
        },
      ],
      charts: [],
      note: section === 'social' || section === 'paid-ads'
        ? 'Social and advertising accounts are not connected. Followers, impressions, spend, clicks, and ROAS are unavailable until a provider integration is configured.'
        : 'Newsletter subscribers and campaign drafts are managed in the Newsletter and Campaigns sections. Email opens and clicks are not tracked.',
    };
  }

  private planMrr(plan: string, billing: string) {
    const prices: Record<string, Record<string, number>> = {
      pro: { monthly: 4, annual: 3 },
      premium: { monthly: 8, annual: 6 },
      enterprise: { monthly: 12, annual: 12 },
      free: { monthly: 0, annual: 0 },
    };
    return prices[plan]?.[billing] ?? prices[plan]?.monthly ?? 0;
  }

  private csvCell(value: string | number | boolean | Date | null | undefined) {
    const text = value instanceof Date ? value.toISOString() : String(value ?? '');
    return `"${text.replace(/"/g, '""')}"`;
  }

  private async safeCount(table: string) {
    try {
      const rows = await this.dataSource.query<Array<{ count: string | number }>>(`SELECT COUNT(*) AS count FROM ${table}`);
      return Number(rows[0]?.count ?? 0);
    } catch {
      return 0;
    }
  }

  private async safeScalar(sql: string, field: string) {
    try {
      const rows = await this.dataSource.query<Array<Record<string, string | number>>>(sql);
      return Number(rows[0]?.[field] ?? 0);
    } catch {
      return 0;
    }
  }

  private async monthlyCountSeries(table: 'users' | 'subscriptions') {
    try {
      return await this.dataSource.query<Array<{ label: string; value: number | string }>>(`
        WITH months AS (
          SELECT date_trunc('month', CURRENT_DATE) - (n || ' months')::interval AS month_start
          FROM generate_series(5, 0, -1) AS n
        )
        SELECT to_char(months.month_start, 'Mon') AS label,
          COUNT(${table}.id)::int AS value
        FROM months
        LEFT JOIN ${table} ON ${table}.created_at >= months.month_start
          AND ${table}.created_at < months.month_start + interval '1 month'
        GROUP BY months.month_start
        ORDER BY months.month_start
      `).then((rows) => rows.map((row) => ({ label: String(row.label), value: Number(row.value) })));
    } catch {
      return [];
    }
  }

  private titleize(value: string) {
    return value
      .split('-')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }
}
