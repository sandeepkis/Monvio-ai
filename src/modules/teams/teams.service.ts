import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { In, Repository } from 'typeorm';
import { BulkInviteTeamMembersDto, ConfirmTeamCheckoutDto, CreateTeamCheckoutDto, CreateTeamLeadDto, InviteTeamMemberDto, UpdateTeamAccountDto, UpdateTeamSeatsDto, UpdateTeamSettingsDto } from './teams.dto';
import { TeamAccount, TeamBilling, TeamPlan } from './team-account.entity';
import { TeamMember } from './team-member.entity';
import { User } from '../users/user.entity';
import { PaymentEnvironmentService } from '../payments/payment-environment.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TeamPlanCatalog } from '../payments/team-plan.entity';
import { FeatureKey } from '../payments/feature-access';
import { BillingInvoicesService } from '../payments/billing-invoices.service';

@Injectable()
export class TeamsService {
  private readonly logger = new Logger(TeamsService.name);
  constructor(
    @InjectRepository(TeamAccount) private readonly teamRepo: Repository<TeamAccount>,
    @InjectRepository(TeamMember) private readonly memberRepo: Repository<TeamMember>,
    private readonly config: ConfigService,
    private readonly paymentEnv: PaymentEnvironmentService,
    private readonly notifications: NotificationsService,
    @InjectRepository(TeamPlanCatalog) private readonly teamPlanRepo: Repository<TeamPlanCatalog>,
    private readonly billingInvoices: BillingInvoicesService,
  ) {}

  async listPlanCatalog() {
    const rows = await this.teamPlanRepo.find();
    const environment = this.paymentEnv.getActiveEnvironment().active;
    const defaults: Record<TeamPlan, Partial<TeamPlanCatalog>> = {
      starter: { monthlyPriceCents: 1200, annualPriceCents: 9600, testStripePriceMonthlyId: null, testStripePriceAnnualId: null, liveStripePriceMonthlyId: null, liveStripePriceAnnualId: null, minSeats: 1, maxSeats: 24, features: ['core_app', 'income', 'budget', 'entries', 'streak', 'goals', 'reports'] },
      growth: { monthlyPriceCents: 1000, annualPriceCents: 8400, testStripePriceMonthlyId: null, testStripePriceAnnualId: null, liveStripePriceMonthlyId: null, liveStripePriceAnnualId: null, minSeats: 25, maxSeats: 99, features: ['core_app', 'income', 'budget', 'entries', 'streak', 'goals', 'reports', 'ai_recommendations', 'subscription_detector', 'bill_calendar', 'receipt_ocr', 'true_cost_full'] },
      enterprise: { monthlyPriceCents: 1200, annualPriceCents: 8400, testStripePriceMonthlyId: null, testStripePriceAnnualId: null, liveStripePriceMonthlyId: null, liveStripePriceAnnualId: null, minSeats: 100, maxSeats: 10000, features: ['core_app', 'income', 'budget', 'entries', 'streak', 'goals', 'reports', 'ai_recommendations', 'bank_sync', 'subscription_detector', 'bill_calendar', 'receipt_ocr', 'true_cost_full', 'couples_household'] },
    };
    return (['starter', 'growth', 'enterprise'] as TeamPlan[]).map((plan) => {
      const row = rows.find((entry) => entry.plan === plan) ?? defaults[plan];
      return { plan, ...row, paymentEnvironment: environment, stripePriceIds: {
        monthly: (environment === 'live' ? row.liveStripePriceMonthlyId : row.testStripePriceMonthlyId) || this.paymentEnv.teamStripePriceId(plan, 'monthly'),
        annual: (environment === 'live' ? row.liveStripePriceAnnualId : row.testStripePriceAnnualId) || this.paymentEnv.teamStripePriceId(plan, 'annual'),
      } };
    });
  }

