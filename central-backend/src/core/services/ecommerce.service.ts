import { EntityManager, In } from 'typeorm';
import { getDataSource } from '../database/data-source';
import { createAppError } from '../interceptors/error-handler.middleware';
import { assertFacilityInTenant } from '../security/facility-scope';
import {
  Coupon,
  EcommerceFulfillmentType,
  EcommerceOrder,
  EcommerceOrderItem,
  EcommerceOrderItemSnapshot,
  EcommerceOrderStatus,
  LotInventoryStock,
  PaymentChannel,
  Product,
  ProductLot,
  StockMovement,
  StockMovementType,
  StorefrontImageStatus,
  StorefrontProductMeta,
} from '../../models';

function num(value: unknown): number {
  return Number(value ?? 0);
}

export type StorefrontCatalogProduct = {
  id: string;
  name: string;
  nameHi: string | null;
  brand: string | null;
  brandHi: string | null;
  category: string | null;
  categoryHi: string | null;
  subCategory: string | null;
  subCategoryHi: string | null;
  size: string | null;
  sizeHi: string | null;
  unit: string | null;
  unitHi: string | null;
  company: string | null;
  companyHi: string | null;
  baseBarcode: string;
  mrp: number;
  saleRate: number;
  availableStock: number;
  imageUrl: string | null;
  imageStatus: StorefrontImageStatus | null;
  imageSource: string | null;
  searchAliases: string[];
  categorySlug: string | null;
};

export type CartValidateLine = {
  productId: string;
  quantity: number;
};

export type CartValidateResult = {
  ok: boolean;
  deliveryCharge: number;
  subtotal: number;
  grandTotal: number;
  lines: Array<{
    productId: string;
    name: string;
    requestedQty: number;
    availableStock: number;
    unitPrice: number;
    mrp: number;
    lineTotal: number;
    ok: boolean;
    reason?: string;
  }>;
};

export type PlaceEcommerceOrderPayload = {
  facilityId: string;
  fulfillmentType?: EcommerceFulfillmentType;
  customerId?: string;
  customerName: string;
  customerMobile: string;
  shippingAddress: string;
  pincode?: string;
  couponCode?: string;
  paymentChannel?: PaymentChannel;
  items: Array<{ productId: string; quantity: number }>;
};

const FREE_DELIVERY_MIN = 499;
const DELIVERY_FEE = 40;

export class EcommerceService {
  /** Coupons paused — keep API shape. */
  async listCoupons(_tenantId: string): Promise<Coupon[]> {
    return [];
  }

  async upsertCoupon(
    _tenantId: string,
    _payload: Partial<Coupon> & { code: string; title: string },
  ): Promise<Coupon> {
    throw createAppError('Coupons are temporarily disabled', 410, 'COUPONS_DISABLED');
  }

