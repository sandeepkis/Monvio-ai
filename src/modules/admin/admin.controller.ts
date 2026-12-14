import { Body, Controller, Get, Param, Patch, Query, Res } from '@nestjs/common';
import { IsArray, IsInt, IsIn, IsOptional, IsString, Min, Max, MaxLength } from 'class-validator';
import { FeatureKey } from '../payments/feature-access';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../users/user.entity';
import {
  AdminService,
  AdminPaymentEnvironmentDto,
  AdminUpdateFeatureOverridesDto,
  AdminUpdatePlanFeaturesDto,
  AdminUpdateSubscriptionDto,
  AdminUpsertUserSubscriptionDto,
} from './admin.service';
import { AccessPlan } from '../payments/feature-access';
import { UpdateTeamAccountDto } from '../teams/teams.dto';

class UpdateTeamPlanCatalogDto {
  @IsInt() @Min(0) monthlyPriceCents: number;
  @IsInt() @Min(0) annualPriceCents: number;
  @IsInt() @Min(1) @Max(10000) minSeats: number;
  @IsInt() @Min(1) @Max(10000) maxSeats: number;
  @IsOptional() @IsString() @MaxLength(255) stripePriceMonthlyId?: string | null;
  @IsOptional() @IsString() @MaxLength(255) stripePriceAnnualId?: string | null;
  @IsArray() @IsIn(['core_app','income','budget','entries','streak','goals','reports','ai_recommendations','bank_sync','subscription_detector','bill_calendar','receipt_ocr','true_cost_full','couples_household'], { each: true }) features: FeatureKey[];
}

@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Admin dashboard summary metrics' })
  summary(@CurrentUser() user: User) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.summary();
  }

  @Get('users')
  @ApiOperation({ summary: 'Recent users for admin dashboard' })
  users(@CurrentUser() user: User, @Query('limit') limit?: number) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.users(Number(limit) || 50);
  }

  @Get('users/:id/entitlements')
  @ApiOperation({ summary: 'Feature access for a specific user' })
  userEntitlements(@CurrentUser() user: User, @Param('id') id: string) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.userEntitlements(id);
  }

  @Patch('users/:id/features')
  @ApiOperation({ summary: 'Admin override feature access without changing plan or billing' })
  updateUserFeatures(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() dto: AdminUpdateFeatureOverridesDto,
  ) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.updateUserFeatureOverrides(id, dto);
  }

  @Patch('plans/:plan/features')
  @ApiOperation({ summary: 'Admin update plan features without changing price or billing' })
  updatePlanFeatures(
    @CurrentUser() user: User,
    @Param('plan') plan: AccessPlan,
    @Body() dto: AdminUpdatePlanFeaturesDto,
  ) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.updatePlanFeatures(plan, dto);
  }

  @Patch('team-plans/:plan')
  @ApiOperation({ summary: 'Admin update team plan pricing, seat limits, and feature entitlements' })
  updateTeamPlan(@CurrentUser() user: User, @Param('plan') plan: 'starter' | 'growth' | 'enterprise', @Body() dto: UpdateTeamPlanCatalogDto) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.updateTeamPlan(plan, dto);
  }

  @Get('subscriptions')
  @ApiOperation({ summary: 'Recent subscriptions for admin dashboard' })
  subscriptions(@CurrentUser() user: User, @Query('limit') limit?: number) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.subscriptions(Number(limit) || 50);
  }

  @Get('teams')
  @ApiOperation({ summary: 'Team accounts for admin dashboard' })
  teams(@CurrentUser() user: User, @Query('limit') limit?: number) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.teams(Number(limit) || 50);
  }

  @Get('teams/:id/portal')
  @ApiOperation({ summary: 'Team portal data for a team account' })
  teamPortal(@CurrentUser() user: User, @Param('id') id: string) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.teamPortal(id);
  }

  @Patch('teams/:id')
  @ApiOperation({ summary: 'Admin update a team account' })
  updateTeam(@CurrentUser() user: User, @Param('id') id: string, @Body() dto: UpdateTeamAccountDto) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.updateTeam(id, dto);
  }

  @Patch('subscriptions/:id')
  @ApiOperation({ summary: 'Admin update a subscription plan, billing, or status' })
  updateSubscription(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() dto: AdminUpdateSubscriptionDto,
  ) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.updateSubscription(id, dto);
  }

  @Patch('users/:id/subscription')
  @ApiOperation({ summary: 'Admin create or update app-access subscription for a user' })
  upsertUserSubscription(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() dto: AdminUpsertUserSubscriptionDto,
  ) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.upsertUserSubscription(id, dto);
  }

  @Get('revenue')
  @ApiOperation({ summary: 'Revenue grouped by plan, billing cycle, provider, and status' })
  revenue(@CurrentUser() user: User) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.revenue();
  }

  @Get('events')
  @ApiOperation({ summary: 'Recent live admin event feed from users and subscriptions' })
  events(@CurrentUser() user: User, @Query('limit') limit?: number) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.events(Number(limit) || 50);
  }

  @Get('system')
  @ApiOperation({ summary: 'Live admin system status and runtime configuration summary' })
  system(@CurrentUser() user: User) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.system();
  }

  @Patch('payment-environment')
  @ApiOperation({ summary: 'Switch active payment credentials between test and live' })
  setPaymentEnvironment(@CurrentUser() user: User, @Body() dto: AdminPaymentEnvironmentDto) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.setPaymentEnvironment(dto.mode);
  }

  @Get('sections/:section')
  @ApiOperation({ summary: 'Dynamic live data for an admin dashboard section' })
  section(@CurrentUser() user: User, @Param('section') section: string) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.section(section);
  }

  @Get('exports/:section')
  @ApiOperation({ summary: 'Download live admin section data as CSV' })
  async exportSection(
    @CurrentUser() user: User,
    @Param('section') section: string,
    @Res() res: Response,
  ) {
    this.adminService.assertAdmin(user.email);
    const csv = await this.adminService.exportSectionCsv(section);
    const safeName = section.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'admin';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="monivo-${safeName}-export.csv"`);
    res.send(csv);
  }
}
