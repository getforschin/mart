import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { PackingLineDirection } from './enums';
import { PackingOrder } from './packing-order.entity';

@Entity('packing_order_lines')
@Index('idx_packing_order_lines_order_id', ['packingOrderId'])
export class PackingOrderLine {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  packingOrderId!: string;

  @Column({ type: 'enum', enum: PackingLineDirection })
  direction!: PackingLineDirection;

  @Column({ type: 'uuid' })
  productId!: string;

  @Column({ type: 'uuid' })
  lotId!: string;

  @Column({ type: 'decimal', precision: 14, scale: 4 })
  quantity!: number;

  @Column({ type: 'decimal', precision: 12, scale: 4, default: 0 })
  unitCost!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @ManyToOne(() => PackingOrder, (order) => order.lines, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'packingOrderId' })
  packingOrder!: PackingOrder;
}
