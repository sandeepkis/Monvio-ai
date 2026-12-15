import { Body, Controller, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PaymentsService } from '../payments/payments.service';
import { User } from '../users/user.entity';
import { TrueCostDto } from './true-cost.dto';
import { TrueCostService } from './true-cost.service';

@ApiTags('true-cost')
@Controller('true-cost')
export class TrueCostController {
  constructor(
    private readonly trueCostService: TrueCostService,
    private readonly paymentsService: PaymentsService,
  ) {}

  @Post('calculate')
  @Throttle({ default: { limit: 80, ttl: 60_000 } })
  @ApiOperation({ summary: 'Convert a spend into working time, budget impact, and opportunity cost' })
  async calculate(@CurrentUser() user: User, @Body() dto: TrueCostDto) {
    const access = await this.paymentsService.getFeatureAccess(user.id, 'true_cost_full');
    return this.trueCostService.calculate(dto, access.allowed);
  }
}
