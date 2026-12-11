import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class ReceiptPreviewDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  merchant?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  rawText?: string;
}

export class ReceiptLineItemDto {
  @IsString()
  @MaxLength(160)
  name!: string;

  @IsNumber()
  @Min(0)
  price!: number;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  cat?: string;

  @IsOptional()
  @IsBoolean()
  checked?: boolean;
}

export class CommitReceiptDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  merchant?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  note?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiptLineItemDto)
  items!: ReceiptLineItemDto[];
}
