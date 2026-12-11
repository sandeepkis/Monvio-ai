import { Injectable } from '@nestjs/common';
import { IsDateString, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Transform } from 'class-transformer';
import { User } from '../users/user.entity';
import { IncomeService } from '../income/income.service';
import { BudgetService } from '../budget/budget.service';
import { StreakService } from '../streak/streak.service';
import { GoalsService } from '../goals/goals.service';
import { EntriesService } from '../entries/entries.service';
import { PaymentsService } from '../payments/payments.service';

export class AppBootstrapQueryDto {
  @IsDateString()
  @IsOptional()
  entriesFrom?: string;

  @IsDateString()
  @IsOptional()
  entriesTo?: string;

  @IsOptional()
  @Transform(({ value }) => (value ? Number(value) : undefined))
  @IsInt()
  @Min(1)
  @Max(200)
  entriesLimit?: number;
}

@Injectable()
export class AppBootstrapService {
  constructor(
    private readonly incomeService: IncomeService,
    private readonly budgetService: BudgetService,
    private readonly streakService: StreakService,
    private readonly goalsService: GoalsService,
    private readonly entriesService: EntriesService,
    private readonly paymentsService: PaymentsService,
  ) {}

  async getBootstrap(user: User, query: AppBootstrapQueryDto) {
    const range = this.entryRange(query);
    const [income, budget, streak, goals, subscription, entitlements, entries] =
      await Promise.all([
        this.incomeService.get(user.id),
        this.budgetService.findAll(user.id),
        this.streakService.get(user.id),
        this.goalsService.findAll(user.id),
        this.paymentsService.getCurrentSubscription(user.id),
        this.paymentsService.getEntitlements(user.id),
        this.entriesService.findAll(user.id, {
          from: range.from,
          to: range.to,
          limit: query.entriesLimit ?? 200,
        }),
      ]);

    return {
      user: {
        id: user.id,
        email: user.email,
        fname: user.fname,
        lname: user.lname,
        initials: user.initials,
        emailVerified: user.emailVerified,
        trialEndsAt: user.trialEndsAt,
        createdAt: user.createdAt,
      },
      income,
      budget,
      streak,
      goals,
      subscription,
      entitlements,
      entries,
    };
  }

  private entryRange(query: AppBootstrapQueryDto) {
    if (query.entriesFrom && query.entriesTo) {
      return { from: query.entriesFrom, to: query.entriesTo };
    }
    const now = new Date();
    const to = now.toISOString().slice(0, 10);
    const fromDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 1));
    return { from: fromDate.toISOString().slice(0, 10), to };
  }
}
