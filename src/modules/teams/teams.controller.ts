import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { BulkInviteTeamMembersDto, ConfirmTeamCheckoutDto, CreateTeamCheckoutDto, CreateTeamLeadDto, InviteTeamMemberDto, TeamBillingPortalDto, UpdateTeamSeatsDto, UpdateTeamSettingsDto } from './teams.dto';
import { TeamsService } from './teams.service';
import { User } from '../users/user.entity';

@ApiTags('teams')
@ApiBearerAuth()
@Controller('teams')
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @Public()
  @Post('leads')
  @ApiOperation({ summary: 'Submit a teams demo/contact request' })
  createLead(@Body() dto: CreateTeamLeadDto) {
    return this.teamsService.createLead(dto);
  }

  @Post('checkout')
  @ApiOperation({ summary: 'Start a paid Stripe subscription for the signed-in team administrator' })
  createCheckout(@CurrentUser() user: User, @Body() dto: CreateTeamCheckoutDto) {
    return this.teamsService.createCheckout(user, dto);
  }

  @Post('checkout/confirm')
  @ApiOperation({ summary: 'Confirm a completed Stripe team checkout for its signed-in administrator' })
  confirmCheckout(@CurrentUser() user: User, @Body() dto: ConfirmTeamCheckoutDto) {
    return this.teamsService.confirmCheckout(user, dto);
  }

  @Post(':id/billing-portal')
  @ApiOperation({ summary: 'Open the Stripe billing portal for the signed-in team administrator' })
  billingPortal(@CurrentUser() user: User, @Param('id') id: string, @Body() dto: TeamBillingPortalDto = {}) {
    return this.teamsService.createTeamBillingPortal(user.email, id, dto.returnUrl);
  }

  @Get('portal')
  @ApiOperation({ summary: 'Current teams portal data' })
  portal(@CurrentUser() user: User) {
    return this.teamsService.getPortalForAdmin(user.email);
  }

  @Get('me')
  @ApiOperation({ summary: 'Current user team membership and role' })
  memberAccess(@CurrentUser() user: User) {
    return this.teamsService.getMemberAccessForUser(user);
  }

  @Post('invites/accept')
  @ApiOperation({ summary: 'Accept the pending team invite for the current user email' })
  acceptInvite(@CurrentUser() user: User) {
    return this.teamsService.acceptInviteForUser(user);
  }

  @Post(':id/invites')
  @ApiOperation({ summary: 'Invite an employee to a team account' })
  invite(@CurrentUser() user: User, @Param('id') id: string, @Body() dto: InviteTeamMemberDto) {
    return this.teamsService.inviteForAdmin(user.email, id, dto);
  }

  @Post(':id/invites/bulk')
  @ApiOperation({ summary: 'Invite multiple employees to a team account' })
  bulkInvite(@CurrentUser() user: User, @Param('id') id: string, @Body() dto: BulkInviteTeamMembersDto) {
    return this.teamsService.bulkInviteForAdmin(user.email, id, dto);
  }

  @Patch(':id/seats')
  @ApiOperation({ summary: 'Update team seat count' })
  updateSeats(@CurrentUser() user: User, @Param('id') id: string, @Body() dto: UpdateTeamSeatsDto) {
    return this.teamsService.updateSeatsForAdmin(user.email, id, dto);
  }

  @Patch(':id/settings')
  @ApiOperation({ summary: 'Update team portal settings' })
  updateSettings(@CurrentUser() user: User, @Param('id') id: string, @Body() dto: UpdateTeamSettingsDto) {
    return this.teamsService.updateSettingsForAdmin(user.email, id, dto);
  }

  @Post(':id/invites/:memberId/resend')
  @ApiOperation({ summary: 'Refresh a pending team invite expiry' })
  resendInvite(@CurrentUser() user: User, @Param('id') id: string, @Param('memberId') memberId: string) {
    return this.teamsService.resendInviteForAdmin(user.email, id, memberId);
  }

  @Delete(':id/invites/:memberId')
  @ApiOperation({ summary: 'Cancel a pending team invite' })
  cancelInvite(@CurrentUser() user: User, @Param('id') id: string, @Param('memberId') memberId: string) {
    return this.teamsService.cancelInviteForAdmin(user.email, id, memberId);
  }

  @Delete(':id/members/:memberId')
  @ApiOperation({ summary: 'Remove a team member from the account' })
  removeMember(@CurrentUser() user: User, @Param('id') id: string, @Param('memberId') memberId: string) {
    return this.teamsService.removeMemberForAdmin(user.email, id, memberId);
  }
}
