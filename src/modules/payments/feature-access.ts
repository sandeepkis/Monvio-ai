import type { SubscriptionPlan } from './subscription.entity';

export type AccessPlan = 'free' | 'trial' | 'starter' | 'growth' | 'enterprise' | SubscriptionPlan;

export type FeatureKey =
  | 'core_app'
  | 'income'
  | 'budget'
  | 'entries'
  | 'streak'
  | 'goals'
  | 'reports'
  | 'ai_recommendations'
  | 'bank_sync'
  | 'subscription_detector'
  | 'bill_calendar'
  | 'receipt_ocr'
  | 'true_cost_full'
  | 'couples_household';

export interface FeatureDefinition {
  key: FeatureKey;
  label: string;
  description: string;
  plans: AccessPlan[];
}

export const ACCESS_PLANS: AccessPlan[] = ['free', 'trial', 'pro', 'premium', 'starter', 'growth', 'enterprise'];

export const FEATURE_CATALOG: Record<FeatureKey, FeatureDefinition> = {
  core_app: {
    key: 'core_app',
    label: 'Core app',
    description: 'Dashboard, safe-to-spend number, and account data.',
    plans: ['free', 'trial', 'pro', 'premium', 'starter', 'growth', 'enterprise'],
  },
  income: {
    key: 'income',
    label: 'Income setup',
    description: 'Monthly income, savings target, and invest target.',
    plans: ['free', 'trial', 'pro', 'premium', 'starter', 'growth', 'enterprise'],
  },
  budget: {
    key: 'budget',
    label: 'Budgeting',
    description: 'Fixed, variable, and financial budget categories.',
    plans: ['free', 'trial', 'pro', 'premium', 'starter', 'growth', 'enterprise'],
  },
  entries: {
    key: 'entries',
    label: 'Spending entries',
    description: 'Manual spending logs and transaction history.',
    plans: ['free', 'trial', 'pro', 'premium', 'starter', 'growth', 'enterprise'],
  },
  streak: {
    key: 'streak',
    label: 'Streaks',
    description: 'Daily logging streak and habit reminders.',
    plans: ['free', 'trial', 'pro', 'premium', 'starter', 'growth', 'enterprise'],
  },
  goals: {
    key: 'goals',
    label: 'Goals',
    description: 'Savings, debt, emergency, house, and vacation goals.',
    plans: ['free', 'trial', 'pro', 'premium', 'starter', 'growth', 'enterprise'],
  },
  reports: {
    key: 'reports',
    label: 'Reports',
    description: 'Monthly, daily, benchmark, and budget-vs-actual reports.',
    plans: ['free', 'trial', 'pro', 'premium', 'starter', 'growth', 'enterprise'],
  },
  ai_recommendations: {
    key: 'ai_recommendations',
    label: 'AI recommendations',
    description: 'Personalized spending insights and financial Q&A. Coming soon.',
    plans: ['pro', 'premium', 'enterprise'],
  },
  bank_sync: {
    key: 'bank_sync',
    label: 'Bank sync',
    description: 'Plaid connection and automatic transaction sync.',
    plans: ['premium', 'enterprise'],
  },
  subscription_detector: {
    key: 'subscription_detector',
    label: 'Subscription detector',
    description: 'Detect recurring subscription-style spending. Coming soon.',
    plans: ['pro', 'premium', 'enterprise'],
  },
  bill_calendar: {
    key: 'bill_calendar',
    label: 'Bill calendar',
    description: 'Bill calendar and danger-zone alerts.',
    plans: ['pro', 'premium', 'enterprise'],
  },
  receipt_ocr: {
    key: 'receipt_ocr',
    label: 'Receipt photo logging',
    description: 'OCR-powered receipt capture.',
    plans: ['pro', 'premium', 'enterprise'],
  },
  true_cost_full: {
    key: 'true_cost_full',
    label: 'True Cost full insights',
    description: 'Budget impact, investment projections, and context-aware insights.',
    plans: ['pro', 'premium', 'enterprise'],
  },
  couples_household: {
    key: 'couples_household',
    label: 'Couples and household mode',
    description: 'Shared household budgeting and partner access.',
    plans: ['premium', 'enterprise'],
  },
};

export const FEATURE_KEYS = Object.keys(FEATURE_CATALOG) as FeatureKey[];

export function featureAllowedForPlan(feature: FeatureKey, plan: AccessPlan): boolean {
  return FEATURE_CATALOG[feature].plans.includes(plan);
}

export function featuresForPlan(plan: AccessPlan): FeatureDefinition[] {
  return FEATURE_KEYS
    .filter((feature) => featureAllowedForPlan(feature, plan))
    .map((feature) => FEATURE_CATALOG[feature]);
}
