import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../users/user.entity';
import { AdminService } from './admin.service';

class SubscribeNewsletterDto {
  @IsEmail() email: string;
  @IsBoolean() consent: boolean;
  @IsOptional() @IsString() @MaxLength(80) source?: string;
}

class UnsubscribeNewsletterDto {
  @IsString() @MinLength(20) @MaxLength(80) token: string;
}

class SaveCampaignDto {
  @IsString() @MinLength(1) @MaxLength(180) subject: string;
  @IsString() @MaxLength(20000) body: string;
}

@Controller()
export class NewsletterController {
  constructor(private readonly adminService: AdminService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('newsletter/subscribe')
  subscribe(@Body() dto: SubscribeNewsletterDto) {
    return this.adminService.subscribeNewsletter(dto);
  }

  @Public()
  @Post('newsletter/unsubscribe')
  unsubscribe(@Body() dto: UnsubscribeNewsletterDto) {
    return this.adminService.unsubscribeNewsletter(dto.token);
  }

  @Get('admin/newsletter')
  newsletter(@CurrentUser() user: User) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.newsletterData();
  }

  @Get('admin/campaigns')
  campaigns(@CurrentUser() user: User) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.campaigns();
  }

  @Post('admin/campaigns')
  createCampaign(@CurrentUser() user: User, @Body() dto: SaveCampaignDto) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.createCampaign(dto);
  }

  @Patch('admin/campaigns/:id')
  updateCampaign(@CurrentUser() user: User, @Param('id') id: string, @Body() dto: SaveCampaignDto) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.updateCampaign(id, dto);
  }

  @Post('admin/campaigns/:id/send')
  sendCampaign(@CurrentUser() user: User, @Param('id') id: string) {
    this.adminService.assertAdmin(user.email);
    return this.adminService.queueCampaign(id);
  }
}
