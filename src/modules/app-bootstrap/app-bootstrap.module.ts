import { Module } from '@nestjs/common';
import { AppBootstrapController } from './app-bootstrap.controller';
import { AppBootstrapService } from './app-bootstrap.service';
import { IncomeModule } from '../income/income.module';
import { BudgetModule } from '../budget/budget.module';
import { StreakModule } from '../streak/streak.module';
import { GoalsModule } from '../goals/goals.module';
import { EntriesModule } from '../entries/entries.module';
import { PaymentsModule } from '../payments/payments.module';

@Module({
  imports: [
    IncomeModule,
    BudgetModule,
    StreakModule,
    GoalsModule,
    EntriesModule,
    PaymentsModule,
  ],
  controllers: [AppBootstrapController],
  providers: [AppBootstrapService],
})
export class AppBootstrapModule {}
