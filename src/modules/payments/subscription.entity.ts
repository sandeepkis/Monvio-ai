import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type SubscriptionPlan = 'pro' | 'premium';
export type SubscriptionBilling = 'monthly' | 'annual';

@Entity('subscriptions')
export class Subscription {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  @Column({ length: 255 })
  email: string;

  @Column({ length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 20 })
  plan: SubscriptionPlan;

  @Column({ type: 'varchar', length: 20 })
  billing: SubscriptionBilling;

  @Column({ type: 'varchar', length: 40, default: 'incomplete' })
  status: string;

  @Column({ name: 'payment_provider', type: 'varchar', length: 20, default: 'stripe' })
  paymentProvider: string;

  @Index()
  @Column({ name: 'stripe_customer_id', type: 'varchar', length: 255, nullable: true })
  stripeCustomerId: string | null;

  @Index()
  @Column({ name: 'stripe_subscription_id', type: 'varchar', length: 255, nullable: true })
  stripeSubscriptionId: string | null;

  @Column({ name: 'stripe_price_id', type: 'varchar', length: 255, nullable: true })
  stripePriceId: string | null;

  @Index()
  @Column({ name: 'paypal_subscription_id', type: 'varchar', length: 255, nullable: true })
  paypalSubscriptionId: string | null;

  @Column({ name: 'paypal_plan_id', type: 'varchar', length: 255, nullable: true })
  paypalPlanId: string | null;

  @Column({ name: 'current_period_end', type: 'timestamptz', nullable: true })
  currentPeriodEnd: Date | null;

  @Column({ name: 'cancel_at_period_end', type: 'boolean', default: false })
  cancelAtPeriodEnd: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
