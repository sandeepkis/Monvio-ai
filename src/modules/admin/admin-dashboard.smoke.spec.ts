import * as fs from 'fs';
import { AdminService } from './admin.service';

const queryBuilder = () => {
  const selected: string[] = [];
  const builder = {
    select: jest.fn((field: string) => {
      selected.push(field);
      return builder;
    }),
    addSelect: jest.fn((field: string) => {
      selected.push(field);
      return builder;
    }),
    where: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    addGroupBy: jest.fn().mockReturnThis(),
    getRawMany: jest.fn(async () => (
      selected.includes('subscription.paymentProvider')
        ? [
            { plan: 'premium', billing: 'annual', provider: 'stripe', status: 'active', count: '1' },
            { plan: 'pro', billing: 'monthly', provider: 'paypal', status: 'incomplete', count: '1' },
          ]
        : [{ plan: 'premium', billing: 'annual', count: '1' }]
    )),
  };
  return builder;
};

const userRows = [
  {
    id: 'user-1',
    email: 'priya@example.com',
    fname: 'Priya',
    lname: 'Shah',
    initials: 'PS',
    emailVerified: true,
    isActive: true,
    createdAt: new Date('2026-06-01T10:00:00Z'),
    updatedAt: new Date('2026-06-10T10:00:00Z'),
  },
  {
    id: 'user-2',
    email: 'trial@example.com',
    fname: 'Taylor',
    lname: null,
    initials: 'T',
    emailVerified: false,
    isActive: true,
    createdAt: new Date('2026-06-12T10:00:00Z'),
    updatedAt: new Date('2026-06-12T10:00:00Z'),
  },
];

const subscriptionRows = [
  {
    id: 'sub-1',
    userId: 'user-1',
    email: 'priya@example.com',
    plan: 'premium',
    billing: 'annual',
    status: 'active',
    paymentProvider: 'stripe',
    stripeSubscriptionId: 'sub_stripe_1',
    paypalSubscriptionId: null,
    createdAt: new Date('2026-06-02T10:00:00Z'),
  },
  {
    id: 'sub-2',
    userId: 'user-2',
    email: 'trial@example.com',
    plan: 'pro',
    billing: 'monthly',
    status: 'incomplete',
    paymentProvider: 'paypal',
    stripeSubscriptionId: null,
    paypalSubscriptionId: 'I-PAYPAL-1',
    createdAt: new Date('2026-06-13T10:00:00Z'),
  },
];

const teamRows = [
  {
    id: 'team-1',
    companyName: 'Nimbus Finance',
    adminName: 'Alex Admin',
    adminEmail: 'alex@nimbus.test',
    plan: 'growth',
    billing: 'annual',
    status: 'active',
    seatCount: 25,
    usedSeats: 11,
    activeMembers: 8,
    pendingInvites: 3,
    monthlyAmount: 175,
    createdAt: new Date('2026-06-05T10:00:00Z'),
  },
  {
    id: 'team-2',
    companyName: 'BrightOps',
    adminName: 'Morgan Lead',
    adminEmail: 'morgan@brightops.test',
    plan: 'starter',
    billing: 'monthly',
    status: 'lead',
    seatCount: 5,
    usedSeats: 0,
    activeMembers: 0,
    pendingInvites: 0,
    monthlyAmount: 60,
    createdAt: new Date('2026-06-15T10:00:00Z'),
  },
];