  async listStorefrontCatalog(
    tenantId: string,
    facilityId: string,
    opts?: { category?: string; q?: string },
  ): Promise<StorefrontCatalogProduct[]> {
    await assertFacilityInTenant(tenantId, facilityId);
    const ds = getDataSource();

    const stockRows: Array<{ productId: string; available: string }> = await ds.query(
      `
      SELECT pl."productId" AS "productId",
             COALESCE(SUM(s."quantityOnHand"), 0)::text AS available
      FROM product_lots pl
      INNER JOIN lot_inventory_stock s ON s."lotId" = pl.id
      WHERE pl."isActive" = true
        AND s."facilityId" = $1
      GROUP BY pl."productId"
      `,
      [facilityId],
    );
    const stockByProduct = new Map(
      stockRows.map((r) => [r.productId, Math.max(0, Math.floor(num(r.available)))]),
    );

    const qb = ds
      .getRepository(Product)
      .createQueryBuilder('p')
      .leftJoinAndMapOne(
        'p.storefrontMeta',
        StorefrontProductMeta,
        'meta',
        'meta.productId = p.id AND meta.tenantId = p.tenantId',
      )
      .where('p.tenantId = :tenantId', { tenantId })
      .andWhere('p.isActive = true')
      .andWhere('p.discardedAt IS NULL')
      .andWhere('p.showOnEcommerce = true')
      .andWhere('(meta.id IS NULL OR meta.isVisible = true)')
      .orderBy('p.name', 'ASC');

    if (opts?.category?.trim()) {
      qb.andWhere('(p.category ILIKE :cat OR meta.categorySlug = :slug)', {
        cat: opts.category.trim(),
        slug: opts.category.trim().toLowerCase().replace(/\s+/g, '-'),
      });
    }

    if (opts?.q?.trim()) {
      const q = `%${opts.q.trim().toLowerCase()}%`;
      qb.andWhere(
        `(
          LOWER(p.name) LIKE :q
          OR LOWER(COALESCE(p.brand, '')) LIKE :q
          OR LOWER(COALESCE(p.company, '')) LIKE :q
          OR LOWER(COALESCE(p.baseBarcode, '')) LIKE :q
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(COALESCE(meta."searchAliases", '[]'::jsonb)) alias
            WHERE LOWER(alias) LIKE :q
          )
        )`,
        { q },
      );
    }

    const products = await qb.getMany();
    type ProductWithMeta = Product & { storefrontMeta?: StorefrontProductMeta | null };

    return (products as ProductWithMeta[]).map((p) => {
      const meta = p.storefrontMeta ?? null;
      const imageUrl = meta?.imageUrl || p.imageUrl || null;
      let imageStatus = meta?.imageStatus ?? null;
      if (!imageStatus) {
        imageStatus = imageUrl ? StorefrontImageStatus.RESOLVED : StorefrontImageStatus.PENDING;
      }
      return {
        id: p.id,
        name: p.name,
        nameHi: p.nameHi ?? null,
        brand: p.brand ?? p.company ?? null,
        brandHi: p.brandHi ?? null,
        category: p.category,
        categoryHi: p.categoryHi ?? null,
        subCategory: p.subCategory,
        subCategoryHi: p.subCategoryHi ?? null,
        size: p.size,
        sizeHi: p.sizeHi ?? null,
        unit: p.unit,
        unitHi: p.unitHi ?? null,
        company: p.company ?? null,
        companyHi: p.companyHi ?? null,
        baseBarcode: p.baseBarcode,
        mrp: num(p.mrp),
        saleRate: num(p.saleRate),
        availableStock: stockByProduct.get(p.id) ?? 0,
        imageUrl,
        imageStatus,
        imageSource: meta?.imageSource ?? null,
        searchAliases: meta?.searchAliases ?? [],
        categorySlug:
          meta?.categorySlug ??
          (p.category ? p.category.toLowerCase().replace(/\s+/g, '-') : null),
      };
    });
  }

  async validateCart(
    tenantId: string,
    facilityId: string,
    items: CartValidateLine[],
  ): Promise<CartValidateResult> {
    await assertFacilityInTenant(tenantId, facilityId);
    if (!items?.length) {
      throw createAppError('Cart is empty', 400, 'EMPTY_CART');
    }

    const productIds = [...new Set(items.map((i) => i.productId))];
    const products = await getDataSource().getRepository(Product).find({
      where: { tenantId, id: In(productIds) },
    });
    const byId = new Map(products.map((p) => [p.id, p]));
    const stockMap = await this.getAvailableStockMap(facilityId, productIds);

    const lines = items.map((item) => {
      const product = byId.get(item.productId);
      const available = stockMap.get(item.productId) ?? 0;
      const qty = Math.max(0, Math.floor(num(item.quantity)));
      if (!product || !product.isActive || product.discardedAt || !product.showOnEcommerce) {
        return {
          productId: item.productId,
          name: product?.name ?? 'Unknown',
          requestedQty: qty,
          availableStock: available,
          unitPrice: num(product?.saleRate),
          mrp: num(product?.mrp),
          lineTotal: 0,
          ok: false,
          reason: 'Product unavailable on storefront',
        };
      }
      const unitPrice = num(product.saleRate);
      const ok = qty > 0 && qty <= available;
      return {
        productId: product.id,
        name: product.name,
        requestedQty: qty,
        availableStock: available,
        unitPrice,
        mrp: num(product.mrp),
        lineTotal: ok ? unitPrice * qty : 0,
        ok,
        reason: ok ? undefined : qty <= 0 ? 'Invalid quantity' : 'Insufficient stock',
      };
    });

    const ok = lines.every((l) => l.ok);
    const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
    const deliveryCharge = subtotal >= FREE_DELIVERY_MIN ? 0 : DELIVERY_FEE;
    return {
      ok,
      subtotal,
      deliveryCharge,
      grandTotal: Math.max(0, subtotal + deliveryCharge),
      lines,
    };
  }

