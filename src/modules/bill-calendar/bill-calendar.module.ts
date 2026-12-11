import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Bill } from './bill.entity';
import { User } from '../users/user.entity';
import { BillCalendarController } from './bill-calendar.controller';
import { BillCalendarService } from './bill-calendar.service';

@Module({
  imports: [TypeOrmModule.forFeature([Bill, User])],
  controllers: [BillCalendarController],
  providers: [BillCalendarService],
})
export class BillCalendarModule {}
