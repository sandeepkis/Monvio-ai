import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { Household } from './household.entity';

export type HouseholdRole = 'owner' | 'partner';
export type HouseholdMemberStatus = 'active' | 'invited' | 'removed' | 'left';

@Entity('household_members')
export class HouseholdMember {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'household_id' })
  householdId: string;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  @Column({ length: 255 })
  email: string;

  @Column({ length: 160 })
  name: string;

  @Column({ length: 10 })
  initials: string;

  @Column({ type: 'varchar', length: 20, default: 'partner' })
  role: HouseholdRole;

  @Column({ type: 'varchar', length: 20, default: 'invited' })
  status: HouseholdMemberStatus;

  @Column({ name: 'spent_today', type: 'numeric', precision: 10, scale: 2, default: 0 })
  spentToday: number;

  @Column({ name: 'joined_at', type: 'timestamptz', nullable: true })
  joinedAt: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @ManyToOne(() => Household, (household) => household.members, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'household_id' })
  household: Household;
}
