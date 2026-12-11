import { Module } from '@nestjs/common';
import { AffordItController } from './afford-it.controller';
import { AffordItService } from './afford-it.service';

@Module({
  controllers: [AffordItController],
  providers: [AffordItService],
})
export class AffordItModule {}
