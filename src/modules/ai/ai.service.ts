import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, MoreThanOrEqual, Repository } from 'typeorm';
import { BudgetCategory } from '../budget/budget-category.entity';
import { Entry } from '../entries/entry.entity';
import { Goal } from '../goals/goal.entity';
import { Income } from '../income/income.entity';
import { Streak } from '../streak/streak.entity';

type AnthropicMessage = { content: Array<{ type: string; text: string }> };

type AiRecommendation = {
  title: string;
  body: string;
  impact: 'high' | 'med' | 'info';
  saving: string;
  action: string;
};

type AiAnswerResult = {
  answer: string;
  source: 'anthropic' | 'fallback';
};

type AiRecommendationResult = {
  recommendations: AiRecommendation[];
  source: 'anthropic' | 'fallback';
};

type AiContext = {
  income: {
    salary: number;
    side: number;
    passive: number;
    total: number;
    savingsGoal: number;
    investGoal: number;
  };
  budget: Array<{
    name: string;
    key: string;
    group: string;
    amount: number;
  }>;
  entries: Array<{
    amount: number;
    category: string;
    date: string;
    note: string;
  }>;
  goals: Array<{
    name: string;
    type: string;
    target: number;
    saved: number;
    remaining: number;
    progressPct: number;
  }>;
  streak: {
    days: number;
    lastLog: string | null;
  };
  metrics: {
    daysTracked: number;
    monthSpent: number;
    last30Spent: number;
    avgTrackedDay: number;
    monthlyBudget: number;
    fixedBudget: number;
    variableBudget: number;
    financialBudget: number;
    safeToSpendDaily: number;
    remainingVariableBudget: number;
    projectedMonthVariableSpend: number;
    savingsRatePct: number | null;
    topCategories: Array<{ category: string; total: number; count: number }>;
    highestSpendDay: { day: string; average: number } | null;
  };
};

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly apiKey: string | null;
  private readonly model = 'claude-sonnet-4-20250514';

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(BudgetCategory) private readonly budgetRepo: Repository<BudgetCategory>,
    @InjectRepository(Entry) private readonly entryRepo: Repository<Entry>,
    @InjectRepository(Goal) private readonly goalRepo: Repository<Goal>,
    @InjectRepository(Income) private readonly incomeRepo: Repository<Income>,
    @InjectRepository(Streak) private readonly streakRepo: Repository<Streak>,
  ) {
    this.apiKey = config.get<string>('ai.anthropicApiKey') || null;
    if (!this.apiKey) {
      this.logger.warn('ANTHROPIC_API_KEY not set - AI features will use calculated fallback responses');
    }
  }

  async ask(userId: string, question: string): Promise<AiAnswerResult> {
    const cleanQuestion = question.trim();
    if (!cleanQuestion) {
      return {
        answer: 'Ask a specific money question and I will answer using your MONIVO data.',
        source: 'fallback',
      };
    }

    const context = await this.buildContext(userId);
    const prompt = this.askPrompt(cleanQuestion, context);
    const answer = this.apiKey ? await this.completeText(prompt, 420) : '';
    return answer
      ? { answer, source: 'anthropic' }
      : { answer: this.fallbackAnswer(cleanQuestion, context), source: 'fallback' };
  }

  async recommendations(userId: string): Promise<AiRecommendationResult> {
    const context = await this.buildContext(userId);
    const prompt = this.recommendationsPrompt(context);
    const text = this.apiKey ? await this.completeText(prompt, 1200) : '';
    const parsed = this.parseRecommendations(text);
    return parsed.length
      ? { recommendations: parsed, source: 'anthropic' }
      : { recommendations: this.fallbackRecommendations(context), source: 'fallback' };
  }

  private async buildContext(userId: string): Promise<AiContext> {
    const today = new Date();
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const thirtyDaysAgo = new Date(today);
    thirtyDaysAgo.setDate(today.getDate() - 30);

    const [income, budgetRows, entries30, monthEntries, goals, streak] = await Promise.all([
      this.incomeRepo.findOne({ where: { userId } }),
      this.budgetRepo.find({ where: { userId }, order: { sortOrder: 'ASC' } }),
      this.entryRepo.find({
        where: { userId, entryDate: MoreThanOrEqual(this.dateOnly(thirtyDaysAgo)) },
        order: { entryDate: 'DESC', entryTs: 'DESC' },
        take: 200,
      }),
      this.entryRepo.find({
        where: { userId, entryDate: Between(this.dateOnly(monthStart), this.dateOnly(today)) },
        order: { entryDate: 'ASC', entryTs: 'ASC' },
      }),
      this.goalRepo.find({ where: { userId }, order: { updatedAt: 'DESC' }, take: 10 }),
      this.streakRepo.findOne({ where: { userId } }),
    ]);

    const normalizedIncome = {
      salary: Number(income?.salary ?? 0),
      side: Number(income?.side ?? 0),
      passive: Number(income?.passive ?? 0),
      total: Number(income?.salary ?? 0) + Number(income?.side ?? 0) + Number(income?.passive ?? 0),
      savingsGoal: Number(income?.savingsGoal ?? 0),
      investGoal: Number(income?.investGoal ?? 0),
    };

    const budget = budgetRows.map((row) => ({
      name: row.name,
      key: row.catKey ?? row.catId,
      group: row.groupType,
      amount: Number(row.amount),
    }));
    const fixedBudget = this.sum(budget.filter((row) => row.group === 'fixed').map((row) => row.amount));
    const variableBudget = this.sum(budget.filter((row) => row.group === 'variable').map((row) => row.amount));
    const financialBudget = this.sum(budget.filter((row) => row.group === 'financial').map((row) => row.amount));
    const monthlyBudget = fixedBudget + variableBudget + financialBudget;

    const monthSpent = this.sum(monthEntries.map((entry) => Number(entry.amount)));
    const variableSpent = this.sum(monthEntries
      .filter((entry) => this.isVariableCategory(entry.category, budget))
      .map((entry) => Number(entry.amount)));
    const last30Spent = this.sum(entries30.map((entry) => Number(entry.amount)));
    const trackedDays = new Set(entries30.map((entry) => entry.entryDate)).size;
    const avgTrackedDay = trackedDays ? last30Spent / trackedDays : 0;
    const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    const dayOfMonth = today.getDate();
    const remainingDays = Math.max(daysInMonth - dayOfMonth + 1, 1);

    const byCategory = new Map<string, { category: string; total: number; count: number }>();
    for (const entry of monthEntries) {
      const category = entry.category;
      const current = byCategory.get(category) ?? { category, total: 0, count: 0 };
      current.total += Number(entry.amount);
      current.count += 1;
      byCategory.set(category, current);
    }

    return {
      income: normalizedIncome,
      budget,
      entries: entries30.slice(0, 80).map((entry) => ({
        amount: Number(entry.amount),
        category: entry.category,
        date: entry.entryDate,
        note: entry.note,
      })),
      goals: goals.map((goal) => {
        const target = Number(goal.target);
        const saved = Number(goal.saved);
        return {
          name: goal.name,
          type: goal.goalType,
          target,
          saved,
          remaining: Math.max(target - saved, 0),
          progressPct: target ? Math.round((saved / target) * 100) : 0,
        };
      }),
      streak: {
        days: streak?.days ?? 0,
        lastLog: streak?.lastLog ?? null,
      },
      metrics: {
        daysTracked: trackedDays,
        monthSpent,
        last30Spent,
        avgTrackedDay,
        monthlyBudget,
        fixedBudget,
        variableBudget,
        financialBudget,
        safeToSpendDaily: Math.max(variableBudget - variableSpent, 0) / remainingDays,
        remainingVariableBudget: Math.max(variableBudget - variableSpent, 0),
        projectedMonthVariableSpend: dayOfMonth ? (variableSpent / dayOfMonth) * daysInMonth : variableSpent,
        savingsRatePct: normalizedIncome.total
          ? Math.round(((financialBudget + normalizedIncome.savingsGoal + normalizedIncome.investGoal) / normalizedIncome.total) * 100)
          : null,
        topCategories: Array.from(byCategory.values()).sort((a, b) => b.total - a.total).slice(0, 6),
        highestSpendDay: this.highestSpendDay(entries30),
      },
    };
  }

  private askPrompt(question: string, context: AiContext) {
    return [
      'You are MONIVO AI, a warm, specific personal finance assistant.',
      'Use only the provided user context. Do not invent account balances, debts, or transactions.',
      'Answer in 2-4 short sentences. Mention exact numbers where useful. No shame, no generic lectures.',
      '',
      `User question: ${question}`,
      '',
      this.contextBlock(context),
    ].join('\n');
  }

  private recommendationsPrompt(context: AiContext) {
    return [
      'You are MONIVO AI, a personal finance recommendation engine.',
      'Return ONLY valid JSON. No markdown. No commentary.',
      'Use the provided user context and create exactly 5 recommendations.',
      'Each recommendation must be specific, grounded in the numbers, and shame-free.',
      '',
      this.contextBlock(context),
      '',
      'JSON shape:',
      '[{"title":"max 9 words","body":"2-3 sentences with actual numbers","impact":"high|med|info","saving":"$XX/month or -","action":"short button label"}]',
    ].join('\n');
  }

  private contextBlock(context: AiContext) {
    return `User context JSON:\n${JSON.stringify(context, null, 2)}`;
  }

  private async completeText(prompt: string, maxTokens: number) {
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey ?? '',
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: maxTokens,
          temperature: 0.35,
          messages: [{ role: 'user', content: prompt }],
        }),
      });

      if (!res.ok) {
        this.logger.error(`Anthropic API error ${res.status}: ${await res.text()}`);
        return '';
      }

      const data = await res.json() as AnthropicMessage;
      return data.content
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('')
        .trim();
    } catch (e) {
      this.logger.error('AI request failed', e);
      return '';
    }
  }

  private parseRecommendations(text: string): AiRecommendation[] {
    if (!text) return [];
    try {
      const match = text.replace(/```json|```/g, '').match(/\[[\s\S]*\]/);
      const parsed = JSON.parse(match ? match[0] : text);
      if (!Array.isArray(parsed)) return [];
      return parsed.slice(0, 5).map((item) => ({
        title: String(item.title ?? '').slice(0, 80) || 'Review your spending',
        body: String(item.body ?? '').slice(0, 500) || 'Review your latest MONIVO numbers and choose one small adjustment.',
        impact: ['high', 'med', 'info'].includes(item.impact) ? item.impact : 'info',
        saving: String(item.saving ?? '-').slice(0, 40),
        action: String(item.action ?? 'Review').slice(0, 60),
      }));
    } catch {
      return [];
    }
  }

  private fallbackAnswer(question: string, context: AiContext) {
    const lower = question.toLowerCase();
    const daily = Math.round(context.metrics.safeToSpendDaily);
    const remaining = Math.round(context.metrics.remainingVariableBudget);
    const income = Math.round(context.income.total);
    const top = context.metrics.topCategories[0];

    if (lower.includes('afford')) {
      const amount = Number(lower.match(/\$?\s*(\d+(?:\.\d+)?)/)?.[1] ?? 0);
      if (amount > 0) {
        const days = daily > 0 ? Math.ceil(amount / daily) : 0;
        return `Your current safe-to-spend number is about $${daily}/day, with $${remaining} left in variable budget this month. A $${amount} purchase equals ${days || 'several'} day${days === 1 ? '' : 's'} of flexible spending, so it is safest if you can still cover your normal daily needs afterward.`;
      }
    }

    if (lower.includes('save')) {
      const target = context.metrics.savingsRatePct;
      return income
        ? `With $${income}/month income, your current savings and financial allocation is about ${target ?? 0}% of income. A solid next step is moving $${Math.max(25, Math.round(income * 0.02))}/month into your top goal until the habit feels automatic.`
        : 'Add your income first, then I can calculate a realistic monthly savings target from your actual budget.';
    }

    if (lower.includes('overspend') || lower.includes('spend')) {
      return top
        ? `Your biggest current-month category is ${top.category} at $${Math.round(top.total)} across ${top.count} entries. If you reduce that category by 10%, you could free up about $${Math.round(top.total * 0.1)} this month without changing everything at once.`
        : 'Log a few expenses first and I can point to the exact category driving your spending.';
    }

    return `Based on your current data, you have $${remaining} left in variable budget and a safe-to-spend number around $${daily}/day. The most useful next move is to watch your top category${top ? `, ${top.category}, which is at $${Math.round(top.total)} this month` : ''}.`;
  }

  private fallbackRecommendations(context: AiContext): AiRecommendation[] {
    const top = context.metrics.topCategories[0];
    const second = context.metrics.topCategories[1];
    const daily = Math.round(context.metrics.safeToSpendDaily);
    const projected = Math.round(context.metrics.projectedMonthVariableSpend);
    const variable = Math.round(context.metrics.variableBudget);
    const remaining = Math.round(context.metrics.remainingVariableBudget);
    const goal = context.goals.find((item) => item.remaining > 0);

    return [
      top
        ? {
            title: `Trim ${top.category} gently`,
            body: `${top.category} is your largest category this month at $${Math.round(top.total)}. A 10% reduction would free about $${Math.round(top.total * 0.1)} without requiring a full spending freeze.`,
            impact: top.total >= 300 ? 'high' : 'med',
            saving: `$${Math.round(top.total * 0.1)}/month`,
            action: 'Set a category cap',
          }
        : {
            title: 'Log three recent purchases',
            body: 'I need a little more spending history before I can spot patterns. Add three recent purchases and your recommendations will become much more specific.',
            impact: 'info',
            saving: '-',
            action: 'Add entries',
          },
      {
        title: 'Use your daily number',
        body: `Your current safe-to-spend estimate is $${daily}/day, with about $${remaining} left in variable budget. Checking that number before flexible purchases keeps decisions simple.`,
        impact: 'med',
        saving: '-',
        action: 'Review today',
      },
      {
        title: 'Watch month-end pace',
        body: `At your current pace, variable spending projects to about $${projected} against a $${variable} variable budget. If that gap feels high, choose one category to slow for the next 7 days.`,
        impact: projected > variable ? 'high' : 'info',
        saving: projected > variable ? `$${Math.round((projected - variable) / 2)}/month` : '-',
        action: 'Check reports',
      },
      second
        ? {
            title: `Review ${second.category} timing`,
            body: `${second.category} is also meaningful at $${Math.round(second.total)} this month. Look for repeat days or repeat notes, then move one purchase to next week if cash flow is tight.`,
            impact: 'med',
            saving: `$${Math.round(second.total * 0.08)}/month`,
            action: 'Find pattern',
          }
        : {
            title: 'Keep streak momentum',
            body: `Your current logging streak is ${context.streak.days} day${context.streak.days === 1 ? '' : 's'}. Keeping the habit alive matters because better recommendations depend on consistent data.`,
            impact: 'info',
            saving: '-',
            action: 'Log today',
          },
      goal
        ? {
            title: `Nudge ${goal.name}`,
            body: `${goal.name} is ${goal.progressPct}% funded with $${Math.round(goal.remaining)} remaining. Moving even $25 from flexible spending this month would keep the goal visibly moving.`,
            impact: 'info',
            saving: '-',
            action: 'Fund goal',
          }
        : {
            title: 'Create one money goal',
            body: 'A goal gives your budget a job beyond restriction. Add an emergency, debt, vacation, or investing goal so savings recommendations can become concrete.',
            impact: 'info',
            saving: '-',
            action: 'Create goal',
          },
    ];
  }

  private highestSpendDay(entries: Entry[]) {
    if (!entries.length) return null;
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const totals = new Map<number, { total: number; days: Set<string> }>();
    for (const entry of entries) {
      const dow = new Date(`${entry.entryDate}T00:00:00`).getDay();
      const current = totals.get(dow) ?? { total: 0, days: new Set<string>() };
      current.total += Number(entry.amount);
      current.days.add(entry.entryDate);
      totals.set(dow, current);
    }
    let best: { day: string; average: number } | null = null;
    for (const [dow, value] of totals) {
      const average = value.total / Math.max(value.days.size, 1);
      if (!best || average > best.average) best = { day: names[dow], average };
    }
    return best;
  }

  private isVariableCategory(category: string, budget: AiContext['budget']) {
    const match = budget.find((row) => row.key === category || row.name.toLowerCase() === category.toLowerCase());
    return match ? match.group === 'variable' : true;
  }

  private sum(values: number[]) {
    return values.reduce((total, value) => total + Number(value || 0), 0);
  }

  private dateOnly(date: Date) {
    return date.toISOString().slice(0, 10);
  }
}
