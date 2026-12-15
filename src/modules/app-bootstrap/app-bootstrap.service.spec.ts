import { AppBootstrapService } from './app-bootstrap.service';

describe('AppBootstrapService feature access', () => {
  it('does not fetch or return sections denied by the resolved entitlements', async () => {
    const income = { get: jest.fn().mockResolvedValue({ salary: 1000 }) };
    const budget = { findAll: jest.fn().mockResolvedValue([{ id: 'budget-1' }]) };
    const streak = { get: jest.fn().mockResolvedValue({ current: 4 }) };
    const goals = { findAll: jest.fn().mockResolvedValue([{ id: 'goal-1' }]) };
    const entries = { findAll: jest.fn().mockResolvedValue({ items: [{ id: 'entry-1' }], total: 1, nextCursor: null }) };
    const entitlements = {
      features: {
        income: { allowed: true },
        budget: { allowed: false },
        streak: { allowed: false },
        goals: { allowed: true },
        entries: { allowed: false },
      },
    };
    const payments = {
      getCurrentSubscription: jest.fn().mockResolvedValue({ plan: 'free' }),
      getEntitlements: jest.fn().mockResolvedValue(entitlements),
    };
    const service = new AppBootstrapService(
      income as any,
      budget as any,
      streak as any,
      goals as any,
      entries as any,
      payments as any,
    );

    const result = await service.getBootstrap({ id: 'user-1' } as any, {});

    expect(result).toMatchObject({
      income: { salary: 1000 },
      budget: [],
      streak: null,
      goals: [{ id: 'goal-1' }],
      entries: { items: [], total: 0, nextCursor: null },
      entitlements,
    });
    expect(budget.findAll).not.toHaveBeenCalled();
    expect(streak.get).not.toHaveBeenCalled();
    expect(entries.findAll).not.toHaveBeenCalled();
  });
});
