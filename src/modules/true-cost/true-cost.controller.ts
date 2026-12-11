import { Body, Controller, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { TrueCostDto } from './true-cost.dto';
import { TrueCostService } from './true-cost.service';

@ApiTags('true-cost')
@Public()
@Controller('true-cost')
export class TrueCostController {
  constructor(private readonly trueCostService: TrueCostService) {}

  @Post('calculate')
  @Throttle({ default: { limit: 80, ttl: 60_000 } })
  @ApiOperation({ summary: 'Convert a spend into working time, budget impact, and opportunity cost' })
  calculate(@Body() dto: TrueCostDto) {
    return this.trueCostService.calculate(dto);
  }
}
