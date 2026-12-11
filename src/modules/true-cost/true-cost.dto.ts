import { IsBoolean, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class TrueCostDto {
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;

  @IsNumber()
  @Min(1)
  monthlyIncome!: number;

  @IsNumber()
  @Min(1)
  dailyBudget!: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  weeklyWorkHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  todayVariableTotal?: number;

  @IsOptional()
  @IsBoolean()
  isSavings?: boolean;

  @IsOptional()
  @IsBoolean()
  isVariable?: boolean;
}