  async createCheckout(user: User, dto: CreateTeamCheckoutDto) {
    const secretKey = this.paymentEnv.secretKey();
    if (!secretKey) throw new ServiceUnavailableException('Stripe is not configured for this payment environment.');
    const planConfig = (await this.listPlanCatalog()).find((row) => row.plan === dto.plan);
    if (!planConfig || dto.seatCount < Number(planConfig.minSeats) || dto.seatCount > Number(planConfig.maxSeats)) {
      throw new BadRequestException(`The ${dto.plan} plan allows ${planConfig?.minSeats ?? 1} to ${planConfig?.maxSeats ?? 10000} seats.`);
    }
    const priceId = planConfig.stripePriceIds?.[dto.billing];
    if (!priceId) throw new ServiceUnavailableException(`Stripe price is not configured for team ${dto.plan} ${dto.billing}.`);
    await this.assertStripePriceMatches(priceId, planConfig, dto.billing, secretKey);

    const email = user.email.trim().toLowerCase();
    let team = await this.teamRepo.findOne({ where: { adminEmail: email }, order: { createdAt: 'DESC' } });
    if (team?.stripeSubscriptionId && team.status !== 'cancelled') {
      throw new BadRequestException('This team already has a Stripe subscription. Use seat management for quantity changes.');
    }

    const seatCount = Math.max(1, Math.floor(dto.seatCount));
    const pricePerSeatCents = await this.priceFor(dto.plan, dto.billing);
    if (team) {
      team.adminName = [user.fname, user.lname].filter(Boolean).join(' ') || team.adminName;
      team.companyName = dto.companyName?.trim() || team.companyName;
      team.plan = dto.plan;
      team.billing = dto.billing;
      team.seatCount = seatCount;
      team.pricePerSeatCents = pricePerSeatCents;
      team.status = 'pending_payment';
      team.stripePriceId = priceId;
    } else {
      team = this.teamRepo.create({
        companyName: dto.companyName?.trim() || `${user.fname}'s Team`,
        adminName: [user.fname, user.lname].filter(Boolean).join(' ') || email,
        adminEmail: email,
        plan: dto.plan,
        billing: dto.billing,
        status: 'pending_payment',
        seatCount,
        pricePerSeatCents,
        stripeCustomerId: null,
        stripeSubscriptionId: null,
        stripePriceId: priceId,
      });
    }
    team = await this.teamRepo.save(team);

    const baseUrl = (this.config.get<string>('app.frontendUrl') ?? 'http://localhost:3000').replace(/\/$/, '');
    const form = new URLSearchParams({
      mode: 'subscription',
      customer_email: email,
      client_reference_id: team.id,
      success_url: `${baseUrl}/teams.html?portal=1&checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/teams.html?portal=1&checkout=cancelled`,
      'line_items[0][price]': priceId,
      'line_items[0][quantity]': String(seatCount),
      'metadata[team_id]': team.id,
      'metadata[team_admin_email]': email,
      'metadata[team_plan]': dto.plan,
      'metadata[billing]': dto.billing,
      'metadata[seat_count]': String(seatCount),
      'subscription_data[metadata][team_id]': team.id,
      'subscription_data[metadata][team_admin_email]': email,
      'subscription_data[metadata][team_plan]': dto.plan,
      'subscription_data[metadata][billing]': dto.billing,
      'subscription_data[metadata][seat_count]': String(seatCount),
    });
    const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form,
    });
    const payload = await response.json() as Record<string, any>;
    if (!response.ok || !payload.url) {
      team.status = 'lead';
      await this.teamRepo.save(team);
      throw new BadRequestException(payload.error?.message ?? 'Could not start Stripe checkout.');
    }
    return { checkoutUrl: payload.url, teamId: team.id };
  }

  async confirmCheckout(user: User, dto: ConfirmTeamCheckoutDto) {
    const team = await this.resolveTeamForAdminEmail(user.email);
    const secretKey = this.paymentEnv.secretKey();
    if (!secretKey) throw new ServiceUnavailableException('Stripe is not configured for this payment environment.');
    const response = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(dto.sessionId)}?expand[]=subscription`,
      { headers: { Authorization: `Bearer ${secretKey}` } },
    );
    const session = await response.json() as Record<string, any>;
    if (!response.ok) throw new BadRequestException(session.error?.message ?? 'Could not confirm Stripe checkout.');
    const metadata = session.metadata || {};
    const sessionTeamId = metadata.team_id ?? session.client_reference_id;
    const sessionEmail = String(session.customer_details?.email ?? session.customer_email ?? '').trim().toLowerCase();
    if (session.mode !== 'subscription' || sessionTeamId !== team.id || sessionEmail !== user.email.trim().toLowerCase()) {
      throw new BadRequestException('This Stripe checkout does not belong to the signed-in team administrator.');
    }
    if (session.status !== 'complete' || !['paid', 'no_payment_required'].includes(session.payment_status)) {
      throw new BadRequestException('Stripe has not confirmed payment for this team checkout yet.');
    }

    team.status = 'active';
    team.stripeCustomerId = typeof session.customer === 'string' ? session.customer : session.customer?.id ?? team.stripeCustomerId;
    team.stripeSubscriptionId = typeof session.subscription === 'string'
      ? session.subscription
      : session.subscription?.id ?? team.stripeSubscriptionId;
    const seatCount = Number(metadata.seat_count);
    if (Number.isInteger(seatCount) && seatCount >= 1) team.seatCount = seatCount;
    const plan = metadata.team_plan;
    if (['starter', 'growth', 'enterprise'].includes(plan)) team.plan = plan;
    const billing = metadata.billing;
    if (billing === 'monthly' || billing === 'annual') team.billing = billing;
    const subscription = typeof session.subscription === 'object' ? session.subscription : null;
    team.currentPeriodEnd = subscription?.current_period_end
      ? new Date(Number(subscription.current_period_end) * 1000)
      : team.currentPeriodEnd;
    await this.teamRepo.save(team);
    return { teamId: team.id, status: team.status, plan: team.plan, seatCount: team.seatCount };
  }

  async createTeamBillingPortal(email: string, teamId: string, returnUrl?: string) {
    const team = await this.resolveTeamForAdminEmail(email, teamId);
    if (!team.stripeCustomerId || !team.stripeSubscriptionId) {
      throw new BadRequestException('This team does not have a confirmed Stripe subscription to manage.');
    }
    const secretKey = this.paymentEnv.secretKey();
    if (!secretKey) throw new ServiceUnavailableException('Stripe is not configured for the active payment environment.');
    const baseUrl = (this.config.get<string>('app.frontendUrl') ?? 'http://localhost:3000').replace(/\/$/, '');
    const base = new URL(`${baseUrl}/`);
    let safeReturnUrl = `${baseUrl}/teams.html?portal=1&billing=return`;
    if (returnUrl) {
      try {
        const candidate = new URL(returnUrl);
        if (candidate.origin === base.origin && !candidate.username && !candidate.password) {
          candidate.searchParams.set('billing', 'return');
          safeReturnUrl = candidate.toString();
        }
      } catch { /* Use the team portal as the safe default return page. */ }
    }
    const body = new URLSearchParams({
      customer: team.stripeCustomerId,
      return_url: safeReturnUrl,
    });
    const response = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const result = await response.json() as Record<string, any>;
    if (!response.ok || !result.url) throw new BadRequestException(result.error?.message ?? 'Could not open Stripe billing portal.');
    return { url: result.url };
  }

  async createLead(dto: CreateTeamLeadDto) {
    const seatCount = this.seatsFromRange(dto.teamSize);
    const plan = seatCount >= 100 ? 'enterprise' : seatCount >= 25 ? 'growth' : 'starter';
    const email = dto.email.trim().toLowerCase();
    let team = await this.teamRepo.findOne({ where: { adminEmail: email }, order: { createdAt: 'DESC' } });
    if (team) {
      if (team.status === 'lead') {
        team.companyName = dto.companyName.trim();
        team.adminName = dto.name.trim();
        team.plan = plan;
        team.seatCount = seatCount;
        team.pricePerSeatCents = await this.priceFor(plan, team.billing || 'monthly');
        team.senderName = `${dto.companyName.trim()} People Team`;
        team.notes = `Requested demo for ${dto.teamSize}`;
        team = await this.teamRepo.save(team);
      }
    } else {
      team = await this.teamRepo.save(this.teamRepo.create({
        companyName: dto.companyName.trim(),
        adminName: dto.name.trim(),
        adminEmail: email,
        plan,
        billing: 'monthly',
        status: 'lead',
        seatCount,
        pricePerSeatCents: await this.priceFor(plan, 'monthly'),
        senderName: `${dto.companyName.trim()} People Team`,
        notes: `Requested demo for ${dto.teamSize}`,
      }));
    }
    return {
      id: team.id,
      companyName: team.companyName,
      plan: team.plan,
      seatCount: team.seatCount,
      status: team.status,
    };
  }

  async listAccounts(limit = 50) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const teams = await this.teamRepo.find({ order: { createdAt: 'DESC' }, take: safeLimit });
    return Promise.all(teams.map((team) => this.serializeAccount(team)));
  }

  async getPortal(teamId?: string) {
    const team = await this.resolveTeam(teamId);
    const members = await this.memberRepo.find({
      where: { teamId: team.id },
      order: { createdAt: 'ASC' },
    });
    return this.serializePortal(team, members);
  }

  async getPortalForAdmin(email: string) {
    const team = await this.resolveTeamForAdminEmail(email);
    const members = await this.memberRepo.find({
      where: { teamId: team.id },
      order: { createdAt: 'ASC' },
    });
    return this.serializePortal(team, members);
  }

  async getMemberAccessForUser(user: User) {
    const email = user.email.trim().toLowerCase();
    const member = await this.memberRepo.findOne({
      where: { email, status: In(['active', 'pending']) },
      order: { createdAt: 'DESC' },
    });
    if (!member || (member.inviteExpiresAt && member.inviteExpiresAt.getTime() <= Date.now())) {
      throw new NotFoundException('No active team membership was found for this account.');
    }
    const team = await this.teamRepo.findOne({ where: { id: member.teamId, status: In(['active', 'trialing']) } });
    if (!team) throw new NotFoundException('This team does not currently have an active subscription.');
    if (!user.emailVerified) throw new ForbiddenException('Verify this account email to activate your team seat.');
    const newlyJoined = member.status !== 'active' || member.userId !== user.id;
    if (newlyJoined) {
      member.status = 'active';
      member.userId = user.id;
      member.name = member.name || [user.fname, user.lname].filter(Boolean).join(' ') || null;
      member.joinedAt = member.joinedAt ?? new Date();
      member.invitedAt = member.invitedAt ?? new Date();
      await this.memberRepo.save(member);
      await this.queueMemberJoinedNotice(team, member);
    }
    return {
      role: 'member',
      team: { id: team.id, companyName: team.companyName, plan: team.plan, status: team.status },
      member: { name: member.name, email: member.email, status: member.status, joinedAt: member.joinedAt },
    };
  }

  async acceptInviteForUser(user: User) {
    const normalizedEmail = user.email.trim().toLowerCase();
    const member = await this.memberRepo.findOne({
      where: { email: normalizedEmail, status: 'pending' },
      order: { invitedAt: 'DESC' },
    });
    if (!member) throw new NotFoundException('No pending team invite found for this email.');
    if (member.inviteExpiresAt && member.inviteExpiresAt.getTime() < Date.now()) {
      throw new BadRequestException('This team invite has expired. Ask your team admin to resend it.');
    }
    const team = await this.teamRepo.findOne({ where: { id: member.teamId, status: In(['active', 'trialing']) } });
    if (!team) throw new BadRequestException('This team does not currently have an active subscription. Ask the team admin to check billing.');
    member.userId = user.id;
    member.name = member.name || [user.fname, user.lname].filter(Boolean).join(' ') || null;
    member.status = 'active';
    member.joinedAt = new Date();
    member.invitedAt = member.invitedAt ?? new Date();
    await this.memberRepo.save(member);
    if (team) await this.queueMemberJoinedNotice(team, member);
    return {
      team: team ? {
        id: team.id,
        companyName: team.companyName,
        plan: team.plan,
        status: team.status,
      } : null,
      member: {
        id: member.id,
        email: member.email,
        name: member.name,
        status: member.status,
        joinedAt: member.joinedAt,
      },
    };
  }

  async invite(teamId: string | undefined, dto: InviteTeamMemberDto) {
    const team = await this.resolveTeam(teamId);
    return this.inviteForTeam(team, dto);
  }

  async inviteForAdmin(email: string, teamId: string, dto: InviteTeamMemberDto) {
    const team = await this.resolveTeamForAdminEmail(email, teamId);
    return this.inviteForTeam(team, dto);
  }

  async bulkInviteForAdmin(email: string, teamId: string, dto: BulkInviteTeamMembersDto) {
    const team = await this.resolveTeamForAdminEmail(email, teamId);
    this.assertTeamCanInvite(team);
    this.assertEmailDeliveryConfigured();
    const cleaned = this.cleanInviteBatch(dto.invites || []);
    if (!cleaned.length) throw new BadRequestException('Add at least one valid employee email.');
    const usedSeats = await this.memberRepo.count({ where: { teamId: team.id, status: In(['active', 'pending']) } });

    const now = new Date();
    const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const members: TeamMember[] = [];
    let additionalSeats = 0;
    for (const invite of cleaned) {
      const existing = await this.memberRepo.findOne({ where: { teamId: team.id, email: invite.email } });
      if (existing?.status === 'active') continue;
      if (!existing || existing.status === 'inactive') additionalSeats += 1;
      members.push(this.memberRepo.create({
        id: existing?.id,
        teamId: team.id,
        userId: existing?.userId ?? null,
        email: invite.email,
        name: invite.name || existing?.name || null,
        status: 'pending',
        streakDays: existing?.streakDays ?? 0,
        joinedAt: existing?.joinedAt ?? null,
        invitedAt: now,
        inviteExpiresAt: expires,
      }));
    }
    if (usedSeats + additionalSeats > team.seatCount) {
      throw new BadRequestException(`Only ${Math.max(team.seatCount - usedSeats, 0)} team seat${team.seatCount - usedSeats === 1 ? '' : 's'} available.`);
    }
    await this.memberRepo.save(members);
    const delivery = await this.queueInviteEmails(team, members);
    return { ...(await this.getPortal(team.id)), inviteEmailDelivery: delivery };
  }

  private async inviteForTeam(team: TeamAccount, dto: InviteTeamMemberDto) {
    this.assertTeamCanInvite(team);
    this.assertEmailDeliveryConfigured();
    const email = dto.email.trim().toLowerCase();
    const existing = await this.memberRepo.findOne({ where: { teamId: team.id, email } });
    const activeAndPending = await this.memberRepo.count({ where: { teamId: team.id, status: In(['active', 'pending']) } });
    if (existing?.status !== 'active' && existing?.status !== 'pending' && activeAndPending >= team.seatCount) {
      throw new BadRequestException('No seats available. Add seats before inviting more employees.');
    }
    const now = new Date();
    const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const member = this.memberRepo.create({
      id: existing?.id,
      teamId: team.id,
      userId: existing?.userId ?? null,
      email,
      name: dto.name?.trim() || existing?.name || null,
      status: 'pending',
      streakDays: existing?.streakDays ?? 0,
      joinedAt: existing?.joinedAt ?? null,
      invitedAt: now,
      inviteExpiresAt: expires,
    });
    await this.memberRepo.save(member);
    const delivery = await this.queueInviteEmails(team, [member]);
    return { ...(await this.getPortal(team.id)), inviteEmailDelivery: delivery };
  }

  async updateSeats(teamId: string | undefined, dto: UpdateTeamSeatsDto) {
    const team = await this.resolveTeam(teamId);
    return this.updateSeatsForTeam(team, dto);
  }

  async updateSeatsForAdmin(email: string, teamId: string, dto: UpdateTeamSeatsDto) {
    const team = await this.resolveTeamForAdminEmail(email, teamId);
    return this.updateSeatsForTeam(team, dto);
  }

  private async updateSeatsForTeam(team: TeamAccount, dto: UpdateTeamSeatsDto) {
    const planConfig = (await this.listPlanCatalog()).find((row) => row.plan === team.plan);
    if (dto.seatCount < Number(planConfig?.minSeats || 1) || dto.seatCount > Number(planConfig?.maxSeats || 10000)) {
      throw new BadRequestException(`The ${team.plan} plan allows ${planConfig?.minSeats} to ${planConfig?.maxSeats} seats.`);
    }
    const used = await this.memberRepo.count({ where: { teamId: team.id, status: In(['active', 'pending']) } });
    if (dto.seatCount < Math.max(1, used)) {
      throw new BadRequestException(`Seat count cannot be below current member count (${used}).`);
    }
    if (team.stripeSubscriptionId && ['active', 'trialing'].includes(team.status)) {
      await this.updateStripeSeatQuantity(team.stripeSubscriptionId, dto.seatCount);
    }
    team.seatCount = dto.seatCount;
    await this.teamRepo.save(team);
    return this.getPortal(team.id);
  }

  private async updateStripeSeatQuantity(subscriptionId: string, quantity: number) {
    await this.updateStripeSubscriptionItem(subscriptionId, quantity);
  }

  private async assertStripePriceMatches(priceId: string, plan: any, billing: TeamBilling, secretKey: string) {
    const response = await fetch(`https://api.stripe.com/v1/prices/${encodeURIComponent(priceId)}`, {
      headers: { Authorization: `Bearer ${secretKey}` },
    });
    const price = await response.json() as Record<string, any>;
    if (!response.ok || !price.active) throw new BadRequestException('The configured Stripe team price is missing or inactive. Update the team plan price link in admin.');
    const expectedAmount = billing === 'annual' ? Number(plan.annualPriceCents) : Number(plan.monthlyPriceCents);
    const expectedInterval = billing === 'annual' ? 'year' : 'month';
    if (Number(price.unit_amount) !== expectedAmount || price.recurring?.interval !== expectedInterval || String(price.currency).toLowerCase() !== 'usd') {
      throw new BadRequestException(`Stripe price ${priceId} does not match the ${billing} USD amount configured for ${plan.plan}. Update the price in Stripe and link the matching price ID in admin.`);
    }
  }

  private async updateStripeSubscriptionItem(subscriptionId: string, quantity: number, priceId?: string) {
    const secretKey = this.paymentEnv.secretKey();
    if (!secretKey) throw new ServiceUnavailableException('Stripe is not configured for this payment environment.');
    const subscriptionResponse = await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(subscriptionId)}`, {
      headers: { Authorization: `Bearer ${secretKey}` },
    });
    const subscription = await subscriptionResponse.json() as Record<string, any>;
    if (!subscriptionResponse.ok) {
      throw new BadRequestException(subscription.error?.message ?? 'Could not load the Stripe team subscription.');
    }
    const itemId = subscription.items?.data?.[0]?.id;
    if (!itemId) throw new BadRequestException('The Stripe team subscription has no seat price item.');

    const update = await fetch(`https://api.stripe.com/v1/subscription_items/${encodeURIComponent(itemId)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        quantity: String(quantity),
        proration_behavior: 'create_prorations',
        ...(priceId ? { price: priceId } : {}),
      }),
    });
    const result = await update.json() as Record<string, any>;
    if (!update.ok) {
      throw new BadRequestException(result.error?.message ?? 'Stripe could not update team seat quantity.');
    }
  }

  async updateSettingsForAdmin(email: string, teamId: string, dto: UpdateTeamSettingsDto) {
    const team = await this.resolveTeamForAdminEmail(email, teamId);
    if (dto.adminEmail && dto.adminEmail.trim().toLowerCase() !== team.adminEmail.trim().toLowerCase()) {
      throw new BadRequestException('The team subscription owner email must match the signed-in team admin account.');
    }
    if (dto.companyName !== undefined) team.companyName = dto.companyName.trim();
    if (dto.senderName !== undefined) team.senderName = dto.senderName.trim() || null;
    await this.teamRepo.save(team);
    return this.getPortal(team.id);
  }

  async updateAccount(teamId: string, dto: UpdateTeamAccountDto) {
    const team = await this.teamRepo.findOne({ where: { id: teamId } });
    if (!team) throw new NotFoundException('Team account not found');

    const nextPlan = dto.plan ?? team.plan;
    const nextBilling = dto.billing ?? team.billing;
    const nextSeatCount = dto.seatCount ?? team.seatCount;
    const nextPlanConfig = (await this.listPlanCatalog()).find((row) => row.plan === nextPlan);
    const providerManaged = Boolean(team.stripeSubscriptionId);
    const stripeBillingActive = Boolean(team.stripeSubscriptionId && ['active', 'trialing', 'past_due'].includes(team.status));
    const priceChanged = nextPlan !== team.plan || nextBilling !== team.billing;
    const seatsChanged = nextSeatCount !== team.seatCount;

    if (providerManaged && dto.status !== undefined && dto.status !== team.status) {
      throw new BadRequestException('Stripe-managed team status is updated by verified payment events. Use the Stripe dashboard to cancel or change payment status.');
    }
    if (nextSeatCount < 1) throw new BadRequestException('A team must have at least one seat.');
    if (nextSeatCount < Number(nextPlanConfig?.minSeats || 1) || nextSeatCount > Number(nextPlanConfig?.maxSeats || 10000)) {
      throw new BadRequestException(`The ${nextPlan} plan allows ${nextPlanConfig?.minSeats} to ${nextPlanConfig?.maxSeats} seats.`);
    }
    if (seatsChanged) {
      const used = await this.memberRepo.count({ where: { teamId: team.id, status: In(['active', 'pending']) } });
      if (nextSeatCount < Math.max(1, used)) {
        throw new BadRequestException(`Seat count cannot be below current member count (${used}).`);
      }
    }
    if (stripeBillingActive && (priceChanged || seatsChanged)) {
      let newPriceId: string | undefined;
      if (priceChanged) {
        newPriceId = nextPlanConfig?.stripePriceIds?.[nextBilling];
        if (!newPriceId) {
          throw new ServiceUnavailableException(`Stripe price is not configured for team ${nextPlan} ${nextBilling}.`);
        }
        const secretKey = this.paymentEnv.secretKey();
        if (!secretKey) throw new ServiceUnavailableException('Stripe is not configured for this payment environment.');
        await this.assertStripePriceMatches(newPriceId, nextPlanConfig, nextBilling, secretKey);
      }
      await this.updateStripeSubscriptionItem(team.stripeSubscriptionId!, nextSeatCount, newPriceId);
      if (newPriceId) team.stripePriceId = newPriceId;
    }

    if (dto.companyName !== undefined) team.companyName = dto.companyName.trim();
    if (dto.adminName !== undefined) team.adminName = dto.adminName.trim();
    if (dto.adminEmail !== undefined) team.adminEmail = dto.adminEmail.trim().toLowerCase();
    team.plan = nextPlan;
    team.billing = nextBilling;
    if (dto.status !== undefined) team.status = dto.status;
    team.seatCount = nextSeatCount;
    if (dto.senderName !== undefined) team.senderName = dto.senderName.trim();
    if (dto.notes !== undefined) team.notes = dto.notes.trim() || null;
    team.pricePerSeatCents = await this.priceFor(team.plan, team.billing);
    await this.teamRepo.save(team);
    return this.getPortal(team.id);
  }

  async cancelInvite(teamId: string | undefined, memberId: string) {
    const team = await this.resolveTeam(teamId);
    return this.cancelInviteForTeam(team, memberId);
  }

  async cancelInviteForAdmin(email: string, teamId: string, memberId: string) {
    const team = await this.resolveTeamForAdminEmail(email, teamId);
    return this.cancelInviteForTeam(team, memberId);
  }

  async resendInviteForAdmin(email: string, teamId: string, memberId: string) {
    const team = await this.resolveTeamForAdminEmail(email, teamId);
    this.assertTeamCanInvite(team);
    this.assertEmailDeliveryConfigured();
    const member = await this.memberRepo.findOne({ where: { id: memberId, teamId: team.id } });
    if (!member) throw new NotFoundException('Team invite not found');
    if (member.status !== 'pending') {
      throw new BadRequestException('Only pending invites can be resent.');
    }
    const now = new Date();
    member.invitedAt = now;
    member.inviteExpiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    await this.memberRepo.save(member);
    const delivery = await this.queueInviteEmails(team, [member]);
    return { ...(await this.getPortal(team.id)), inviteEmailDelivery: delivery };
  }

  async removeMemberForAdmin(email: string, teamId: string, memberId: string) {
    const team = await this.resolveTeamForAdminEmail(email, teamId);
    const member = await this.memberRepo.findOne({ where: { id: memberId, teamId: team.id } });
    if (!member) throw new NotFoundException('Team member not found');
    await this.memberRepo.remove(member);
    return this.getPortal(team.id);
  }

  private async cancelInviteForTeam(team: TeamAccount, memberId: string) {
    const member = await this.memberRepo.findOne({ where: { id: memberId, teamId: team.id } });
    if (!member) throw new NotFoundException('Team member not found');
    await this.memberRepo.remove(member);
    return this.getPortal(team.id);
  }

  private async resolveTeamForAdminEmail(email: string, teamId?: string) {
    const normalized = email.trim().toLowerCase();
    const team = teamId
      ? await this.teamRepo.findOne({ where: { id: teamId, adminEmail: normalized } })
      : await this.teamRepo.findOne({ where: { adminEmail: normalized }, order: { createdAt: 'DESC' } });
    if (!team) {
      throw new ForbiddenException('Team admin access required.');
    }
    return team;
  }

  private async resolveTeam(teamId?: string) {
    let team = teamId
      ? await this.teamRepo.findOne({ where: { id: teamId } })
      : await this.teamRepo.findOne({ order: { createdAt: 'DESC' } });
    if (!team) {
      const periodEnd = new Date();
      periodEnd.setMonth(periodEnd.getMonth() + 1);
      team = await this.teamRepo.save(this.teamRepo.create({
        companyName: 'Acme Corp',
        adminName: 'Jordan Taylor',
        adminEmail: 'jordan.t@acmecorp.com',
        plan: 'growth',
        billing: 'annual',
        status: 'active',
        seatCount: 50,
        pricePerSeatCents: await this.priceFor('growth', 'annual'),
        senderName: 'The Acme People Team',
        currentPeriodEnd: periodEnd,
      }));
      await this.seedMembers(team.id);
    }
    return team;
  }

  private async seedMembers(teamId: string) {
    const seed = [
      ['Alex Kim', 'a.kim@acmecorp.com', 18],
      ['Brit Lee', 'b.lee@acmecorp.com', 7],
      ['Carlos Mora', 'c.mora@acmecorp.com', 24],
      ['Diana Torres', 'd.torres@acmecorp.com', 3],
      ['Eli Wong', 'e.wong@acmecorp.com', 0],
      ['Fiona Park', 'f.park@acmecorp.com', 12],
      ['Gabe Rivera', 'g.rivera@acmecorp.com', 5],
      ['Hana Nair', 'h.nair@acmecorp.com', 9],
    ] as const;
    const now = new Date();
    await this.memberRepo.save(seed.map(([name, email, streak], index) => this.memberRepo.create({
      teamId,
      name,
      email,
      status: 'active',
      streakDays: streak,
      joinedAt: new Date(now.getTime() - (index + 20) * 24 * 60 * 60 * 1000),
    })));
    await this.memberRepo.save(['m.johnson@acmecorp.com', 's.chen@acmecorp.com', 't.obi@acmecorp.com'].map((email, index) => this.memberRepo.create({
      teamId,
      email,
      name: null,
      status: 'pending',
      invitedAt: new Date(now.getTime() - (index + 1) * 24 * 60 * 60 * 1000),
      inviteExpiresAt: new Date(now.getTime() + (7 - index) * 24 * 60 * 60 * 1000),
    })));
  }

  private async serializeAccount(team: TeamAccount) {
    const [active, pending] = await Promise.all([
      this.memberRepo.count({ where: { teamId: team.id, status: 'active' } }),
      this.memberRepo.count({ where: { teamId: team.id, status: 'pending' } }),
    ]);
    return {
      ...team,
      activeMembers: active,
      pendingInvites: pending,
      usedSeats: active + pending,
      monthlyAmount: this.monthlyAmount(team),
    };
  }

  private async serializePortal(team: TeamAccount, members: TeamMember[]) {
    const active = members.filter((member) => member.status === 'active');
    const pending = members.filter((member) => member.status === 'pending');
    const usedSeats = members.filter((member) => member.status !== 'inactive').length;
    const weeklyActive = active.length ? Math.round((active.filter((member) => member.streakDays > 0).length / active.length) * 100) : 0;
    const avgStreak = active.length
      ? Number((active.reduce((sum, member) => sum + member.streakDays, 0) / active.length).toFixed(1))
      : 0;
    return {
      team: await this.serializeAccount(team),
      metrics: {
        activeEmployees: active.length,
        pendingInvites: pending.length,
        weeklyActiveRate: weeklyActive,
        avgStreak,
        usedSeats,
        remainingSeats: Math.max(team.seatCount - usedSeats, 0),
        adoptionRate: team.seatCount ? Math.round((active.length / team.seatCount) * 100) : 0,
      },
      members: members.map((member) => ({
        id: member.id,
        initials: this.initialsFor(member.name, member.email),
        name: member.name,
        email: member.email,
        status: member.status,
        streak: member.streakDays,
        joined: this.formatMonth(member.joinedAt ?? member.createdAt),
        sent: this.formatDate(member.invitedAt),
        expires: this.formatDate(member.inviteExpiresAt),
      })),
      weeks: [22, 26, 25, 28, 24, 29, 31, active.length].map((val, index) => ({ lbl: `W${index + 1}`, val })),
      invoices: await this.invoicesFor(team),
    };
  }

  private assertEmailDeliveryConfigured() {
    if (!this.notifications.isEmailDeliveryConfigured()) {
      throw new ServiceUnavailableException('Team invite email is not configured. Set the development SMTP settings and restart the API before inviting members.');
    }
  }

  private assertTeamCanInvite(team: TeamAccount) {
    if (!['active', 'trialing'].includes(team.status)) {
      throw new BadRequestException('Complete team checkout before inviting employees.');
    }
  }

  private async queueInviteEmails(team: TeamAccount, members: TeamMember[]) {
    const baseUrl = (this.config.get<string>('app.frontendUrl') ?? 'https://monivo.ai').replace(/\/$/, '');
    let queued = 0;
    let failed = 0;
    for (const member of members) {
      const inviteUrl = `${baseUrl}/teams.html?portal=1&teamInvite=1&teamEmail=${encodeURIComponent(member.email)}`;
      try {
        await this.notifications.queueTeamInvite(
          member.email,
          member.name || member.email.split('@')[0],
          team.companyName,
          team.adminName,
          inviteUrl,
          member.inviteExpiresAt ?? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        );
        queued += 1;
      } catch (error) {
        failed += 1;
        this.logger.error(`Could not queue team invite email for member ${member.id}`, error);
      }
    }
    return { queued, failed };
  }

  private async queueMemberJoinedNotice(team: TeamAccount, member: TeamMember) {
    try {
      await this.notifications.queueTeamMemberJoined(
        team.adminEmail,
        team.adminName,
        member.name || member.email,
        member.email,
        team.companyName,
        `${member.id}-${member.joinedAt?.getTime() ?? Date.now()}`,
      );
    } catch (error) {
      this.logger.error(`Could not queue team member joined notice for team ${team.id}`, error);
    }
  }

  private monthlyAmount(team: TeamAccount) {
    return Math.round((team.pricePerSeatCents * team.seatCount) / 100);
  }

  private async invoicesFor(team: TeamAccount) {
    return this.billingInvoices.listForTeam(team.id);
  }

  private async priceFor(plan: TeamPlan, billing: TeamBilling) {
    const catalog = await this.teamPlanRepo.findOne({ where: { plan } });
    const fallbackCents = this.paymentEnv.teamPriceCents(plan, billing);
    const configuredCents = catalog
      ? (billing === 'annual' ? catalog.annualPriceCents : catalog.monthlyPriceCents)
      : fallbackCents;
    return billing === 'annual' ? Math.round(configuredCents / 12) : configuredCents;
  }

  private seatsFromRange(range: string) {
    if (range.includes('500')) return 500;
    if (range.includes('100')) return 100;
    if (range.includes('25')) return 25;
    if (range.includes('1')) return 1;
    return 5;
  }

  private cleanInviteBatch(invites: InviteTeamMemberDto[]) {
    const seen = new Set<string>();
    return invites
      .map((invite) => ({
        email: invite.email?.trim().toLowerCase(),
        name: invite.name?.trim() || undefined,
      }))
      .filter((invite) => {
        if (!invite.email || seen.has(invite.email)) return false;
        seen.add(invite.email);
        return true;
      });
  }

  private initialsFor(name: string | null, email: string) {
    const source = name || email.split('@')[0].replace(/[._-]+/g, ' ');
    return source.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?';
  }

  private formatMonth(date: Date | null) {
    return date ? date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : '-';
  }

  private formatDate(date: Date | null) {
    return date ? date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '-';
  }
}
