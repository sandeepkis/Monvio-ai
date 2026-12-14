import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentsController } from './payments.controller';
import { PaymentEnvironmentService } from './payment-environment.service';
import { PaymentsService } from './payments.service';
import { PlanFeature } from './plan-feature.entity';
import { Subscription } from './subscription.entity';
import { User } from '../users/user.entity';
import { TeamAccount } from '../teams/team-account.entity';
import { TeamMember } from '../teams/team-member.entity';
import { TeamPlanCatalog } from './team-plan.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { BillingInvoice } from './billing-invoice.entity';
import { BillingInvoicesService } from './billing-invoices.service';
import { BillingInvoicesController } from './billing-invoices.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Subscription, User, PlanFeature, TeamPlanCatalog, TeamAccount, TeamMember, BillingInvoice]), NotificationsModule],
  controllers: [PaymentsController, BillingInvoicesController],
  providers: [PaymentsService, PaymentEnvironmentService, BillingInvoicesService],
  exports: [PaymentsService, PaymentEnvironmentService, BillingInvoicesService],
})
export class PaymentsModule {}
