import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class BillInputDto {
  @IsOptional()
  @IsInt()
  id?: number;

  @IsString()
  @MaxLength(80)
  name!: string;

  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsInt()
  @Min(1)
  @Max(31)
  day!: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  cat?: string;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  icon?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  recur?: string;

  @IsOptional()
  @IsBoolean()
  paid?: boolean;
}

export class BillCalendarDto {
  @IsOptional()
  @IsNumber()
  @Min(1)
  monthlyIncome?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  todayDay?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BillInputDto)
  bills!: BillInputDto[];
}

export class CreateBillDto {
  @IsString()
  @MaxLength(80)
  name!: string;

  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsInt()
  @Min(1)
  @Max(31)
  day!: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  cat?: string;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  icon?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  recur?: string;

  @IsOptional()
  @IsBoolean()
  paid?: boolean;
}

export class UpdateBillDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  amount?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  day?: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  cat?: string;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  icon?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  recur?: string;

  @IsOptional()
  @IsBoolean()
  paid?: boolean;
}

export class BillNotificationPreferencesDto {
  @IsInt()
  @Min(1)
  @Max(7)
  reminderDays!: number;

  @IsBoolean()
  dangerZone!: boolean;

  @IsBoolean()
  upcomingBill!: boolean;

  @IsBoolean()
  paymentConfirmed!: boolean;

  @IsBoolean()
  monthlySummary!: boolean;

  @IsBoolean()
  safeToSpend!: boolean;

  @IsBoolean()
  quietHours!: boolean;
}
