import { Injectable } from '@nestjs/common';
import { AffordItDto } from './afford-it.dto';

const MONTHLY_WORK_WEEKS = 4.33;
const DEFAULT_WEEKLY_HOURS = 40;
const INVESTMENT_RETURN = 0.07;

@Injectable()
export class AffordItService {
  calculate(dto: AffordItDto) {
    const weeklyHours = dto.weeklyWorkHours ?? DEFAULT_WEEKLY_HOURS;
    const hourlyRate = dto.monthlyIncome / (weeklyHours * MONTHLY_WORK_WEEKS);
    const dailyBudget = dto.dailyBudget ?? this.deriveDailyBudget(dto.monthlyIncome, dto.monthlyBills, dto.monthlySavings, dto.daysLeft);
    const workHours = dto.amount / hourlyRate;
    const incomeDays = dto.amount / (dto.monthlyIncome / 30.44);
    const percentOfDailyBudget = (dto.amount / dailyBudget) * 100;
    const investedTenYearValue = this.futureValue(dto.amount, 10);
    const saveDaysAtThirtyPercent = Math.ceil(dto.amount / Math.max(1, dailyBudget * 0.3));
    const saveMonthsAtTenPercent = Math.ceil(dto.amount / Math.max(1, dto.monthlyIncome * 0.1));

    let verdict: 'yes' | 'stretch' | 'no';
    let title: string;
    let summary: string;
    if (percentOfDailyBudget <= 50 && workHours <= 2) {
      verdict = 'yes';
      title = 'Comfortably within budget';
      summary = `${this.money(dto.amount)} is ${Math.round(percentOfDailyBudget)}% of your daily budget and ${this.hours(workHours)} of work.`;
    } else if (percentOfDailyBudget <= 100) {
      verdict = 'yes';
      title = 'Affordable, but it uses your day';
      summary = `${this.money(dto.amount)} uses ${Math.round(percentOfDailyBudget)}% of today's budget. Fine when it is planned.`;
    } else if (percentOfDailyBudget <= 300) {
      verdict = 'stretch';
      title = 'A stretch. Plan it first';
      summary = `This is ${(percentOfDailyBudget / 100).toFixed(1)}x your daily budget. Save for about ${Math.ceil(percentOfDailyBudget / 100)} days.`;
    } else {
      verdict = 'no';
      title = 'Beyond your daily budget';
      summary = `This is ${Math.round(percentOfDailyBudget / 100)}x your daily budget. Consider saving for ${Math.ceil(dto.amount / dailyBudget)} days.`;
    }

    return {
      input: dto,
      verdict,
      title,
      summary,
      metrics: {
        workHours,
        incomeDays,
        percentOfDailyBudget,
        dailyBudget,
        investedTenYearValue,
        saveDaysAtThirtyPercent,
        saveMonthsAtTenPercent,
      },
      insight: this.insight(dto.amount, dailyBudget, percentOfDailyBudget, saveDaysAtThirtyPercent, saveMonthsAtTenPercent),
    };
  }

  private deriveDailyBudget(income: number, bills = 0, savings = 0, daysLeft = 30): number {
    return Math.max(1, (income - bills - savings) / daysLeft);
  }

  private futureValue(amount: number, years: number): number {
    return amount * Math.pow(1 + INVESTMENT_RETURN, years);
  }

  private insight(amount: number, dailyBudget: number, percent: number, saveDays: number, saveMonths: number) {
    if (percent <= 25) return { icon: 'spark', text: `Barely a dent. You could make this purchase ${Math.max(1, Math.floor(dailyBudget / amount))}x today and stay in budget.` };
    if (percent <= 100) return { icon: 'habit', text: `If this became a weekday habit, it would cost ${this.money(amount * 22)} per month.` };
    if (amount < 500) return { icon: 'plan', text: `Set aside 30% of your daily budget and this is ready in ${saveDays} days.` };
    return { icon: 'plan', text: `At 10% of monthly income, this takes about ${saveMonths} month${saveMonths > 1 ? 's' : ''} to save.` };
  }

  private money(value: number): string {
    return `$${Math.round(value).toLocaleString('en-US')}`;
  }

  private hours(value: number): string {
    if (value < 1) return `${Math.round(value * 60)}m`;
    return `${value.toFixed(value < 10 ? 1 : 0)}h`;
  }
}
