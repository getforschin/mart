import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { SmsChannel } from './enums';

@Entity('sms_messages')
@Index('idx_sms_messages_tenant_id', ['tenantId'])
@Index('idx_sms_messages_invoice', ['tenantId', 'invoiceId'])
@Index('idx_sms_messages_status', ['tenantId', 'status'])
@Index('idx_sms_messages_broadcast', ['broadcastId'])
export class SmsMessage {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'enum', enum: SmsChannel })
  channel!: SmsChannel;

  @Column({ type: 'varchar', length: 20 })
  mobile!: string;

  @Column({ type: 'text' })
  message!: string;

  /** QUEUED | SENT | DELIVERED | READ | FAILED | CANCELLED */
  @Column({ type: 'varchar', length: 32, default: 'QUEUED' })
  status!: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  templateName!: string | null;

  /** INVOICE | DIRECT | BROADCAST | OTHER */
  @Column({ type: 'varchar', length: 32, default: 'OTHER' })
  purpose!: string;

  @Column({ type: 'uuid', nullable: true })
  invoiceId!: string | null;

  @Column({ type: 'uuid', nullable: true })
  broadcastId!: string | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  providerMessageId!: string | null;

  @Column({ type: 'text', nullable: true })
  errorMessage!: string | null;

  /** JSON array of template body parameters */
  @Column({ type: 'jsonb', nullable: true })
  templateParams!: string[] | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
