import { EntityManager, In } from 'typeorm';
import { getDataSource } from '../database/data-source';
import {
  AccountEntry,
  AccountHead,
  Coupon,
  Customer,
  EcommerceOrder,
  Facility,
  FinancialSession,
  LotInventoryStock,
  OrderInvoice,
  OrderItem,
  Product,
  ProductLot,
  Purchase,
  PurchaseItem,
  Scheme,
  SmsMessage,
  StockMovement,
  StockTransfer,
  PackingOrder,
  PackingOrderLine,
  StocktakeLine,
  StocktakeSession,
  Supplier,
  User,
  AccountEntryType,
  EcommerceOrderStatus,
  Expense,
  ExpenseCategory,
  ExpenseSchedule,
  GstMode,
  PackingLineDirection,
  PackingOrderStatus,
  PartyType,
  ProductKind,
  PurchasePaymentStatus,
  PurchaseStatus,
  SchemeType,
  SmsChannel,
  StockMovementType,
  StocktakeStatus,
  TransferStatus,
  UserRole,
  PaymentChannel,
  OrderOriginSource,
} from '../../models';
import bcrypt from 'bcryptjs';
import { createAccessToken } from '../security/jwt';
import { v4 as uuidv4 } from 'uuid';
import { sanitizeLineIds, uuidOrNull } from '../utils/uuid';
import { createAppError } from '../interceptors/error-handler.middleware';
import {
  applySupplierPayment,
  checkSupplierPayment,
  computeProfitLoss,
  computePurchasePayment,
  periodKeyFromDate,
  shouldPostSchedule,
} from './purchase-finance';
import {
  adjustSupplierDue,
  allocateReturn,
  mergeLotDeltas,
  stockAfterDelta,
  supplierDueChanges,
  validatePurchaseLines,
  type LotDelta,
} from './purchase-edit';
import { assertFacilityInTenant } from '../security/facility-scope';
import { lineDiscountAmount, round2, stockDeltaForSaleType } from './billing-math';

function num(value: unknown): number {
  return Number(value ?? 0);
}

export interface PurchaseItemPayload {
  productId?: string;
  productName: string;
  barcode?: string;
  sku?: string;
  brand?: string;
  category?: string;
  hsnCode?: string;
  quantity: number;
  purchaseRate: number;
  mrp: number;
  saleRate: number;
  gstPercent?: number;
  isNewProduct?: boolean;
}

