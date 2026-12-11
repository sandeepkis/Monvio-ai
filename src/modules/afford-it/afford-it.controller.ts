import { Body, Controller, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { AffordItDto } from './afford-it.dto';
import { AffordItService } from './afford-it.service';

@ApiTags('afford-it')
@Public()
@Controller('afford-it')
export class AffordItController {
  constructor(private readonly affordItService: AffordItService) {}

  @Post('calculate')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Calculate whether a purchase fits the user budget' })
  calculate(@Body() dto: AffordItDto) {
    return this.affordItService.calculate(dto);
  }
}
