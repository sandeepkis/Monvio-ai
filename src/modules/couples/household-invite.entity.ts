import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { Household } from './household.entity';

export type HouseholdInviteStatus = 'pending' | 'accepted' | 'declined' | 'expired';

@Entity('household_invites')
export class HouseholdInvite {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'household_id' })
  householdId: string;

  @Column({ length: 255 })
  email: string;

  @Column({ type: 'varchar', length: 160, nullable: true })
  name: string | null;

  @Column({ length: 80, unique: true })
  token: string;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: HouseholdInviteStatus;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  @Column({ name: 'accepted_at', type: 'timestamptz', nullable: true })
  acceptedAt: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @ManyToOne(() => Household, (household) => household.invites, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'household_id' })
  household: Household;
}