export class ErpService {
  async login(usernameOrEmail: string, password: string): Promise<{
    token: string;
    user: { id: string; email: string; username: string | null; fullName: string; role: UserRole; tenantId: string };
  }> {
    const repo = getDataSource().getRepository(User);
    const user = await repo
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.email = :id OR u.username = :id', { id: usernameOrEmail })
      .andWhere('u.isActive = true')
      .getOne();

    if (!user) {
      throw Object.assign(new Error('Invalid credentials'), { status: 401 });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      throw Object.assign(new Error('Invalid credentials'), { status: 401 });
    }

    const token = createAccessToken({
      sub: user.id,
      tenantId: user.tenantId,
      role: user.role,
      email: user.email,
    });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
        tenantId: user.tenantId,
      },
    };
  }

  async getDashboard(tenantId: string): Promise<Record<string, unknown>> {
    const ds = getDataSource();
    const [
      productCount,
      customerCount,
      supplierCount,
      purchaseCount,
      saleCount,
      openTransfers,
      activeSchemes,
      ecommerceOrders,
      criticalStock,
      recentSales,
    ] = await Promise.all([
      ds.getRepository(Product).count({ where: { tenantId, isActive: true } }),
      ds.getRepository(Customer).count({ where: { tenantId, isActive: true } }),
      ds.getRepository(Supplier).count({ where: { tenantId, isActive: true } }),
      ds.getRepository(Purchase).count({ where: { tenantId } }),
      ds.getRepository(OrderInvoice).count({ where: { tenantId } }),
      ds.getRepository(StockTransfer).count({ where: { tenantId, status: TransferStatus.PENDING } }),
      ds.getRepository(Scheme).count({ where: { tenantId, isActive: true } }),
      ds.getRepository(EcommerceOrder).count({ where: { tenantId } }),
      ds.getRepository(Product).count({ where: { tenantId, isActive: true } }),
      ds.getRepository(OrderInvoice).find({
        where: { tenantId },
        order: { createdAt: 'DESC' },
        take: 8,
      }),
    ]);

    const sales = await ds.getRepository(OrderInvoice).find({ where: { tenantId } });
    const purchases = await ds.getRepository(Purchase).find({ where: { tenantId, status: PurchaseStatus.COMPLETED } });
    const purchaseTotal = purchases.reduce((sum, p) => sum + num(p.grandTotal), 0);

    // A sale that was fully returned is marked RETURNED but still happened; its return invoice
    // is subtracted below, so the original must stay in the total or the return is counted twice.
    const completedSales = sales.filter(
      (s) => (s.status === 'COMPLETED' || s.status === 'RETURNED') && s.saleType !== 'RETURN',
    );
    const returnSales = sales.filter((s) => s.saleType === 'RETURN' && s.status === 'COMPLETED');
    const netSalesTotal =
      completedSales.reduce((sum, s) => sum + num(s.finalPayable), 0) -
      returnSales.reduce((sum, s) => sum + num(s.finalPayable), 0);
    const todayKey = new Date().toISOString().slice(0, 10);
    const monthKey = todayKey.slice(0, 7);
    // createdAt is a Date; String(date) is "Sat Dec 12 …" so compare on the ISO day instead.
    const isoDay = (d: Date | string): string => new Date(d).toISOString().slice(0, 10);
    const todaySales = completedSales.filter((s) => isoDay(s.createdAt) === todayKey);
    const todayReturns = returnSales.filter((s) => isoDay(s.createdAt) === todayKey);
    const todayOrders = [...todaySales, ...todayReturns].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
    const todayNet =
      todaySales.reduce((sum, s) => sum + num(s.finalPayable), 0) -
      todayReturns.reduce((sum, s) => sum + num(s.finalPayable), 0);
    const discountTotalToday = todaySales.reduce((sum, s) => sum + num(s.discountTotal), 0);

    const hourlyMap = new Map<number, { orders: number; sales: number }>();
    for (let h = 0; h < 24; h += 1) hourlyMap.set(h, { orders: 0, sales: 0 });
    for (const sale of todayOrders) {
      const hour = new Date(sale.createdAt).getHours();
      const bucket = hourlyMap.get(hour) ?? { orders: 0, sales: 0 };
      const signed = sale.saleType === 'RETURN' ? -num(sale.finalPayable) : num(sale.finalPayable);
      bucket.orders += 1;
      bucket.sales += signed;
      hourlyMap.set(hour, bucket);
    }
    const todayHourlyOrders = Array.from(hourlyMap.entries()).map(([hour, v]) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      orders: v.orders,
      sales: Math.round(v.sales * 100) / 100,
    }));

    const paymentMixMap = new Map<string, number>();
    for (const sale of todaySales) {
      const channel = String(sale.paymentChannel ?? 'OTHER');
      paymentMixMap.set(channel, (paymentMixMap.get(channel) ?? 0) + num(sale.finalPayable));
    }
    const paymentMixToday = Array.from(paymentMixMap.entries()).map(([channel, amount]) => ({
      channel,
      amount: Math.round(amount * 100) / 100,
    }));

    const newCustomersThisMonth = await ds
      .getRepository(Customer)
      .createQueryBuilder('c')
      .where('c.tenantId = :tenantId', { tenantId })
      .andWhere('c.isActive = true')
      .andWhere(`to_char(c.createdAt, 'YYYY-MM') = :monthKey`, { monthKey })
      .getCount();

    const stockRows = await ds.getRepository(LotInventoryStock).find({ relations: ['lot', 'lot.product'] });
    const tenantStock = stockRows.filter((r) => r.lot?.product?.tenantId === tenantId);
    const outOfStockCount = tenantStock.filter((r) => num(r.quantityOnHand) <= 0).length;
    const stockValueAtCost = tenantStock.reduce(
      (sum, r) => sum + num(r.quantityOnHand) * num(r.lot?.costPrice ?? 0),
      0,
    );

    const qtyByProduct = new Map<
      string,
      { productId: string; productName: string; sku: string; qty: number; minStock: number }
    >();
    for (const row of tenantStock) {
      const product = row.lot?.product;
      if (!product) continue;
      const prev = qtyByProduct.get(product.id) ?? {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        qty: 0,
        minStock: num(product.minStock),
      };
      prev.qty += num(row.quantityOnHand);
      qtyByProduct.set(product.id, prev);
    }
    // Low stock = active products still in assortment with low (but usually >0) qty.
    // Zero-qty items with no recent sales belong in Dead Stock / Discard, not low stock.
    const idleCutoff = new Date();
    idleCutoff.setDate(idleCutoff.getDate() - 90);
    const recentSoldIds = new Set(
      (
        await ds
          .getRepository(OrderItem)
          .createQueryBuilder('oi')
          .innerJoin('oi.order', 'ord')
          .innerJoin('oi.product', 'p')
          .where('p.tenantId = :tenantId', { tenantId })
          .andWhere('ord.status = :status', { status: 'COMPLETED' })
          .andWhere('ord.createdAt >= :cutoff', { cutoff: idleCutoff })
          .select('DISTINCT oi.productId', 'productId')
          .getRawMany()
      ).map((r: { productId: string }) => String(r.productId)),
    );

    const lowStockItems = Array.from(qtyByProduct.values())
      .filter((p) => {
        const product = tenantStock.find((s) => s.lot?.product?.id === p.productId)?.lot?.product;
        if (product && product.isActive === false) return false;
        if (p.qty <= 0) {
          // Only treat as low stock if it still sells (recent bills) — else dead/discard.
          return recentSoldIds.has(p.productId);
        }
        if (p.minStock > 0) return p.qty <= p.minStock;
        return p.qty <= 5;
      })
      .sort((a, b) => a.qty - b.qty)
      .slice(0, 8)
      .map((p) => ({
        productId: p.productId,
        productName: p.productName,
        sku: p.sku,
        quantityOnHand: p.qty,
        minStock: p.minStock,
      }));

    return {
      // Canonical + UI aliases
      productCount,
      totalProducts: productCount,
      customerCount,
      totalCustomers: customerCount,
      supplierCount,
      purchaseCount,
      saleCount,
      openTransfers,
      activeSchemes,
      ecommerceOrders,
      criticalStock,
      salesTotal: Math.round(netSalesTotal * 100) / 100,
      totalSales: Math.round(todayNet * 100) / 100,
      todayNetSales: Math.round(todayNet * 100) / 100,
      purchaseTotal: Math.round(purchaseTotal * 100) / 100,
      lowStockCount: lowStockItems.length,
      lowStockItems,
      todayInvoiceCount: todayOrders.length,
      todayOrderCount: todayOrders.length,
      todayHourlyOrders,
      paymentMixToday,
      newCustomersThisMonth,
      discountTotalToday: Math.round(discountTotalToday * 100) / 100,
      outOfStockCount,
      stockValueAtCost: Math.round(stockValueAtCost * 100) / 100,
      recentSales: recentSales.map((s) => ({
        id: s.id,
        invoiceNumber: s.invoiceNumber,
        finalPayable: num(s.finalPayable),
        paymentChannel: s.paymentChannel,
        createdAt: s.createdAt,
        customerMobile: s.customerMobile,
      })),
    };
  }

  // ---------- Masters ----------
  async listProducts(
    tenantId: string,
    ecommerceOnly = false,
    opts?: { q?: string; limit?: number },
  ): Promise<Array<Product & { lastSoldAt: string | null; aisleShelfLocation: string | null }>> {
    const qb = getDataSource()
      .getRepository(Product)
      .createQueryBuilder('p')
      .where('p.tenantId = :tenantId', { tenantId })
      .andWhere('p.isActive = true')
      .andWhere('p.discardedAt IS NULL')
      .orderBy('p.name', 'ASC');

    if (ecommerceOnly) {
      qb.andWhere('p.showOnEcommerce = true');
    }

    const q = opts?.q?.trim();
    if (q) {
      const tokens = q
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 6);
      tokens.forEach((token, i) => {
        const key = `tok${i}`;
        qb.andWhere(
          `(
            LOWER(p.name) LIKE :${key}
            OR LOWER(COALESCE(p.brand, '')) LIKE :${key}
            OR LOWER(COALESCE(p.company, '')) LIKE :${key}
            OR LOWER(COALESCE(p.category, '')) LIKE :${key}
            OR LOWER(COALESCE(p.baseBarcode, '')) LIKE :${key}
            OR LOWER(COALESCE(p.sku, '')) LIKE :${key}
          )`,
          { [key]: `%${token}%` },
        );
      });
    }

    // Only cap rows when searching / explicit limit — admin full list stays uncapped.
    if (q || opts?.limit != null) {
      qb.take(Math.min(Math.max(opts?.limit ?? 48, 1), 100));
    }

    const products = await qb.getMany();
    const lastSold = await this.getLastSoldByProduct(tenantId);
    const locations = await this.getAisleLocationsByProduct(tenantId);
    return products.map((product) =>
      Object.assign(product, {
        lastSoldAt: lastSold.get(product.id)?.toISOString() ?? null,
        aisleShelfLocation: locations.get(product.id) ?? null,
      }),
    );
  }

  async upsertProduct(tenantId: string, payload: Partial<Product> & { name: string; sku: string; baseBarcode: string }): Promise<Product> {
    const repo = getDataSource().getRepository(Product);
    let product = payload.id ? await repo.findOne({ where: { id: payload.id, tenantId } }) : null;
    if (!product) {
      product = repo.create({ tenantId, isActive: true });
    }
    const productKind = payload.productKind ?? product.productKind ?? ProductKind.STANDARD;
    const packInputProductId =
      productKind === ProductKind.PACK
        ? (payload.packInputProductId ?? product.packInputProductId ?? null)
        : null;
    const packInputQtyPerOutput =
      productKind === ProductKind.PACK
        ? (payload.packInputQtyPerOutput ?? product.packInputQtyPerOutput ?? null)
        : null;
    const packWastagePercent =
      productKind === ProductKind.PACK
        ? num(payload.packWastagePercent ?? product.packWastagePercent ?? 0)
        : 0;

    if (productKind === ProductKind.PACK) {
      if (!packInputProductId) {
        throw Object.assign(new Error('PACK products require packInputProductId (bulk SKU)'), {
          status: 400,
        });
      }
      if (packInputQtyPerOutput == null || num(packInputQtyPerOutput) <= 0) {
        throw Object.assign(new Error('PACK products require packInputQtyPerOutput > 0'), {
          status: 400,
        });
      }
      if (packInputProductId === (payload.id ?? product.id)) {
        throw Object.assign(new Error('Pack cannot use itself as bulk input'), { status: 400 });
      }
      const bulk = await repo.findOne({ where: { id: packInputProductId, tenantId } });
      if (!bulk) {
        throw Object.assign(new Error('Bulk input product not found'), { status: 404 });
      }
      if (bulk.productKind !== ProductKind.BULK && bulk.productKind !== ProductKind.STANDARD) {
        throw Object.assign(new Error('packInputProductId must be a BULK (or STANDARD) product'), {
          status: 400,
        });
      }
    }

    Object.assign(product, {
      name: payload.name,
      sku: payload.sku,
      baseBarcode: payload.baseBarcode,
      company: payload.company ?? product.company ?? null,
      size: payload.size ?? product.size ?? null,
      color: payload.color ?? product.color ?? null,
      hsnCode: payload.hsnCode ?? product.hsnCode ?? null,
      category: payload.category ?? product.category ?? null,
      brand: payload.brand ?? product.brand ?? null,
      subCategory: payload.subCategory ?? product.subCategory ?? null,
      unit: payload.unit ?? product.unit ?? (productKind === ProductKind.BULK ? 'KG' : 'PCS'),
      gstPercent: payload.gstPercent ?? product.gstPercent ?? 0,
      saleRate: payload.saleRate ?? product.saleRate ?? 0,
      mrp: payload.mrp ?? product.mrp ?? 0,
      purchaseRate: payload.purchaseRate ?? product.purchaseRate ?? 0,
      minStock: payload.minStock ?? product.minStock ?? 0,
      maxStock: payload.maxStock ?? product.maxStock ?? 0,
      description: payload.description ?? product.description ?? null,
      imageUrl: payload.imageUrl ?? product.imageUrl ?? null,
      showOnEcommerce: payload.showOnEcommerce ?? product.showOnEcommerce ?? false,
      productKind,
      packInputProductId,
      packInputQtyPerOutput,
      packWastagePercent,
      isActive: payload.isActive ?? true,
      discardedAt: payload.isActive === false ? product.discardedAt ?? new Date() : null,
      discardReason:
        payload.isActive === false ? product.discardReason ?? payload.discardReason ?? null : null,
    });
    return repo.save(product);
  }

  /**
   * Dead / discard hygiene for Indian retail:
   * - DISCARD_CANDIDATE: active, qty 0, no bill in idleDays (default 90)
   * - DEAD_WITH_STOCK: active, qty > 0, no bill in idleDays (clear/write-off first)
   * - DISCARDED: soft-retired from catalog
   */
  async listDeadStock(
    tenantId: string,
    options: { facilityId?: string; idleDays?: number } = {},
  ): Promise<{
    idleDays: number;
    candidates: Array<Record<string, unknown>>;
    deadWithStock: Array<Record<string, unknown>>;
    discarded: Array<Record<string, unknown>>;
    summary: { candidates: number; deadWithStock: number; discarded: number };
  }> {
    const idleDays = Math.max(30, Math.min(365, options.idleDays ?? 90));
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - idleDays);
    const ds = getDataSource();

    const products = await ds.getRepository(Product).find({ where: { tenantId } });
    const stockQb = ds
      .getRepository(LotInventoryStock)
      .createQueryBuilder('s')
      .innerJoinAndSelect('s.lot', 'lot')
      .innerJoinAndSelect('lot.product', 'product')
      .where('product.tenantId = :tenantId', { tenantId });
    if (options.facilityId) {
      stockQb.andWhere('s.facilityId = :facilityId', { facilityId: options.facilityId });
    }
    const stockRows = await stockQb.getMany();

    const qtyByProduct = new Map<string, number>();
    for (const row of stockRows) {
      const id = row.lot.productId;
      qtyByProduct.set(id, (qtyByProduct.get(id) ?? 0) + num(row.quantityOnHand));
    }

    const lastSoldRows = await ds
      .getRepository(OrderItem)
      .createQueryBuilder('oi')
      .innerJoin('oi.order', 'ord')
      .innerJoin('oi.product', 'p')
      .where('p.tenantId = :tenantId', { tenantId })
      .andWhere('ord.status = :status', { status: 'COMPLETED' })
      .select('oi.productId', 'productId')
      .addSelect('MAX(ord.createdAt)', 'lastSoldAt')
      .groupBy('oi.productId')
      .getRawMany();
    const lastSold = new Map<string, Date>();
    for (const row of lastSoldRows) {
      lastSold.set(String(row.productId), new Date(row.lastSoldAt));
    }

    const now = Date.now();
    const candidates: Array<Record<string, unknown>> = [];
    const deadWithStock: Array<Record<string, unknown>> = [];
    const discarded: Array<Record<string, unknown>> = [];

    for (const product of products) {
      const qty = qtyByProduct.get(product.id) ?? 0;
      const soldAt = lastSold.get(product.id) ?? null;
      const idle =
        soldAt == null
          ? Math.floor((now - new Date(product.createdAt).getTime()) / (24 * 3600 * 1000))
          : Math.floor((now - soldAt.getTime()) / (24 * 3600 * 1000));
      const row = {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        baseBarcode: product.baseBarcode,
        brand: product.brand,
        category: product.category,
        quantityOnHand: qty,
        lastSoldAt: soldAt ? soldAt.toISOString() : null,
        idleDays: idle,
        discardedAt: product.discardedAt ? product.discardedAt.toISOString() : null,
        discardReason: product.discardReason,
        label:
          !product.isActive || product.discardedAt
            ? 'DISCARDED'
            : qty <= 0 && idle >= idleDays
              ? 'DISCARD_CANDIDATE'
              : qty > 0 && idle >= idleDays
                ? 'DEAD_WITH_STOCK'
                : 'ACTIVE',
      };

      if (!product.isActive || product.discardedAt) {
        discarded.push(row);
      } else if (qty <= 0 && idle >= idleDays) {
        candidates.push(row);
      } else if (qty > 0 && idle >= idleDays) {
        deadWithStock.push(row);
      }
    }

    const byIdle = (a: Record<string, unknown>, b: Record<string, unknown>) =>
      Number(b.idleDays ?? 0) - Number(a.idleDays ?? 0);
    candidates.sort(byIdle);
    deadWithStock.sort(byIdle);
    discarded.sort(
      (a, b) => String(b.discardedAt ?? '').localeCompare(String(a.discardedAt ?? '')),
    );

    return {
      idleDays,
      candidates,
      deadWithStock,
      discarded,
      summary: {
        candidates: candidates.length,
        deadWithStock: deadWithStock.length,
        discarded: discarded.length,
      },
    };
  }

  async discardProduct(
    tenantId: string,
    productId: string,
    reason?: string,
  ): Promise<Product> {
    const repo = getDataSource().getRepository(Product);
    const product = await repo.findOne({ where: { id: productId, tenantId } });
    if (!product) throw createAppError('Product not found', 404, 'PRODUCT_NOT_FOUND');

    const stock = await getDataSource()
      .getRepository(LotInventoryStock)
      .createQueryBuilder('s')
      .innerJoin('s.lot', 'lot')
      .where('lot.productId = :productId', { productId })
      .select('COALESCE(SUM(s.quantityOnHand), 0)', 'qty')
      .getRawOne();
    const qty = num(stock?.qty ?? 0);
    if (qty > 0) {
      throw createAppError(
        `Cannot discard while ${qty} units remain. Dump/write-off stock to zero first.`,
        400,
        'STOCK_REMAINING',
        { quantityOnHand: qty },
      );
    }

    product.isActive = false;
    product.discardedAt = new Date();
    product.discardReason = (reason ?? 'No sales / zero stock discard').slice(0, 256);
    product.showOnEcommerce = false;
    return repo.save(product);
  }

  async restoreProduct(tenantId: string, productId: string): Promise<Product> {
    const repo = getDataSource().getRepository(Product);
    const product = await repo.findOne({ where: { id: productId, tenantId } });
    if (!product) throw createAppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
    product.isActive = true;
    product.discardedAt = null;
    product.discardReason = null;
    return repo.save(product);
  }

  async listCustomers(tenantId: string): Promise<Customer[]> {
    return getDataSource().getRepository(Customer).find({ where: { tenantId }, order: { name: 'ASC' } });
  }

  async upsertCustomer(tenantId: string, payload: Partial<Customer> & { name: string; mobile: string }): Promise<Customer> {
    const repo = getDataSource().getRepository(Customer);
    let row = payload.id ? await repo.findOne({ where: { id: payload.id, tenantId } }) : null;
    if (!row && payload.mobile) {
      row = await repo.findOne({ where: { tenantId, mobile: payload.mobile } });
    }
    if (!row) {
      row = repo.create({ tenantId, isActive: true, outstandingDue: 0, creditLimit: 0 });
      if (payload.id) row.id = payload.id;
    }
    Object.assign(row, {
      name: payload.name,
      mobile: payload.mobile,
      email: payload.email !== undefined ? payload.email || null : row.email ?? null,
      address: payload.address !== undefined ? payload.address || null : row.address ?? null,
      city: payload.city !== undefined ? payload.city || null : row.city ?? null,
      state: payload.state !== undefined ? payload.state || null : row.state ?? null,
      pincode: payload.pincode !== undefined ? payload.pincode || null : row.pincode ?? null,
      gstin: payload.gstin !== undefined ? payload.gstin || null : row.gstin ?? null,
      membershipCard:
        payload.membershipCard !== undefined ? payload.membershipCard || null : row.membershipCard ?? null,
      discountPercent: payload.discountPercent ?? row.discountPercent ?? 0,
      priceType: payload.priceType ?? row.priceType ?? 'MRP',
      creditLimit: payload.creditLimit ?? row.creditLimit ?? 0,
      outstandingDue: payload.outstandingDue ?? row.outstandingDue ?? 0,
      isActive: payload.isActive ?? true,
    });
    if (payload.whatsappOptIn !== undefined) {
      const next = Boolean(payload.whatsappOptIn);
      if (next && !row.whatsappOptIn) {
        row.whatsappOptIn = true;
        row.whatsappOptInAt = new Date();
      } else if (!next) {
        row.whatsappOptIn = false;
        row.whatsappOptInAt = null;
      }
    }
    if (payload.passwordHash) row.passwordHash = payload.passwordHash;
    return repo.save(row);
  }

  async listSuppliers(tenantId: string): Promise<Supplier[]> {
    return getDataSource().getRepository(Supplier).find({ where: { tenantId }, order: { name: 'ASC' } });
  }

  async upsertSupplier(tenantId: string, payload: Partial<Supplier> & { name: string }): Promise<Supplier> {
    const repo = getDataSource().getRepository(Supplier);
    let row = payload.id ? await repo.findOne({ where: { id: payload.id, tenantId } }) : null;
    if (!row) {
      row = repo.create({
        id: payload.id,
        tenantId,
        isActive: true,
        outstandingDue: num(payload.outstandingDue ?? 0),
      });
    }
    Object.assign(row, {
      name: payload.name,
      mobile: payload.mobile ?? row.mobile ?? null,
      email: payload.email ?? row.email ?? null,
      address: payload.address ?? row.address ?? null,
      state: payload.state ?? row.state ?? null,
      gstin: payload.gstin ?? row.gstin ?? null,
      outstandingDue:
        payload.outstandingDue !== undefined ? num(payload.outstandingDue) : num(row.outstandingDue),
      isActive: payload.isActive ?? true,
    });
    return repo.save(row);
  }

  async listOperators(tenantId: string): Promise<User[]> {
    return getDataSource()
      .getRepository(User)
      .find({
        where: {
          tenantId,
          role: In([
            UserRole.SUPERADMIN,
            UserRole.MART_ADMIN,
            UserRole.STORE_MANAGER,
            UserRole.CASHIER,
            UserRole.DELIVERY_AGENT,
            UserRole.SALESMAN,
          ]),
        },
        order: { fullName: 'ASC' },
      });
  }

  async upsertOperator(
    tenantId: string,
    payload: { id?: string; email: string; username?: string; fullName: string; mobile?: string; role: UserRole; password?: string; isActive?: boolean },
  ): Promise<User> {
    const repo = getDataSource().getRepository(User);
    let row = payload.id
      ? await repo.createQueryBuilder('u').addSelect('u.passwordHash').where('u.id = :id AND u.tenantId = :tenantId', { id: payload.id, tenantId }).getOne()
      : null;
    if (!row) {
      row = repo.create({ tenantId, isActive: true, passwordHash: await bcrypt.hash(payload.password ?? 'admin123', 10) });
    }
    Object.assign(row, {
      email: payload.email,
      username: payload.username ?? row.username ?? null,
      fullName: payload.fullName,
      mobile: payload.mobile ?? row.mobile ?? null,
      role: payload.role,
      isActive: payload.isActive ?? true,
    });
    if (payload.password) row.passwordHash = await bcrypt.hash(payload.password, 10);
    return repo.save(row);
  }

  async listFacilities(tenantId: string): Promise<Facility[]> {
    return getDataSource().getRepository(Facility).find({ where: { tenantId }, order: { name: 'ASC' } });
  }

  async listSessions(tenantId: string): Promise<FinancialSession[]> {
    return getDataSource().getRepository(FinancialSession).find({ where: { tenantId }, order: { startDate: 'DESC' } });
  }

  // ---------- Purchase ----------
  async listPurchases(tenantId: string): Promise<Purchase[]> {
    return getDataSource().getRepository(Purchase).find({
      where: { tenantId },
      relations: ['items'],
      order: { createdAt: 'DESC' },
    });
  }

  /** Resolve (or create) the catalog product for a purchase line. Shared by create and edit. */
  private async resolvePurchaseProductId(
    manager: EntityManager,
    tenantId: string,
    item: PurchaseItemPayload,
  ): Promise<string> {
    const requestedId = item.productId;
    if (requestedId && !item.isNewProduct) {
      const product = await manager.findOne(Product, { where: { id: requestedId, tenantId } });
      if (!product) {
        throw Object.assign(new Error(`Product not found: ${item.productName}`), { status: 400 });
      }
      return product.id;
    }
    const existingById =
      requestedId != null
        ? await manager.findOne(Product, { where: { id: requestedId, tenantId } })
        : null;
    if (existingById) return existingById.id;

    const sku = (item.sku || item.barcode || `SKU-${Date.now()}-${Math.floor(Math.random() * 999)}`).slice(
      0,
      64,
    );
    const barcode = (item.barcode || sku).slice(0, 64);
    const created = await manager.save(
      manager.create(Product, {
        ...(requestedId ? { id: requestedId } : {}),
        tenantId,
        name: item.productName,
        sku,
        baseBarcode: barcode,
        brand: item.brand ?? null,
        category: item.category ?? null,
        hsnCode: item.hsnCode ?? null,
        unit: 'PCS',
        gstPercent: item.gstPercent ?? 0,
        saleRate: item.saleRate,
        mrp: item.mrp,
        purchaseRate: item.purchaseRate,
        minStock: 0,
        maxStock: 0,
        isActive: true,
        showOnEcommerce: false,
      }),
    );
    return created.id;
  }

  /**
   * Same barcode can change printed MRP over time: reuse a lot only when product + MRP + cost
   * match, otherwise open a new lot (so 250/219, 250/199 and 300/249 stay separate).
   */
  private async findOrCreatePurchaseLot(
    manager: EntityManager,
    product: Product,
    args: { mrp: number; cost: number; batchNumber: string; preferred?: ProductLot[] },
  ): Promise<ProductLot> {
    const preferred = args.preferred?.find(
      (l) =>
        l.productId === product.id &&
        round2(num(l.mrp)) === round2(args.mrp) &&
        round2(num(l.costPrice)) === round2(args.cost),
    );
    if (preferred) {
      if (!preferred.isActive) {
        preferred.isActive = true;
        await manager.save(preferred);
      }
      return preferred;
    }

    const existing = await manager
      .getRepository(ProductLot)
      .createQueryBuilder('lot')
      .where('lot.productId = :productId', { productId: product.id })
      .andWhere('lot.isActive = true')
      .andWhere('lot.mrp = :mrp', { mrp: args.mrp })
      .andWhere('lot.costPrice = :cost', { cost: args.cost })
      .orderBy('lot.createdAt', 'DESC')
      .getOne();
    if (existing) return existing;

    return manager.save(
      manager.create(ProductLot, {
        productId: product.id,
        batchNumber: args.batchNumber,
        costPrice: args.cost,
        mrp: args.mrp,
        manufactureDate: new Date(),
        expiryDate: new Date(Date.now() + 365 * 24 * 3600 * 1000),
        // random suffix: two lines for one product in the same millisecond must not collide
        lotBarcode: `LOT-${product.sku.slice(0, 24)}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        isActive: true,
      }),
    );
  }

  async createPurchase(
    tenantId: string,
    payload: {
      id?: string;
      facilityId: string;
      supplierId: string;
      invoiceNumber?: string;
      invoiceDate: string;
      gstMode?: GstMode;
      remark?: string;
      status?: PurchaseStatus;
      otherCharges?: number;
      paidAmount?: number;
      paymentMode?: string;
      items: PurchaseItemPayload[];
    },
  ): Promise<Purchase> {
    const ds = getDataSource();
    return ds.transaction(async (manager) => {
      if (payload.id) {
        const existing = await manager.findOne(Purchase, { where: { id: payload.id }, relations: ['items'] });
        if (existing) return existing;
      }
      const invalid = validatePurchaseLines(payload.items);
      if (invalid) throw createAppError(invalid, 400, 'VALIDATION_ERROR');

      const resolvedItems: PurchaseItem[] = [];
      for (const item of payload.items) {
        const productId = await this.resolvePurchaseProductId(manager, tenantId, item);

        const lineTotal = item.quantity * item.purchaseRate;
        resolvedItems.push(
          manager.create(PurchaseItem, {
            productId,
            productName: item.productName,
            barcode: item.barcode ?? null,
            quantity: item.quantity,
            purchaseRate: item.purchaseRate,
            mrp: item.mrp,
            saleRate: item.saleRate,
            lotId: null,
            gstPercent: 0,
            lineTotal,
          }),
        );
      }

      const subtotal = resolvedItems.reduce((s, i) => s + num(i.lineTotal), 0);
      const taxTotal = 0;
      const otherCharges = payload.otherCharges ?? 0;
      const grandTotal = subtotal + taxTotal + otherCharges;
      const pay = computePurchasePayment(grandTotal, payload.paidAmount ?? 0);

      const purchase = manager.create(Purchase, {
        ...(payload.id ? { id: payload.id } : {}),
        tenantId,
        facilityId: payload.facilityId,
        supplierId: payload.supplierId,
        invoiceNumber: payload.invoiceNumber ?? null,
        invoiceDate: payload.invoiceDate,
        gstMode: payload.gstMode ?? GstMode.NON_GST,
        status: payload.status ?? PurchaseStatus.COMPLETED,
        remark: payload.remark ?? null,
        subtotal,
        taxTotal,
        otherCharges,
        grandTotal,
        paidAmount: pay.paidAmount,
        dueAmount: pay.dueAmount,
        paymentStatus: pay.paymentStatus as PurchasePaymentStatus,
        paymentMode: pay.paidAmount > 0 ? (payload.paymentMode ?? 'CASH') : null,
        items: resolvedItems,
      });
      const saved = await manager.save(purchase);

      if (saved.status === PurchaseStatus.COMPLETED) {
        for (const item of saved.items) {
          const product = await manager.findOneOrFail(Product, { where: { id: item.productId, tenantId } });
          const lineMrp = num(item.mrp);
          const lineCost = num(item.purchaseRate);
          const lineSale = num(item.saleRate) > 0 ? num(item.saleRate) : lineMrp;

          const lot = await this.findOrCreatePurchaseLot(manager, product, {
            mrp: lineMrp,
            cost: lineCost,
            batchNumber: `PUR-${saved.invoiceNumber ?? saved.id.slice(0, 8)}-${Date.now().toString(36).slice(-4)}`,
          });

          // Product row holds current catalog rates for the next purchase entry.
          product.mrp = lineMrp;
          product.saleRate = lineSale;
          product.purchaseRate = lineCost;
          await manager.save(product);

          let stock = await manager.findOne(LotInventoryStock, {
            where: { lotId: lot.id, facilityId: payload.facilityId },
          });
          if (!stock) {
            stock = manager.create(LotInventoryStock, {
              lotId: lot.id,
              facilityId: payload.facilityId,
              quantityOnHand: 0,
              aisleShelfLocation: null,
            });
          }
          stock.quantityOnHand = num(stock.quantityOnHand) + num(item.quantity);
          await manager.save(stock);
          item.lotId = lot.id;
          await manager.save(item);
          await manager.save(
            manager.create(StockMovement, {
              tenantId,
              facilityId: payload.facilityId,
              productId: product.id,
              lotId: lot.id,
              movementType: StockMovementType.PURCHASE,
              quantity: item.quantity,
              remark: `Purchase ${saved.invoiceNumber ?? saved.id}`,
              referenceId: saved.id,
            }),
          );
        }

        const supplier = await manager.findOne(Supplier, { where: { id: payload.supplierId, tenantId } });
        if (supplier && pay.dueAmount > 0) {
          supplier.outstandingDue = num(supplier.outstandingDue) + pay.dueAmount;
          await manager.save(supplier);
          await manager.save(
            manager.create(AccountEntry, {
              tenantId,
              entryType: AccountEntryType.BILL,
              accountHeadId: null,
              partyType: PartyType.SUPPLIER,
              partyId: supplier.id,
              partyName: supplier.name,
              entryDate: payload.invoiceDate,
              amount: pay.dueAmount,
              paymentMode: null,
              narration: `Purchase due ${saved.invoiceNumber ?? saved.id}`,
              referenceNo: saved.id,
            }),
          );
        }
        if (supplier && pay.paidAmount > 0) {
          await manager.save(
            manager.create(AccountEntry, {
              tenantId,
              entryType: AccountEntryType.PAYMENT,
              accountHeadId: null,
              partyType: PartyType.SUPPLIER,
              partyId: supplier.id,
              partyName: supplier.name,
              entryDate: payload.invoiceDate,
              amount: pay.paidAmount,
              paymentMode: saved.paymentMode,
              narration: `Purchase payment ${saved.invoiceNumber ?? saved.id}`,
              referenceNo: saved.id,
            }),
          );
        }
      }
      return manager.findOneOrFail(Purchase, { where: { id: saved.id }, relations: ['items'] });
    });
  }

  /**
   * Edit a saved purchase (reverse + re-apply in one transaction):
   *  - stock: old lot qty is removed and new lot qty added, netted per (lot, facility);
   *    refused with 409 if that would drive a lot below zero (units already sold/moved/dumped)
   *  - supplier balance and the BILL/PAYMENT account entries are adjusted by the difference
   *  - catalog rates are refreshed only when this is still the latest purchase of the product
   */
  async updatePurchase(
    tenantId: string,
    purchaseId: string,
    payload: {
      facilityId?: string;
      supplierId?: string;
      invoiceNumber?: string | null;
      invoiceDate?: string;
      remark?: string | null;
      paidAmount?: number;
      paymentMode?: string;
      items: PurchaseItemPayload[];
    },
  ): Promise<Purchase> {
    const ds = getDataSource();
    return ds.transaction(async (manager) => {
      const purchase = await manager.findOne(Purchase, {
        where: { id: purchaseId, tenantId },
        relations: ['items'],
      });
      if (!purchase) throw createAppError('Purchase not found', 404, 'PURCHASE_NOT_FOUND');
      if (purchase.status !== PurchaseStatus.COMPLETED) {
        throw createAppError('Only completed purchases can be edited', 409, 'PURCHASE_NOT_EDITABLE');
      }
      const invalid = validatePurchaseLines(payload.items);
      if (invalid) throw createAppError(invalid, 400, 'VALIDATION_ERROR');

      const oldFacilityId = purchase.facilityId;
      const oldSupplierId = purchase.supplierId;
      const oldDue = num(purchase.dueAmount);
      const oldPaid = num(purchase.paidAmount);
      const newFacilityId = payload.facilityId?.trim() || oldFacilityId;
      const newSupplierId = payload.supplierId?.trim() || oldSupplierId;
      const invoiceNumber =
        payload.invoiceNumber === undefined
          ? purchase.invoiceNumber
          : payload.invoiceNumber?.trim() || null;
      const invoiceDate = payload.invoiceDate?.trim() || purchase.invoiceDate;
      const label = invoiceNumber ?? purchase.id;

      if (newFacilityId !== oldFacilityId) await assertFacilityInTenant(tenantId, newFacilityId);
      const newSupplier = await manager.findOne(Supplier, { where: { id: newSupplierId, tenantId } });
      if (!newSupplier) throw createAppError('Supplier not found', 404, 'SUPPLIER_NOT_FOUND');
      const oldSupplier =
        oldSupplierId === newSupplierId
          ? newSupplier
          : await manager.findOne(Supplier, { where: { id: oldSupplierId, tenantId } });

      // ---- 1. stock: reverse old lines, apply new lines, netted per (lot, facility) ----
      const oldItems = purchase.items ?? [];
      const oldLotIds = [
        ...new Set(oldItems.map((i) => i.lotId).filter((id): id is string => Boolean(id))),
      ];
      const oldLots = oldLotIds.length
        ? await manager.find(ProductLot, { where: { id: In(oldLotIds) } })
        : [];
      const lotLabels = new Map<string, string>();
      const deltas: LotDelta[] = [];
      for (const item of oldItems) {
        if (!item.lotId) continue;
        const lot = oldLots.find((l) => l.id === item.lotId);
        lotLabels.set(
          item.lotId,
          `"${item.productName}" (MRP ₹${num(lot?.mrp ?? item.mrp)}, cost ₹${num(lot?.costPrice ?? item.purchaseRate)})`,
        );
        deltas.push({
          lotId: item.lotId,
          facilityId: oldFacilityId,
          productId: item.productId,
          delta: -num(item.quantity),
        });
      }

      const batchNumber = `PUR-${invoiceNumber ?? purchase.id.slice(0, 8)}-${Date.now().toString(36).slice(-4)}`;
      const newItems: PurchaseItem[] = [];
      for (const item of payload.items) {
        const productId = await this.resolvePurchaseProductId(manager, tenantId, item);
        const product = await manager.findOneOrFail(Product, { where: { id: productId, tenantId } });
        const mrp = num(item.mrp);
        const cost = num(item.purchaseRate);
        const quantity = num(item.quantity);
        const sale = num(item.saleRate) > 0 ? num(item.saleRate) : mrp;
        const lot = await this.findOrCreatePurchaseLot(manager, product, {
          mrp,
          cost,
          batchNumber,
          preferred: oldLots,
        });
        if (!lotLabels.has(lot.id)) {
          lotLabels.set(lot.id, `"${item.productName}" (MRP ₹${mrp}, cost ₹${cost})`);
        }
        deltas.push({ lotId: lot.id, facilityId: newFacilityId, productId, delta: quantity });
        newItems.push(
          manager.create(PurchaseItem, {
            purchaseId: purchase.id,
            productId,
            lotId: lot.id,
            productName: item.productName,
            barcode: item.barcode ?? null,
            quantity,
            purchaseRate: cost,
            mrp,
            saleRate: sale,
            gstPercent: 0,
            lineTotal: round2(quantity * cost),
          }),
        );
      }

      for (const d of mergeLotDeltas(deltas).filter((x) => x.delta !== 0)) {
        let stock = await manager.findOne(LotInventoryStock, {
          where: { lotId: d.lotId, facilityId: d.facilityId },
          lock: { mode: 'pessimistic_write' },
        });
        const onHand = num(stock?.quantityOnHand);
        const after = stockAfterDelta(onHand, d.delta);
        if (after < 0) {
          throw createAppError(
            `Cannot save this edit: ${lotLabels.get(d.lotId) ?? 'a lot'} has only ${onHand} in stock now, ` +
              `but the edit needs to remove ${-d.delta}. The rest was already sold, transferred or dumped.`,
            409,
            'PURCHASE_EDIT_STOCK_CONFLICT',
            { lotId: d.lotId, facilityId: d.facilityId, onHand, requiredRemoval: -d.delta },
          );
        }
        if (!stock) {
          stock = manager.create(LotInventoryStock, {
            lotId: d.lotId,
            facilityId: d.facilityId,
            quantityOnHand: 0,
            aisleShelfLocation: null,
          });
        }
        stock.quantityOnHand = after;
        await manager.save(stock);
        await manager.save(
          manager.create(StockMovement, {
            tenantId,
            facilityId: d.facilityId,
            productId: d.productId,
            lotId: d.lotId,
            movementType: StockMovementType.CORRECTION,
            quantity: d.delta,
            remark: `Purchase ${label} edited`,
            referenceId: purchase.id,
          }),
        );
      }

      // ---- 2. replace lines + header ----
      await manager.delete(PurchaseItem, { purchaseId: purchase.id });
      await manager.save(PurchaseItem, newItems);

      const subtotal = round2(newItems.reduce((s, i) => s + num(i.lineTotal), 0));
      const grandTotal = round2(subtotal + num(purchase.otherCharges));
      const pay = computePurchasePayment(grandTotal, payload.paidAmount ?? oldPaid);
      const paymentMode =
        pay.paidAmount > 0 ? (payload.paymentMode ?? purchase.paymentMode ?? 'CASH') : null;

      await manager.update(
        Purchase,
        { id: purchase.id },
        {
          facilityId: newFacilityId,
          supplierId: newSupplierId,
          invoiceNumber,
          invoiceDate,
          remark: payload.remark === undefined ? purchase.remark : payload.remark?.trim() || null,
          subtotal,
          grandTotal,
          paidAmount: pay.paidAmount,
          dueAmount: pay.dueAmount,
          paymentStatus: pay.paymentStatus as PurchasePaymentStatus,
          paymentMode,
          updatedAt: new Date(),
        },
      );

      // ---- 3. supplier balance + ledger entries ----
      for (const change of supplierDueChanges(oldSupplierId, oldDue, newSupplierId, pay.dueAmount)) {
        const supplier = change.supplierId === newSupplierId ? newSupplier : oldSupplier;
        if (!supplier) continue;
        supplier.outstandingDue = adjustSupplierDue(num(supplier.outstandingDue), change.change);
        await manager.save(supplier);
      }

      const entries = await manager.find(AccountEntry, {
        where: { tenantId, referenceNo: purchase.id, partyType: PartyType.SUPPLIER },
      });
      const syncEntry = async (
        existing: AccountEntry | undefined,
        entryType: AccountEntryType,
        amount: number,
        narration: string,
        mode: string | null,
      ): Promise<void> => {
        if (amount <= 0) {
          if (existing) await manager.remove(existing);
          return;
        }
        const fields = {
          partyType: PartyType.SUPPLIER,
          partyId: newSupplier.id,
          partyName: newSupplier.name,
          entryDate: invoiceDate,
          amount,
          paymentMode: mode,
          narration,
        };
        if (existing) {
          Object.assign(existing, fields);
          await manager.save(existing);
          return;
        }
        await manager.save(
          manager.create(AccountEntry, {
            tenantId,
            entryType,
            accountHeadId: null,
            referenceNo: purchase.id,
            ...fields,
          }),
        );
      };
      await syncEntry(
        entries.find(
          (e) => e.entryType === AccountEntryType.BILL && (e.narration ?? '').startsWith('Purchase due'),
        ),
        AccountEntryType.BILL,
        pay.dueAmount,
        `Purchase due ${label}`,
        null,
      );
      await syncEntry(
        entries.find(
          (e) =>
            e.entryType === AccountEntryType.PAYMENT && (e.narration ?? '').startsWith('Purchase payment'),
        ),
        AccountEntryType.PAYMENT,
        pay.paidAmount,
        `Purchase payment ${label}`,
        paymentMode,
      );

      // ---- 4. catalog rates: only when this is still the latest purchase of the product ----
      for (const productId of new Set(newItems.map((i) => i.productId))) {
        const latest = await manager
          .createQueryBuilder(PurchaseItem, 'i')
          .innerJoin('i.purchase', 'p')
          .where('i.productId = :productId', { productId })
          .andWhere('p.tenantId = :tenantId', { tenantId })
          .andWhere('p.status = :status', { status: PurchaseStatus.COMPLETED })
          .orderBy('p.createdAt', 'DESC')
          .getOne();
        if (!latest || latest.purchaseId !== purchase.id) continue;
        const mine = newItems.filter((i) => i.productId === productId);
        const source = mine[mine.length - 1];
        const product = await manager.findOne(Product, { where: { id: productId, tenantId } });
        if (!product) continue;
        const mrp = num(source.mrp);
        product.mrp = mrp;
        product.saleRate = num(source.saleRate) > 0 ? num(source.saleRate) : mrp;
        product.purchaseRate = num(source.purchaseRate);
        await manager.save(product);
      }

      // ---- 5. retire lots this edit emptied and nothing else references ----
      const keptLotIds = new Set(newItems.map((i) => i.lotId));
      for (const lot of oldLots) {
        if (keptLotIds.has(lot.id)) continue;
        const [purchaseRefs, orderRefs, stocks] = await Promise.all([
          manager.count(PurchaseItem, { where: { lotId: lot.id } }),
          manager.count(OrderItem, { where: { lotId: lot.id } }),
          manager.find(LotInventoryStock, { where: { lotId: lot.id } }),
        ]);
        if (purchaseRefs === 0 && orderRefs === 0 && !stocks.some((s) => num(s.quantityOnHand) > 0)) {
          lot.isActive = false;
          await manager.save(lot);
        }
      }

      return manager.findOneOrFail(Purchase, { where: { id: purchase.id }, relations: ['items'] });
    });
  }

  /**
   * Purchase return / debit note: goods go back to the supplier.
   *  - stock of the exact product + MRP + cost lot is reduced at `facilityId`
   *    (refused with 409 when the lot does not have that many units, unless `strict` is false)
   *  - the supplier's outstanding due is reduced by the return value (never below zero)
   * Stored as a Purchase row with status RETURNED, so no schema change is needed and every
   * report that sums COMPLETED purchases ignores it.
   */
  async createPurchaseReturn(
    tenantId: string,
    payload: {
      id?: string;
      facilityId: string;
      supplierId: string;
      debitNoteNumber?: string;
      returnDate: string;
      remark?: string;
      /** false = a device already did this return: take what stock exists instead of failing. */
      strict?: boolean;
      items: PurchaseItemPayload[];
    },
  ): Promise<Purchase> {
    const strict = payload.strict !== false;
    return getDataSource().transaction(async (manager) => {
      if (payload.id) {
        const existing = await manager.findOne(Purchase, { where: { id: payload.id }, relations: ['items'] });
        if (existing) return existing;
      }
      const invalid = validatePurchaseLines(payload.items);
      if (invalid) throw createAppError(invalid.replace('Purchase', 'Return'), 400, 'VALIDATION_ERROR');
      await assertFacilityInTenant(tenantId, payload.facilityId);
      const supplier = await manager.findOne(Supplier, { where: { id: payload.supplierId, tenantId } });
      if (!supplier) throw createAppError('Supplier not found', 404, 'SUPPLIER_NOT_FOUND');

      const noteNumber = payload.debitNoteNumber?.trim() || null;
      const subtotal = round2(payload.items.reduce((s, i) => s + i.quantity * i.purchaseRate, 0));
      const purchase = manager.create(Purchase, {
        ...(payload.id ? { id: payload.id } : {}),
        tenantId,
        facilityId: payload.facilityId,
        supplierId: payload.supplierId,
        invoiceNumber: noteNumber,
        invoiceDate: payload.returnDate,
        gstMode: GstMode.NON_GST,
        status: PurchaseStatus.RETURNED,
        remark: payload.remark ?? null,
        subtotal,
        taxTotal: 0,
        otherCharges: 0,
        grandTotal: subtotal,
        paidAmount: 0,
        dueAmount: 0,
        paymentStatus: PurchasePaymentStatus.PAID,
        paymentMode: null,
        items: payload.items.map((item) =>
          manager.create(PurchaseItem, {
            productId: item.productId ?? '',
            productName: item.productName,
            barcode: item.barcode ?? null,
            quantity: item.quantity,
            purchaseRate: item.purchaseRate,
            mrp: item.mrp,
            saleRate: item.saleRate > 0 ? item.saleRate : item.mrp,
            lotId: null,
            gstPercent: 0,
            lineTotal: round2(item.quantity * item.purchaseRate),
          }),
        ),
      });
      for (const item of purchase.items) {
        if (!item.productId) throw createAppError(`"${item.productName}": pick a product from the catalog`, 400, 'VALIDATION_ERROR');
        const product = await manager.findOne(Product, { where: { id: item.productId, tenantId } });
        if (!product) throw createAppError(`Product not found: ${item.productName}`, 400, 'VALIDATION_ERROR');
      }
      const saved = await manager.save(purchase);
      const label = noteNumber ?? saved.id;

      for (const item of saved.items) {
        const lots = await manager
          .getRepository(ProductLot)
          .createQueryBuilder('lot')
          .where('lot.productId = :productId', { productId: item.productId })
          .andWhere('lot.mrp = :mrp', { mrp: item.mrp })
          .andWhere('lot.costPrice = :cost', { cost: item.purchaseRate })
          .orderBy('lot.createdAt', 'ASC')
          .getMany();
        const stocks = new Map<string, LotInventoryStock>();
        for (const lot of lots) {
          const stock = await manager.findOne(LotInventoryStock, {
            where: { lotId: lot.id, facilityId: payload.facilityId },
          });
          if (stock) stocks.set(lot.id, stock);
        }
        const plan = allocateReturn(
          lots.map((l) => ({ lotId: l.id, onHand: num(stocks.get(l.id)?.quantityOnHand) })),
          num(item.quantity),
        );
        if (plan.short > 0 && strict) {
          const available = num(item.quantity) - plan.short;
          throw createAppError(
            `"${item.productName}" (MRP ₹${num(item.mrp)}, cost ₹${num(item.purchaseRate)}): only ${available} in stock here, cannot return ${num(item.quantity)}`,
            409,
            'PURCHASE_RETURN_STOCK',
          );
        }
        for (const { lotId, take } of plan.takes) {
          const stock = stocks.get(lotId) as LotInventoryStock;
          stock.quantityOnHand = num(stock.quantityOnHand) - take;
          await manager.save(stock);
          await manager.save(
            manager.create(StockMovement, {
              tenantId,
              facilityId: payload.facilityId,
              productId: item.productId,
              lotId,
              movementType: StockMovementType.CORRECTION,
              quantity: -take,
              remark: `Purchase return ${label}`,
              referenceId: saved.id,
            }),
          );
        }
        item.lotId = plan.takes[0]?.lotId ?? lots[0]?.id ?? null;
        await manager.save(item);
      }

      const { newDue, applied } = applySupplierPayment(num(supplier.outstandingDue), subtotal);
      if (applied > 0) {
        supplier.outstandingDue = newDue;
        await manager.save(supplier);
        await manager.save(
          manager.create(AccountEntry, {
            tenantId,
            entryType: AccountEntryType.JOURNAL,
            accountHeadId: null,
            partyType: PartyType.SUPPLIER,
            partyId: supplier.id,
            partyName: supplier.name,
            entryDate: payload.returnDate,
            amount: applied,
            paymentMode: null,
            narration: `Purchase return ${label}`,
            referenceNo: saved.id,
          }),
        );
      }
      return manager.findOneOrFail(Purchase, { where: { id: saved.id }, relations: ['items'] });
    });
  }

  /** Every purchase line of one product (newest first) — feeds the product purchase history report. */
  async getProductPurchaseHistory(
    tenantId: string,
    productId: string,
    opts?: { from?: string; to?: string; supplierId?: string; facilityId?: string },
  ): Promise<Array<Record<string, unknown>>> {
    const qb = getDataSource()
      .getRepository(PurchaseItem)
      .createQueryBuilder('i')
      .innerJoinAndSelect('i.purchase', 'p')
      .where('i.productId = :productId', { productId })
      .andWhere('p.tenantId = :tenantId', { tenantId })
      .andWhere('p.status = :status', { status: PurchaseStatus.COMPLETED });
    if (opts?.from) qb.andWhere('p.invoiceDate >= :from', { from: opts.from });
    if (opts?.to) qb.andWhere('p.invoiceDate <= :to', { to: opts.to });
    if (opts?.supplierId) qb.andWhere('p.supplierId = :supplierId', { supplierId: opts.supplierId });
    if (opts?.facilityId) qb.andWhere('p.facilityId = :facilityId', { facilityId: opts.facilityId });
    qb.orderBy('p.invoiceDate', 'DESC').addOrderBy('p.createdAt', 'DESC').take(2000);

    const rows = await qb.getMany();
    const supplierIds = [...new Set(rows.map((r) => r.purchase.supplierId))];
    const suppliers = supplierIds.length
      ? await getDataSource()
          .getRepository(Supplier)
          .find({ where: { id: In(supplierIds), tenantId } })
      : [];
    const supplierName = new Map(suppliers.map((s) => [s.id, s.name]));

    return rows.map((r) => ({
      id: r.id,
      purchaseId: r.purchaseId,
      invoiceNumber: r.purchase.invoiceNumber,
      invoiceDate: r.purchase.invoiceDate,
      createdAt: r.purchase.createdAt,
      supplierId: r.purchase.supplierId,
      supplierName: supplierName.get(r.purchase.supplierId) ?? null,
      facilityId: r.purchase.facilityId,
      productId: r.productId,
      productName: r.productName,
      lotId: r.lotId,
      quantity: num(r.quantity),
      purchaseRate: num(r.purchaseRate),
      mrp: num(r.mrp),
      saleRate: num(r.saleRate),
      lineTotal: num(r.lineTotal),
    }));
  }

  async paySupplier(
    tenantId: string,
    payload: {
      id?: string;
      supplierId: string;
      amount: number;
      paymentMode: string;
      entryDate: string;
      remark?: string;
      referenceNo?: string;
    },
    options?: { strict?: boolean },
  ): Promise<{ supplier: Supplier; entry: AccountEntry }> {
    const ds = getDataSource();
    return ds.transaction(async (manager) => {
      if (payload.id) {
        const existing = await manager.findOne(AccountEntry, { where: { id: payload.id, tenantId } });
        if (existing) {
          const supplier = await manager.findOneOrFail(Supplier, {
            where: { id: payload.supplierId, tenantId },
          });
          return { supplier, entry: existing };
        }
      }
      const supplier = await manager.findOne(Supplier, { where: { id: payload.supplierId, tenantId } });
      if (!supplier) throw Object.assign(new Error('Supplier not found'), { status: 404 });
      const verdict = checkSupplierPayment(num(supplier.outstandingDue), payload.amount, options?.strict !== false);
      if (!verdict.ok) throw Object.assign(new Error(verdict.message), { status: 400 });
      const { newDue, applied } = applySupplierPayment(num(supplier.outstandingDue), payload.amount);
      supplier.outstandingDue = newDue;
      await manager.save(supplier);
      const entry = await manager.save(
        manager.create(AccountEntry, {
          ...(payload.id ? { id: payload.id } : {}),
          tenantId,
          entryType: AccountEntryType.PAYMENT,
          accountHeadId: null,
          partyType: PartyType.SUPPLIER,
          partyId: supplier.id,
          partyName: supplier.name,
          entryDate: payload.entryDate,
          amount: applied,
          paymentMode: payload.paymentMode,
          narration: payload.remark ?? 'Supplier payment',
          referenceNo: payload.referenceNo ?? payload.id ?? null,
        }),
      );
      return { supplier, entry };
    });
  }

  async getSupplierLedger(tenantId: string, supplierId: string): Promise<Record<string, unknown>> {
    const supplier = await getDataSource().getRepository(Supplier).findOne({ where: { id: supplierId, tenantId } });
    if (!supplier) throw Object.assign(new Error('Supplier not found'), { status: 404 });
    const purchases = await getDataSource().getRepository(Purchase).find({
      where: { tenantId, supplierId },
      order: { invoiceDate: 'DESC', createdAt: 'DESC' },
      take: 100,
    });
    const entries = await getDataSource().getRepository(AccountEntry).find({
      where: { tenantId, partyType: PartyType.SUPPLIER, partyId: supplierId },
      order: { entryDate: 'DESC', createdAt: 'DESC' },
      take: 200,
    });
    return {
      supplier,
      outstandingDue: num(supplier.outstandingDue),
      purchases,
      entries,
    };
  }

  // ---------- Stock ----------
  async listStock(tenantId: string, facilityId?: string): Promise<Array<Record<string, unknown>>> {
    const qb = getDataSource()
      .getRepository(LotInventoryStock)
      .createQueryBuilder('s')
      .innerJoinAndSelect('s.lot', 'lot')
      .innerJoinAndSelect('lot.product', 'product')
      .where('product.tenantId = :tenantId', { tenantId });
    if (facilityId) qb.andWhere('s.facilityId = :facilityId', { facilityId });
    const rows = await qb.getMany();
    const lastSold = await this.getLastSoldByProduct(tenantId);
    return rows.map((s) => ({
      stockId: s.id,
      facilityId: s.facilityId,
      quantityOnHand: num(s.quantityOnHand),
      aisleShelfLocation: s.aisleShelfLocation,
      lotId: s.lot.id,
      batchNumber: s.lot.batchNumber,
      mrp: num(s.lot.mrp),
      saleRate: num(s.lot.product.saleRate) > 0 ? num(s.lot.product.saleRate) : num(s.lot.mrp),
      costPrice: num(s.lot.costPrice),
      expiryDate: s.lot.expiryDate,
      lotBarcode: s.lot.lotBarcode,
      productId: s.lot.product.id,
      productName: s.lot.product.name,
      sku: s.lot.product.sku,
      productKind: s.lot.product.productKind,
      category: s.lot.product.category,
      brand: s.lot.product.brand,
      unit: s.lot.product.unit,
      minStock: s.lot.product.minStock,
      maxStock: s.lot.product.maxStock,
      lastSoldAt: lastSold.get(s.lot.product.id)?.toISOString() ?? null,
    }));
  }

  async dumpStock(
    tenantId: string,
    payload: { facilityId: string; productId: string; lotId: string; quantity: number; remark?: string },
  ): Promise<StockMovement> {
    const ds = getDataSource();
    return ds.transaction(async (manager) => {
      const stock = await manager.findOne(LotInventoryStock, {
        where: { lotId: payload.lotId, facilityId: payload.facilityId },
      });
      if (!stock || num(stock.quantityOnHand) < payload.quantity) {
        throw Object.assign(new Error('Insufficient stock to dump'), { status: 400 });
      }
      stock.quantityOnHand = num(stock.quantityOnHand) - payload.quantity;
      await manager.save(stock);
      return manager.save(
        manager.create(StockMovement, {
          tenantId,
          facilityId: payload.facilityId,
          productId: payload.productId,
          lotId: payload.lotId,
          movementType: StockMovementType.DUMP,
          quantity: payload.quantity,
          remark: payload.remark ?? 'Stock dump',
          referenceId: null,
        }),
      );
    });
  }

  async correctStock(
    tenantId: string,
    payload: { facilityId: string; productId: string; lotId: string; newQuantity: number; remark?: string },
  ): Promise<StockMovement> {
    const ds = getDataSource();
    return ds.transaction(async (manager) => {
      const stock = await manager.findOne(LotInventoryStock, {
        where: { lotId: payload.lotId, facilityId: payload.facilityId },
      });
      if (!stock) throw Object.assign(new Error('Stock row not found'), { status: 404 });
      const delta = payload.newQuantity - num(stock.quantityOnHand);
      stock.quantityOnHand = payload.newQuantity;
      await manager.save(stock);
      return manager.save(
        manager.create(StockMovement, {
          tenantId,
          facilityId: payload.facilityId,
          productId: payload.productId,
          lotId: payload.lotId,
          movementType: StockMovementType.CORRECTION,
          quantity: delta,
          remark: payload.remark ?? 'Stock correction',
          referenceId: null,
        }),
      );
    });
  }

  async listTransfers(tenantId: string): Promise<StockTransfer[]> {
    return getDataSource().getRepository(StockTransfer).find({ where: { tenantId }, order: { createdAt: 'DESC' } });
  }

  async createTransfer(
    tenantId: string,
    payload: {
      fromFacilityId: string;
      toFacilityId: string;
      productId: string;
      lotId: string;
      quantity: number;
      transportDetail?: string;
      remark?: string;
    },
  ): Promise<StockTransfer> {
    const ds = getDataSource();
    return ds.transaction(async (manager) => {
      const fromStock = await manager.findOne(LotInventoryStock, {
        where: { lotId: payload.lotId, facilityId: payload.fromFacilityId },
      });
      if (!fromStock || num(fromStock.quantityOnHand) < payload.quantity) {
        throw Object.assign(new Error('Insufficient stock for transfer'), { status: 400 });
      }
      fromStock.quantityOnHand = num(fromStock.quantityOnHand) - payload.quantity;
      await manager.save(fromStock);

      let toStock = await manager.findOne(LotInventoryStock, {
        where: { lotId: payload.lotId, facilityId: payload.toFacilityId },
      });
      if (!toStock) {
        toStock = manager.create(LotInventoryStock, {
          lotId: payload.lotId,
          facilityId: payload.toFacilityId,
          quantityOnHand: 0,
          aisleShelfLocation: null,
        });
      }
      toStock.quantityOnHand = num(toStock.quantityOnHand) + payload.quantity;
      await manager.save(toStock);

      const transfer = await manager.save(
        manager.create(StockTransfer, {
          tenantId,
          fromFacilityId: payload.fromFacilityId,
          toFacilityId: payload.toFacilityId,
          productId: payload.productId,
          lotId: payload.lotId,
          quantity: payload.quantity,
          status: TransferStatus.RECEIVED,
          transportDetail: payload.transportDetail ?? null,
          remark: payload.remark ?? null,
        }),
      );

      await manager.save([
        manager.create(StockMovement, {
          tenantId,
          facilityId: payload.fromFacilityId,
          productId: payload.productId,
          lotId: payload.lotId,
          movementType: StockMovementType.TRANSFER_OUT,
          quantity: payload.quantity,
          remark: payload.remark ?? null,
          referenceId: transfer.id,
        }),
        manager.create(StockMovement, {
          tenantId,
          facilityId: payload.toFacilityId,
          productId: payload.productId,
          lotId: payload.lotId,
          movementType: StockMovementType.TRANSFER_IN,
          quantity: payload.quantity,
          remark: payload.remark ?? null,
          referenceId: transfer.id,
        }),
      ]);

      return transfer;
    });
  }

  async listPackingOrders(tenantId: string, facilityId?: string): Promise<PackingOrder[]> {
    const where: { tenantId: string; facilityId?: string } = { tenantId };
    if (facilityId) where.facilityId = facilityId;
    return getDataSource()
      .getRepository(PackingOrder)
      .find({ where, relations: ['lines'], order: { createdAt: 'DESC' }, take: 100 });
  }

  /**
   * Bulk → pack conversion at a warehouse facility.
   * Consumes bulk lots (FIFO or preferred lot), creates/increases pack lots with rolled cost,
   * and posts paired CONVERSION stock movements referenced by the packing order id.
   */
  async createPackingConversion(
    tenantId: string,
    payload: {
      facilityId: string;
      bulkProductId: string;
      bulkLotId?: string;
      outputs: Array<{
        productId: string;
        quantity: number;
        mrp?: number;
        saleRate?: number;
      }>;
      remark?: string;
      createdBy?: string;
    },
  ): Promise<PackingOrder> {
    await assertFacilityInTenant(tenantId, payload.facilityId);
    if (!payload.outputs?.length) {
      throw Object.assign(new Error('Packing requires at least one output pack line'), { status: 400 });
    }

    const ds = getDataSource();
    return ds.transaction(async (manager) => {
      const bulkProduct = await manager.findOne(Product, {
        where: { id: payload.bulkProductId, tenantId, isActive: true },
      });
      if (!bulkProduct) {
        throw Object.assign(new Error('Bulk product not found'), { status: 404 });
      }
      if (bulkProduct.productKind === ProductKind.PACK) {
        throw Object.assign(new Error('Cannot pack from a PACK product — choose BULK/STANDARD'), {
          status: 400,
        });
      }

      type PlannedOutput = {
        product: Product;
        quantity: number;
        bulkNeeded: number;
        mrp: number;
        saleRate: number;
        unitCost: number;
      };
      const planned: PlannedOutput[] = [];
      let totalBulkNeeded = 0;

      for (const line of payload.outputs) {
        const qty = num(line.quantity);
        if (!Number.isFinite(qty) || qty <= 0) {
          throw Object.assign(new Error('Output pack quantity must be > 0'), { status: 400 });
        }
        const packProduct = await manager.findOne(Product, {
          where: { id: line.productId, tenantId, isActive: true },
        });
        if (!packProduct) {
          throw Object.assign(new Error(`Pack product not found: ${line.productId}`), { status: 404 });
        }
        if (packProduct.productKind !== ProductKind.PACK) {
          throw Object.assign(
            new Error(`Product ${packProduct.sku} is not a PACK SKU — set productKind=PACK and recipe`),
            { status: 400 },
          );
        }
        if (packProduct.packInputProductId !== payload.bulkProductId) {
          throw Object.assign(
            new Error(
              `Pack ${packProduct.sku} recipe uses a different bulk product than selected`,
            ),
            { status: 400 },
          );
        }
        const perOut = num(packProduct.packInputQtyPerOutput);
        if (perOut <= 0) {
          throw Object.assign(new Error(`Pack ${packProduct.sku} has invalid packInputQtyPerOutput`), {
            status: 400,
          });
        }
        const wastage = Math.max(0, num(packProduct.packWastagePercent));
        const bulkNeeded = qty * perOut * (1 + wastage / 100);
        totalBulkNeeded += bulkNeeded;
        const mrp = line.mrp != null ? num(line.mrp) : num(packProduct.mrp);
        const saleRate =
          line.saleRate != null
            ? num(line.saleRate)
            : num(packProduct.saleRate) > 0
              ? num(packProduct.saleRate)
              : mrp;
        planned.push({
          product: packProduct,
          quantity: qty,
          bulkNeeded,
          mrp,
          saleRate,
          unitCost: 0,
        });
      }

      if (totalBulkNeeded <= 0) {
        throw Object.assign(new Error('Computed bulk consumption is zero'), { status: 400 });
      }

      // Load candidate bulk lots at facility (preferred lot first, else FIFO by createdAt).
      const stockRows = await manager
        .getRepository(LotInventoryStock)
        .createQueryBuilder('s')
        .innerJoinAndSelect('s.lot', 'lot')
        .where('s.facilityId = :facilityId', { facilityId: payload.facilityId })
        .andWhere('lot.productId = :productId', { productId: payload.bulkProductId })
        .andWhere('lot.isActive = true')
        .andWhere('s.quantityOnHand > 0')
        .orderBy('lot.createdAt', 'ASC')
        .getMany();

      if (payload.bulkLotId) {
        const preferred = stockRows.find((s) => s.lotId === payload.bulkLotId);
        if (!preferred) {
          throw Object.assign(new Error('Selected bulk lot has no stock at this facility'), {
            status: 400,
          });
        }
        const rest = stockRows.filter((s) => s.lotId !== payload.bulkLotId);
        stockRows.splice(0, stockRows.length, preferred, ...rest);
      }

      const available = stockRows.reduce((sum, s) => sum + num(s.quantityOnHand), 0);
      if (available + 1e-9 < totalBulkNeeded) {
        throw Object.assign(
          new Error(
            `Insufficient bulk stock: need ${totalBulkNeeded.toFixed(4)}, have ${available.toFixed(4)}`,
          ),
          { status: 400 },
        );
      }

      const packingOrder = await manager.save(
        manager.create(PackingOrder, {
          tenantId,
          facilityId: payload.facilityId,
          bulkProductId: payload.bulkProductId,
          status: PackingOrderStatus.COMPLETED,
          totalBulkConsumed: totalBulkNeeded,
          remark: payload.remark ?? null,
          createdBy: payload.createdBy ?? null,
        }),
      );

      // Consume bulk FIFO and accumulate weighted cost.
      let remaining = totalBulkNeeded;
      let totalBulkCost = 0;
      const inputLines: PackingOrderLine[] = [];
      const movements: StockMovement[] = [];

      for (const stock of stockRows) {
        if (remaining <= 1e-9) break;
        const onHand = num(stock.quantityOnHand);
        const take = Math.min(onHand, remaining);
        if (take <= 0) continue;
        stock.quantityOnHand = onHand - take;
        await manager.save(stock);
        const unitCost = num(stock.lot.costPrice);
        totalBulkCost += take * unitCost;
        remaining -= take;

        inputLines.push(
          manager.create(PackingOrderLine, {
            packingOrderId: packingOrder.id,
            direction: PackingLineDirection.IN,
            productId: payload.bulkProductId,
            lotId: stock.lotId,
            quantity: take,
            unitCost,
          }),
        );
        movements.push(
          manager.create(StockMovement, {
            tenantId,
            facilityId: payload.facilityId,
            productId: payload.bulkProductId,
            lotId: stock.lotId,
            movementType: StockMovementType.CONVERSION,
            quantity: -take,
            remark: payload.remark ?? `Packing ${packingOrder.id.slice(0, 8)}`,
            referenceId: packingOrder.id,
          }),
        );
      }

      if (remaining > 1e-6) {
        throw Object.assign(new Error('Failed to allocate bulk lots for packing'), { status: 500 });
      }

      const avgBulkCost = totalBulkNeeded > 0 ? totalBulkCost / totalBulkNeeded : 0;

      // Produce pack lots with cost proportional to bulk consumed by each output line.
      const outputLines: PackingOrderLine[] = [];
      for (const out of planned) {
        const lineCost = out.bulkNeeded * avgBulkCost;
        const unitCost = out.quantity > 0 ? lineCost / out.quantity : 0;
        out.unitCost = unitCost;

        let lot = await manager
          .getRepository(ProductLot)
          .createQueryBuilder('lot')
          .where('lot.productId = :productId', { productId: out.product.id })
          .andWhere('lot.isActive = true')
          .andWhere('lot.mrp = :mrp', { mrp: out.mrp })
          .andWhere('lot.costPrice = :cost', { cost: Number(unitCost.toFixed(2)) })
          .orderBy('lot.createdAt', 'DESC')
          .getOne();

        if (!lot) {
          lot = await manager.save(
            manager.create(ProductLot, {
              productId: out.product.id,
              batchNumber: `PACK-${packingOrder.id.slice(0, 8)}-${Date.now().toString(36).slice(-4)}`,
              costPrice: Number(unitCost.toFixed(2)),
              mrp: out.mrp,
              manufactureDate: new Date(),
              expiryDate: new Date(Date.now() + 365 * 24 * 3600 * 1000),
              lotBarcode: `LOT-${out.product.sku.slice(0, 24)}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              isActive: true,
            }),
          );
        }

        out.product.mrp = out.mrp;
        out.product.saleRate = out.saleRate;
        out.product.purchaseRate = Number(unitCost.toFixed(2));
        await manager.save(out.product);

        let packStock = await manager.findOne(LotInventoryStock, {
          where: { lotId: lot.id, facilityId: payload.facilityId },
        });
        if (!packStock) {
          packStock = manager.create(LotInventoryStock, {
            lotId: lot.id,
            facilityId: payload.facilityId,
            quantityOnHand: 0,
            aisleShelfLocation: null,
          });
        }
        packStock.quantityOnHand = num(packStock.quantityOnHand) + out.quantity;
        await manager.save(packStock);

        outputLines.push(
          manager.create(PackingOrderLine, {
            packingOrderId: packingOrder.id,
            direction: PackingLineDirection.OUT,
            productId: out.product.id,
            lotId: lot.id,
            quantity: out.quantity,
            unitCost: Number(unitCost.toFixed(4)),
          }),
        );
        movements.push(
          manager.create(StockMovement, {
            tenantId,
            facilityId: payload.facilityId,
            productId: out.product.id,
            lotId: lot.id,
            movementType: StockMovementType.CONVERSION,
            quantity: out.quantity,
            remark: payload.remark ?? `Packing ${packingOrder.id.slice(0, 8)}`,
            referenceId: packingOrder.id,
          }),
        );
      }

      await manager.save([...inputLines, ...outputLines]);
      await manager.save(movements);

      packingOrder.lines = [...inputLines, ...outputLines];
      return packingOrder;
    });
  }

  async listMovements(tenantId: string): Promise<StockMovement[]> {
    return getDataSource().getRepository(StockMovement).find({ where: { tenantId }, order: { createdAt: 'DESC' }, take: 200 });
  }

  // ---------- Stocktake ----------
  async startStocktake(
    tenantId: string,
    payload: { facilityId: string; startedBy: string; remark?: string },
  ): Promise<StocktakeSession> {
    const ds = getDataSource();
    return ds.transaction(async (manager) => {
      const session = await manager.save(
        manager.create(StocktakeSession, {
          tenantId,
          facilityId: payload.facilityId,
          startedBy: payload.startedBy,
          status: StocktakeStatus.IN_PROGRESS,
          remark: payload.remark ?? null,
          committedAt: null,
        }),
      );

      const stocks = await manager.find(LotInventoryStock, {
        where: { facilityId: payload.facilityId },
        relations: ['lot'],
      });

      for (const stock of stocks) {
        await manager.save(
          manager.create(StocktakeLine, {
            sessionId: session.id,
            productId: stock.lot.productId,
            lotId: stock.lotId,
            expectedQty: num(stock.quantityOnHand),
            countedQty: null,
            remark: null,
          }),
        );
      }

      return manager.findOneOrFail(StocktakeSession, {
        where: { id: session.id },
        relations: ['lines'],
      });
    });
  }

  async listStocktakes(tenantId: string, facilityId?: string): Promise<StocktakeSession[]> {
    const where: { tenantId: string; facilityId?: string } = { tenantId };
    if (facilityId) where.facilityId = facilityId;
    return getDataSource()
      .getRepository(StocktakeSession)
      .find({ where, relations: ['lines'], order: { createdAt: 'DESC' }, take: 50 });
  }

  async getStocktake(tenantId: string, sessionId: string): Promise<StocktakeSession> {
    const session = await getDataSource()
      .getRepository(StocktakeSession)
      .findOne({ where: { id: sessionId, tenantId }, relations: ['lines'] });
    if (!session) throw Object.assign(new Error('Stocktake not found'), { status: 404 });
    return session;
  }

  async updateStocktakeCount(
    tenantId: string,
    payload: { sessionId: string; lotId: string; countedQty: number; remark?: string },
  ): Promise<StocktakeSession> {
    const session = await this.getStocktake(tenantId, payload.sessionId);
    if (session.status !== StocktakeStatus.IN_PROGRESS) {
      throw Object.assign(new Error('Stocktake is not in progress'), { status: 400 });
    }
    const line = session.lines.find((l) => l.lotId === payload.lotId);
    if (!line) throw Object.assign(new Error('Stocktake line not found'), { status: 404 });
    line.countedQty = payload.countedQty;
    line.remark = payload.remark ?? line.remark;
    await getDataSource().getRepository(StocktakeLine).save(line);
    return this.getStocktake(tenantId, payload.sessionId);
  }

  async commitStocktake(tenantId: string, sessionId: string): Promise<StocktakeSession> {
    const ds = getDataSource();
    return ds.transaction(async (manager) => {
      const session = await manager.findOne(StocktakeSession, {
        where: { id: sessionId, tenantId },
        relations: ['lines'],
      });
      if (!session) throw Object.assign(new Error('Stocktake not found'), { status: 404 });
      if (session.status !== StocktakeStatus.IN_PROGRESS) {
        throw Object.assign(new Error('Stocktake is not in progress'), { status: 400 });
      }

      for (const line of session.lines) {
        if (line.countedQty == null) continue;
        const expected = num(line.expectedQty);
        const counted = num(line.countedQty);
        const variance = counted - expected;
        if (variance === 0) continue;

        const stock = await manager.findOne(LotInventoryStock, {
          where: { lotId: line.lotId, facilityId: session.facilityId },
        });
        if (!stock) continue;
        stock.quantityOnHand = counted;
        await manager.save(stock);
        await manager.save(
          manager.create(StockMovement, {
            tenantId,
            facilityId: session.facilityId,
            productId: line.productId,
            lotId: line.lotId,
            movementType: StockMovementType.AUDIT,
            quantity: Math.abs(variance),
            remark: `Stocktake ${sessionId} variance ${variance}`,
            referenceId: sessionId,
          }),
        );
      }

      session.status = StocktakeStatus.COMMITTED;
      session.committedAt = new Date();
      await manager.save(session);
      return manager.findOneOrFail(StocktakeSession, {
        where: { id: sessionId },
        relations: ['lines'],
      });
    });
  }

  async cancelStocktake(tenantId: string, sessionId: string): Promise<StocktakeSession> {
    const session = await this.getStocktake(tenantId, sessionId);
    if (session.status !== StocktakeStatus.IN_PROGRESS) {
      throw Object.assign(new Error('Only in-progress stocktakes can be cancelled'), { status: 400 });
    }
    session.status = StocktakeStatus.CANCELLED;
    return getDataSource().getRepository(StocktakeSession).save(session);
  }

  // ---------- Schemes ----------
  async listSchemes(tenantId: string): Promise<Scheme[]> {
    return getDataSource().getRepository(Scheme).find({ where: { tenantId }, order: { createdAt: 'DESC' } });
  }

  async upsertScheme(tenantId: string, payload: Partial<Scheme> & { name: string; schemeType: SchemeType }): Promise<Scheme> {
    const repo = getDataSource().getRepository(Scheme);
    let row = payload.id ? await repo.findOne({ where: { id: payload.id, tenantId } }) : null;
    if (!row) row = repo.create({ tenantId, isActive: true });
    Object.assign(row, {
      name: payload.name,
      schemeType: payload.schemeType,
      description: payload.description ?? row.description ?? null,
      buyQuantity: payload.buyQuantity ?? row.buyQuantity ?? 0,
      getQuantity: payload.getQuantity ?? row.getQuantity ?? 0,
      discountPercent: payload.discountPercent ?? row.discountPercent ?? 0,
      minBillAmount: payload.minBillAmount ?? row.minBillAmount ?? 0,
      startDate: payload.startDate ?? row.startDate ?? null,
      endDate: payload.endDate ?? row.endDate ?? null,
      isActive: payload.isActive ?? true,
    });
    return repo.save(row);
  }

  // ---------- Sales ----------
  async listSales(
    tenantId: string,
    limit = 3000,
    options?: {
      from?: string;
      to?: string;
      query?: string;
      customerId?: string;
      customerMobile?: string;
      sortBy?: string;
      sortDir?: string;
    },
  ): Promise<OrderInvoice[]> {
    const take = Math.min(Math.max(1, limit || 3000), 5000);
    const qb = getDataSource()
      .getRepository(OrderInvoice)
      .createQueryBuilder('o')
      .leftJoinAndSelect('o.items', 'items')
      .leftJoinAndSelect('items.product', 'itemProduct')
      .leftJoinAndSelect('items.lot', 'itemLot')
      .where('o.tenantId = :tenantId', { tenantId });

    if (options?.from) {
      qb.andWhere('o.createdAt >= :from', { from: new Date(options.from) });
    }
    if (options?.to) {
      qb.andWhere('o.createdAt <= :to', { to: new Date(options.to) });
    }
    const customerId = options?.customerId?.trim();
    const customerMobile = options?.customerMobile?.trim();
    if (customerId || customerMobile) {
      const parts: string[] = [];
      const params: Record<string, string> = {};
      if (customerId) {
        parts.push(`o.customerPayload->>'id' = :customerId`);
        params.customerId = customerId;
      }
      if (customerMobile) {
        parts.push(`o.customerMobile = :customerMobile`);
        params.customerMobile = customerMobile;
      }
      qb.andWhere(`(${parts.join(' OR ')})`, params);
    }
    if (options?.query?.trim()) {
      const q = `%${options.query.trim()}%`;
      qb.andWhere(
        `(o.invoiceNumber ILIKE :q OR o.customerMobile ILIKE :q OR CAST(o.customerPayload AS text) ILIKE :q)`,
        { q },
      );
    }

    const sortCol =
      options?.sortBy === 'finalPayable'
        ? 'o.finalPayable'
        : options?.sortBy === 'invoiceNumber'
          ? 'o.invoiceNumber'
          : 'o.createdAt';
    qb.orderBy(sortCol, options?.sortDir === 'asc' ? 'ASC' : 'DESC');
    qb.take(take);
    const rows = await qb.getMany();
    const ids = rows.filter((r) => r.saleType !== 'RETURN').map((r) => r.id);
    const linked = new Map<string, number>();
    if (ids.length > 0) {
      const raw = await getDataSource()
        .getRepository(OrderInvoice)
        .createQueryBuilder('o')
        .select('o.returnOfInvoiceId', 'returnOfInvoiceId')
        .addSelect('SUM(o.finalPayable)', 'total')
        .where('o.tenantId = :tenantId', { tenantId })
        .andWhere('o.returnOfInvoiceId IN (:...ids)', { ids })
        .andWhere(`o.saleType = 'RETURN'`)
        .andWhere(`o.status = 'COMPLETED'`)
        .groupBy('o.returnOfInvoiceId')
        .getRawMany<{ returnOfInvoiceId: string; total: string }>();
      for (const row of raw) {
        linked.set(String(row.returnOfInvoiceId), Number(row.total ?? 0));
      }
    }
    return rows.map((sale) => {
      this.withSaleItemNames(sale);
      if (sale.saleType === 'RETURN') {
        return Object.assign(sale, {
          linkedReturnTotal: 0,
          netPayable: num(sale.finalPayable),
        });
      }
      const linkedReturnTotal = linked.get(sale.id) ?? 0;
      return Object.assign(sale, {
        linkedReturnTotal,
        netPayable: Math.max(0, num(sale.finalPayable) - linkedReturnTotal),
      });
    });
  }

  async getSale(tenantId: string, invoiceId: string): Promise<OrderInvoice> {
    const ds = getDataSource();
    const row = await ds.getRepository(OrderInvoice).findOne({
      where: { id: invoiceId, tenantId },
      relations: ['items', 'items.product', 'items.lot'],
    });
    if (!row) {
      throw Object.assign(new Error('Sale not found'), { status: 404 });
    }
    return this.withSaleNet(ds.manager, tenantId, row);
  }

  async createSale(
    tenantId: string,
    payload: {
      facilityId: string;
      cashierId: string;
      customerMobile?: string;
      customerName?: string;
      customerId?: string;
      paymentChannel: PaymentChannel;
      originSource: OrderOriginSource;
      discountTotal?: number;
      saleType?: string;
      returnOfInvoiceId?: string;
      amountTendered?: number;
      items: Array<{
        productId: string;
        lotId: string;
        quantity: number;
        unitPrice: number;
        mrp?: number;
        discountPercent?: number;
        discountAmount?: number;
      }>;
    },
  ): Promise<OrderInvoice> {
    await assertFacilityInTenant(tenantId, payload.facilityId);

    const saleType = payload.saleType ?? 'CASH_SALE';
    const isReturn = saleType === 'RETURN';
    if (saleType === 'CREDIT_SALE' && !payload.customerId && !payload.customerMobile) {
      throw Object.assign(new Error('Credit sale requires a customer'), { status: 400 });
    }

    const ds = getDataSource();
    return ds.transaction(async (manager) => {
      const id = uuidv4();
      const invoiceNumber = this.buildDatetimeInvoiceNumber();
      let subtotal = 0;
      let taxTotal = 0;
      let lineDiscountSum = 0;
      const orderItems: OrderItem[] = [];
      const hasLineDiscounts = payload.items.some(
        (item) => (item.discountAmount ?? 0) > 0 || (item.discountPercent ?? 0) > 0,
      );

      for (const item of payload.items) {
        const stock = await manager.findOne(LotInventoryStock, {
          where: { lotId: item.lotId, facilityId: payload.facilityId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!stock) {
          throw Object.assign(new Error(`No stock row for lot ${item.lotId}`), { status: 400 });
        }
        if (isReturn) {
          stock.quantityOnHand = num(stock.quantityOnHand) + item.quantity;
        } else {
          if (num(stock.quantityOnHand) < item.quantity) {
            throw Object.assign(new Error(`Insufficient stock for lot ${item.lotId}`), { status: 400 });
          }
          stock.quantityOnHand = num(stock.quantityOnHand) - item.quantity;
        }
        await manager.save(stock);

        // Tax-off policy for this cycle: prices are final; GST breakup deferred.
        const discountPercent = item.discountPercent ?? 0;
        const discountAmount =
          item.discountAmount != null && item.discountAmount > 0
            ? round2(item.discountAmount)
            : lineDiscountAmount(item.unitPrice, item.quantity, discountPercent);
        const net = round2(item.unitPrice * item.quantity - discountAmount);
        const tax = 0;
        subtotal += net;
        taxTotal += tax;
        lineDiscountSum = round2(lineDiscountSum + discountAmount);
        const [product, lot] = await Promise.all([
          manager.findOne(Product, { where: { id: item.productId } }),
          manager.findOne(ProductLot, { where: { id: item.lotId } }),
        ]);
        orderItems.push(
          manager.create(OrderItem, {
            orderId: id,
            productId: item.productId,
            lotId: item.lotId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            calculatedTax: tax,
            netAmount: net,
            discountPercent,
            discountAmount,
            mrp: item.mrp ?? item.unitPrice,
            barcode: product?.baseBarcode ?? lot?.lotBarcode ?? null,
            batchNumber: lot?.batchNumber ?? null,
          }),
        );

        await manager.save(
          manager.create(StockMovement, {
            tenantId,
            facilityId: payload.facilityId,
            productId: item.productId,
            lotId: item.lotId,
            movementType: isReturn ? StockMovementType.RETURN : StockMovementType.SALE,
            quantity: item.quantity,
            remark: invoiceNumber,
            referenceId: id,
          }),
        );
      }

      const headerDiscount = payload.discountTotal ?? 0;
      // Legacy clients put all discount in header with undiscounted line nets.
      // New clients send per-line discounts; don't subtract the same amount twice.
      const billDiscount = hasLineDiscounts
        ? round2(Math.max(0, headerDiscount - lineDiscountSum))
        : headerDiscount;
      const discountTotal = hasLineDiscounts
        ? round2(lineDiscountSum + billDiscount)
        : headerDiscount;
      const finalPayable = Math.max(0, subtotal + taxTotal - billDiscount);
      const paymentChannel =
        saleType === 'CREDIT_SALE' ? PaymentChannel.CREDIT : payload.paymentChannel;

      if (isReturn && payload.returnOfInvoiceId) {
        await this.assertReturnQuantitiesAllowed(
          manager,
          tenantId,
          payload.returnOfInvoiceId,
          payload.items,
        );
      }

      let resolvedCustomerId: string | null = uuidOrNull(payload.customerId);
      if (!resolvedCustomerId && payload.customerMobile) {
        const byMobile = await manager.findOne(Customer, {
          where: { tenantId, mobile: payload.customerMobile.trim() },
        });
        resolvedCustomerId = byMobile?.id ?? null;
      }

      if (saleType === 'CREDIT_SALE') {
        if (!resolvedCustomerId) {
          throw Object.assign(new Error('Credit sale requires a saved customer'), { status: 400 });
        }
        const customer = await manager.findOne(Customer, {
          where: { id: resolvedCustomerId, tenantId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!customer) {
          throw Object.assign(new Error('Customer not found for credit sale'), { status: 400 });
        }
        customer.outstandingDue = num(customer.outstandingDue) + finalPayable;
        await manager.save(customer);
      } else if (isReturn && resolvedCustomerId) {
        const customer = await manager.findOne(Customer, {
          where: { id: resolvedCustomerId, tenantId },
          lock: { mode: 'pessimistic_write' },
        });
        if (customer) {
          customer.outstandingDue = Math.max(0, num(customer.outstandingDue) - finalPayable);
          await manager.save(customer);
        }
      }

      const order = manager.create(OrderInvoice, {
        id,
        tenantId,
        facilityId: payload.facilityId,
        cashierId: payload.cashierId,
        customerPayload: {
          id: resolvedCustomerId,
          name: payload.customerName ?? 'Walk-in',
          phone: payload.customerMobile ?? '',
        },
        customerMobile: payload.customerMobile ?? null,
        invoiceNumber,
        subtotal,
        taxTotal,
        discountTotal,
        taxableValue: subtotal,
        grossSale: subtotal + taxTotal,
        finalPayable,
        amountTendered: payload.amountTendered ?? 0,
        paymentChannel,
        originSource: payload.originSource,
        isSynced: true,
        status: 'COMPLETED',
        saleType,
        returnOfInvoiceId: payload.returnOfInvoiceId ?? null,
      });
      await manager.save(order);
      await manager.save(orderItems);

      if (isReturn && payload.returnOfInvoiceId) {
        await this.refreshOriginalReturnStatus(manager, tenantId, payload.returnOfInvoiceId);
      }

      const saved = await manager.findOneOrFail(OrderInvoice, {
        where: { id },
        relations: ['items', 'items.product', 'items.lot'],
      });
      // Fire-and-forget WhatsApp invoice template (idempotent outbox)
      void import('./whatsapp.service').then(({ whatsappService }) =>
        whatsappService.enqueueInvoiceNotification(tenantId, saved),
      );
      return this.withSaleNet(manager, tenantId, saved);
    });
  }

  private async getSoldQtyMap(
    manager: import('typeorm').EntityManager,
    orderId: string,
  ): Promise<Map<string, number>> {
    const items = await manager.find(OrderItem, { where: { orderId } });
    const map = new Map<string, number>();
    for (const item of items) {
      const key = `${item.productId}|${item.lotId}`;
      map.set(key, (map.get(key) ?? 0) + Number(item.quantity));
    }
    return map;
  }

  private async getReturnedQtyMap(
    manager: import('typeorm').EntityManager,
    tenantId: string,
    originalInvoiceId: string,
    excludeReturnInvoiceId?: string,
  ): Promise<Map<string, number>> {
    const qb = manager
      .getRepository(OrderInvoice)
      .createQueryBuilder('o')
      .leftJoinAndSelect('o.items', 'items')
      .where('o.tenantId = :tenantId', { tenantId })
      .andWhere('o.returnOfInvoiceId = :originalInvoiceId', { originalInvoiceId })
      .andWhere(`o.saleType = 'RETURN'`)
      .andWhere(`o.status = 'COMPLETED'`);
    if (excludeReturnInvoiceId) {
      qb.andWhere('o.id != :excludeId', { excludeId: excludeReturnInvoiceId });
    }
    const returns = await qb.getMany();
    const map = new Map<string, number>();
    for (const ret of returns) {
      for (const item of ret.items ?? []) {
        const key = `${item.productId}|${item.lotId}`;
        map.set(key, (map.get(key) ?? 0) + Number(item.quantity));
      }
    }
    return map;
  }

  private async assertReturnQuantitiesAllowed(
    manager: import('typeorm').EntityManager,
    tenantId: string,
    originalInvoiceId: string,
    items: Array<{ productId: string; lotId: string; quantity: number }>,
  ): Promise<void> {
    const original = await manager.findOne(OrderInvoice, {
      where: { id: originalInvoiceId, tenantId },
    });
    if (!original || original.saleType === 'RETURN') {
      throw Object.assign(new Error('Original bill not found for return'), { status: 400 });
    }
    const sold = await this.getSoldQtyMap(manager, originalInvoiceId);
    const returned = await this.getReturnedQtyMap(manager, tenantId, originalInvoiceId);
    const pending = new Map<string, number>();
    for (const item of items) {
      const key = `${item.productId}|${item.lotId}`;
      pending.set(key, (pending.get(key) ?? 0) + item.quantity);
    }
    for (const [key, qty] of pending) {
      const allowed = Math.max(0, (sold.get(key) ?? 0) - (returned.get(key) ?? 0));
      if (qty > allowed) {
        throw Object.assign(
          new Error(`Return qty ${qty} exceeds returnable ${allowed} on the original bill`),
          { status: 400 },
        );
      }
    }
  }

  private async refreshOriginalReturnStatus(
    manager: import('typeorm').EntityManager,
    tenantId: string,
    originalInvoiceId: string,
  ): Promise<void> {
    const original = await manager.findOne(OrderInvoice, {
      where: { id: originalInvoiceId, tenantId },
    });
    if (!original || original.saleType === 'RETURN') return;
    if (!['COMPLETED', 'RETURNED'].includes(String(original.status))) return;

    const sold = await this.getSoldQtyMap(manager, originalInvoiceId);
    const returned = await this.getReturnedQtyMap(manager, tenantId, originalInvoiceId);
    let fullyReturned = sold.size > 0;
    for (const [key, qtySold] of sold) {
      if ((returned.get(key) ?? 0) < qtySold) {
        fullyReturned = false;
        break;
      }
    }
    original.status = fullyReturned ? 'RETURNED' : 'COMPLETED';
    await manager.save(original);
  }

  /**
   * Stamp display fields onto each line from joined product/lot.
   * Historical rows often have null barcode/batch on order_items.
   */
  private withSaleItemNames(sale: OrderInvoice): void {
    for (const item of sale.items ?? []) {
      const named = item as OrderItem & {
        productName?: string;
        product?: Product | null;
        lot?: ProductLot | null;
      };
      const name = named.productName?.trim() || named.product?.name?.trim() || '';
      const barcode =
        named.barcode?.trim() ||
        named.product?.baseBarcode?.trim() ||
        named.lot?.lotBarcode?.trim() ||
        null;
      const batchNumber =
        named.batchNumber?.trim() || named.lot?.batchNumber?.trim() || null;
      Object.assign(item, { productName: name, barcode, batchNumber });
    }
  }

  private async withSaleNet(
    manager: import('typeorm').EntityManager,
    tenantId: string,
    sale: OrderInvoice,
  ): Promise<OrderInvoice & { linkedReturnTotal?: number; netPayable?: number }> {
    this.withSaleItemNames(sale);
    if (sale.saleType === 'RETURN') {
      return Object.assign(sale, {
        linkedReturnTotal: 0,
        netPayable: num(sale.finalPayable),
      });
    }
    const raw = await manager
      .getRepository(OrderInvoice)
      .createQueryBuilder('o')
      .select('COALESCE(SUM(o.finalPayable), 0)', 'total')
      .where('o.tenantId = :tenantId', { tenantId })
      .andWhere('o.returnOfInvoiceId = :id', { id: sale.id })
      .andWhere(`o.saleType = 'RETURN'`)
      .andWhere(`o.status = 'COMPLETED'`)
      .getRawOne<{ total: string }>();
    const linkedReturnTotal = Number(raw?.total ?? 0);
    return Object.assign(sale, {
      linkedReturnTotal,
      netPayable: Math.max(0, num(sale.finalPayable) - linkedReturnTotal),
    });
  }

  async amendSale(
    tenantId: string,
    invoiceId: string,
    payload: {
      facilityId: string;
      saleType?: string;
      paymentChannel: PaymentChannel;
      customerMobile?: string;
      customerName?: string;
      customerId?: string;
      discountTotal?: number;
      billDiscountPercent?: number;
      roundOff?: number;
      amountTendered?: number;
      remark?: string;
      items: Array<{
        id?: string;
        productId: string;
        lotId: string;
        quantity: number;
        unitPrice: number;
        mrp?: number;
        discountPercent?: number;
        discountAmount?: number;
        barcode?: string;
        batchNumber?: string;
      }>;
    },
  ): Promise<OrderInvoice> {
    await assertFacilityInTenant(tenantId, payload.facilityId);
    if (!payload.items?.length) {
      throw Object.assign(new Error('Edited sale must contain at least one line item'), { status: 400 });
    }

    const ds = getDataSource();
    return ds.transaction(async (manager) => {
      const order = await manager.findOne(OrderInvoice, {
        where: { id: invoiceId, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) {
        throw Object.assign(new Error('Sale not found'), { status: 404 });
      }
      if (order.status !== 'COMPLETED') {
        throw Object.assign(new Error('Only completed sales can be edited'), { status: 400 });
      }

      const oldItems = await manager.find(OrderItem, { where: { orderId: invoiceId } });
      const oldSaleType = order.saleType ?? 'CASH_SALE';

      for (const old of oldItems) {
        const stock = await manager.findOne(LotInventoryStock, {
          where: { lotId: old.lotId, facilityId: order.facilityId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!stock) continue;
        const reverse = -stockDeltaForSaleType(oldSaleType, Number(old.quantity));
        stock.quantityOnHand = Math.max(0, num(stock.quantityOnHand) + reverse);
        await manager.save(stock);
        await manager.save(
          manager.create(StockMovement, {
            tenantId,
            facilityId: order.facilityId,
            productId: old.productId,
            lotId: old.lotId,
            movementType: oldSaleType === 'RETURN' ? StockMovementType.SALE : StockMovementType.RETURN,
            quantity: Math.abs(reverse),
            remark: `Amend reverse ${invoiceId}`,
            referenceId: invoiceId,
          }),
        );
      }

      // Reverse old credit due
      const oldPayload = (order.customerPayload ?? {}) as { id?: string | null };
      let oldCustomerId = uuidOrNull(oldPayload.id);
      if (!oldCustomerId && order.customerMobile) {
        const byMobile = await manager.findOne(Customer, {
          where: { tenantId, mobile: order.customerMobile },
        });
        oldCustomerId = byMobile?.id ?? null;
      }
      if (oldSaleType === 'CREDIT_SALE' && oldCustomerId) {
        const customer = await manager.findOne(Customer, {
          where: { id: oldCustomerId, tenantId },
          lock: { mode: 'pessimistic_write' },
        });
        if (customer) {
          customer.outstandingDue = Math.max(0, num(customer.outstandingDue) - num(order.finalPayable));
          await manager.save(customer);
        }
      }

      await manager.delete(OrderItem, { orderId: invoiceId });

      const saleType = payload.saleType ?? order.saleType ?? 'CASH_SALE';
      const isReturn = saleType === 'RETURN';
      let subtotal = 0;
      const orderItems: OrderItem[] = [];

      for (const item of sanitizeLineIds(payload.items)) {
        const stock = await manager.findOne(LotInventoryStock, {
          where: { lotId: item.lotId, facilityId: payload.facilityId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!stock) {
          throw Object.assign(new Error(`No stock row for lot ${item.lotId}`), { status: 400 });
        }
        const delta = stockDeltaForSaleType(saleType, item.quantity);
        const nextQty = num(stock.quantityOnHand) + delta;
        if (nextQty < 0) {
          throw Object.assign(new Error(`Insufficient stock for lot ${item.lotId}`), { status: 400 });
        }
        stock.quantityOnHand = nextQty;
        await manager.save(stock);

        const discountAmount = item.discountAmount ?? 0;
        const net = item.unitPrice * item.quantity - discountAmount;
        subtotal += net;
        orderItems.push(
          manager.create(OrderItem, {
            id: item.id,
            orderId: invoiceId,
            productId: item.productId,
            lotId: item.lotId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            calculatedTax: 0,
            netAmount: net,
            discountPercent: item.discountPercent ?? 0,
            discountAmount,
            mrp: item.mrp ?? item.unitPrice,
            barcode: item.barcode ?? null,
            batchNumber: item.batchNumber ?? null,
          }),
        );

        await manager.save(
          manager.create(StockMovement, {
            tenantId,
            facilityId: payload.facilityId,
            productId: item.productId,
            lotId: item.lotId,
            movementType: isReturn ? StockMovementType.RETURN : StockMovementType.SALE,
            quantity: item.quantity,
            remark: `Amend apply ${invoiceId}${payload.remark ? `: ${payload.remark}` : ''}`,
            referenceId: invoiceId,
          }),
        );
      }

      const discountTotal = payload.discountTotal ?? 0;
      const roundOff = payload.roundOff ?? num(order.roundOff);
      const finalPayable = Math.max(0, subtotal - discountTotal + roundOff);
      const paymentChannel =
        saleType === 'CREDIT_SALE' ? PaymentChannel.CREDIT : payload.paymentChannel;

      let resolvedCustomerId: string | null = uuidOrNull(payload.customerId);
      if (!resolvedCustomerId && payload.customerMobile) {
        const byMobile = await manager.findOne(Customer, {
          where: { tenantId, mobile: payload.customerMobile.trim() },
        });
        resolvedCustomerId = byMobile?.id ?? null;
      }

      if (saleType === 'CREDIT_SALE') {
        if (!resolvedCustomerId) {
          throw Object.assign(new Error('Credit sale requires a saved customer'), { status: 400 });
        }
        const customer = await manager.findOne(Customer, {
          where: { id: resolvedCustomerId, tenantId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!customer) {
          throw Object.assign(new Error('Customer not found for credit sale'), { status: 400 });
        }
        customer.outstandingDue = num(customer.outstandingDue) + finalPayable;
        await manager.save(customer);
      }

      order.facilityId = payload.facilityId;
      order.saleType = saleType;
      order.paymentChannel = paymentChannel;
      order.customerMobile = payload.customerMobile ?? order.customerMobile;
      order.customerPayload = {
        id: resolvedCustomerId,
        name: payload.customerName ?? (order.customerPayload as { name?: string })?.name ?? 'Walk-in',
        phone: payload.customerMobile ?? order.customerMobile ?? '',
      } as OrderInvoice['customerPayload'];
      order.subtotal = subtotal;
      order.taxTotal = 0;
      order.discountTotal = discountTotal;
      order.billDiscountPercent = payload.billDiscountPercent ?? num(order.billDiscountPercent);
      order.roundOff = roundOff;
      order.grossSale = subtotal;
      order.finalPayable = finalPayable;
      order.amountTendered = payload.amountTendered ?? num(order.amountTendered);
      order.taxableValue = subtotal;
      order.isSynced = true;
      await manager.save(order);
      await manager.save(orderItems);

      const saved = await manager.findOneOrFail(OrderInvoice, {
        where: { id: invoiceId },
        relations: ['items', 'items.product', 'items.lot'],
      });
      this.withSaleItemNames(saved);
      return saved;
    });
  }

  // ---------- Accounts ----------
  async listAccountHeads(tenantId: string): Promise<AccountHead[]> {
    return getDataSource().getRepository(AccountHead).find({ where: { tenantId }, order: { name: 'ASC' } });
  }

  async upsertAccountHead(tenantId: string, payload: Partial<AccountHead> & { name: string; groupName: string }): Promise<AccountHead> {
    const repo = getDataSource().getRepository(AccountHead);
    let row = payload.id ? await repo.findOne({ where: { id: payload.id, tenantId } }) : null;
    if (!row) row = repo.create({ tenantId, isActive: true, openingBalance: 0, nature: 'ASSET' });
    Object.assign(row, {
      name: payload.name,
      groupName: payload.groupName,
      nature: payload.nature ?? row.nature,
      openingBalance: payload.openingBalance ?? row.openingBalance,
      isActive: payload.isActive ?? true,
    });
    return repo.save(row);
  }

  async listAccountEntries(tenantId: string, partyType?: PartyType): Promise<AccountEntry[]> {
    const where: { tenantId: string; partyType?: PartyType } = { tenantId };
    if (partyType) where.partyType = partyType;
    return getDataSource().getRepository(AccountEntry).find({ where, order: { entryDate: 'DESC', createdAt: 'DESC' } });
  }

  async createAccountEntry(
    tenantId: string,
    payload: {
      entryType: AccountEntryType;
      accountHeadId?: string;
      partyType?: PartyType;
      partyId?: string;
      partyName?: string;
      entryDate: string;
      amount: number;
      paymentMode?: string;
      narration?: string;
      referenceNo?: string;
    },
  ): Promise<AccountEntry> {
    const repo = getDataSource().getRepository(AccountEntry);
    return repo.save(
      repo.create({
        tenantId,
        entryType: payload.entryType,
        accountHeadId: payload.accountHeadId ?? null,
        partyType: payload.partyType ?? null,
        partyId: payload.partyId ?? null,
        partyName: payload.partyName ?? null,
        entryDate: payload.entryDate,
        amount: payload.amount,
        paymentMode: payload.paymentMode ?? null,
        narration: payload.narration ?? null,
        referenceNo: payload.referenceNo ?? null,
      }),
    );
  }

  // ---------- SMS / WhatsApp ----------
  async listSms(tenantId: string): Promise<SmsMessage[]> {
    return getDataSource().getRepository(SmsMessage).find({ where: { tenantId }, order: { createdAt: 'DESC' }, take: 200 });
  }

  async sendSms(tenantId: string, payload: { channel: SmsChannel; mobile: string; message: string; templateName?: string }): Promise<SmsMessage> {
    const { whatsappService } = await import('./whatsapp.service');
    return whatsappService.sendLegacySms({
      tenantId,
      channel: payload.channel,
      mobile: payload.mobile,
      message: payload.message,
      templateName: payload.templateName,
    });
  }

  // ---------- eComm (delegates to ecommerce.service — stock-safe path) ----------
  async listCoupons(tenantId: string): Promise<Coupon[]> {
    const { ecommerceService } = await import('./ecommerce.service');
    return ecommerceService.listCoupons(tenantId);
  }

  async upsertCoupon(
    tenantId: string,
    payload: Partial<Coupon> & { code: string; title: string },
  ): Promise<Coupon> {
    const { ecommerceService } = await import('./ecommerce.service');
    return ecommerceService.upsertCoupon(tenantId, payload);
  }

  async listEcommerceOrders(tenantId: string): Promise<EcommerceOrder[]> {
    const { ecommerceService } = await import('./ecommerce.service');
    return ecommerceService.listOrders(tenantId);
  }

  /**
   * @deprecated Prefer ecommerceService.placeOrder with facilityId.
   * Seed / legacy callers without facilityId fail closed (no silent oversell).
   */
  async placeEcommerceOrder(
    tenantId: string,
    payload: {
      facilityId?: string;
      customerId?: string;
      customerName: string;
      customerMobile: string;
      shippingAddress: string;
      pincode?: string;
      couponCode?: string;
      paymentChannel?: PaymentChannel;
      items: Array<{ productId: string; name?: string; quantity: number; unitPrice?: number }>;
    },
  ): Promise<EcommerceOrder> {
    const { ecommerceService } = await import('./ecommerce.service');
    if (!payload.facilityId) {
      throw Object.assign(
        new Error('facilityId is required to place an ecommerce order (stock-scoped)'),
        { status: 400 },
      );
    }
    return ecommerceService.placeOrder(tenantId, {
      facilityId: payload.facilityId,
      customerId: payload.customerId,
      customerName: payload.customerName,
      customerMobile: payload.customerMobile,
      shippingAddress: payload.shippingAddress,
      pincode: payload.pincode,
      couponCode: payload.couponCode,
      paymentChannel: payload.paymentChannel,
      items: payload.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
    });
  }

  async updateEcommerceOrderStatus(
    tenantId: string,
    id: string,
    status: EcommerceOrderStatus,
  ): Promise<EcommerceOrder> {
    const { ecommerceService } = await import('./ecommerce.service');
    return ecommerceService.updateStatus(tenantId, id, status);
  }

  // ---------- Expenses ----------
  async listExpenses(
    tenantId: string,
    from?: string,
    to?: string,
  ): Promise<Expense[]> {
    const qb = getDataSource()
      .getRepository(Expense)
      .createQueryBuilder('e')
      .where('e.tenantId = :tenantId', { tenantId })
      .orderBy('e.expenseDate', 'DESC')
      .addOrderBy('e.createdAt', 'DESC');
    if (from) qb.andWhere('e.expenseDate >= :from', { from });
    if (to) qb.andWhere('e.expenseDate <= :to', { to });
    return qb.getMany();
  }

  async createExpense(
    tenantId: string,
    payload: {
      id?: string;
      facilityId?: string;
      expenseDate: string;
      amount: number;
      purpose: string;
      category?: ExpenseCategory;
      paymentMode?: string;
      payee?: string;
      notes?: string;
      createdBy?: string;
      scheduleId?: string;
      periodKey?: string;
      isRecurringGenerated?: boolean;
    },
  ): Promise<Expense> {
    if (payload.amount <= 0) throw Object.assign(new Error('Amount must be positive'), { status: 400 });
    const repo = getDataSource().getRepository(Expense);
    if (payload.id) {
      const existing = await repo.findOne({ where: { id: payload.id, tenantId } });
      if (existing) return existing;
    }
    return repo.save(
      repo.create({
        ...(payload.id ? { id: payload.id } : {}),
        tenantId,
        facilityId: payload.facilityId ?? null,
        expenseDate: payload.expenseDate,
        amount: payload.amount,
        purpose: payload.purpose.trim(),
        category: payload.category ?? ExpenseCategory.MISC,
        paymentMode: payload.paymentMode ?? 'CASH',
        payee: payload.payee ?? null,
        notes: payload.notes ?? null,
        createdBy: payload.createdBy ?? null,
        scheduleId: payload.scheduleId ?? null,
        periodKey: payload.periodKey ?? null,
        isRecurringGenerated: payload.isRecurringGenerated ?? false,
      }),
    );
  }

  async listExpenseSchedules(tenantId: string): Promise<ExpenseSchedule[]> {
    return getDataSource()
      .getRepository(ExpenseSchedule)
      .find({ where: { tenantId }, order: { purpose: 'ASC' } });
  }

  async upsertExpenseSchedule(
    tenantId: string,
    payload: Partial<ExpenseSchedule> & {
      purpose: string;
      amount: number;
      dayOfMonth: number;
    },
  ): Promise<ExpenseSchedule> {
    if (payload.dayOfMonth < 1 || payload.dayOfMonth > 28) {
      throw Object.assign(new Error('dayOfMonth must be 1–28'), { status: 400 });
    }
    const repo = getDataSource().getRepository(ExpenseSchedule);
    let row = payload.id ? await repo.findOne({ where: { id: payload.id, tenantId } }) : null;
    if (!row) row = repo.create({ tenantId, isActive: true });
    Object.assign(row, {
      purpose: payload.purpose,
      category: payload.category ?? row.category ?? ExpenseCategory.MISC,
      amount: payload.amount,
      dayOfMonth: payload.dayOfMonth,
      paymentMode: payload.paymentMode ?? row.paymentMode ?? 'BANK',
      payee: payload.payee ?? row.payee ?? null,
      notes: payload.notes ?? row.notes ?? null,
      facilityId: payload.facilityId ?? row.facilityId ?? null,
      isActive: payload.isActive ?? true,
      startMonth: payload.startMonth ?? row.startMonth ?? null,
      endMonth: payload.endMonth ?? row.endMonth ?? null,
    });
    return repo.save(row);
  }

  async runExpenseSchedules(tenantId: string, asOf?: string): Promise<{ posted: Expense[] }> {
    const asOfDate = asOf ?? new Date().toISOString().slice(0, 10);
    const periodKey = periodKeyFromDate(asOfDate);
    const asOfDay = Number(asOfDate.slice(8, 10));
    const schedules = await this.listExpenseSchedules(tenantId);
    const existing = await getDataSource().getRepository(Expense).find({
      where: { tenantId, periodKey, isRecurringGenerated: true },
    });
    const posted: Expense[] = [];
    for (const schedule of schedules) {
      const already = existing.filter((e) => e.scheduleId === schedule.id).map((e) => e.periodKey!);
      if (
        !shouldPostSchedule({
          dayOfMonth: schedule.dayOfMonth,
          asOfDay,
          periodKey,
          alreadyPostedPeriodKeys: already,
          isActive: schedule.isActive,
          startMonth: schedule.startMonth,
          endMonth: schedule.endMonth,
        })
      ) {
        continue;
      }
      try {
        const expense = await this.createExpense(tenantId, {
          facilityId: schedule.facilityId ?? undefined,
          expenseDate: asOfDate,
          amount: num(schedule.amount),
          purpose: `${schedule.purpose} (${periodKey})`,
          category: schedule.category,
          paymentMode: schedule.paymentMode ?? 'BANK',
          payee: schedule.payee ?? undefined,
          notes: schedule.notes ?? undefined,
          scheduleId: schedule.id,
          periodKey,
          isRecurringGenerated: true,
          createdBy: 'schedule-runner',
        });
        posted.push(expense);
      } catch {
        // Unique violation = already posted — skip
      }
    }
    return { posted };
  }

  async getProfitLoss(
    tenantId: string,
    from: string,
    to: string,
  ): Promise<Record<string, unknown>> {
    const sales = await this.listSales(tenantId);
    const purchases = await this.listPurchases(tenantId);
    const expenses = await this.listExpenses(tenantId, from, to);

    const inRange = sales
      // Fully returned sales are marked RETURNED; keep them, their return invoices are subtracted below.
      .filter((s) => s.status === 'COMPLETED' || (s.status === 'RETURNED' && s.saleType !== 'RETURN'))
      .filter((s) => {
        // createdAt is a Date: String(date) gives "Sat Dec 12 …", never a YYYY-MM-DD string.
        const created = s.createdAt instanceof Date ? s.createdAt : new Date(s.createdAt);
        const d = created.toISOString().slice(0, 10);
        return d >= from && d <= to;
      });
    const netSales = inRange.reduce((sum, s) => {
      const amt = num(s.finalPayable);
      return sum + (s.saleType === 'RETURN' ? -amt : amt);
    }, 0);
    // Cost of the goods actually sold: each line's quantity x its batch's purchase cost; returns give it back.
    const costOfGoodsSold = inRange.reduce((sum, s) => {
      const sign = s.saleType === 'RETURN' ? -1 : 1;
      const lines = (s.items ?? []).reduce(
        (acc, item) => acc + num(item.quantity) * num(item.lot?.costPrice),
        0,
      );
      return sum + sign * lines;
    }, 0);

    // Goods sent back to suppliers (RETURNED) reduce what was spent on purchases.
    const purchaseSpend = purchases
      .filter((p) => p.status === PurchaseStatus.COMPLETED || p.status === PurchaseStatus.RETURNED)
      .filter((p) => p.invoiceDate >= from && p.invoiceDate <= to)
      .reduce(
        (sum, p) => sum + (p.status === PurchaseStatus.RETURNED ? -num(p.grandTotal) : num(p.grandTotal)),
        0,
      );

    const expenseTotal = expenses.reduce((sum, e) => sum + num(e.amount), 0);
    const pnl = computeProfitLoss({
      netSales,
      purchaseSpend,
      expenses: expenseTotal,
      costOfGoodsSold,
    });

    const byCategory: Record<string, number> = {};
    for (const e of expenses) {
      byCategory[e.category] = (byCategory[e.category] ?? 0) + num(e.amount);
    }

    return {
      from,
      to,
      ...pnl,
      expenseByCategory: byCategory,
    };
  }

  // ---------- Reports ----------
  async getReports(tenantId: string): Promise<Record<string, unknown>> {
    const monthStart = new Date().toISOString().slice(0, 8) + '01';
    const today = new Date().toISOString().slice(0, 10);
    const [sales, purchases, customers, suppliers, stock, schemes, ecommerce, expenses, pnl] =
      await Promise.all([
        this.listSales(tenantId),
        this.listPurchases(tenantId),
        this.listCustomers(tenantId),
        this.listSuppliers(tenantId),
        this.listStock(tenantId),
        this.listSchemes(tenantId),
        this.listEcommerceOrders(tenantId),
        this.listExpenses(tenantId, monthStart, today),
        this.getProfitLoss(tenantId, monthStart, today),
      ]);

    const saleTotal = sales
      .filter((s) => s.status === 'COMPLETED' || (s.status === 'RETURNED' && s.saleType !== 'RETURN'))
      .reduce((s, x) => s + (x.saleType === 'RETURN' ? -num(x.finalPayable) : num(x.finalPayable)), 0);
    const purchaseTotal = purchases
      .filter((p) => p.status === PurchaseStatus.COMPLETED || p.status === PurchaseStatus.RETURNED)
      .reduce(
        (s, x) => s + (x.status === PurchaseStatus.RETURNED ? -num(x.grandTotal) : num(x.grandTotal)),
        0,
      );
    const expenseTotal = expenses.reduce((s, e) => s + num(e.amount), 0);
    const customerDue = customers.reduce((s, c) => s + num(c.outstandingDue), 0);
    const supplierDue = suppliers.reduce((s, c) => s + num(c.outstandingDue), 0);
    const stockValue = stock.reduce((s, r) => s + num(r.quantityOnHand) * num(r.costPrice), 0);

    const taxByRate: Record<string, number> = {};
    for (const sale of sales) {
      const key = 'GST';
      taxByRate[key] = (taxByRate[key] ?? 0) + num(sale.taxTotal);
    }

    return {
      summary: {
        saleTotal,
        purchaseTotal,
        expenseTotal,
        customerDue,
        supplierDue,
        stockValue,
        profitEstimate: computeProfitLoss({
          netSales: saleTotal,
          purchaseSpend: purchaseTotal,
          expenses: expenseTotal,
        }).result,
        activeSchemes: schemes.filter((s) => s.isActive).length,
        ecommerceOrders: ecommerce.length,
      },
      profitLoss: pnl,
      gstr1: {
        totalInvoices: sales.length,
        taxableValue: sales.reduce((s, x) => s + num(x.taxableValue || x.subtotal), 0),
        taxTotal: sales.reduce((s, x) => s + num(x.taxTotal), 0),
      },
      gstr2: {
        totalPurchases: purchases.length,
        taxableValue: purchases.reduce((s, x) => s + num(x.subtotal), 0),
        taxTotal: purchases.reduce((s, x) => s + num(x.taxTotal), 0),
      },
      customerDueList: customers.filter((c) => num(c.outstandingDue) > 0),
      supplierDueList: suppliers.filter((c) => num(c.outstandingDue) > 0),
      lowStock: stock.filter((r) => num(r.minStock) > 0 && num(r.quantityOnHand) <= num(r.minStock)),
      taxByRate,
    };
  }

  /** INV-YYYYMMDD-HHmmss-SSS — datetime-unique invoice number */
  private buildDatetimeInvoiceNumber(): string {
    const now = new Date();
    const pad = (value: number, size: number): string => String(value).padStart(size, '0');
    return (
      `INV-${now.getFullYear()}${pad(now.getMonth() + 1, 2)}${pad(now.getDate(), 2)}` +
      `-${pad(now.getHours(), 2)}${pad(now.getMinutes(), 2)}${pad(now.getSeconds(), 2)}` +
      `-${pad(now.getMilliseconds(), 3)}`
    );
  }

  private async getLastSoldByProduct(tenantId: string): Promise<Map<string, Date>> {
    const lastSoldRows = await getDataSource()
      .getRepository(OrderItem)
      .createQueryBuilder('oi')
      .innerJoin('oi.order', 'ord')
      .innerJoin('oi.product', 'p')
      .where('p.tenantId = :tenantId', { tenantId })
      .andWhere('ord.status = :status', { status: 'COMPLETED' })
      .select('oi.productId', 'productId')
      .addSelect('MAX(ord.createdAt)', 'lastSoldAt')
      .groupBy('oi.productId')
      .getRawMany();
    const lastSold = new Map<string, Date>();
    for (const row of lastSoldRows) {
      lastSold.set(String(row.productId), new Date(row.lastSoldAt));
    }
    return lastSold;
  }

  /** Distinct aisle/shelf labels per product (joined with ·). */
  private async getAisleLocationsByProduct(tenantId: string): Promise<Map<string, string>> {
    const rows = await getDataSource()
      .getRepository(LotInventoryStock)
      .createQueryBuilder('s')
      .innerJoin('s.lot', 'lot')
      .innerJoin('lot.product', 'product')
      .where('product.tenantId = :tenantId', { tenantId })
      .andWhere('s.aisleShelfLocation IS NOT NULL')
      .andWhere(`TRIM(s.aisleShelfLocation) <> ''`)
      .select('lot.productId', 'productId')
      .addSelect('s.aisleShelfLocation', 'aisleShelfLocation')
      .getRawMany();
    const byProduct = new Map<string, Set<string>>();
    for (const row of rows) {
      const productId = String(row.productId);
      const loc = String(row.aisleShelfLocation ?? '').trim();
      if (!loc) continue;
      const set = byProduct.get(productId) ?? new Set<string>();
      set.add(loc);
      byProduct.set(productId, set);
    }
    const out = new Map<string, string>();
    for (const [productId, set] of byProduct) {
      out.set(productId, [...set].sort().join(' · '));
    }
    return out;
  }
}

export const erpService = new ErpService();
