import { Module } from '@nestjs/common';
import { TrueCostController } from './true-cost.controller';
import { TrueCostService } from './true-cost.service';

@Module({
  controllers: [TrueCostController],
  providers: [TrueCostService],
})
export class TrueCostModule {}