describe('Admin dashboard live analytics smoke', () => {
  let service: AdminService;
  let dataSource: { query: jest.Mock };
  let userRepo: any;
  let subscriptionRepo: any;
  let paymentsService: any;
  let paymentEnv: any;
  let teamsService: any;

  beforeEach(() => {
    dataSource = {
      query: jest.fn(async (sql: string) => {
        if (sql === 'SELECT 1') return [{ '?column?': 1 }];
        if (sql.includes('FROM entries WHERE created_at')) return [{ count: 42 }];
        if (sql.includes('FROM users WHERE created_at')) return [{ count: 18 }];
        if (sql.includes('FROM subscriptions WHERE created_at')) return [{ count: 6 }];
        if (sql.includes('FROM team_accounts WHERE created_at')) return [{ count: 2 }];
        if (sql.includes('FROM entries')) return [{ count: 220 }];
        if (sql.includes('FROM goals')) return [{ count: 17 }];
        if (sql.includes('FROM plaid_items')) return [{ count: 4 }];
        return [{ count: 0 }];
      }),
    };
    userRepo = {
      count: jest.fn(async (options?: any) => {
        if (options?.where?.isActive) return 2;
        if (options?.where?.emailVerified === false) return 1;
        return userRows.length;
      }),
      find: jest.fn(async ({ take }: any = {}) => userRows.slice(0, take ?? userRows.length)),
      findOne: jest.fn(async ({ where }: any) => userRows.find((user) => user.id === where.id) ?? null),
      save: jest.fn(async (user) => user),
    };
    subscriptionRepo = {
      count: jest.fn(async (options?: any) => {
        if (options?.where?.status === 'active') return 1;
        if (options?.where?.status === 'incomplete') return 1;
        return subscriptionRows.length;
      }),
      find: jest.fn(async ({ take }: any = {}) => subscriptionRows.slice(0, take ?? subscriptionRows.length)),
      findOne: jest.fn(async ({ where }: any) => subscriptionRows.find((sub) => sub.id === where.id || sub.userId === where.userId) ?? null),
      save: jest.fn(async (subscription) => subscription),
      create: jest.fn((subscription) => ({ id: 'sub-created', createdAt: new Date('2026-06-17T10:00:00Z'), ...subscription })),
      createQueryBuilder: jest.fn(() => queryBuilder()),
    };
    paymentsService = {
      getEntitlements: jest.fn(async () => ({
        plan: 'premium',
        features: {
          ai_recommendations: { allowed: true, label: 'AI recommendations' },
          couples_household: { allowed: true, label: 'Couples and household mode' },
        },
      })),
      getFeatureCatalog: jest.fn(async () => ({
        features: [{ key: 'ai_recommendations' }, { key: 'couples_household' }],
        plans: { trial: ['ai_recommendations'], pro: ['ai_recommendations'], premium: ['ai_recommendations', 'couples_household'] },
      })),
      updatePlanFeatures: jest.fn(),
    };
    paymentEnv = {
      getActiveEnvironment: jest.fn(() => ({
        active: 'test',
        stripe: { configured: true, credentialMode: 'test' },
        paypal: { configured: true, credentialMode: 'test', env: 'sandbox' },
      })),
      setActiveEnvironment: jest.fn((mode: 'test' | 'live') => ({
        active: mode,
        stripe: { configured: true, credentialMode: mode },
        paypal: { configured: true, credentialMode: mode, env: mode === 'live' ? 'live' : 'sandbox' },
      })),
    };
    teamsService = {
      listAccounts: jest.fn(async () => teamRows),
      getPortal: jest.fn(async (id: string) => ({ team: teamRows.find((team) => team.id === id), members: [], metrics: {} })),
      updateAccount: jest.fn(),
    };
    const config = {
      get: jest.fn((key: string) => ({
        'admin.emails': 'admin@monivo.test',
        'app.nodeEnv': 'test',
        'app.apiPrefix': 'api/v1',
        'app.frontendUrl': 'http://localhost:3000',
        'stripe.publishableKey': 'pk_test',
        'stripe.secretKey': 'sk_test',
        'paypal.clientId': 'paypal-client',
        'paypal.clientSecret': 'paypal-secret',
        'ai.anthropicApiKey': '',
      })[key]),
    };

    service = new AdminService(
      config as any,
      dataSource as any,
      userRepo,
      subscriptionRepo,
      paymentsService,
      paymentEnv,
      teamsService,
      { count: jest.fn(async () => 0), find: jest.fn(async () => []), findOne: jest.fn(), create: jest.fn((x:any)=>x), save: jest.fn(async (x:any)=>x) } as any,
      { find: jest.fn(async () => []), findOne: jest.fn(), create: jest.fn((x:any)=>x), save: jest.fn(async (x:any)=>x) } as any,
      { isEmailDeliveryConfigured: jest.fn(() => false), queueNewsletterCampaign: jest.fn() } as any,
    );
  });

  it('serves connected live data for every admin sidebar module', async () => {
    const modules = [
      'dashboard',
      'revenue',
      'users',
      'subscriptions',
      'teams',
      'newsletter',
      'campaigns',
      'social',
      'paid-ads',
      'investor',
      'unit-economics',
      'funnel',
      'engagement',
      'behavior',
      'ai-features',
      'ai-logs',
      'health',
      'settings',
      'events',
    ];

    for (const moduleName of modules) {
      const result = await service.section(moduleName);
      expect(result.connected).toBe(true);
      expect(result.title).toBeTruthy();
      expect(result.metrics.length).toBeGreaterThan(0);
      expect(result.tables.length).toBeGreaterThan(0);
      expect(result.tables[0].columns.length).toBeGreaterThan(0);
    }
  });

  it('calculates dashboard and team analytics from realistic users, subscriptions, and teams', async () => {
    const dashboard = await service.section('dashboard');
    const teams = await service.section('teams');
    const marketing = await service.section('newsletter');

    expect(dashboard.metrics).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: 'Total users', value: 2 }),
      expect.objectContaining({ label: 'Active subscriptions', value: 1 }),
      expect.objectContaining({ label: 'MRR estimate', value: 181, format: 'currency' }),
    ]));
    expect(teams.metrics).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: 'Team accounts', value: 2 }),
      expect.objectContaining({ label: 'Active teams', value: 1 }),
      expect.objectContaining({ label: 'Seats sold', value: 30 }),
      expect.objectContaining({ label: 'Team MRR', value: 175, format: 'currency' }),
    ]));
    expect(marketing.metrics).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: 'New account signups (30d)', value: 18 }),
      expect.objectContaining({ label: 'New subscriptions (30d)', value: 6 }),
      expect.objectContaining({ label: 'New team accounts (30d)', value: 2 }),
    ]));
  });

  it('exports live admin sections as real CSV data', async () => {
    const csv = await service.exportSectionCsv('teams');

    expect(csv).toContain('"Section","Teams"');
    expect(csv).toContain('"Team accounts","2"');
    expect(csv).toContain('"Company","Admin","Plan","Status","Seats","Active","Pending","MRR","Created"');
    expect(csv).toContain('"Nimbus Finance"');
    expect(csv).toContain('"$175"');
  });

  it('keeps /admin frontend navigation aligned with live backend sections', () => {
    const html = fs.readFileSync('public/admin/index.html', 'utf8');
    const navSections = [...html.matchAll(/data-s="([^"]+)"/g)].map((match) => match[1]);
    const backendSections = new Set([
      'dashboard',
      'revenue',
      'users',
      'subscriptions',
      'teams',
      'newsletter',
      'campaigns',
      'social',
      'paid-ads',
      'investor',
      'unit-economics',
      'funnel',
      'engagement',
      'behavior',
      'ai-features',
      'ai-logs',
      'health',
      'settings',
      'events',
    ]);

    expect(navSections).toEqual(expect.arrayContaining([...backendSections]));
    expect(navSections.filter((section) => !backendSections.has(section))).toEqual([]);
    expect(html).toContain('LIVE_SECTIONS.teams');
    expect(html).toContain("apiFetch('/admin/sections/'");
  });
});
