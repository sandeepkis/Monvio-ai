import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { BudgetGroup } from './budget-category.entity';
import { BudgetCategory } from './budget-category.entity';
import { IsString, IsNumber, IsOptional, MaxLength, IsIn, Min } from 'class-validator';

export class UpdateCategoryDto {
  @IsString() @IsOptional() @MaxLength(100) name?: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @IsOptional() @Min(0) amount?: number;
  @IsString() @IsOptional() @MaxLength(10) icon?: string;
  @IsIn(['fixed','variable','financial']) @IsOptional() groupType?: string;
  @IsString() @IsOptional() @MaxLength(100) catKey?: string;
}

export class CreateCategoryDto {
  @IsString() @IsOptional() @MaxLength(50) catId?: string;
  @IsString() @MaxLength(100) name: string;
  @IsIn(['fixed','variable','financial']) groupType: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) amount: number;
  @IsString() @IsOptional() @MaxLength(10) icon?: string;
  @IsString() @IsOptional() @MaxLength(100) catKey?: string;
}

export class AutopilotDto {
  @IsIn(['aggressive','balanced','free']) mode: 'aggressive' | 'balanced' | 'free';
}

const AUTOPILOT_MULTIPLIERS = { aggressive: 0.80, balanced: 1.0, free: 1.15 };

@Injectable()
export class BudgetService {
  constructor(
    @InjectRepository(BudgetCategory) private catRepo: Repository<BudgetCategory>,
  ) {}

  findAll(userId: string): Promise<BudgetCategory[]> {
    return this.catRepo.find({ where: { userId }, order: { sortOrder: 'ASC' } });
  }

  async updateOne(userId: string, catId: string, dto: UpdateCategoryDto): Promise<BudgetCategory> {
    const cat = await this.catRepo.findOne({ where: { userId, catId } });
    if (!cat) throw new NotFoundException(`Category '${catId}' not found`);
    
    // If amount is being manually updated, also update baseAmount
    if (dto.amount !== undefined) {
      cat.baseAmount = dto.amount;
    }

    Object.assign(cat, dto);
    return this.catRepo.save(cat);
  }

  async bulkUpdate(userId: string, updates: Array<{ catId: string } & UpdateCategoryDto>): Promise<BudgetCategory[]> {
    const results: BudgetCategory[] = [];
    for (const u of updates) {
      const { catId, ...rest } = u;
      const cat = await this.catRepo.findOne({ where: { userId, catId } });
      if (cat) {
        if (rest.amount !== undefined) {
          cat.baseAmount = rest.amount;
        }
        Object.assign(cat, rest);
        results.push(await this.catRepo.save(cat));
      }
    }
    return results;
  }

  async addCategory(userId: string, dto: CreateCategoryDto): Promise<BudgetCategory> {
    const count = await this.catRepo.count({ where: { userId } });
    
    // Auto-generate catId if missing
    let finalCatId = dto.catId;
    if (!finalCatId) {
      finalCatId = dto.name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
      // Ensure it doesn't exceed 50 chars as per entity
      if (finalCatId.length > 50) finalCatId = finalCatId.substring(0, 50);
    }

    const cat = this.catRepo.create({
      ...dto,
      catId: finalCatId,
      groupType: dto.groupType as BudgetGroup,
      userId, sortOrder: count, isDefault: false, icon: dto.icon ?? '📌',
      baseAmount: dto.amount,
    });
    return this.catRepo.save(cat);
  }

  async removeCategory(userId: string, idOrCatId: string): Promise<void> {
    // Accept either the UUID primary key or the catId string (e.g. 'rent', 'dining')
    // The frontend sends catId when deleting from the edit modal.
    // Check if it's a valid UUID to avoid Postgres type errors during search.
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCatId);
    let cat: BudgetCategory | null = null;

    if (isUuid) {
      cat = await this.catRepo.findOne({ where: { id: idOrCatId } });
    }

    if (!cat) {
      cat = await this.catRepo.findOne({ where: { userId, catId: idOrCatId } });
    }

    if (!cat) throw new NotFoundException();
    if (cat.userId !== userId) throw new ForbiddenException();
    if (cat.isDefault) throw new ForbiddenException('Cannot delete default categories');
    await this.catRepo.remove(cat);
  }

  async applyAutopilot(userId: string, mode: 'aggressive' | 'balanced' | 'free'): Promise<BudgetCategory[]> {
    const multiplier = AUTOPILOT_MULTIPLIERS[mode];
    const allCats = await this.catRepo.find({ where: { userId } });
    const toSave: BudgetCategory[] = [];

    for (const cat of allCats) {
      if (cat.groupType === 'variable') {
          // Robust source: always calculate from baseAmount
          // If baseAmount is missing/0 but amount exists, fix it once
          const currentBase = parseFloat(String(cat.baseAmount || 0));
          const currentAmt = parseFloat(String(cat.amount || 0));
          
          let source = currentBase;
          if (source === 0 && currentAmt > 0) {
            source = currentAmt;
            cat.baseAmount = currentAmt;
          }

          const newAmt = Math.round(source * multiplier * 100) / 100;
          
          // Only save if it actually changed to reduce DB load
        if (currentAmt !== newAmt || Number(cat.baseAmount) !== source) {
          cat.amount = newAmt;
          toSave.push(cat);
        }
      }
    }

    if (toSave.length > 0) {
      await this.catRepo.save(toSave);
    }

    return allCats;
  }
}
