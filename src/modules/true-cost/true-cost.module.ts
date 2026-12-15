import { Module } from '@nestjs/common';
import { TrueCostController } from './true-cost.controller';
import { TrueCostService } from './true-cost.service';
import { PaymentsModule } from '../payments/payments.module';

@Module({
  controllers: [TrueCostController],
  providers: [TrueCostService],
  imports: [PaymentsModule],
})
export class TrueCostModule {}
