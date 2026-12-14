import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TeamAccount } from './team-account.entity';
import { TeamMember } from './team-member.entity';
import { TeamsController } from './teams.controller';
import { TeamsService } from './teams.service';
import { PaymentsModule } from '../payments/payments.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TeamPlanCatalog } from '../payments/team-plan.entity';

@Module({
  imports: [TypeOrmModule.forFeature([TeamAccount, TeamMember, TeamPlanCatalog]), PaymentsModule, NotificationsModule],
  controllers: [TeamsController],
  providers: [TeamsService],
  exports: [TeamsService],
})
export class TeamsModule {}
