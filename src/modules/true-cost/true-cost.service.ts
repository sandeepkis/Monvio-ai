import { Injectable } from '@nestjs/common';
import { TrueCostDto } from './true-cost.dto';

const MONTHLY_WORK_WEEKS = 4.33;
const DEFAULT_WEEKLY_HOURS = 40;
const INVESTMENT_RETURN = 0.07;

@Injectable()
export class TrueCostService {
  calculate(dto: TrueCostDto, includeFullInsights = true) {
    const weeklyHours = dto.weeklyWorkHours ?? DEFAULT_WEEKLY_HOURS;
    const hourlyRate = dto.monthlyIncome / (weeklyHours * MONTHLY_WORK_WEEKS);
    const workMinutes = hourlyRate > 0 ? (dto.amount / hourlyRate) * 60 : 0;
    const incomeDays = dto.amount / (dto.monthlyIncome / 30.44);
    const percentOfDailyBudget = (dto.amount / dto.dailyBudget) * 100;
    const investedTenYearValue = this.futureValue(dto.amount, 10);
    const habitMonthly = dto.amount * 30;
    const habitTenYearValue = this.annuityFutureValue(habitMonthly * 12, 10);
    const todayBudgetPercent = ((dto.todayVariableTotal ?? dto.amount) / dto.dailyBudget) * 100;
    const status = todayBudgetPercent > 100 ? 'bad' : todayBudgetPercent > 80 ? 'warn' : 'ok';

    return {
      ...(includeFullInsights ? { input: dto } : {}),
      ...(includeFullInsights ? {
        status,
        statusLabel: status === 'bad' ? "Over today's budget" : status === 'warn' ? 'Getting close' : 'Logged',
      } : {}),
      metrics: includeFullInsights ? {
        workMinutes,
        incomeDays,
        percentOfDailyBudget,
        investedTenYearValue,
        habitMonthly,
        habitTenYearValue,
      } : { workMinutes },
      ...(includeFullInsights ? { insight: this.insight(dto, percentOfDailyBudget, habitMonthly, habitTenYearValue) } : {}),
    };
  }

  private futureValue(amount: number, years: number): number {
    return amount * Math.pow(1 + INVESTMENT_RETURN, years);
  }

  private annuityFutureValue(annualAmount: number, years: number): number {
    return annualAmount * ((Math.pow(1 + INVESTMENT_RETURN, years) - 1) / INVESTMENT_RETURN);
  }

  private insight(dto: TrueCostDto, percent: number, habitMonthly: number, habitTenYearValue: number) {
    if (dto.isSavings) return { icon: 'growth', text: `${this.money(dto.amount)} saved monthly can become ${this.money(this.annuityFutureValue(dto.amount * 12, 10))} over 10 years at 7%.` };
    if (dto.isVariable === false) return { icon: 'fixed', text: 'Fixed cost logged. It affects monthly planning, not your daily variable budget.' };
    if (percent <= 15) return { icon: 'spark', text: 'Small spend. Keep logging and the full pattern becomes visible.' };
    if (percent <= 50) return { icon: 'habit', text: `As a daily habit, this becomes ${this.money(habitMonthly)} per month and ${this.money(habitTenYearValue)} over 10 years.` };
    if (percent <= 100) return { icon: 'watch', text: `This uses ${Math.round(percent)}% of today. Planned is fine; repeated needs a line in the budget.` };
    return { icon: 'alert', text: "You've gone past today's variable budget. Tomorrow's number resets with better data." };
  }

  private money(value: number): string {
    return `$${Math.round(value).toLocaleString('en-US')}`;
  }
}
