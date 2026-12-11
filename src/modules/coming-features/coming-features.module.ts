import { Module } from '@nestjs/common';
import { ComingFeaturesController } from './coming-features.controller';
import { ComingFeaturesService } from './coming-features.service';

@Module({
  controllers: [ComingFeaturesController],
  providers: [ComingFeaturesService],
})
export class ComingFeaturesModule {}
