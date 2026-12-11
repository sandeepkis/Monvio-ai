import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('bill_calendar_bills')
@Index(['userId', 'day'])
export class Bill {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ length: 80 })
  name: string;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  amount: number;

  @Column({ type: 'int' })
  day: number;

  @Column({ type: 'varchar', length: 40, default: 'other' })
  cat: string;

  @Column({ type: 'varchar', length: 12, default: '📦' })
  icon: string;

  @Column({ type: 'varchar', length: 30, default: 'monthly' })
  recur: string;

  @Column({ type: 'boolean', default: false })
  paid: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
