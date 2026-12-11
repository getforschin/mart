import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { EcommerceOrder } from './ecommerce-order.entity';
import { Product } from './product.entity';
import { ProductLot } from './product-lot.entity';

@Entity('ecommerce_order_items')
@Index('idx_ecommerce_order_items_order', ['orderId'])
@Index('idx_ecommerce_order_items_product', ['productId'])
@Index('idx_ecommerce_order_items_lot', ['lotId'])
export class EcommerceOrderItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  orderId!: string;

  @Column({ type: 'uuid' })
  productId!: string;

  @Column({ type: 'uuid' })
  lotId!: string;

  @Column({ type: 'varchar', length: 512 })
  name!: string;

  @Column({ type: 'decimal', precision: 12, scale: 3 })
  quantity!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  unitPrice!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  lineTotal!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @ManyToOne(() => EcommerceOrder, (order) => order.lineItems, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'orderId' })
  order!: EcommerceOrder;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'productId' })
  product!: Product;

  @ManyToOne(() => ProductLot, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'lotId' })
  lot!: ProductLot;
}
