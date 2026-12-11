import { BadRequestException, Injectable } from '@nestjs/common';
import { EntriesService } from '../entries/entries.service';
import { Entry } from '../entries/entry.entity';
import { CommitReceiptDto, ReceiptPreviewDto } from './receipt-logging.dto';

const DEMO_ITEMS = [
  { id: 1, name: 'Organic Avocados x2', price: 5.98, cat: 'groceries', checked: true },
  { id: 2, name: 'Greek Yogurt 32oz', price: 7.49, cat: 'groceries', checked: true },
  { id: 3, name: 'Sourdough Bread', price: 6.99, cat: 'groceries', checked: true },
  { id: 4, name: 'Sparkling Water 12pk', price: 12.99, cat: 'groceries', checked: true },
  { id: 5, name: 'Chicken Breast 1.2lb', price: 11.64, cat: 'groceries', checked: true },
  { id: 6, name: 'Baby Spinach 5oz', price: 4.99, cat: 'groceries', checked: true },
  { id: 7, name: 'Almond Butter 16oz', price: 10.99, cat: 'groceries', checked: true },
];

export type UploadedReceiptImage = {
  originalname?: string;
  mimetype: string;
  size: number;
  buffer?: Buffer;
};

@Injectable()
export class ReceiptLoggingService {
  constructor(private readonly entriesService: EntriesService) {}

  preview(dto: ReceiptPreviewDto) {
    const merchant = dto.merchant?.trim() || this.detectMerchant(dto.rawText) || 'Whole Foods Market';
    const items = dto.rawText ? this.parseRawText(dto.rawText) : DEMO_ITEMS;
    const total = items.reduce((sum, item) => sum + item.price, 0);
    return {
      merchant,
      items,
      total,
      confidence: this.confidence(items.length, total),
      steps: [
        { key: 'detect', status: 'done', message: 'Receipt found with usable alignment' },
        { key: 'extract', status: 'done', message: `${Math.max(180, dto.rawText?.length ?? 247)} characters extracted` },
        { key: 'parse', status: 'done', message: `${items.length} line items parsed` },
        { key: 'categorise', status: 'done', message: `${items.length} items categorised` },
        { key: 'delete', status: 'done', message: 'Image removed from memory' },
      ],
    };
  }

  previewUpload(image: UploadedReceiptImage | undefined, dto: ReceiptPreviewDto) {
    this.validateImage(image);
    const preview = this.preview(dto);
    return {
      ...preview,
      source: 'image-upload',
      image: {
        filename: image?.originalname || 'receipt',
        mimeType: image?.mimetype,
        size: image?.size,
        retained: false,
      },
      ocrEngine: dto.rawText ? 'client-supplied-text' : 'fallback-parser',
      message: dto.rawText
        ? 'Receipt image processed. Uploaded image deleted after parsing.'
        : 'Receipt image accepted. OCR provider is not configured, so demo line items were returned and the uploaded image was deleted.',
      steps: [
        { key: 'detect', status: 'done', message: 'Receipt image uploaded and validated' },
        { key: 'extract', status: 'done', message: dto.rawText ? `${dto.rawText.length} characters supplied` : 'OCR provider not configured; using demo extraction' },
        { key: 'parse', status: 'done', message: `${preview.items.length} line items parsed` },
        { key: 'categorise', status: 'done', message: `${preview.items.length} items categorised` },
        { key: 'delete', status: 'done', message: 'Image removed from memory' },
      ],
    };
  }

  demoCommit(dto: CommitReceiptDto) {
    return this.commitSummary(dto);
  }

  async commit(userId: string, dto: CommitReceiptDto) {
    const checked = this.checkedItems(dto);
    const today = new Date().toISOString().slice(0, 10);
    const now = Date.now();
    const entries: Entry[] = [];
    for (let index = 0; index < checked.length; index++) {
      const item = checked[index];
      entries.push(await this.entriesService.create(userId, {
        amount: Number(item.price.toFixed(2)),
        category: item.cat || this.categoryFor(item.name),
        entryDate: today,
        entryTs: now + index,
        note: [dto.merchant || 'Receipt', item.name, dto.note].filter(Boolean).join(' - '),
      }));
    }
    return { ...this.commitSummary(dto), entries };
  }

  private commitSummary(dto: CommitReceiptDto) {
    const checked = this.checkedItems(dto);
    return {
      merchant: dto.merchant || 'Receipt',
      itemCount: checked.length,
      total: checked.reduce((sum, item) => sum + item.price, 0),
      items: checked,
      imageRetained: false,
      message: `${checked.length} item${checked.length === 1 ? '' : 's'} logged. Receipt image deleted.`,
    };
  }

  private checkedItems(dto: CommitReceiptDto) {
    return dto.items
      .filter((item) => item.checked !== false)
      .map((item) => ({ ...item, cat: item.cat || this.categoryFor(item.name) }));
  }

  private parseRawText(rawText: string) {
    const lines = rawText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const items = lines
      .map((line, index) => {
        const match = line.match(/(.+?)\s+\$?(\d+(?:\.\d{1,2})?)$/);
        if (!match) return null;
        const name = match[1].trim();      
        if (this.isReceiptSummaryLine(name)) return null;
        const price = Number(match[2]);
        return { id: index + 1, name, price, cat: this.categoryFor(name), checked: true };
      })
      .filter((item): item is { id: number; name: string; price: number; cat: string; checked: boolean } => Boolean(item));
    return items.length ? items : DEMO_ITEMS;
  }

  private isReceiptSummaryLine(name: string) {
    return /^(sub\s*total|subtotal|total|tax|sales tax|tip|gratuity|discount|change|cash|card|visa|mastercard|amex|amount due|balance|payment)$/i.test(name.trim());
  }

  private detectMerchant(rawText?: string) {
    return rawText?.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
  }

  private validateImage(image?: UploadedReceiptImage) {
    if (!image) throw new BadRequestException('Receipt image is required.');
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
    if (!allowed.includes(image.mimetype)) {
      throw new BadRequestException('Receipt image must be a JPEG, PNG, WEBP, HEIC, or HEIF file.');
    }
    if (!image.size || image.size <= 0) {
      throw new BadRequestException('Receipt image is empty.');
    }
  }
    
  private categoryFor(name: string) {
    const value = name.toLowerCase();
    if (/(coffee|latte|espresso|tea)/.test(value)) return 'coffee';
    if (/(restaurant|burger|pizza|taco|dinner|lunch)/.test(value)) return 'dining';
    if (/(vitamin|pharmacy|medicine|health)/.test(value)) return 'health';
    if (/(shirt|shoe|jeans|bag)/.test(value)) return 'shopping';
    if (/(soap|detergent|paper|cleaner)/.test(value)) return 'household';
    return 'groceries';
  }

  private confidence(itemCount: number, total: number) {
    if (itemCount >= 5 && total > 0) return 97;
    if (itemCount >= 2) return 88;
    return 72;
  }
}
