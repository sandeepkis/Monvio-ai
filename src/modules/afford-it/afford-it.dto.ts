import { IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class AffordItDto {
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;

  @IsNumber()
  @Min(1)
  monthlyIncome!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  dailyBudget?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  monthlyBills?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  monthlySavings?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(31)
  daysLeft?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  weeklyWorkHours?: number;
}
