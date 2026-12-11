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
  EcommerceFulfillmentType,
  EcommerceOrderStatus,
  PaymentChannel,
} from './enums';
import { EcommerceOrderItem } from './ecommerce-order-item.entity';

/** Snapshot + optional lot allocations (kept for API compat; authoritative lines in ecommerce_order_items). */
export type EcommerceOrderItemSnapshot = {
  productId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  allocations?: Array<{ lotId: string; quantity: number }>;
};

@Entity('ecommerce_orders')
@Index('idx_ecommerce_orders_tenant_id', ['tenantId'])
@Index('idx_ecommerce_orders_facility_status', ['tenantId', 'facilityId', 'status'])
export class EcommerceOrder {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  tenantId!: string;

  /** Fulfillment store — stock deducted from this facility's lot_inventory_stock. */
  @Column({ type: 'uuid', nullable: true })
  facilityId!: string | null;

  @Column({
    type: 'enum',
    enum: EcommerceFulfillmentType,
    default: EcommerceFulfillmentType.DELIVERY,
  })
  fulfillmentType!: EcommerceFulfillmentType;

  @Column({ type: 'uuid', nullable: true })
  customerId!: string | null;

  @Column({ type: 'varchar', length: 255 })
  customerName!: string;

  @Column({ type: 'varchar', length: 20 })
  customerMobile!: string;

  @Column({ type: 'varchar', length: 512 })
  shippingAddress!: string;

  @Column({ type: 'varchar', length: 16, nullable: true })
  pincode!: string | null;

  @Column({ type: 'jsonb' })
  items!: EcommerceOrderItemSnapshot[];

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  subtotal!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  discountTotal!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  deliveryCharge!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  grandTotal!: number;

  @Column({ type: 'varchar', length: 64, nullable: true })
  couponCode!: string | null;

  @Column({ type: 'enum', enum: PaymentChannel, default: PaymentChannel.UPI })
  paymentChannel!: PaymentChannel;

  @Column({ type: 'enum', enum: EcommerceOrderStatus, default: EcommerceOrderStatus.PLACED })
  status!: EcommerceOrderStatus;

  /**
   * Optional link if ops later posts an order_invoice for accounting.
   * Stock is deducted on place; invoice is NOT required for ACID reservation.
   */
  @Column({ type: 'uuid', nullable: true })
  orderInvoiceId!: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;

  @OneToMany(() => EcommerceOrderItem, (item) => item.order)
  lineItems!: EcommerceOrderItem[];
}
