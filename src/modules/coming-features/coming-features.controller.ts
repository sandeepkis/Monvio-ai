import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { ComingFeaturesService } from './coming-features.service';

@ApiTags('coming-features')
@Public()
@Controller('coming-features')
export class ComingFeaturesController {
  constructor(private readonly comingFeaturesService: ComingFeaturesService) {}

  @Get()
  @ApiOperation({ summary: 'Get dynamic coming-feature navigation items' })
  list() {
    return this.comingFeaturesService.list();
  }
}
