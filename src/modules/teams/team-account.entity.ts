import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { TeamMember } from './team-member.entity';

export type TeamPlan = 'starter' | 'growth' | 'enterprise';
export type TeamBilling = 'monthly' | 'annual';
export type TeamStatus = 'lead' | 'pending_payment' | 'trialing' | 'active' | 'past_due' | 'cancelled';

@Entity('team_accounts')
export class TeamAccount {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'company_name', length: 160 })
  companyName: string;

  @Column({ name: 'admin_name', length: 160 })
  adminName: string;

  @Column({ name: 'admin_email', length: 255 })
  adminEmail: string;

  @Column({ type: 'varchar', length: 20, default: 'starter' })
  plan: TeamPlan;

  @Column({ type: 'varchar', length: 20, default: 'monthly' })
  billing: TeamBilling;

  @Column({ type: 'varchar', length: 20, default: 'lead' })
  status: TeamStatus;

  @Column({ name: 'seat_count', type: 'int', default: 5 })
  seatCount: number;

  @Column({ name: 'price_per_seat_cents', type: 'int', default: 1200 })
  pricePerSeatCents: number;

  @Column({ name: 'sender_name', type: 'varchar', length: 160, nullable: true })
  senderName: string | null;

  @Column({ name: 'notes', type: 'text', nullable: true })
  notes: string | null;

  @Column({ name: 'current_period_end', type: 'timestamptz', nullable: true })
  currentPeriodEnd: Date | null;

  @Column({ name: 'cancel_at_period_end', type: 'boolean', default: false })
  cancelAtPeriodEnd: boolean;

  @Column({ name: 'stripe_customer_id', type: 'varchar', length: 255, nullable: true })
  stripeCustomerId: string | null;

  @Column({ name: 'stripe_subscription_id', type: 'varchar', length: 255, nullable: true })
  stripeSubscriptionId: string | null;

  @Column({ name: 'stripe_price_id', type: 'varchar', length: 255, nullable: true })
  stripePriceId: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @OneToMany(() => TeamMember, (member) => member.team)
  members: TeamMember[];
}
