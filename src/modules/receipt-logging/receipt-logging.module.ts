import { Module } from '@nestjs/common';
import { EntriesModule } from '../entries/entries.module';
import { ReceiptLoggingController } from './receipt-logging.controller';
import { ReceiptLoggingService } from './receipt-logging.service';

@Module({
  imports: [EntriesModule],
  controllers: [ReceiptLoggingController],
  providers: [ReceiptLoggingService],
})
export class ReceiptLoggingModule {}
