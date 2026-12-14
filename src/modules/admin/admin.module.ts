import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Subscription } from '../payments/subscription.entity';
import { PaymentsModule } from '../payments/payments.module';
import { TeamsModule } from '../teams/teams.module';
import { User } from '../users/user.entity';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { NewsletterSubscriber } from './newsletter-subscriber.entity';
import { NewsletterCampaign } from './newsletter-campaign.entity';
import { NewsletterController } from './newsletter.controller';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [TypeOrmModule.forFeature([User, Subscription, NewsletterSubscriber, NewsletterCampaign]), PaymentsModule, TeamsModule, NotificationsModule],
  controllers: [AdminController, NewsletterController],
  providers: [AdminService],
})
export class AdminModule {}
