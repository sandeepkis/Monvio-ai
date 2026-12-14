import { Module, MiddlewareConsumer, NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { BullModule } from '@nestjs/bull';
import { ScheduleModule } from '@nestjs/schedule';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { APP_GUARD, APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';

import {
  appConfig, dbConfig, redisConfig, jwtConfig,
  awsConfig, plaidConfig, notificationsConfig,
  throttleConfig, otelConfig, aiConfig, stripeConfig, paypalConfig, adminConfig,
} from './config';
import { envValidationSchema } from './config/env.validation';

import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { EmailVerifiedGuard } from './common/guards/email-verified.guard';
import { FeatureAccessGuard } from './common/guards/feature-access.guard';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';

import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { EntriesModule } from './modules/entries/entries.module';
import { BudgetModule } from './modules/budget/budget.module';
import { IncomeModule } from './modules/income/income.module';
import { StreakModule } from './modules/streak/streak.module';
import { GoalsModule } from './modules/goals/goals.module';
import { ReportsModule } from './modules/reports/reports.module';
import { PlaidModule } from './modules/plaid/plaid.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { SchedulerModule } from './modules/scheduler/scheduler.module';
import { HealthModule } from './modules/health/health.module';
import { AiModule } from './modules/ai/ai.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { TeamsModule } from './modules/teams/teams.module';
import { AdminModule } from './modules/admin/admin.module';
import { ComingFeaturesModule } from './modules/coming-features/coming-features.module';
import { AffordItModule } from './modules/afford-it/afford-it.module';
import { TrueCostModule } from './modules/true-cost/true-cost.module';
import { PersonalityQuizModule } from './modules/personality-quiz/personality-quiz.module';
import { BillCalendarModule } from './modules/bill-calendar/bill-calendar.module';
import { ReceiptLoggingModule } from './modules/receipt-logging/receipt-logging.module';
import { CouplesModule } from './modules/couples/couples.module';
import { AppBootstrapModule } from './modules/app-bootstrap/app-bootstrap.module';

import { User } from './modules/users/user.entity';
import { Entry } from './modules/entries/entry.entity';
import { BudgetCategory } from './modules/budget/budget-category.entity';
import { Income } from './modules/income/income.entity';
import { Streak } from './modules/streak/streak.entity';
import { Goal } from './modules/goals/goal.entity';
import { PlaidItem } from './modules/plaid/plaid-item.entity';
import { PlanFeature } from './modules/payments/plan-feature.entity';
import { TeamPlanCatalog } from './modules/payments/team-plan.entity';
import { Subscription } from './modules/payments/subscription.entity';
import { BillingInvoice } from './modules/payments/billing-invoice.entity';
import { TeamAccount } from './modules/teams/team-account.entity';
import { TeamMember } from './modules/teams/team-member.entity';
import { NewsletterSubscriber } from './modules/admin/newsletter-subscriber.entity';
import { NewsletterCampaign } from './modules/admin/newsletter-campaign.entity';
import { Household } from './modules/couples/household.entity';
import { HouseholdMember } from './modules/couples/household-member.entity';
import { HouseholdInvite } from './modules/couples/household-invite.entity';
import { HouseholdEntry } from './modules/couples/household-entry.entity';
import { Bill } from './modules/bill-calendar/bill.entity';

@Module({
  imports: [
    // ── Config ─────────────────────────────────────────────────
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: process.env.NODE_ENV === 'development'
        ? ['.env.dev', '.env']
        : '.env',
      validationSchema: envValidationSchema,
      validationOptions: { allowUnknown: true, abortEarly: false },
      load: [
        appConfig, dbConfig, redisConfig, jwtConfig,
        awsConfig, plaidConfig, notificationsConfig,
        throttleConfig, otelConfig, aiConfig, stripeConfig, paypalConfig, adminConfig,
      ],
    }),

    // ── Static Frontend Serving (public/ folder) ───────────────
    // This serves index.html, styles.css, app.js, images, etc.
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, '..', 'public'),
      serveRoot: '/',                    // Serve at root URL
      exclude: ['/api/*path'],           // Let API routes take priority
      serveStaticOptions: {
        index: 'index.html',
        fallthrough: true,               // Continue to next handler if file not found
        setHeaders: (res, path) => {
          // Force correct MIME types (critical on cPanel/Passenger)
          if (path.endsWith('.css')) {
            res.setHeader('Content-Type', 'text/css');
          }
          if (path.endsWith('.js')) {
            res.setHeader('Content-Type', 'application/javascript');
          }
          if (path.endsWith('.png') || path.endsWith('.jpg') || path.endsWith('.jpeg') || path.endsWith('.ico')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000'); // 1 year cache for assets
          }
        },
      },
    }),

    // ── Database ────────────────────────────────────────────────
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        type: 'postgres',
        host: cfg.get('database.host'),
        port: cfg.get('database.port'),
        database: cfg.get('database.name'),
        username: cfg.get('database.user'),
        password: cfg.get('database.password'),
        ssl: cfg.get('database.ssl') ? { rejectUnauthorized: false } : false,
        entities: [
          User, Entry, BudgetCategory, Income, Streak, Goal, PlaidItem,
          Subscription, BillingInvoice, PlanFeature, TeamPlanCatalog, TeamAccount, TeamMember, NewsletterSubscriber, NewsletterCampaign,
          Household, HouseholdMember, HouseholdInvite, HouseholdEntry, Bill,
        ],
        synchronize: cfg.get('database.synchronize'),
        logging: cfg.get('app.isDev') ? ['error'] : ['error'],
        connectTimeoutMS: 10000,
        retryAttempts: 20,
        retryDelay: 3000,
        migrations: ['dist/database/migrations/*.js'],
        migrationsRun: false,
      }),
    }),

    // ── Rate limiting ───────────────────────────────────────────
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        throttlers: [{
          ttl: (cfg.get<number>('throttle.ttl') ?? 60) * 1000,
          limit: cfg.get('throttle.limit') ?? 100,
        }],
      }),
    }),

    // ── Bull / Redis ────────────────────────────────────────────
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        redis: {
          host: cfg.get('redis.host'),
          port: cfg.get('redis.port'),
          password: cfg.get('redis.password') || undefined,
          ...(cfg.get<boolean>('redis.tls') ? { tls: {} } : {}),
          maxRetriesPerRequest: null,
          enableReadyCheck: false,
          retryStrategy: (times: number) => Math.min(times * 200, 5000),
        },
        defaultJobOptions: {
          removeOnComplete: 100,
          removeOnFail: 50,
        },
      }),
    }),

    // ── Cron scheduler ──────────────────────────────────────────
    ScheduleModule.forRoot(),

    // ── Feature modules ─────────────────────────────────────────
    AuthModule,
    UsersModule,
    EntriesModule,
    BudgetModule,
    IncomeModule,
    StreakModule,
    GoalsModule,
    ReportsModule,
    PlaidModule,
    NotificationsModule,
    SchedulerModule,
    HealthModule,
    AiModule,
    PaymentsModule,
    TeamsModule,
    AdminModule,
    ComingFeaturesModule,
    AffordItModule,
    TrueCostModule,
    PersonalityQuizModule,
    BillCalendarModule,
    ReceiptLoggingModule,
    CouplesModule,
    AppBootstrapModule,
  ],

  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: EmailVerifiedGuard },
    { provide: APP_GUARD, useClass: FeatureAccessGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RequestIdMiddleware)
      .forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
