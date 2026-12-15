import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { PlanFeature } from './plan-feature.entity';
import { PaymentEnvironmentService } from './payment-environment.service';
import { PaymentsService } from './payments.service';
import { Subscription } from './subscription.entity';
import { User } from '../users/user.entity';
import { TeamAccount } from '../teams/team-account.entity';
import { TeamMember } from '../teams/team-member.entity';
import { TeamPlanCatalog } from './team-plan.entity';
import { BillingInvoicesService } from './billing-invoices.service';

const repo = () => ({
  find: jest.fn().mockResolvedValue([]),
  findOne: jest.fn(),
  create: jest.fn((value) => value),
  save: jest.fn((value) => Promise.resolve(value)),
  update: jest.fn(),
});

describe('PaymentsService', () => {
  let service: PaymentsService;
  let subscriptions: ReturnType<typeof repo>;
  let users: ReturnType<typeof repo>;
  let planFeatures: ReturnType<typeof repo>;
  let teamPlans: ReturnType<typeof repo>;
  let config: { get: jest.Mock };

  beforeEach(async () => {
    const values: Record<string, unknown> = {
      'stripe.publishableKey': 'pk_test',
      'stripe.secretKey': 'sk_test',
      'stripe.webhookSecret': 'whsec_test',
      'stripe.prices.pro.monthly': 'price_pro_monthly',
      'stripe.prices.pro.annual': 'price_pro_annual',
      'stripe.prices.premium.monthly': 'price_premium_monthly',
      'stripe.prices.premium.annual': 'price_premium_annual',
      'stripe.amounts.pro.monthly': 400,
      'stripe.amounts.pro.annual': 3600,
      'stripe.amounts.premium.monthly': 800,
      'stripe.amounts.premium.annual': 7200,
    };
    config = { get: jest.fn((key: string) => values[key]) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: ConfigService, useValue: config },
        PaymentEnvironmentService,
        { provide: getRepositoryToken(Subscription), useFactory: repo },
        { provide: getRepositoryToken(User), useFactory: repo },
        { provide: getRepositoryToken(PlanFeature), useFactory: repo },
        { provide: getRepositoryToken(TeamAccount), useFactory: repo },
        { provide: getRepositoryToken(TeamMember), useFactory: repo },
        { provide: getRepositoryToken(TeamPlanCatalog), useFactory: repo },
        { provide: BillingInvoicesService, useValue: { issue: jest.fn().mockResolvedValue({}) } },
      ],
    }).compile();
    service = module.get(PaymentsService);
    subscriptions = module.get(getRepositoryToken(Subscription));
    users = module.get(getRepositoryToken(User));
    planFeatures = module.get(getRepositoryToken(PlanFeature));
    teamPlans = module.get(getRepositoryToken(TeamPlanCatalog));
  });

  it('returns server-configured prices', async () => {
    const result = await service.getPublicConfig();
    expect(result.configured).toBe(true);
    expect(result.plans.premium.annual).toBe(72);
  });

  it('keeps team plan features and seat limits in the editable team catalog', async () => {
    const catalog = await service.getTeamPlanCatalog();
    expect(catalog.starter.minSeats).toBe(1);
    expect(catalog.growth.maxSeats).toBe(99);
    expect(catalog.growth.features).toContain('bill_calendar');
    teamPlans.find.mockResolvedValue([{ plan: 'starter', monthlyPriceCents: 1500, annualPriceCents: 15000, minSeats: 2, maxSeats: 20, features: ['core_app'] }]);
    const updated = await service.updateTeamPlanCatalog('starter', {
      monthlyPriceCents: 1500,
      annualPriceCents: 15000,
      minSeats: 2,
      maxSeats: 20,
      features: ['core_app'],
    });
    expect(teamPlans.save).toHaveBeenCalledWith(expect.objectContaining({ plan: 'starter', monthlyPriceCents: 1500, minSeats: 2 }));
    expect(updated.teamPlans.starter).toEqual(expect.objectContaining({ minSeats: 2, maxSeats: 20, features: ['core_app'] }));
  });

  it('returns an active entitlement for a paid user', async () => {
    subscriptions.findOne.mockResolvedValue({
      status: 'active',
      plan: 'premium',
      billing: 'annual',
      paymentProvider: 'stripe',
      currentPeriodEnd: new Date('2027-01-01'),
    });
    users.findOne.mockResolvedValue({ trialEndsAt: new Date('2026-01-01') });

    const result = await service.getCurrentSubscription('u1');
    expect(result.plan).toBe('premium');
    expect(result.status).toBe('active');
  });

  it('keeps Stripe trialing subscriptions on their paid plan', async () => {
    subscriptions.findOne.mockResolvedValue({
      status: 'trialing',
      plan: 'premium',
      billing: 'annual',
      paymentProvider: 'stripe',
    });
    users.findOne.mockResolvedValue({ trialEndsAt: new Date('2026-01-01') });

    const result = await service.getCurrentSubscription('u1');
    expect(result.plan).toBe('premium');
    expect(result.status).toBe('trialing');
  });

  it('syncs plan, billing period, and scheduled cancellation from Stripe price updates', async () => {
    await (service as any).syncSubscription({
      id: 'sub_test',
      status: 'active',
      cancel_at_period_end: true,
      current_period_end: 1_800_000_000,
      items: { data: [{ price: { id: 'price_premium_annual' } }] },
    });

    expect(subscriptions.update).toHaveBeenCalledWith(
      { stripeSubscriptionId: 'sub_test' },
      expect.objectContaining({
        status: 'active',
        plan: 'premium',
        billing: 'annual',
        cancelAtPeriodEnd: true,
      }),
    );
  });

  it('uses the server trial when there is no active subscription', async () => {
    subscriptions.findOne.mockResolvedValue(null);
    users.findOne.mockResolvedValue({ trialEndsAt: new Date(Date.now() + 60_000) });

    const result = await service.getCurrentSubscription('u1');
    expect(result.plan).toBe('trial');
    expect(result.status).toBe('trialing');
  });

  it('keeps incomplete checkout subscriptions separate from active paid access', async () => {
    subscriptions.findOne.mockResolvedValue({
      status: 'incomplete',
      plan: 'pro',
      billing: 'monthly',
      paymentProvider: 'stripe',
      currentPeriodEnd: new Date('2026-02-01'),
    });
    users.findOne.mockResolvedValue({ trialEndsAt: new Date(Date.now() + 60_000) });

    const result = await service.getCurrentSubscription('u1');
    expect(result.plan).toBe('trial');
    expect(result.status).toBe('trialing');
    expect(result.subscription).toEqual(expect.objectContaining({
      plan: 'pro',
      status: 'incomplete',
      provider: 'stripe',
    }));
  });

  it('returns feature entitlements for the current plan', async () => {
    subscriptions.findOne.mockResolvedValue({
      status: 'active',
      plan: 'pro',
      billing: 'monthly',
      paymentProvider: 'stripe',
    });
    users.findOne.mockResolvedValue({ trialEndsAt: new Date('2026-01-01') });

    const result = await service.getEntitlements('u1');
    expect(result.plan).toBe('pro');
    expect(result.features.budget.allowed).toBe(true);
    expect(result.features.couples_household.allowed).toBe(false);
  });

  it('uses admin-updated plan features for entitlement access', async () => {
    planFeatures.find.mockResolvedValue([{ plan: 'pro', features: ['budget', 'couples_household'] }]);
    subscriptions.findOne.mockResolvedValue({
      status: 'active',
      plan: 'pro',
      billing: 'monthly',
      paymentProvider: 'stripe',
    });
    users.findOne.mockResolvedValue({ trialEndsAt: new Date('2026-01-01') });

    const result = await service.getEntitlements('u1');
    expect(result.features.income.allowed).toBe(false);
    expect(result.features.couples_household.allowed).toBe(true);
  });

  it('keeps the free core feature set available after trial expiry', async () => {
    subscriptions.findOne.mockResolvedValue(null);
    users.findOne.mockResolvedValue({ trialEndsAt: new Date(Date.now() - 60_000) });

    const result = await service.getEntitlements('u1');
    expect(result.plan).toBe('free');
    expect(result.features.core_app.allowed).toBe(true);
    expect(result.features.income.allowed).toBe(true);
    expect(result.features.budget.allowed).toBe(true);
    expect(result.features.entries.allowed).toBe(true);
    expect(result.features.ai_recommendations.allowed).toBe(false);
    expect(result.features.true_cost_full.allowed).toBe(false);
  });

  it('blocks paid features during zero-dollar trial access', async () => {
    subscriptions.findOne.mockResolvedValue(null);
    users.findOne.mockResolvedValue({ trialEndsAt: new Date(Date.now() + 60_000) });

    const result = await service.getFeatureAccess('u1', 'couples_household');
    expect(result.plan).toBe('trial');
    expect(result.allowed).toBe(false);
    expect(result.requiredPlans).toEqual(['premium', 'enterprise']);
  });

  it('does not confirm a Stripe subscription until Stripe reports it active', async () => {
    subscriptions.findOne.mockResolvedValue({
      id: 'sub-row-1',
      userId: 'user-1',
      stripeSubscriptionId: 'sub_test',
      plan: 'pro',
      billing: 'monthly',
      status: 'incomplete',
    });
    jest.spyOn(service as any, 'stripeGet').mockResolvedValue({ id: 'sub_test', status: 'incomplete' });

    await expect(service.confirmStripeSubscription({
      id: 'user-1',
      email: 'test@example.com',
      fname: 'Test',
      lname: null,
    } as User, { subscriptionId: 'sub_test' })).rejects.toThrow('Payment is not active yet');
    expect(subscriptions.update).toHaveBeenCalledWith(
      { id: 'sub-row-1' },
      expect.objectContaining({ status: 'incomplete' }),
    );
  });

  it('does not confirm a PayPal subscription while approval is pending', async () => {
    config.get.mockImplementation((key: string) => ({
      'paypal.plans.pro.monthly': 'P-PLAN',
    })[key]);
    jest.spyOn(service as any, 'paypalGet').mockResolvedValue({
      id: 'I-PENDING',
      plan_id: 'P-PLAN',
      status: 'APPROVAL_PENDING',
    });

    await expect(service.confirmPaypalSubscription({
      id: 'user-1',
      email: 'test@example.com',
      fname: 'Test',
      lname: null,
    } as User, {
      subscriptionId: 'I-PENDING',
      plan: 'pro',
      billing: 'monthly',
      email: 'ignored@example.com',
      name: 'Ignored',
    })).rejects.toThrow('Please wait until it is active');
    expect(subscriptions.save).not.toHaveBeenCalled();
  });

  it('rejects expired Stripe webhook signatures', async () => {
    config.get.mockImplementation((key: string) => key === 'stripe.webhookSecret' ? 'secret' : undefined);
    const payload = Buffer.from(JSON.stringify({ type: 'test', data: { object: {} } }));
    await expect(service.handleWebhook(payload, 't=1,v1=00')).rejects.toThrow('Expired Stripe signature');
  });
});
