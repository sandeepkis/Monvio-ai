import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import type { AccessPlan, FeatureKey } from './feature-access';

@Entity('plan_features')
export class PlanFeature {
  @PrimaryColumn({ type: 'varchar', length: 20 })
  plan: AccessPlan;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  features: FeatureKey[];

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
