import { Body, Controller, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RequireFeature } from '../../common/decorators/require-feature.decorator';
import { User } from '../users/user.entity';
import { CommitReceiptDto, ReceiptPreviewDto } from './receipt-logging.dto';
import { ReceiptLoggingService, UploadedReceiptImage } from './receipt-logging.service';

@ApiTags('receipt-logging')
@Controller('receipt-logging')
export class ReceiptLoggingController {
  constructor(private readonly receiptLoggingService: ReceiptLoggingService) {}

  @Public()
  @Post('preview')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Public receipt OCR preview for marketing/demo UI' })
  preview(@Body() dto: ReceiptPreviewDto) {
    return this.receiptLoggingService.preview(dto);
  }

  @Public()
  @Post('preview/upload')
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: 5 * 1024 * 1024 } }))
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        image: { type: 'string', format: 'binary' },
        merchant: { type: 'string' },
        rawText: { type: 'string', description: 'Optional OCR text supplied by a client-side OCR SDK' },
      },
      required: ['image'],
    },
  })
  @ApiOperation({ summary: 'Public receipt image upload preview for web/mobile demo UI' })
  previewUpload(@UploadedFile() image: UploadedReceiptImage, @Body() dto: ReceiptPreviewDto) {
    return this.receiptLoggingService.previewUpload(image, dto);
  }

  @Public()
  @Post('demo/commit')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Public demo commit summary without storing entries' })
  demoCommit(@Body() dto: CommitReceiptDto) {
    return this.receiptLoggingService.demoCommit(dto);
  }

  @Post('commit')
  @ApiBearerAuth()
  @RequireFeature('receipt_ocr')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Commit selected receipt line items into spending entries' })
  commit(@CurrentUser() user: User, @Body() dto: CommitReceiptDto) {
    return this.receiptLoggingService.commit(user.id, dto);
  }

  @Post('upload')
  @ApiBearerAuth()
  @RequireFeature('receipt_ocr')
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: 5 * 1024 * 1024 } }))
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        image: { type: 'string', format: 'binary' },
        merchant: { type: 'string' },
        rawText: { type: 'string', description: 'Optional OCR text supplied by a client-side OCR SDK' },
      },
      required: ['image'],
    },
  })
  @ApiOperation({ summary: 'Authenticated receipt image upload preview for web/mobile apps' })
  upload(@UploadedFile() image: UploadedReceiptImage, @Body() dto: ReceiptPreviewDto) {
    return this.receiptLoggingService.previewUpload(image, dto);
  }
}