  async listOrders(
    tenantId: string,
    opts?: { facilityId?: string; status?: EcommerceOrderStatus },
  ): Promise<EcommerceOrder[]> {
    const qb = getDataSource()
      .getRepository(EcommerceOrder)
      .createQueryBuilder('o')
      .where('o.tenantId = :tenantId', { tenantId })
      .orderBy('o.createdAt', 'DESC');
    if (opts?.facilityId) {
      qb.andWhere('o.facilityId = :facilityId', { facilityId: opts.facilityId });
    }
    if (opts?.status) {
      qb.andWhere('o.status = :status', { status: opts.status });
    }
    return qb.getMany();
  }

  async getOrder(tenantId: string, orderId: string): Promise<EcommerceOrder> {
    const order = await getDataSource().getRepository(EcommerceOrder).findOne({
      where: { id: orderId, tenantId },
      relations: ['lineItems'],
    });
    if (!order) throw createAppError('Order not found', 404, 'ORDER_NOT_FOUND');
    return order;
  }

  /**
   * Canonical Q-commerce placement: FIFO lot allocation + pessimistic stock deduct
   * in the same transaction as ecommerce_orders / ecommerce_order_items.
   * Does NOT create order_invoices (POS sales path remains separate).
   */
  async placeOrder(tenantId: string, payload: PlaceEcommerceOrderPayload): Promise<EcommerceOrder> {
    await assertFacilityInTenant(tenantId, payload.facilityId);
    if (!payload.items?.length) {
      throw createAppError('Order has no items', 400, 'EMPTY_CART');
    }
    if (!payload.customerName?.trim() || !payload.customerMobile?.trim()) {
      throw createAppError('Customer name and mobile are required', 400, 'INVALID_CUSTOMER');
    }

    const fulfillmentType = payload.fulfillmentType ?? EcommerceFulfillmentType.DELIVERY;
    if (
      fulfillmentType === EcommerceFulfillmentType.DELIVERY &&
      !payload.shippingAddress?.trim()
    ) {
      throw createAppError('Shipping address is required for delivery', 400, 'INVALID_ADDRESS');
    }

    const ds = getDataSource();
    return ds.transaction(async (manager) => {
      const productIds = [...new Set(payload.items.map((i) => i.productId))];
      const products = await manager.find(Product, {
        where: { tenantId, id: In(productIds) },
      });
      const byId = new Map(products.map((p) => [p.id, p]));

      const snapshots: EcommerceOrderItemSnapshot[] = [];
      const lineEntities: Array<{
        productId: string;
        lotId: string;
        name: string;
        quantity: number;
        unitPrice: number;
        lineTotal: number;
      }> = [];

      for (const item of payload.items) {
        const qty = Math.floor(num(item.quantity));
        if (qty <= 0) {
          throw createAppError(`Invalid quantity for product ${item.productId}`, 400, 'INVALID_QTY');
        }
        const product = byId.get(item.productId);
        if (!product || !product.isActive || product.discardedAt || !product.showOnEcommerce) {
          throw createAppError(`Product unavailable: ${item.productId}`, 400, 'PRODUCT_UNAVAILABLE');
        }

        const unitPrice = num(product.saleRate);
        const allocations = await this.allocateAndDeductFifo(
          manager,
          tenantId,
          payload.facilityId,
          product.id,
          qty,
        );

        snapshots.push({
          productId: product.id,
          name: product.name,
          quantity: qty,
          unitPrice,
          lineTotal: unitPrice * qty,
          allocations,
        });

        for (const alloc of allocations) {
          lineEntities.push({
            productId: product.id,
            lotId: alloc.lotId,
            name: product.name,
            quantity: alloc.quantity,
            unitPrice,
            lineTotal: unitPrice * alloc.quantity,
          });
        }
      }

      const subtotal = snapshots.reduce((s, i) => s + i.lineTotal, 0);
      const discountTotal = 0;
      const deliveryCharge =
        fulfillmentType === EcommerceFulfillmentType.PICKUP
          ? 0
          : subtotal >= FREE_DELIVERY_MIN
            ? 0
            : DELIVERY_FEE;
      const grandTotal = Math.max(0, subtotal - discountTotal + deliveryCharge);

      const order = manager.create(EcommerceOrder, {
        tenantId,
        facilityId: payload.facilityId,
        fulfillmentType,
        customerId: payload.customerId ?? null,
        customerName: payload.customerName.trim(),
        customerMobile: payload.customerMobile.trim(),
        shippingAddress:
          fulfillmentType === EcommerceFulfillmentType.PICKUP
            ? payload.shippingAddress?.trim() || 'Pickup'
            : payload.shippingAddress.trim(),
        pincode: payload.pincode ?? null,
        items: snapshots,
        subtotal,
        discountTotal,
        deliveryCharge,
        grandTotal,
        couponCode: null,
        paymentChannel: payload.paymentChannel ?? PaymentChannel.UPI,
        status: EcommerceOrderStatus.PLACED,
        orderInvoiceId: null,
      });
      const saved = await manager.save(order);

      const lines = lineEntities.map((line) =>
        manager.create(EcommerceOrderItem, {
          orderId: saved.id,
          productId: line.productId,
          lotId: line.lotId,
          name: line.name,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineTotal: line.lineTotal,
        }),
      );
      await manager.save(lines);

      for (const line of lineEntities) {
        await manager.save(
          manager.create(StockMovement, {
            tenantId,
            facilityId: payload.facilityId,
            productId: line.productId,
            lotId: line.lotId,
            movementType: StockMovementType.SALE,
            quantity: line.quantity,
            remark: `ECOM-${saved.id.slice(0, 8)}`,
            referenceId: saved.id,
          }),
        );
      }

      return manager.findOneOrFail(EcommerceOrder, {
        where: { id: saved.id },
        relations: ['lineItems'],
      });
    });
  }

