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
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [TypeOrmModule.forFeature([Subscription, User, PlanFeature, TeamAccount, TeamMember]), NotificationsModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, PaymentEnvironmentService],
  exports: [PaymentsService, PaymentEnvironmentService],
})
export class PaymentsModule {}
