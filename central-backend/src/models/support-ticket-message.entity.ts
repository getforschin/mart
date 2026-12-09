import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { SupportTicket } from './support-ticket.entity';

@Entity('support_ticket_messages')
@Index('idx_support_ticket_messages_ticket_id', ['ticketId'])
@Index('idx_support_ticket_messages_created_at', ['createdAt'])
export class SupportTicketMessage {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ticketId!: string;

  @Column({ type: 'uuid' })
  authorUserId!: string;

  @Column({ type: 'varchar', length: 255 })
  authorName!: string;

  @Column({ type: 'varchar', length: 64 })
  authorRole!: string;

  @Column({ type: 'text' })
  body!: string;

  /** Reserved for staff-only notes; v1 always false (visible to submitter). */
  @Column({ type: 'boolean', default: false })
  isInternal!: boolean;

  @ManyToOne(() => SupportTicket, (ticket) => ticket.messages, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ticketId' })
  ticket!: SupportTicket;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
