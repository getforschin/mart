import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import {
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from './enums';
import { SupportTicketMessage } from './support-ticket-message.entity';

@Entity('support_tickets')
@Index('idx_support_tickets_tenant_id', ['tenantId'])
@Index('idx_support_tickets_status', ['tenantId', 'status'])
@Index('idx_support_tickets_created_by', ['tenantId', 'createdByUserId'])
@Index('idx_support_tickets_created_at', ['createdAt'])
export class SupportTicket {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'enum', enum: SupportTicketCategory })
  category!: SupportTicketCategory;

  @Column({ type: 'enum', enum: SupportTicketPriority, default: SupportTicketPriority.NORMAL })
  priority!: SupportTicketPriority;

  @Column({ type: 'enum', enum: SupportTicketStatus, default: SupportTicketStatus.OPEN })
  status!: SupportTicketStatus;

  @Column({ type: 'varchar', length: 200 })
  subject!: string;

  @Column({ type: 'uuid' })
  createdByUserId!: string;

  @Column({ type: 'varchar', length: 255 })
  createdByName!: string;

  @Column({ type: 'varchar', length: 64 })
  createdByRole!: string;

  @Column({ type: 'uuid', nullable: true })
  assigneeUserId!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  assigneeName!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  closedAt!: Date | null;

  @Column({ type: 'uuid', nullable: true })
  closedByUserId!: string | null;

  @Column({ type: 'text', nullable: true })
  closeNote!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastActivityAt!: Date | null;

  @OneToMany(() => SupportTicketMessage, (message) => message.ticket)
  messages!: SupportTicketMessage[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
