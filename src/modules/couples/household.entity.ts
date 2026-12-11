import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { HouseholdEntry } from './household-entry.entity';
import { HouseholdInvite } from './household-invite.entity';
import { HouseholdMember } from './household-member.entity';

export type HouseholdStatus = 'active' | 'paused' | 'closed';
export type MergeStrategy = 'owner' | 'partner' | 'combined';

@Entity('households')
export class Household {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 160 })
  name: string;

  @Column({ name: 'owner_user_id' })
  ownerUserId: string;

  @Column({ name: 'daily_budget', type: 'numeric', precision: 10, scale: 2, default: 230 })
  dailyBudget: number;

  @Column({ name: 'merge_strategy', type: 'varchar', length: 20, default: 'combined' })
  mergeStrategy: MergeStrategy;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: HouseholdStatus;

  @Column({ type: 'jsonb', nullable: true })
  settings: Record<string, boolean | string> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @OneToMany(() => HouseholdMember, (member) => member.household)
  members: HouseholdMember[];

  @OneToMany(() => HouseholdInvite, (invite) => invite.household)
  invites: HouseholdInvite[];

  @OneToMany(() => HouseholdEntry, (entry) => entry.household)
  entries: HouseholdEntry[];
}
