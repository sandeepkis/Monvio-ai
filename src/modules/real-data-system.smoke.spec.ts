import { BadRequestException, ForbiddenException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AdminService } from './admin/admin.service';
import { AuthService } from './auth/auth.service';
import { defaultBudgetCategories } from './budget/budget.defaults';
import { TeamsService } from './teams/teams.service';
import { TeamAccount } from './teams/team-account.entity';
import { TeamMember } from './teams/team-member.entity';
import { BillingInvoicesService } from './payments/billing-invoices.service';
import { User } from './users/user.entity';

type Row = Record<string, any>;

const repo = <T extends Row>() => {
  const rows: T[] = [];
  let nextId = 1;
  const matches = (row: T, where?: Row): boolean => {
    if (!where) return true;
    return Object.entries(where).every(([key, expected]) => {
      if (expected?._type === 'in' || expected?.type === 'in') return (expected._value ?? expected.value).includes(row[key]);
      return row[key] === expected;
    });
  };
  const saveOne = async (row: T) => {
    const mutable = row as Row;
    if (!mutable.id) mutable.id = `id-${nextId++}`;
    const existingIndex = rows.findIndex((item) => item['id'] === mutable.id);
    if (existingIndex >= 0) rows[existingIndex] = row;
    else rows.push(row);
    return row;
  };
  return {
    rows,
    findOne: jest.fn(async (options?: { where?: Row; order?: Row }) => {
      const found = rows.filter((row) => matches(row, options?.where));
      return found.at(-1) ?? null;
    }),
    find: jest.fn(async (options?: { where?: Row; take?: number }) => {
      const found = rows.filter((row) => matches(row, options?.where));
      return options?.take ? found.slice(0, options.take) : found;
    }),
    count: jest.fn(async (options?: { where?: Row }) => rows.filter((row) => matches(row, options?.where)).length),
    create: jest.fn((value: Partial<T> | Partial<T>[]) => value),
    save: jest.fn(async (value: T | T[]) => {
      if (Array.isArray(value)) {
        return Promise.all(value.map((item) => saveOne(item)));
      }
      return saveOne(value);
    }),
    update: jest.fn(async (idOrWhere: string | Row, patch: Partial<T>) => {
      rows
        .filter((row) => typeof idOrWhere === 'string' ? row.id === idOrWhere : matches(row, idOrWhere))
        .forEach((row) => Object.assign(row, patch));
      return { affected: 1 };
    }),
    remove: jest.fn(async (row: T) => {
      const index = rows.findIndex((item) => item.id === row.id);
      if (index >= 0) rows.splice(index, 1);
      return row;
    }),
    createQueryBuilder: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      addGroupBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([]),
    })),
  };
};

