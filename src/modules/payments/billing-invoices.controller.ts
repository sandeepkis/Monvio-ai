import { Controller, Get, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { User } from '../users/user.entity';
import { BillingInvoicesService } from './billing-invoices.service';

@Controller('billing/invoices')
export class BillingInvoicesController {
  constructor(private readonly invoices: BillingInvoicesService) {}

  @Public()
  @Get('public/:token')
  @ApiOperation({ summary: 'View a secure MONIVO invoice link' })
  getPublic(@Param('token') token: string) {
    return this.invoices.getPublic(token);
  }

  @Get()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List invoices for the signed-in user' })
  list(@CurrentUser() user: User) {
    return this.invoices.listForUser(user.id, user.email);
  }
}
