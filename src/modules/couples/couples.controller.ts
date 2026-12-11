import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RequireFeature } from '../../common/decorators/require-feature.decorator';
import { User } from '../users/user.entity';
import { AcceptInviteDto, CreateHouseholdDto, CreateInviteDto, HouseholdEntryDto, HouseholdSettingsDto, MergeBudgetDto } from './couples.dto';
import { CouplesService } from './couples.service';

@ApiTags('couples')
@Controller('couples')
export class CouplesController {
  constructor(private readonly couplesService: CouplesService) {}

  @Public()
  @Get('demo')
  @ApiOperation({ summary: 'Public dynamic household demo summary' })
  demo() {
    return this.couplesService.demoSummary();
  }

  @Public()
  @Post('demo/invite')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Public demo invite flow without persistence' })
  demoInvite(@Body() dto: CreateInviteDto) {
    return this.couplesService.demoInvite(dto);
  }

  @Public()
  @Post('demo/entry')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Public demo household entry calculation' })
  demoEntry(@Body() dto: HouseholdEntryDto) {
    return this.couplesService.demoEntry(dto);
  }

  @Post()
  @ApiBearerAuth()
  @RequireFeature('couples_household')
  @ApiOperation({ summary: 'Create a shared household for the current user' })
  create(@CurrentUser() user: User, @Body() dto: CreateHouseholdDto) {
    return this.couplesService.create(user, dto);
  }

  @Get('current')
  @ApiBearerAuth()
  @RequireFeature('couples_household')
  @ApiOperation({ summary: 'Get current user household summary when one exists' })
  current(@CurrentUser() user: User) {
    return this.couplesService.current(user.id);
  }

  @Post(':id/invites')
  @ApiBearerAuth()
  @RequireFeature('couples_household')
  @ApiOperation({ summary: 'Invite a partner into a household' })
  invite(@CurrentUser() user: User, @Param('id') id: string, @Body() dto: CreateInviteDto) {
    return this.couplesService.invite(user, id, dto);
  }

  @Post('invites/accept')
  @ApiBearerAuth()
  @RequireFeature('couples_household')
  @ApiOperation({ summary: 'Accept a household invite' })
  accept(@CurrentUser() user: User, @Body() dto: AcceptInviteDto) {
    return this.couplesService.accept(user, dto);
  }

  @Patch(':id/merge')
  @ApiBearerAuth()
  @RequireFeature('couples_household')
  @ApiOperation({ summary: 'Choose budget merge strategy for a household' })
  merge(@CurrentUser() user: User, @Param('id') id: string, @Body() dto: MergeBudgetDto) {
    return this.couplesService.merge(user.id, id, dto);
  }

  @Get(':id/summary')
  @ApiBearerAuth()
  @RequireFeature('couples_household')
  @ApiOperation({ summary: 'Get current household summary' })
  summary(@CurrentUser() user: User, @Param('id') id: string) {
    return this.couplesService.summary(user.id, id);
  }

  @Post(':id/entries')
  @ApiBearerAuth()
  @RequireFeature('couples_household')
  @ApiOperation({ summary: 'Log a shared household spending entry' })
  addEntry(@CurrentUser() user: User, @Param('id') id: string, @Body() dto: HouseholdEntryDto) {
    return this.couplesService.addEntry(user, id, dto);
  }

  @Patch(':id/settings')
  @ApiBearerAuth()
  @RequireFeature('couples_household')
  @ApiOperation({ summary: 'Update household settings' })
  updateSettings(@CurrentUser() user: User, @Param('id') id: string, @Body() dto: HouseholdSettingsDto) {
    return this.couplesService.updateSettings(user.id, id, dto);
  }

  @Post(':id/leave')
  @ApiBearerAuth()
  @RequireFeature('couples_household')
  @ApiOperation({ summary: 'Leave a household' })
  leave(@CurrentUser() user: User, @Param('id') id: string) {
    return this.couplesService.leave(user.id, id);
  }

  @Delete(':id/members/:memberId')
  @ApiBearerAuth()
  @RequireFeature('couples_household')
  @ApiOperation({ summary: 'Remove a household member' })
  removeMember(@CurrentUser() user: User, @Param('id') id: string, @Param('memberId') memberId: string) {
    return this.couplesService.removeMember(user.id, id, memberId);
  }
}
