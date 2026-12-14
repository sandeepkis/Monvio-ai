import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('newsletter_campaigns')
export class NewsletterCampaign {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'varchar', length: 180 }) subject: string;
  @Column({ type: 'text', default: '' }) body: string;
  @Column({ type: 'varchar', length: 20, default: 'draft' }) status: 'draft' | 'queued' | 'failed';
  @Column({ name: 'recipient_count', type: 'int', default: 0 }) recipientCount: number;
  @Column({ name: 'sent_at', type: 'timestamptz', nullable: true }) sentAt: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt: Date;
}
