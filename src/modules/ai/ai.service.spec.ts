import { ConfigService } from '@nestjs/config';
import { AiService } from './ai.service';

const repo = () => ({
  findOne: jest.fn(),
  find: jest.fn(),
});

describe('AiService', () => {
  let budgetRepo: ReturnType<typeof repo>;
  let entryRepo: ReturnType<typeof repo>;
  let goalRepo: ReturnType<typeof repo>;
  let incomeRepo: ReturnType<typeof repo>;
  let streakRepo: ReturnType<typeof repo>;

  const today = new Date();
  const isoDay = (offsetDays: number) => {
    const date = new Date(today);
    date.setDate(today.getDate() + offsetDays);
    return date.toISOString().slice(0, 10);
  };

  const createService = (apiKey = '') => new AiService(
    { get: jest.fn((key: string) => key === 'ai.anthropicApiKey' ? apiKey : undefined) } as unknown as ConfigService,
    budgetRepo as any,
    entryRepo as any,
    goalRepo as any,
    incomeRepo as any,
    streakRepo as any,
  );

  beforeEach(() => {
    budgetRepo = repo();
    entryRepo = repo();
    goalRepo = repo();
    incomeRepo = repo();
    streakRepo = repo();

    incomeRepo.findOne.mockResolvedValue({
      salary: 6200,
      side: 400,
      passive: 100,
      savingsGoal: 500,
      investGoal: 250,
    });
    budgetRepo.find.mockResolvedValue([
      { name: 'Rent', catKey: 'rent', catId: 'rent-id', groupType: 'fixed', amount: 1850 },
      { name: 'Groceries', catKey: 'groceries', catId: 'groceries-id', groupType: 'variable', amount: 700 },
      { name: 'Dining', catKey: 'dining', catId: 'dining-id', groupType: 'variable', amount: 420 },
      { name: 'Shopping', catKey: 'shopping', catId: 'shopping-id', groupType: 'variable', amount: 300 },
      { name: 'Emergency Fund', catKey: 'emergency', catId: 'emergency-id', groupType: 'financial', amount: 350 },
    ]);
    entryRepo.find.mockImplementation(({ where }: any) => {
      const entries = [
        { amount: 96.25, category: 'groceries', entryDate: isoDay(-1), entryTs: 1006, note: 'Weekly groceries' },
        { amount: 42.5, category: 'dining', entryDate: isoDay(-2), entryTs: 1005, note: 'Dinner with friend' },
        { amount: 24.75, category: 'coffee', entryDate: isoDay(-2), entryTs: 1004, note: 'Coffee shop' },
        { amount: 138.99, category: 'shopping', entryDate: isoDay(-4), entryTs: 1003, note: 'Shoes' },
        { amount: 64.2, category: 'groceries', entryDate: isoDay(-6), entryTs: 1002, note: 'Market' },
        { amount: 18.5, category: 'dining', entryDate: isoDay(-8), entryTs: 1001, note: 'Lunch' },
      ];
      if (where?.entryDate?._type === 'between' || where?.entryDate?.type === 'between') return Promise.resolve(entries);
      return Promise.resolve(entries);
    });
    goalRepo.find.mockResolvedValue([
      { name: 'Emergency cushion', goalType: 'emergency', target: 5000, saved: 1800 },
    ]);
    streakRepo.findOne.mockResolvedValue({ days: 9, lastLog: isoDay(-1) });
    jest.restoreAllMocks();
  });

  it('returns a friendly fallback for empty questions without querying financial repos', async () => {
    const service = createService();
    const result = await service.ask('user-1', '   ');

    expect(result).toEqual({
      answer: 'Ask a specific money question and I will answer using your MONIVO data.',
      source: 'fallback',
    });
    expect(incomeRepo.findOne).not.toHaveBeenCalled();
    expect(entryRepo.find).not.toHaveBeenCalled();
  });

  it('answers affordability questions from real budget and spending context when AI provider is not configured', async () => {
    const service = createService();
    const result = await service.ask('user-1', 'Can I afford a $200 jacket this week?');

    expect(result.source).toBe('fallback');
    expect(result.answer).toContain('safe-to-spend');
    expect(result.answer).toContain('$200');
    expect(result.answer).toMatch(/\$\d+\/day/);
    expect(result.answer).toContain('variable budget');
  });

  it('generates five grounded fallback recommendations with no provider key', async () => {
    const service = createService();
    const result = await service.recommendations('user-1');

    expect(result.source).toBe('fallback');
    expect(result.recommendations).toHaveLength(5);
    expect(result.recommendations[0]).toEqual(expect.objectContaining({
      title: expect.stringContaining('groceries'),
      impact: expect.stringMatching(/high|med|info/),
      action: expect.any(String),
    }));
    expect(result.recommendations.some((item) => item.title.includes('Emergency cushion'))).toBe(true);
    expect(result.recommendations.every((item) => item.body.length > 20)).toBe(true);
  });

  it('falls back safely when Anthropic returns malformed recommendation JSON', async () => {
    const fetchMock = jest.spyOn(global, 'fetch' as any).mockResolvedValue({
      ok: true,
      json: async () => ({ content: [{ type: 'text', text: 'not json at all' }] }),
    } as any);
    const service = createService('sk-ant-test');

    const result = await service.recommendations('user-1');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.anthropic.com/v1/messages',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'x-api-key': 'sk-ant-test',
          'anthropic-version': '2023-06-01',
        }),
      }),
    );
    expect(result.source).toBe('fallback');
    expect(result.recommendations).toHaveLength(5);
  });

  it('uses Anthropic answer text when the provider responds successfully', async () => {
    jest.spyOn(global, 'fetch' as any).mockResolvedValue({
      ok: true,
      json: async () => ({ content: [{ type: 'text', text: 'You can spend $40 today and stay on pace.' }] }),
    } as any);
    const service = createService('sk-ant-test');

    const result = await service.ask('user-1', 'How much can I spend today?');

    expect(result).toEqual({
      answer: 'You can spend $40 today and stay on pace.',
      source: 'anthropic',
    });
  });
});
