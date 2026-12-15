import { AffordItService } from './afford-it/afford-it.service';
import { BillCalendarService } from './bill-calendar/bill-calendar.service';
import { ComingFeaturesService } from './coming-features/coming-features.service';
import { PersonalityQuizService } from './personality-quiz/personality-quiz.service';
import { featureAllowedForPlan, FEATURE_CATALOG, FEATURE_KEYS } from './payments/feature-access';
import { ReceiptLoggingService } from './receipt-logging/receipt-logging.service';
import { TrueCostService } from './true-cost/true-cost.service';

describe('Pre-deploy product logic smoke tests', () => {
  it('keeps paid feature access aligned with the product tiers', () => {
    expect(featureAllowedForPlan('core_app', 'free')).toBe(true);
    expect(featureAllowedForPlan('income', 'free')).toBe(true);
    expect(featureAllowedForPlan('ai_recommendations', 'free')).toBe(false);
    expect(featureAllowedForPlan('core_app', 'trial')).toBe(true);
    expect(featureAllowedForPlan('receipt_ocr', 'trial')).toBe(false);
    expect(featureAllowedForPlan('bill_calendar', 'trial')).toBe(false);
    expect(featureAllowedForPlan('couples_household', 'trial')).toBe(false);
    expect(featureAllowedForPlan('receipt_ocr', 'pro')).toBe(true);
    expect(featureAllowedForPlan('bill_calendar', 'pro')).toBe(true);
    expect(featureAllowedForPlan('true_cost_full', 'pro')).toBe(true);
    expect(featureAllowedForPlan('couples_household', 'pro')).toBe(false);
    expect(featureAllowedForPlan('couples_household', 'premium')).toBe(true);
    expect(featureAllowedForPlan('bank_sync', 'premium')).toBe(true);

    for (const key of FEATURE_KEYS) {
      expect(FEATURE_CATALOG[key].plans.length).toBeGreaterThan(0);
      expect(FEATURE_CATALOG[key].label).toBeTruthy();
    }
  });

  it('exposes only complete live feature registry entries', () => {
    const features = new ComingFeaturesService().list();
    const keys = new Set(features.map((feature) => feature.key));

    expect(keys.size).toBe(features.length);
    expect(features).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'teams', status: 'live', module: 'teams', route: '/teams.html' }),
      expect.objectContaining({ key: 'couples', status: 'live', module: 'couples', route: '/couples.html' }),
      expect.objectContaining({ key: 'receipts', status: 'live', module: 'receipt-logging', route: '/ocr.html' }),
      expect.objectContaining({ key: 'true-cost', status: 'live', module: 'true-cost', route: '/true-cost.html' }),
      expect.objectContaining({ key: 'bill-calendar', status: 'live', module: 'bill-calendar', route: '/bills.html' }),
      expect.objectContaining({ key: 'afford-it', status: 'live', module: 'afford-it', route: '/afford-it.html' }),
    ]));
    expect(features.every((feature) => feature.route.startsWith('/'))).toBe(true);
  });

  it('calculates true cost from realistic income, work hours, and daily budget data', () => {
    const result = new TrueCostService().calculate({
      amount: 25,
      label: 'Lunch delivery',
      category: 'dining',
      monthlyIncome: 6000,
      dailyBudget: 100,
      weeklyWorkHours: 40,
      todayVariableTotal: 85,
    });

    expect(result.status).toBe('warn');
    expect(result.metrics.percentOfDailyBudget).toBeCloseTo(25, 2);
    expect(result.metrics.workMinutes).toBeCloseTo(43.3, 1);
    expect(result.metrics.incomeDays).toBeCloseTo(0.13, 2);
    expect(result.metrics.habitMonthly).toBe(750);
    expect(result.metrics.investedTenYearValue).toBeGreaterThan(49);
    expect(result.insight?.icon).toBe('habit');
  });

  it('limits free True Cost responses to work-time calculations', () => {
    const result = new TrueCostService().calculate({
      amount: 25,
      monthlyIncome: 6000,
      dailyBudget: 100,
      weeklyWorkHours: 40,
    }, false);

    expect(result.metrics.workMinutes).toBeCloseTo(43.3, 1);
    expect(result.metrics).not.toHaveProperty('investedTenYearValue');
    expect(result).not.toHaveProperty('insight');
    expect(result).not.toHaveProperty('status');
    expect(result).not.toHaveProperty('input');
  });

  it('gives a conservative affordability verdict for large purchases', () => {
    const result = new AffordItService().calculate({
      amount: 1800,
      label: 'Laptop',
      monthlyIncome: 6000,
      monthlyBills: 2800,
      monthlySavings: 600,
      daysLeft: 20,
      weeklyWorkHours: 40,
    });

    expect(result.verdict).toBe('no');
    expect(result.metrics.dailyBudget).toBe(130);
    expect(result.metrics.percentOfDailyBudget).toBeCloseTo(1384.62, 2);
    expect(result.metrics.saveMonthsAtTenPercent).toBe(3);
    expect(result.metrics.investedTenYearValue).toBeGreaterThan(3500);
    expect(result.summary).toContain('daily budget');
  });

  it('detects bill-calendar danger clusters and unpaid totals', () => {
    const result = new BillCalendarService().analyze({
      monthlyIncome: 6000,
      todayDay: 2,
      bills: [
        { id: 1, name: 'Rent', amount: 1800, day: 1, paid: false },
        { id: 2, name: 'Car payment', amount: 420, day: 2, paid: false },
        { id: 3, name: 'Insurance', amount: 292, day: 3, paid: false },
        { id: 4, name: 'Streaming', amount: 15, day: 18, paid: true },
      ],
    });

    expect(result.total).toBe(2527);
    expect(result.unpaid).toBe(2512);
    expect(result.incomePercent).toBeCloseTo(42.12, 2);
    expect(result.dangerDays.red).toEqual(expect.arrayContaining([1, 2, 3]));
    expect(result.clusters.some((cluster) => cluster.severity === 'red' && cluster.total === 2512)).toBe(true);
    expect(result.upcoming[0].name).toBe('Car payment');
    expect(result.insight).toContain('bill cluster');
  });

  it('parses receipt text, categorizes line items, and commits only selected entries', async () => {
    const entriesService = { create: jest.fn((userId, dto) => Promise.resolve({ id: `entry-${dto.entryTs}`, userId, ...dto })) };
    const service = new ReceiptLoggingService(entriesService as any);
    const rawText = [
      'Trader Joes',
      'Cold Brew Coffee 4.50',
      'Vitamin D 12.99',
      'Laundry Detergent 8.25',
      'Subtotal 25.74',
      'Tax 2.06',
      'Total 27.80',
      'Visa 27.80',
    ].join('\n');

    const preview = service.preview({ rawText });
    expect(preview.merchant).toBe('Trader Joes');
    expect(preview.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'Cold Brew Coffee', price: 4.5, cat: 'coffee' }),
      expect.objectContaining({ name: 'Vitamin D', price: 12.99, cat: 'health' }),
      expect.objectContaining({ name: 'Laundry Detergent', price: 8.25, cat: 'household' }),
    ]));
    expect(preview.items.map((item) => item.name)).not.toEqual(expect.arrayContaining(['Subtotal', 'Tax', 'Total', 'Visa']));
    expect(preview.total).toBeCloseTo(25.74, 2);
    expect(preview.confidence).toBe(88);

    const committed = await service.commit('user-1', {
      merchant: preview.merchant,
      note: 'Work trip',
      items: [
        { name: 'Cold Brew Coffee', price: 4.5, cat: 'coffee', checked: true },
        { name: 'Vitamin D', price: 12.99, cat: 'health', checked: false },
        { name: 'Laundry Detergent', price: 8.25, cat: 'household', checked: true },
      ],
    });

    expect(committed.itemCount).toBe(2);
    expect(committed.total).toBeCloseTo(12.75, 2);
    expect(committed.imageRetained).toBe(false);
    expect(entriesService.create).toHaveBeenCalledTimes(2);
    expect(entriesService.create).toHaveBeenCalledWith('user-1', expect.objectContaining({
      amount: 4.5,
      category: 'coffee',
      note: 'Trader Joes - Cold Brew Coffee - Work trip',
    }));
  });

  it('accepts receipt image uploads without retaining image bytes', () => {
    const entriesService = { create: jest.fn() };
    const service = new ReceiptLoggingService(entriesService as any);

    const preview = service.previewUpload({
      originalname: 'receipt.jpg',
      mimetype: 'image/jpeg',
      size: 120_000,
      buffer: Buffer.from('fake-image'),
    }, {
      merchant: 'Cafe',
      rawText: 'Cafe\nLatte 5.25',
    });

    expect(preview.source).toBe('image-upload');
    expect(preview.image.retained).toBe(false);
    expect(preview.ocrEngine).toBe('client-supplied-text');
    expect(preview.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'Latte', price: 5.25, cat: 'coffee' }),
    ]));
  });

  it('returns user-friendly personality quiz budgets that always total 100%', () => {
    const result = new PersonalityQuizService().score({
      answers: ['planner', 'planner', 'balancer', 'planner', 'avoider'],
    });
    const budgetTotal = Object.values(result.budget).reduce((sum, value) => sum + value, 0);

    expect(result.type).toBe('planner');
    expect(result.name).toBe('The Planner');
    expect(result.traits.length).toBeGreaterThan(0);
    expect(budgetTotal).toBe(100);
  });
});
