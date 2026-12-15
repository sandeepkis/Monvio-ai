import { Body, Controller, Get, Headers, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../users/user.entity';
import { BillingPortalDto, ConfirmPaypalSubscriptionDto, ConfirmStripeSubscriptionDto, CreateSubscriptionDto } from './payments.dto';
import { PaymentsService } from './payments.service';

type RawBodyRequest = Request & { rawBody?: Buffer };

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Public()
  @Get('config')
  @ApiOperation({ summary: 'Get public payment configuration' })
  config() {
    return this.paymentsService.getPublicConfig();
  }

  @Public()
  @Get('features')
  @ApiOperation({ summary: 'Get plan-to-feature mapping and feature catalog' })
  features() {
    return this.paymentsService.getFeatureCatalog();
  }

  @Post('subscriptions')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create an incomplete Stripe subscription and return the payment client secret' })
  createSubscription(
    @CurrentUser() user: User,
    @Body() dto: CreateSubscriptionDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.paymentsService.createSubscription(user, dto, idempotencyKey);
  }

  @Post('subscriptions/confirm')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Sync a completed Stripe subscription after client-side payment confirmation' })
  confirmStripeSubscription(@CurrentUser() user: User, @Body() dto: ConfirmStripeSubscriptionDto) {
    return this.paymentsService.confirmStripeSubscription(user, dto);
  }

  @Post('paypal/subscriptions/confirm')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Verify and store an approved PayPal subscription' })
  confirmPaypalSubscription(@CurrentUser() user: User, @Body() dto: ConfirmPaypalSubscriptionDto) {
    return this.paymentsService.confirmPaypalSubscription(user, dto);
  }

  @Get('subscription')
  @ApiOperation({ summary: 'Get the current user subscription' })
  subscription(@CurrentUser() user: User) {
    return this.paymentsService.getCurrentSubscription(user.id);
  }

  @Post('subscription/refresh')
  @ApiOperation({ summary: 'Refresh the current Stripe subscription after billing portal changes' })
  refreshSubscription(@CurrentUser() user: User) {
    return this.paymentsService.refreshCurrentSubscription(user.id);
  }

  @Get('entitlements')
  @ApiOperation({ summary: 'Get the current user plan and feature access map' })
  entitlements(@CurrentUser() user: User) {
    return this.paymentsService.getEntitlements(user.id);
  }

  @Post('portal')
  @ApiOperation({ summary: 'Create a Stripe billing portal session for the current user' })
  portal(@CurrentUser() user: User, @Body() dto: BillingPortalDto = {}) {
    return this.paymentsService.createBillingPortal(user.id, dto.returnUrl);
  }

  @Post('cancel')
  @ApiOperation({ summary: 'Cancel the current user subscription' })
  cancel(@CurrentUser() user: User) {
    return this.paymentsService.cancelCurrentSubscription(user.id);
  }

  @Public()
  @Post('webhook')
  @ApiOperation({ summary: 'Handle Stripe subscription webhooks' })
  webhook(
    @Req() req: RawBodyRequest,
    @Headers('stripe-signature') signature: string | undefined,
  ) {
    return this.paymentsService.handleWebhook(req.rawBody ?? Buffer.from(JSON.stringify(req.body)), signature);
  }

  @Public()
  @Post('paypal/webhook')
  @ApiOperation({ summary: 'Handle verified PayPal subscription webhooks' })
  paypalWebhook(@Req() req: RawBodyRequest, @Headers() headers: Record<string, string | string[] | undefined>) {
    return this.paymentsService.handlePaypalWebhook(
      req.rawBody ?? Buffer.from(JSON.stringify(req.body)),
      headers,
    );
  }
}
