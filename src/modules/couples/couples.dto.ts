import { IsBoolean, IsEmail, IsIn, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import type { MergeStrategy } from './household.entity';

export class CreateHouseholdDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  dailyBudget?: number;
}

export class CreateInviteDto {
  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;
}

export class AcceptInviteDto {
  @IsString()
  @MaxLength(80)
  token!: string;
}

export class MergeBudgetDto {
  @IsIn(['owner', 'partner', 'combined'])
  strategy!: MergeStrategy;
}

export class HouseholdEntryDto {
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsString()
  @MaxLength(100)
  category!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  memberId?: string;
}

export class HouseholdSettingsDto {
  @IsOptional()
  @IsBoolean()
  turnNudges?: boolean;

  @IsOptional()
  @IsBoolean()
  showEntryOwner?: boolean;

  @IsOptional()
  @IsBoolean()
  partnerNotifications?: boolean;

  @IsOptional()
  @IsUUID()
  turnMemberId?: string;
}