describe('Real-data system smoke test', () => {
  it('creates a user, seeds financial setup, enables premium admin access, and manages team seats', async () => {
    const users = repo<User & Row>();
    const incomes = repo<Row>();
    const streaks = repo<Row>();
    const budgets = repo<Row>();
    const subscriptions = repo<Row>();
    const planFeatures = repo<Row>();
    const teams = repo<TeamAccount & Row>();
    const members = repo<TeamMember & Row>();
    const teamPlans = repo<Row>();

    const config = {
      get: jest.fn((key: string) => ({
        'jwt.secret': 'test-secret-32-chars-long',
        'jwt.refreshSecret': 'test-refresh-secret-32-chars-long',
        'jwt.expiresIn': '15m',
        'jwt.refreshExpiresIn': '30d',
        'jwt.bcryptRounds': 4,
        'app.nodeEnv': 'test',
        'admin.emails': 'admin@monivo.test',
      })[key]),
    };
    const jwt = { signAsync: jest.fn().mockResolvedValue('token') };
    const notifications = { queueEmailVerification: jest.fn().mockResolvedValue(undefined) };

    const auth = new AuthService(
      users as any,
      incomes as any,
      streaks as any,
      budgets as any,
      jwt as any,
      config as any,
      notifications as any,
    );

    const signup = await auth.signUp({
      fname: 'Priya',
      lname: 'Shah',
      email: 'priya.shah@example.com',
      password: 'VerySafePass123!',
      income: 7200,
    });

    expect(signup.user.email).toBe('priya.shah@example.com');
    expect(signup.user.initials).toBe('PS');
    expect(signup.user.emailVerified).toBe(false);
    expect(signup).not.toHaveProperty('verificationCode');
    expect(notifications.queueEmailVerification).toHaveBeenCalledWith(
      'priya.shah@example.com',
      'Priya',
      expect.stringMatching(/^\d{6}$/),
      15,
    );
    expect(incomes.rows[0]).toEqual(expect.objectContaining({
      userId: signup.user.id,
      salary: 7200,
      savingsGoal: 720,
      investGoal: 360,
    }));
    expect(streaks.rows[0]).toEqual(expect.objectContaining({ userId: signup.user.id, days: 0, lastLog: null }));
    expect(budgets.rows).toHaveLength(defaultBudgetCategories(7200).length);

    const savedUser = users.rows[0];
    const passwordMatches = await bcrypt.compare('VerySafePass123!', savedUser.passwordHash);
    expect(passwordMatches).toBe(true);

    const payments = {
      getEntitlements: jest.fn(async (userId: string) => ({
        plan: 'premium',
        status: 'active',
        features: {
          couples_household: { allowed: true },
          receipt_ocr: { allowed: true },
          bill_calendar: { allowed: true },
        },
        userId,
      })),
      updatePlanFeatures: jest.fn(),
    };
    const paymentEnv = {
      getActiveEnvironment: jest.fn(() => ({
        active: 'test',
        stripe: { configured: true, credentialMode: 'test' },
        paypal: { configured: false, credentialMode: 'test', env: 'sandbox' },
      })),
      setActiveEnvironment: jest.fn((mode: 'test' | 'live') => ({ active: mode })),
      teamPriceCents: jest.fn((plan: string) => plan === 'growth' ? 1000 : 1200),
      teamStripePriceId: jest.fn(() => undefined),
      secretKey: jest.fn(() => undefined),
    };
    const teamNotifications = {
      isEmailDeliveryConfigured: jest.fn(() => true),
      queueTeamInvite: jest.fn().mockResolvedValue(undefined),
      queueTeamMemberJoined: jest.fn().mockResolvedValue(undefined),
      queueTeamPaymentConfirmed: jest.fn().mockResolvedValue(undefined),
      queueTeamPurchaseConfirmation: jest.fn().mockResolvedValue(undefined),
      queuePurchaseConfirmation: jest.fn().mockResolvedValue(undefined),
      queueInvoicePaymentFailed: jest.fn().mockResolvedValue(undefined),
    };
    const invoiceService = {
      invoiceUrl: jest.fn((token: string) => `https://monivo.test/invoice.html?token=${token}`),
      listForTeam: jest.fn().mockResolvedValue([]),
    };
    const teamsService = new TeamsService(teams as any, members as any, config as any, paymentEnv as any, teamNotifications as any, teamPlans as any, invoiceService as any);
    const admin = new AdminService(
      config as any,
      {} as any,
      users as any,
      subscriptions as any,
      payments as any,
      paymentEnv as any,
      teamsService,
      repo<Row>() as any,
      repo<Row>() as any,
      teamNotifications as any,
    );

    admin.assertAdmin('admin@monivo.test');
    expect(() => admin.assertAdmin('not-admin@example.com')).toThrow(ForbiddenException);

    const entitlementResult = await admin.upsertUserSubscription(signup.user.id, {
      plan: 'premium',
      billing: 'annual',
      status: 'active',
      currentPeriodEnd: '2027-06-17T00:00:00.000Z',
    });
    expect(entitlementResult.subscription).toEqual(expect.objectContaining({
      userId: signup.user.id,
      email: 'priya.shah@example.com',
      plan: 'premium',
      billing: 'annual',
      paymentProvider: 'admin',
    }));
    expect(entitlementResult.entitlements.features.couples_household.allowed).toBe(true);

    const lead = await teamsService.createLead({
      name: 'Alex Admin',
      email: 'Alex.Admin@NimbusFinance.com',
      companyName: 'Nimbus Finance',
      teamSize: '25-99',
    });
    expect(lead).toEqual(expect.objectContaining({
      companyName: 'Nimbus Finance',
      plan: 'growth',
      seatCount: 25,
      status: 'lead',
    }));
    expect(teams.rows[0].adminEmail).toBe('alex.admin@nimbusfinance.com');
    expect(teams.rows[0].pricePerSeatCents).toBe(1000);

    teams.rows[0].status = 'active';
    teams.rows[0].seatCount = 5;
    await members.save([
      { teamId: teams.rows[0].id, email: 'one@nimbusfinance.com', name: 'One', status: 'active', streakDays: 4 },
      { teamId: teams.rows[0].id, email: 'two@nimbusfinance.com', name: 'Two', status: 'active', streakDays: 0 },
      { teamId: teams.rows[0].id, email: 'three@nimbusfinance.com', name: 'Three', status: 'pending', streakDays: 0 },
      { teamId: teams.rows[0].id, email: 'four@nimbusfinance.com', name: 'Four', status: 'pending', streakDays: 0 },
      { teamId: teams.rows[0].id, email: 'old@nimbusfinance.com', name: 'Old', status: 'inactive', streakDays: 0 },
    ] as any);

    const portal = await teamsService.inviteForAdmin('alex.admin@nimbusfinance.com', teams.rows[0].id, {
      email: 'Five@NimbusFinance.com',
      name: 'Five Person',
    });
    expect(portal.metrics.usedSeats).toBe(5);
    expect(portal.metrics.remainingSeats).toBe(0);
    expect(portal.members).toEqual(expect.arrayContaining([
      expect.objectContaining({ email: 'five@nimbusfinance.com', status: 'pending' }),
      expect.objectContaining({ email: 'old@nimbusfinance.com', status: 'inactive' }),
    ]));

    await expect(teamsService.inviteForAdmin('alex.admin@nimbusfinance.com', teams.rows[0].id, {
      email: 'six@nimbusfinance.com',
      name: 'Six Person',
    })).rejects.toThrow(BadRequestException);

    const updatedPortal = await teamsService.updateSettingsForAdmin('alex.admin@nimbusfinance.com', teams.rows[0].id, {
      companyName: 'Nimbus Finance Group',
      senderName: 'Nimbus People Team',
    });
    expect(updatedPortal.team).toEqual(expect.objectContaining({
      companyName: 'Nimbus Finance Group',
      adminEmail: 'alex.admin@nimbusfinance.com',
      senderName: 'Nimbus People Team',
    }));

    teams.rows[0].seatCount = 7;
    const bulkPortal = await teamsService.bulkInviteForAdmin('alex.admin@nimbusfinance.com', teams.rows[0].id, {
      invites: [
        { email: 'bulk.one@nimbusfinance.com', name: 'Bulk One' },
        { email: 'Bulk.Two@NimbusFinance.com', name: 'Bulk Two' },
        { email: 'bulk.one@nimbusfinance.com', name: 'Duplicate' },
      ],
    });
    expect(bulkPortal.members).toEqual(expect.arrayContaining([
      expect.objectContaining({ email: 'bulk.one@nimbusfinance.com', status: 'pending' }),
      expect.objectContaining({ email: 'bulk.two@nimbusfinance.com', status: 'pending' }),
    ]));
    expect(members.rows.filter((member) => member.email === 'bulk.one@nimbusfinance.com')).toHaveLength(1);

    const fiveInvite = members.rows.find((member) => member.email === 'five@nimbusfinance.com');
    expect(fiveInvite).toBeDefined();
    const previousInviteExpiry = fiveInvite!.inviteExpiresAt;
    const resentPortal = await teamsService.resendInviteForAdmin('alex.admin@nimbusfinance.com', teams.rows[0].id, fiveInvite!.id);
    const resentInvite = resentPortal.members.find((member) => member.email === 'five@nimbusfinance.com');
    expect(resentInvite).toEqual(expect.objectContaining({ status: 'pending' }));
    expect(members.rows.find((member) => member.id === fiveInvite!.id)?.inviteExpiresAt).not.toBe(previousInviteExpiry);

    await expect(teamsService.updateSeatsForAdmin('alex.admin@nimbusfinance.com', teams.rows[0].id, {
      seatCount: 4,
    })).rejects.toThrow(BadRequestException);

    const cancelledPortal = await teamsService.cancelInviteForAdmin('alex.admin@nimbusfinance.com', teams.rows[0].id, fiveInvite!.id);
    expect(cancelledPortal.members.some((member) => member.email === 'five@nimbusfinance.com')).toBe(false);
    expect(cancelledPortal.metrics).toEqual(expect.objectContaining({
      activeEmployees: 2,
      pendingInvites: 4,
      usedSeats: 6,
      remainingSeats: 1,
      adoptionRate: 29,
    }));

    const activeMember = members.rows.find((member) => member.email === 'one@nimbusfinance.com');
    expect(activeMember).toBeDefined();
    const removedPortal = await teamsService.removeMemberForAdmin('alex.admin@nimbusfinance.com', teams.rows[0].id, activeMember!.id);
    expect(removedPortal.members.some((member) => member.email === 'one@nimbusfinance.com')).toBe(false);
    expect(removedPortal.metrics).toEqual(expect.objectContaining({
      activeEmployees: 1,
      pendingInvites: 4,
      usedSeats: 5,
      remainingSeats: 2,
      adoptionRate: 14,
    }));

    const accounts = await teamsService.listAccounts(10);
    expect(accounts[0]).toEqual(expect.objectContaining({
      companyName: 'Nimbus Finance Group',
      adminEmail: 'alex.admin@nimbusfinance.com',
      activeMembers: 1,
      pendingInvites: 4,
      usedSeats: 5,
      monthlyAmount: 70,
    }));
  });
});
