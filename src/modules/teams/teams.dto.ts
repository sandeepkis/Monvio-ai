import { Type } from 'class-transformer';
import { IsArray, IsEmail, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import type { TeamBilling, TeamPlan, TeamStatus } from './team-account.entity';

export class CreateTeamLeadDto {
  @IsString()
  name: string;

  @IsEmail()
  email: string;

  @IsString()
  companyName: string;

  @IsString()
  teamSize: string;
}

export class CreateTeamCheckoutDto {
  @IsIn(['starter', 'growth', 'enterprise'])
  plan: TeamPlan;

  @IsIn(['monthly', 'annual'])
  billing: TeamBilling;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  seatCount: number;

  @IsString()
  @IsOptional()
  companyName?: string;
}

export class ConfirmTeamCheckoutDto {
  @IsString()
  @MinLength(8)
  @MaxLength(255)
  sessionId: string;
}

export class TeamBillingPortalDto {
  @IsString()
  @IsOptional()
  @MaxLength(2048)
  returnUrl?: string;
}

export class InviteTeamMemberDto {
  @IsEmail()
  email: string;

  @IsString()
  @IsOptional()
  name?: string;
}

export class UpdateTeamSeatsDto {
  @IsInt()
  @Min(1)
  @Max(10000)
  seatCount: number;
}

export class UpdateTeamAccountDto {
  @IsString()
  @IsOptional()
  companyName?: string;

  @IsString()
  @IsOptional()
  adminName?: string;

  @IsEmail()
  @IsOptional()
  adminEmail?: string;

  @IsIn(['starter', 'growth', 'enterprise'])
  @IsOptional()
  plan?: TeamPlan;

  @IsIn(['monthly', 'annual'])
  @IsOptional()
  billing?: TeamBilling;

  @IsIn(['lead', 'pending_payment', 'trialing', 'active', 'past_due', 'cancelled'])
  @IsOptional()
  status?: TeamStatus;

  @IsInt()
  @Min(1)
  @Max(10000)
  @IsOptional()
  seatCount?: number;

  @IsString()
  @IsOptional()
  senderName?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}

export class UpdateTeamSettingsDto {
  @IsString()
  @IsOptional()
  companyName?: string;

  @IsEmail()
  @IsOptional()
  adminEmail?: string;

  @IsString()
  @IsOptional()
  senderName?: string;
}

export class BulkInviteTeamMembersDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InviteTeamMemberDto)
  invites: InviteTeamMemberDto[];
}
