import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { BudgetCategory } from '../budget/budget-category.entity';
import { Entry } from '../entries/entry.entity';
import { Goal } from '../goals/goal.entity';
import { Income } from '../income/income.entity';
import { Streak } from '../streak/streak.entity';

@Module({
  imports: [TypeOrmModule.forFeature([BudgetCategory, Entry, Goal, Income, Streak])],
  controllers: [AiController],
  providers: [AiService],
  exports: [AiService],
})
export class AiModule {}
