import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { REQUIRED_FEATURE_KEY } from '../decorators/require-feature.decorator';
import { PaymentsService } from '../../modules/payments/payments.service';
import type { FeatureKey } from '../../modules/payments/feature-access';
import type { User } from '../../modules/users/user.entity';

@Injectable()
export class FeatureAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly paymentsService: PaymentsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const feature = this.reflector.getAllAndOverride<FeatureKey>(REQUIRED_FEATURE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!feature) return true;

    const req = context.switchToHttp().getRequest<{ user?: User }>();
    const user = req.user;
    if (!user) return true;

    const access = await this.paymentsService.getFeatureAccess(user.id, feature);
    if (access.allowed) return true;

    throw new HttpException(
      {
        message: 'Upgrade required for this feature.',
        feature,
        plan: access.plan,
        requiredPlans: access.requiredPlans,
      },
      HttpStatus.PAYMENT_REQUIRED,
    );
  }
}
