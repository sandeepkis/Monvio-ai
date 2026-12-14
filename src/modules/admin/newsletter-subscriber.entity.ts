import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('newsletter_subscribers')
export class NewsletterSubscriber {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'varchar', length: 255, unique: true }) email: string;
  @Column({ type: 'varchar', length: 20, default: 'active' }) status: 'active' | 'unsubscribed';
  @Column({ type: 'varchar', length: 80, default: 'website' }) source: string;
  @Column({ name: 'unsubscribe_token', type: 'uuid', unique: true, default: () => 'gen_random_uuid()' }) unsubscribeToken: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @Column({ name: 'unsubscribed_at', type: 'timestamptz', nullable: true }) unsubscribedAt: Date | null;
}
