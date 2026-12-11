import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { StorefrontImageSource, StorefrontImageStatus } from './enums';
import { Product } from './product.entity';

/**
 * Storefront-only merchandising join. POS master (name/price/barcode) stays on `products`.
 */
@Entity('storefront_product_meta')
@Unique('uq_storefront_product_meta_product', ['productId'])
@Index('idx_storefront_product_meta_tenant', ['tenantId'])
@Index('idx_storefront_product_meta_visible', ['tenantId', 'isVisible'])
export class StorefrontProductMeta {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'uuid' })
  productId!: string;

  @Column({ type: 'varchar', length: 512, nullable: true })
  imageUrl!: string | null;

  @Column({ type: 'enum', enum: StorefrontImageSource, nullable: true })
  imageSource!: StorefrontImageSource | null;

  @Column({
    type: 'enum',
    enum: StorefrontImageStatus,
    default: StorefrontImageStatus.PENDING,
  })
  imageStatus!: StorefrontImageStatus;

  @Column({ type: 'varchar', length: 128, nullable: true })
  categorySlug!: string | null;

  @Column({ type: 'boolean', default: true })
  isVisible!: boolean;

  /** Hinglish / alternate search tokens for storefront search. */
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  searchAliases!: string[];

  @Column({ type: 'timestamptz', nullable: true })
  enrichedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;

  @ManyToOne(() => Product, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'productId' })
  product!: Product;
}
