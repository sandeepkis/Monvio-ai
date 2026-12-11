import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RequireFeature } from '../../common/decorators/require-feature.decorator';
import { User } from '../users/user.entity';
import { BillCalendarDto, BillNotificationPreferencesDto, CreateBillDto, UpdateBillDto } from './bill-calendar.dto';
import { BillCalendarService } from './bill-calendar.service';

@ApiTags('bill-calendar')
@Controller('bill-calendar')
export class BillCalendarController {
  constructor(private readonly billCalendarService: BillCalendarService) {}

  @Post('analyze')
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @ApiOperation({ summary: 'Analyze bill totals, clusters, upcoming bills, and cash-flow risk' })
  analyze(@Body() dto: BillCalendarDto) {
    return this.billCalendarService.analyze(dto);
  }

  @Get('bills')
  @ApiBearerAuth()
  @RequireFeature('bill_calendar')
  @ApiOperation({ summary: 'Get saved recurring bills for the current user' })
  findBills(@CurrentUser() user: User) {
    return this.billCalendarService.findBills(user.id);
  }

  @Get('notification-preferences')
  @ApiBearerAuth()
  @RequireFeature('bill_calendar')
  @ApiOperation({ summary: 'Get saved bill notification preferences' })
  getNotificationPreferences(@CurrentUser() user: User) {
    return this.billCalendarService.getNotificationPreferences(user.id);
  }

  @Patch('notification-preferences')
  @ApiBearerAuth()
  @RequireFeature('bill_calendar')
  @ApiOperation({ summary: 'Update bill notification preferences' })
  updateNotificationPreferences(@CurrentUser() user: User, @Body() dto: BillNotificationPreferencesDto) {
    return this.billCalendarService.updateNotificationPreferences(user.id, dto);
  }

  @Post('bills')
  @ApiBearerAuth()
  @RequireFeature('bill_calendar')
  @ApiOperation({ summary: 'Create a recurring bill' })
  createBill(@CurrentUser() user: User, @Body() dto: CreateBillDto) {
    return this.billCalendarService.createBill(user.id, dto);
  }

  @Patch('bills/:id')
  @ApiBearerAuth()
  @RequireFeature('bill_calendar')
  @ApiOperation({ summary: 'Update a recurring bill' })
  updateBill(@CurrentUser() user: User, @Param('id') id: string, @Body() dto: UpdateBillDto) {
    return this.billCalendarService.updateBill(user.id, id, dto);
  }

  @Delete('bills/:id')
  @ApiBearerAuth()
  @RequireFeature('bill_calendar')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a recurring bill' })
  deleteBill(@CurrentUser() user: User, @Param('id') id: string) {
    return this.billCalendarService.deleteBill(user.id, id);
  }
}