  async updateStatus(
    tenantId: string,
    orderId: string,
    status: EcommerceOrderStatus,
  ): Promise<EcommerceOrder> {
    const ds = getDataSource();
    return ds.transaction(async (manager) => {
      const order = await manager.findOne(EcommerceOrder, {
        where: { id: orderId, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw createAppError('Order not found', 404, 'ORDER_NOT_FOUND');

      if (order.status === status) return order;

      this.assertStatusTransition(order.status, status);

      if (status === EcommerceOrderStatus.CANCELLED && order.status !== EcommerceOrderStatus.CANCELLED) {
        if (!order.facilityId) {
          throw createAppError('Cannot restore stock: order has no facilityId', 400, 'NO_FACILITY');
        }
        await this.restoreStockForOrder(manager, tenantId, order);
      }

      order.status = status;
      return manager.save(order);
    });
  }

  private assertStatusTransition(from: EcommerceOrderStatus, to: EcommerceOrderStatus): void {
    if (to === EcommerceOrderStatus.CANCELLED) {
      if (
        from === EcommerceOrderStatus.DELIVERED ||
        from === EcommerceOrderStatus.CANCELLED
      ) {
        throw createAppError(`Cannot cancel order in status ${from}`, 400, 'INVALID_STATUS');
      }
      return;
    }

    const forward: Record<EcommerceOrderStatus, EcommerceOrderStatus[]> = {
      [EcommerceOrderStatus.PLACED]: [EcommerceOrderStatus.CONFIRMED, EcommerceOrderStatus.PACKED],
      [EcommerceOrderStatus.CONFIRMED]: [EcommerceOrderStatus.PACKED],
      [EcommerceOrderStatus.PACKED]: [EcommerceOrderStatus.OUT_FOR_DELIVERY, EcommerceOrderStatus.DELIVERED],
      [EcommerceOrderStatus.OUT_FOR_DELIVERY]: [EcommerceOrderStatus.DELIVERED],
      [EcommerceOrderStatus.DELIVERED]: [],
      [EcommerceOrderStatus.CANCELLED]: [],
    };
    if (!forward[from]?.includes(to)) {
      throw createAppError(`Invalid status transition ${from} → ${to}`, 400, 'INVALID_STATUS');
    }
  }

  private async restoreStockForOrder(
    manager: EntityManager,
    tenantId: string,
    order: EcommerceOrder,
  ): Promise<void> {
    const facilityId = order.facilityId!;
    const lines = await manager.find(EcommerceOrderItem, { where: { orderId: order.id } });
    const allocations =
      lines.length > 0
        ? lines.map((l) => ({
            productId: l.productId,
            lotId: l.lotId,
            quantity: num(l.quantity),
          }))
        : (order.items ?? []).flatMap((item) =>
            (item.allocations ?? []).map((a) => ({
              productId: item.productId,
              lotId: a.lotId,
              quantity: num(a.quantity),
            })),
          );

    for (const alloc of allocations) {
      const stock = await manager.findOne(LotInventoryStock, {
        where: { lotId: alloc.lotId, facilityId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!stock) {
        throw createAppError(`Missing stock row for lot ${alloc.lotId}`, 400, 'NO_STOCK_ROW');
      }
      stock.quantityOnHand = num(stock.quantityOnHand) + alloc.quantity;
      await manager.save(stock);
      await manager.save(
        manager.create(StockMovement, {
          tenantId,
          facilityId,
          productId: alloc.productId,
          lotId: alloc.lotId,
          movementType: StockMovementType.RETURN,
          quantity: alloc.quantity,
          remark: `ECOM-CANCEL-${order.id.slice(0, 8)}`,
          referenceId: order.id,
        }),
      );
    }
  }

  /**
   * Lock candidate lots FIFO by expiry and deduct. Same mental model as POS lot pick.
   */
  private async allocateAndDeductFifo(
    manager: EntityManager,
    tenantId: string,
    facilityId: string,
    productId: string,
    qtyNeeded: number,
  ): Promise<Array<{ lotId: string; quantity: number }>> {
    const candidates = await manager
      .getRepository(LotInventoryStock)
      .createQueryBuilder('s')
      .innerJoin(ProductLot, 'lot', 'lot.id = s.lotId')
      .where('lot.productId = :productId', { productId })
      .andWhere('lot.isActive = true')
      .andWhere('s.facilityId = :facilityId', { facilityId })
      .andWhere('s.quantityOnHand > 0')
      .orderBy('lot.expiryDate', 'ASC')
      .addOrderBy('s.id', 'ASC')
      .select(['s.id AS id', 's.lotId AS "lotId"'])
      .getRawMany<{ id: string; lotId: string }>();

    const allocations: Array<{ lotId: string; quantity: number }> = [];
    let remaining = qtyNeeded;

    for (const candidate of candidates) {
      if (remaining <= 0) break;
      const stock = await manager.findOne(LotInventoryStock, {
        where: { id: candidate.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!stock) continue;
      const onHand = Math.floor(num(stock.quantityOnHand));
      if (onHand <= 0) continue;
      const take = Math.min(onHand, remaining);
      stock.quantityOnHand = onHand - take;
      await manager.save(stock);
      allocations.push({ lotId: stock.lotId, quantity: take });
      remaining -= take;
    }

    if (remaining > 0) {
      throw createAppError(
        `Insufficient stock for product ${productId} (need ${qtyNeeded}, short ${remaining})`,
        409,
        'INSUFFICIENT_STOCK',
        { productId, qtyNeeded, shortfall: remaining, tenantId },
      );
    }

    return allocations;
  }

  private async getAvailableStockMap(
    facilityId: string,
    productIds: string[],
  ): Promise<Map<string, number>> {
    if (!productIds.length) return new Map();
    const rows: Array<{ productId: string; available: string }> = await getDataSource().query(
      `
      SELECT pl."productId" AS "productId",
             COALESCE(SUM(s."quantityOnHand"), 0)::text AS available
      FROM product_lots pl
      INNER JOIN lot_inventory_stock s ON s."lotId" = pl.id
      WHERE pl."isActive" = true
        AND s."facilityId" = $1
        AND pl."productId" = ANY($2::uuid[])
      GROUP BY pl."productId"
      `,
      [facilityId, productIds],
    );
    return new Map(rows.map((r) => [r.productId, Math.max(0, Math.floor(num(r.available)))]));
  }
}

export const ecommerceService = new EcommerceService();
