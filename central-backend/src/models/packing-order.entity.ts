import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PackingOrderStatus } from './enums';
import { PackingOrderLine } from './packing-order-line.entity';

@Entity('packing_orders')
@Index('idx_packing_orders_tenant_id', ['tenantId'])
@Index('idx_packing_orders_facility_id', ['facilityId'])
export class PackingOrder {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'uuid' })
  facilityId!: string;

  @Column({ type: 'uuid' })
  bulkProductId!: string;

  @Column({ type: 'enum', enum: PackingOrderStatus, default: PackingOrderStatus.COMPLETED })
  status!: PackingOrderStatus;

  @Column({ type: 'decimal', precision: 14, scale: 4, default: 0 })
  totalBulkConsumed!: number;

  @Column({ type: 'varchar', length: 512, nullable: true })
  remark!: string | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  createdBy!: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;

  @OneToMany(() => PackingOrderLine, (line) => line.packingOrder)
  lines!: PackingOrderLine[];
}
