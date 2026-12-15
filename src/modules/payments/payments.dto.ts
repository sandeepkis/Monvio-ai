import { IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { SubscriptionBilling, SubscriptionPlan } from './subscription.entity';

export class CreateSubscriptionDto {
  @IsIn(['pro', 'premium'])
  plan: SubscriptionPlan;

  @IsIn(['monthly', 'annual'])
  billing: SubscriptionBilling;

  @IsEmail()
  @MaxLength(255)
  email: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

}

export class ConfirmPaypalSubscriptionDto extends CreateSubscriptionDto {
  @IsString()
  @MinLength(8)
  @MaxLength(255)
  subscriptionId: string;
}

export class ConfirmStripeSubscriptionDto {
  @IsString()
  @MinLength(8)
  @MaxLength(255)
  subscriptionId: string;
}

export class BillingPortalDto {
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  returnUrl?: string;
}
