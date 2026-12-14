import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import type { FeatureKey } from './feature-access';

export type TeamPlanKey = 'starter' | 'growth' | 'enterprise';

@Entity('team_plan_catalog')
export class TeamPlanCatalog {
  @PrimaryColumn({ type: 'varchar', length: 20 })
  plan: TeamPlanKey;

  @Column({ name: 'monthly_price_cents', type: 'int' })
  monthlyPriceCents: number;

  @Column({ name: 'annual_price_cents', type: 'int' })
  annualPriceCents: number;

  @Column({ name: 'test_stripe_price_monthly_id', type: 'varchar', length: 255, nullable: true })
  testStripePriceMonthlyId: string | null;

  @Column({ name: 'test_stripe_price_annual_id', type: 'varchar', length: 255, nullable: true })
  testStripePriceAnnualId: string | null;

  @Column({ name: 'live_stripe_price_monthly_id', type: 'varchar', length: 255, nullable: true })
  liveStripePriceMonthlyId: string | null;

  @Column({ name: 'live_stripe_price_annual_id', type: 'varchar', length: 255, nullable: true })
  liveStripePriceAnnualId: string | null;

  @Column({ name: 'min_seats', type: 'int', default: 1 })
  minSeats: number;

  @Column({ name: 'max_seats', type: 'int', default: 10000 })
  maxSeats: number;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  features: FeatureKey[];

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
