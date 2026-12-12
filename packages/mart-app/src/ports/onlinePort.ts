import { isSessionExpiredError, toMartApiError } from '../apiErrors';
import { matchesCustomerSearch, rankCustomerMatch } from '../customerSearch';
import type { DataPort } from '../DataPort';
import { matchesItemSearch } from '../itemSearch';
import { enrichSalesWithNet } from '../salesNet';
import {
  STOCK_CACHE_ALL_KEY,
  StockCatalogCache,
  aggregateProductsForBilling,
  filterStockRows,
} from '../stockCatalogCache';
import { createStockCatalogIdbPersist } from '../stockCatalogIdb';
import {
  EMPTY_PENDING,
  type MartPurchase,
  type MartReturnableLineHit,
  type MartSaleLine,
  type MartSaleRow,
  type MartStockRow,
  type MartStocktakeSession,
  type SyncStatusSnapshot,
} from '../types';

export interface OnlinePortOptions {
  apiBaseUrl: string;
  tenantId: string;
  getToken: () => string;
  facilityId?: string;
  session?: { displayName: string; facilityName: string; role?: string } | null;
  /** Fired once when the API reports an expired / missing auth session (401). */
  onUnauthorized?: () => void;
}

async function api<T>(
  opts: OnlinePortOptions,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const tenantId = opts.tenantId;
  const joiner = path.includes('?') ? '&' : '?';
  const url = `${opts.apiBaseUrl}${path}${joiner}tenantId=${tenantId}`;
  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Tenant-Id': tenantId,
      Authorization: `Bearer ${opts.getToken()}`,
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    const err = toMartApiError(
      (await response.text()) || `Request failed (${response.status})`,
      response.status,
    );
    if (isSessionExpiredError(err, response.status)) {
      opts.onUnauthorized?.();
    }
    throw err;
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function mapPurchaseRow(
  r: Record<string, unknown>,
  fallback: {
    facilityId?: string;
    supplierId?: string;
    invoiceDate?: string;
    paidAmount?: number;
  } = {},
): MartPurchase {
  const itemsRaw = Array.isArray(r.items) ? (r.items as Array<Record<string, unknown>>) : undefined;
  const created = r.createdAt ? Date.parse(String(r.createdAt)) : NaN;
  const updated = r.updatedAt ? Date.parse(String(r.updatedAt)) : NaN;
  return {
    id: String(r.id),
    facilityId: String(r.facilityId ?? fallback.facilityId ?? ''),
    supplierId: String(r.supplierId ?? fallback.supplierId ?? ''),
    invoiceNumber: (r.invoiceNumber as string | null) ?? null,
    invoiceDate: String(r.invoiceDate ?? fallback.invoiceDate ?? ''),
    grandTotal: Number(r.grandTotal ?? 0),
    paidAmount: Number(r.paidAmount ?? fallback.paidAmount ?? 0),
    dueAmount: Number(r.dueAmount ?? 0),
    paymentStatus: String(r.paymentStatus ?? ''),
    status: String(r.status ?? 'COMPLETED'),
    remark: (r.remark as string | null) ?? null,
    paymentMode: (r.paymentMode as string | null) ?? null,
    createdAt: r.createdAt ? String(r.createdAt) : undefined,
    updatedAt: r.updatedAt ? String(r.updatedAt) : undefined,
    isEdited: Number.isFinite(created) && Number.isFinite(updated) && updated - created > 2000,
    isSynced: 1,
    items: itemsRaw?.map((i) => ({
      id: String(i.id),
      productId: String(i.productId),
      productName: String(i.productName ?? ''),
      barcode: (i.barcode as string | null) ?? undefined,
      quantity: Number(i.quantity ?? 0),
      purchaseRate: Number(i.purchaseRate ?? 0),
      mrp: Number(i.mrp ?? 0),
      saleRate: Number(i.saleRate ?? 0),
      gstPercent: Number(i.gstPercent ?? 0),
    })),
  };
}

function mapSaleRow(r: Record<string, unknown>) {
  const payload = (r.customerPayload ?? {}) as Record<string, unknown>;
  const itemsRaw = Array.isArray(r.items) ? (r.items as Array<Record<string, unknown>>) : [];
  const finalPayable = Number(r.finalPayable ?? 0);
  const linkedReturnTotal =
    r.linkedReturnTotal != null ? Number(r.linkedReturnTotal) : undefined;
  const netPayable =
    r.netPayable != null
      ? Number(r.netPayable)
      : linkedReturnTotal != null
        ? Math.max(0, finalPayable - linkedReturnTotal)
        : undefined;
  return {
    id: String(r.id),
    invoiceNumber: r.invoiceNumber != null ? String(r.invoiceNumber) : undefined,
    finalPayable,
    paymentChannel: String(r.paymentChannel ?? ''),
    createdAt: String(r.createdAt ?? ''),
    isSynced: 1,
    customerName: payload.name ? String(payload.name) : undefined,
    customerMobile: r.customerMobile != null ? String(r.customerMobile) : payload.phone ? String(payload.phone) : undefined,
    customerId: payload.id ? String(payload.id) : undefined,
    saleType: r.saleType != null ? String(r.saleType) : undefined,
    status: r.status != null ? String(r.status) : undefined,
    subtotal: r.subtotal != null ? Number(r.subtotal) : undefined,
    taxTotal: r.taxTotal != null ? Number(r.taxTotal) : undefined,
    discountTotal: r.discountTotal != null ? Number(r.discountTotal) : undefined,
    billDiscountPercent: r.billDiscountPercent != null ? Number(r.billDiscountPercent) : undefined,
    roundOff: r.roundOff != null ? Number(r.roundOff) : undefined,
    amountTendered: r.amountTendered != null ? Number(r.amountTendered) : undefined,
    changeDue: r.changeDue != null ? Number(r.changeDue) : undefined,
    cashierName: r.cashierName != null ? String(r.cashierName) : undefined,
    returnOfInvoiceId: r.returnOfInvoiceId != null ? String(r.returnOfInvoiceId) : null,
    linkedReturnTotal,
    netPayable,
    items: itemsRaw.map((item) => {
      const product = (item.product ?? {}) as Record<string, unknown>;
      const lot = (item.lot ?? {}) as Record<string, unknown>;
      const barcode =
        item.barcode != null && String(item.barcode).trim()
          ? String(item.barcode)
          : product.baseBarcode != null && String(product.baseBarcode).trim()
            ? String(product.baseBarcode)
            : lot.lotBarcode != null && String(lot.lotBarcode).trim()
              ? String(lot.lotBarcode)
              : undefined;
      const batchNumber =
        item.batchNumber != null && String(item.batchNumber).trim()
          ? String(item.batchNumber)
          : lot.batchNumber != null && String(lot.batchNumber).trim()
            ? String(lot.batchNumber)
            : undefined;
      return {
        lineId: String(item.id ?? item.lineId ?? ''),
        productId: String(item.productId ?? ''),
        lotId: String(item.lotId ?? ''),
        productName: String(item.productName ?? product.name ?? ''),
        batchNumber,
        quantity: Number(item.quantity ?? 0),
        unitPrice: Number(item.unitPrice ?? 0),
        mrp: item.mrp != null ? Number(item.mrp) : undefined,
        discountPercent: item.discountPercent != null ? Number(item.discountPercent) : undefined,
        discountAmount: item.discountAmount != null ? Number(item.discountAmount) : undefined,
        netAmount: Number(item.netAmount ?? 0),
        barcode,
      };
    }),
  };
}

/** Fill missing line names/barcodes from catalog when the sales API omits them. */
async function enrichSaleLinesFromCatalog(
  sale: MartSaleRow,
  loadCatalog: () => Promise<{
    products: Array<{ id: string; name: string; baseBarcode: string }>;
    stock: MartStockRow[];
  }>,
): Promise<MartSaleRow> {
  const items = sale.items ?? [];
  const needsEnrichment = items.some(
    (item) => !item.productName?.trim() || (!item.barcode?.trim() && !item.batchNumber?.trim()),
  );
  if (!needsEnrichment || items.length === 0) return sale;

  const { products, stock } = await loadCatalog();
  const productById = new Map(products.map((p) => [p.id, p]));
  const stockByLot = new Map(stock.map((s) => [s.lotId, s]));
  const stockByProduct = new Map(stock.map((s) => [s.productId, s]));

  const enrichedItems: MartSaleLine[] = items.map((item) => {
    const product = productById.get(item.productId);
    const lot = stockByLot.get(item.lotId) ?? stockByProduct.get(item.productId);
    return {
      ...item,
      productName: item.productName?.trim() || product?.name || lot?.productName || '',
      barcode: item.barcode?.trim() || product?.baseBarcode || lot?.lotBarcode || undefined,
      batchNumber: item.batchNumber?.trim() || lot?.batchNumber || undefined,
    };
  });

  return { ...sale, items: enrichedItems };
}

function mapStockRows(rows: Array<Record<string, unknown>>): MartStockRow[] {
  return rows.map((r) => ({
    lotId: String(r.lotId),
    productId: String(r.productId),
    productName: String(r.productName),
    sku: String(r.sku ?? ''),
    batchNumber: String(r.batchNumber ?? ''),
    mrp: Number(r.mrp ?? 0),
    saleRate: Number(r.saleRate ?? r.mrp ?? 0),
    costPrice: Number(r.costPrice ?? 0),
    quantityOnHand: Number(r.quantityOnHand ?? 0),
    lotBarcode: String(r.lotBarcode ?? ''),
    facilityId: String(r.facilityId),
    expiryDate: String(r.expiryDate ?? ''),
    aisleShelfLocation: (r.aisleShelfLocation as string | null) ?? null,
    productKind: (r.productKind as 'STANDARD' | 'BULK' | 'PACK' | undefined) ?? undefined,
    unit: (r.unit as string | null) ?? null,
    lastSoldAt: r.lastSoldAt ? String(r.lastSoldAt) : null,
  }));
}

export function createOnlinePort(opts: OnlinePortOptions): DataPort {
  const facilityId = opts.facilityId ?? '00000000-0000-0000-0000-000000000002';
  const stockCache = new StockCatalogCache(
    undefined,
    createStockCatalogIdbPersist(opts.tenantId),
  );

  const fetchStockRaw = async (atFacilityId?: string): Promise<MartStockRow[]> => {
    const path =
      atFacilityId != null
        ? `/api/v1/stock?facilityId=${encodeURIComponent(atFacilityId)}`
        : '/api/v1/stock';
    return mapStockRows(await api<Array<Record<string, unknown>>>(opts, path));
  };

  const getCachedStock = async (
    key: string,
    fetcher: () => Promise<MartStockRow[]>,
    query?: string,
    forceRefresh?: boolean,
  ): Promise<MartStockRow[]> => {
    const rows = await stockCache.getOrFetch(key, fetcher, { force: forceRefresh === true });
    return filterStockRows(rows, query);
  };

  const invalidateStockCatalog = (): void => {
    stockCache.invalidate();
  };

  const prefetchStockCatalog = async (options?: { force?: boolean }): Promise<void> => {
    await stockCache.getOrFetch(facilityId, () => fetchStockRaw(facilityId), {
      force: options?.force === true,
    });
  };

  return {
    mode: 'online',

    invalidateStockCatalog,
    prefetchStockCatalog,

    async getSessionInfo() {
      const base = opts.session ?? { displayName: 'Admin', facilityName: 'Central', role: 'MART_ADMIN' };
      return { ...base, tenantId: opts.tenantId };
    },

    async listOperators() {
      const rows = await api<Array<Record<string, unknown>>>(opts, '/api/v1/catalog/operators');
      return rows.map((r) => ({
        id: String(r.id),
        fullName: String(r.fullName ?? ''),
        role: String(r.role ?? ''),
        username: (r.username as string | null | undefined) ?? null,
        email: r.email != null ? String(r.email) : undefined,
        isActive: r.isActive !== false,
      }));
    },

    async getSyncStatus(): Promise<SyncStatusSnapshot> {
      try {
        const response = await fetch(`${opts.apiBaseUrl}/api/v1/health`, {
          method: 'GET',
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) {
          throw new Error(`Health check failed (${response.status})`);
        }
        const now = new Date().toISOString();
        return {
          online: true,
          timestamp: now,
          lastApiContactAt: now,
          lastSyncAt: now,
          pending: EMPTY_PENDING,
          lastSynced: EMPTY_PENDING,
          errors: [],
        };
      } catch (err) {
        const detail = err instanceof Error ? err.message : 'API unreachable';
        return {
          online: false,
          timestamp: new Date().toISOString(),
          lastApiContactAt: null,
          lastSyncAt: null,
          pending: EMPTY_PENDING,
          lastSynced: EMPTY_PENDING,
          errors: [detail.includes('Health') || detail.includes('fetch') ? detail : 'API unreachable'],
        };
      }
    },

    async getDashboard() {
      return api(opts, '/api/v1/dashboard');
    },

    async getExpiry() {
      return api(opts, `/api/v1/analytics/expiry/${opts.tenantId}`);
    },

    async listCustomers(query?: string) {
      const rows = await api<Array<Record<string, unknown>>>(opts, '/api/v1/parties/customers');
      const mapped = rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        mobile: String(r.mobile),
        email: (r.email as string | null) ?? null,
        address: (r.address as string | null) ?? null,
        city: (r.city as string | null) ?? null,
        state: (r.state as string | null) ?? null,
        pincode: (r.pincode as string | null) ?? null,
        previousDue: Number(r.outstandingDue ?? 0),
        membershipCard: (r.membershipCard as string | null) ?? null,
        loyaltyPoints: 0,
        whatsappOptIn: Boolean(r.whatsappOptIn),
        isSynced: 1,
      }));
      const q = query?.trim();
      if (!q) return mapped;
      return mapped
        .filter((r) => matchesCustomerSearch(q, { name: r.name, mobile: r.mobile }))
        .sort(
          (a, b) =>
            rankCustomerMatch(q, { name: a.name, mobile: a.mobile }) -
              rankCustomerMatch(q, { name: b.name, mobile: b.mobile }) ||
            a.name.localeCompare(b.name),
        );
    },

    async saveCustomer(input) {
      const row = await api<Record<string, unknown>>(opts, '/api/v1/parties/customers', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return {
        id: String(row.id),
        name: String(row.name),
        mobile: String(row.mobile),
        email: (row.email as string | null) ?? null,
        address: (row.address as string | null) ?? null,
        city: (row.city as string | null) ?? null,
        state: (row.state as string | null) ?? null,
        pincode: (row.pincode as string | null) ?? null,
        previousDue: Number(row.outstandingDue ?? 0),
        membershipCard: (row.membershipCard as string | null) ?? null,
        loyaltyPoints: 0,
        whatsappOptIn: Boolean(row.whatsappOptIn),
        isSynced: 1,
      };
    },

    async listSuppliers() {
      const rows = await api<Array<Record<string, unknown>>>(opts, '/api/v1/parties/suppliers');
      return rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        mobile: (r.mobile as string | null) ?? null,
        email: (r.email as string | null) ?? null,
        gstin: (r.gstin as string | null) ?? null,
        outstandingDue: Number(r.outstandingDue ?? 0),
      }));
    },

    async saveSupplier(input) {
      const row = await api<Record<string, unknown>>(opts, '/api/v1/parties/suppliers', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return {
        id: String(row.id),
        name: String(row.name),
        mobile: (row.mobile as string | null) ?? null,
        email: (row.email as string | null) ?? null,
        gstin: (row.gstin as string | null) ?? null,
        outstandingDue: Number(row.outstandingDue ?? 0),
      };
    },

    async paySupplier(input) {
      const row = await api<{ supplier: { outstandingDue: number } }>(
        opts,
        `/api/v1/parties/suppliers/${input.supplierId}/payments`,
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      );
      return { outstandingDue: Number(row.supplier?.outstandingDue ?? 0) };
    },

    async getSupplierLedger(supplierId) {
      return api(opts, `/api/v1/parties/suppliers/${supplierId}/ledger`);
    },

    async listExpenses(from, to) {
      const q = [
        from ? `from=${encodeURIComponent(from)}` : '',
        to ? `to=${encodeURIComponent(to)}` : '',
      ]
        .filter(Boolean)
        .join('&');
      const rows = await api<Array<Record<string, unknown>>>(
        opts,
        `/api/v1/expenses${q ? `?${q}` : ''}`,
      );
      return rows.map((r) => ({
        id: String(r.id),
        expenseDate: String(r.expenseDate),
        amount: Number(r.amount),
        purpose: String(r.purpose),
        category: String(r.category ?? 'MISC'),
        paymentMode: (r.paymentMode as string | null) ?? null,
        payee: (r.payee as string | null) ?? null,
        notes: (r.notes as string | null) ?? null,
        isRecurringGenerated: Boolean(r.isRecurringGenerated),
      }));
    },

    async createExpense(input) {
      const row = await api<Record<string, unknown>>(opts, '/api/v1/expenses', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return {
        id: String(row.id),
        expenseDate: String(row.expenseDate ?? input.expenseDate),
        amount: Number(row.amount ?? input.amount),
        purpose: String(row.purpose ?? input.purpose),
        category: String(row.category ?? input.category ?? 'MISC'),
        paymentMode: (row.paymentMode as string | null) ?? null,
        payee: (row.payee as string | null) ?? null,
        notes: (row.notes as string | null) ?? null,
      };
    },

    async listExpenseSchedules() {
      const rows = await api<Array<Record<string, unknown>>>(opts, '/api/v1/expenses/schedules');
      return rows.map((r) => ({
        id: String(r.id),
        purpose: String(r.purpose),
        category: String(r.category ?? 'MISC'),
        amount: Number(r.amount),
        dayOfMonth: Number(r.dayOfMonth),
        paymentMode: (r.paymentMode as string | null) ?? null,
        payee: (r.payee as string | null) ?? null,
        notes: (r.notes as string | null) ?? null,
        isActive: Boolean(r.isActive),
      }));
    },

    async upsertExpenseSchedule(input) {
      const row = await api<Record<string, unknown>>(opts, '/api/v1/expenses/schedules', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return {
        id: String(row.id),
        purpose: String(row.purpose ?? input.purpose),
        category: String(row.category ?? input.category ?? 'MISC'),
        amount: Number(row.amount ?? input.amount),
        dayOfMonth: Number(row.dayOfMonth ?? input.dayOfMonth),
        paymentMode: (row.paymentMode as string | null) ?? null,
        payee: (row.payee as string | null) ?? null,
        notes: (row.notes as string | null) ?? null,
        isActive: Boolean(row.isActive ?? true),
      };
    },

    async runExpenseSchedules(asOf) {
      const q = asOf ? `?asOf=${encodeURIComponent(asOf)}` : '';
      const row = await api<{ posted: Array<Record<string, unknown>> }>(
        opts,
        `/api/v1/expenses/run-schedules${q}`,
        {
          method: 'POST',
          body: '{}',
        },
      );
      return {
        posted: (row.posted ?? []).map((e) => ({
          id: String(e.id),
          expenseDate: String(e.expenseDate ?? ''),
          amount: Number(e.amount ?? 0),
          purpose: String(e.purpose ?? ''),
          category: String(e.category ?? 'MISC'),
          paymentMode: (e.paymentMode as string | null) ?? null,
          payee: (e.payee as string | null) ?? null,
          notes: (e.notes as string | null) ?? null,
          isRecurringGenerated: Boolean(e.isRecurringGenerated),
        })),
      };
    },

    async getProfitLoss(from, to) {
      return api(
        opts,
        `/api/v1/expenses/profit-loss?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      );
    },

    async listProducts(query?: string) {
      const rows = await api<Array<Record<string, unknown>>>(opts, '/api/v1/catalog/products');
      const filtered = query
        ? rows.filter((r) =>
            String(r.name ?? '')
              .toLowerCase()
              .includes(query.toLowerCase()) ||
            String(r.sku ?? '')
              .toLowerCase()
              .includes(query.toLowerCase()),
          )
        : rows;
      return filtered.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        sku: String(r.sku),
        baseBarcode: String(r.baseBarcode),
        brand: (r.brand as string | null) ?? null,
        category: (r.category as string | null) ?? null,
        subCategory: (r.subCategory as string | null) ?? null,
        size: (r.size as string | null) ?? null,
        unit: (r.unit as string | null) ?? null,
        hsnCode: (r.hsnCode as string | null) ?? null,
        gstPercent: Number(r.gstPercent ?? 0),
        mrp: Number(r.mrp ?? 0),
        saleRate: Number(r.saleRate ?? 0),
        purchaseRate: Number(r.purchaseRate ?? 0),
        productKind: (r.productKind as 'STANDARD' | 'BULK' | 'PACK' | undefined) ?? 'STANDARD',
        packInputProductId: (r.packInputProductId as string | null) ?? null,
        packInputQtyPerOutput:
          r.packInputQtyPerOutput != null ? Number(r.packInputQtyPerOutput) : null,
        packWastagePercent: Number(r.packWastagePercent ?? 0),
        aisleShelfLocation: (r.aisleShelfLocation as string | null) ?? null,
        lastSoldAt: r.lastSoldAt ? String(r.lastSoldAt) : null,
      }));
    },

    async saveProduct(input) {
      const row = await api<Record<string, unknown>>(opts, '/api/v1/catalog/products', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      invalidateStockCatalog();
      return {
        id: String(row.id),
        name: String(row.name),
        sku: String(row.sku),
        baseBarcode: String(row.baseBarcode),
        brand: (row.brand as string | null) ?? null,
        category: (row.category as string | null) ?? null,
        unit: (row.unit as string | null) ?? null,
        hsnCode: (row.hsnCode as string | null) ?? null,
        mrp: Number(row.mrp ?? 0),
        saleRate: Number(row.saleRate ?? 0),
        purchaseRate: Number(row.purchaseRate ?? 0),
        productKind: (row.productKind as 'STANDARD' | 'BULK' | 'PACK' | undefined) ?? 'STANDARD',
        packInputProductId: (row.packInputProductId as string | null) ?? null,
        packInputQtyPerOutput:
          row.packInputQtyPerOutput != null ? Number(row.packInputQtyPerOutput) : null,
        packWastagePercent: Number(row.packWastagePercent ?? 0),
      };
    },

    async listFacilities() {
      const rows = await api<Array<Record<string, unknown>>>(opts, '/api/v1/catalog/facilities');
      return rows.map((r) => ({
        id: String(r.id),
        name: String(r.name ?? ''),
        type: String(r.type ?? ''),
      }));
    },

    async listDeadStock(idleDays = 90) {
      const qs = new URLSearchParams();
      qs.set('idleDays', String(idleDays));
      if (facilityId) qs.set('facilityId', facilityId);
      const data = await api<Record<string, unknown>>(
        opts,
        `/api/v1/catalog/dead-stock?${qs.toString()}`,
      );
      const mapRow = (r: Record<string, unknown>) => ({
        productId: String(r.productId),
        productName: String(r.productName ?? ''),
        sku: String(r.sku ?? ''),
        baseBarcode: String(r.baseBarcode ?? ''),
        brand: (r.brand as string | null) ?? null,
        category: (r.category as string | null) ?? null,
        quantityOnHand: Number(r.quantityOnHand ?? 0),
        lastSoldAt: (r.lastSoldAt as string | null) ?? null,
        idleDays: Number(r.idleDays ?? 0),
        discardedAt: (r.discardedAt as string | null) ?? null,
        discardReason: (r.discardReason as string | null) ?? null,
        label: String(r.label ?? 'ACTIVE') as
          | 'DISCARD_CANDIDATE'
          | 'DEAD_WITH_STOCK'
          | 'DISCARDED'
          | 'ACTIVE',
      });
      const summary = (data.summary as Record<string, number> | undefined) ?? {};
      return {
        idleDays: Number(data.idleDays ?? idleDays),
        candidates: ((data.candidates as Array<Record<string, unknown>>) ?? []).map(mapRow),
        deadWithStock: ((data.deadWithStock as Array<Record<string, unknown>>) ?? []).map(mapRow),
        discarded: ((data.discarded as Array<Record<string, unknown>>) ?? []).map(mapRow),
        summary: {
          candidates: Number(summary.candidates ?? 0),
          deadWithStock: Number(summary.deadWithStock ?? 0),
          discarded: Number(summary.discarded ?? 0),
        },
      };
    },

    async discardProduct(productId, reason) {
      const row = await api<Record<string, unknown>>(
        opts,
        `/api/v1/catalog/products/${encodeURIComponent(productId)}/discard`,
        {
          method: 'POST',
          body: JSON.stringify({ reason }),
        },
      );
      invalidateStockCatalog();
      return {
        id: String(row.id),
        name: String(row.name),
        sku: String(row.sku),
        baseBarcode: String(row.baseBarcode),
        brand: (row.brand as string | null) ?? null,
        category: (row.category as string | null) ?? null,
        hsnCode: (row.hsnCode as string | null) ?? null,
        isActive: Boolean(row.isActive),
        discardedAt: row.discardedAt ? String(row.discardedAt) : null,
        discardReason: (row.discardReason as string | null) ?? null,
      };
    },

    async restoreProduct(productId) {
      const row = await api<Record<string, unknown>>(
        opts,
        `/api/v1/catalog/products/${encodeURIComponent(productId)}/restore`,
        { method: 'POST', body: JSON.stringify({}) },
      );
      invalidateStockCatalog();
      return {
        id: String(row.id),
        name: String(row.name),
        sku: String(row.sku),
        baseBarcode: String(row.baseBarcode),
        brand: (row.brand as string | null) ?? null,
        category: (row.category as string | null) ?? null,
        hsnCode: (row.hsnCode as string | null) ?? null,
        isActive: Boolean(row.isActive),
        discardedAt: null,
        discardReason: null,
      };
    },

    async listStock(query?: string, options?: { forceRefresh?: boolean }) {
      return getCachedStock(
        facilityId,
        () => fetchStockRaw(facilityId),
        query,
        options?.forceRefresh,
      );
    },

    async listStockAtFacility(
      atFacilityId: string,
      query?: string,
      options?: { forceRefresh?: boolean },
    ) {
      return getCachedStock(
        atFacilityId,
        () => fetchStockRaw(atFacilityId),
        query,
        options?.forceRefresh,
      );
    },

    async listStockAll(query?: string, options?: { forceRefresh?: boolean }) {
      return getCachedStock(
        STOCK_CACHE_ALL_KEY,
        () => fetchStockRaw(),
        query,
        options?.forceRefresh,
      );
    },

    async listLocationStock(query?: string, options?: { forceRefresh?: boolean }) {
      const [facs, stock] = await Promise.all([
        api<Array<Record<string, unknown>>>(opts, '/api/v1/catalog/facilities'),
        getCachedStock(
          STOCK_CACHE_ALL_KEY,
          () => fetchStockRaw(),
          query,
          options?.forceRefresh ?? !query?.trim(),
        ),
      ]);
      const warehouseIds = new Set(
        facs.filter((f) => String(f.type) === 'WAREHOUSE').map((f) => String(f.id)),
      );
      const storeIds = new Set(
        facs.filter((f) => String(f.type) === 'RETAIL_STORE').map((f) => String(f.id)),
      );
      const warehouseId = [...warehouseIds][0] ?? null;
      const storeId = [...storeIds][0] ?? null;

      const byLot = new Map<
        string,
        {
          lotId: string;
          productId: string;
          productName: string;
          sku: string;
          lotBarcode: string;
          batchNumber: string;
          mrp: number;
          saleRate: number;
          costPrice: number;
          warehouseQty: number;
          storeQty: number;
          productKind?: 'STANDARD' | 'BULK' | 'PACK';
          expiryDate: string | null;
          lastSoldAt: string | null;
          aisleShelfLocation: string | null;
        }
      >();

      for (const row of stock) {
        let agg = byLot.get(row.lotId);
        if (!agg) {
          const mrp = Number(row.mrp) || 0;
          const sale = Number(row.saleRate) > 0 ? Number(row.saleRate) : mrp;
          agg = {
            lotId: row.lotId,
            productId: row.productId,
            productName: row.productName,
            sku: row.sku,
            lotBarcode: row.lotBarcode,
            batchNumber: row.batchNumber,
            mrp,
            saleRate: sale,
            costPrice: row.costPrice,
            warehouseQty: 0,
            storeQty: 0,
            productKind: row.productKind,
            expiryDate: row.expiryDate ?? null,
            lastSoldAt: row.lastSoldAt ?? null,
            aisleShelfLocation: row.aisleShelfLocation ?? null,
          };
          byLot.set(row.lotId, agg);
        }
        if (warehouseIds.has(row.facilityId)) {
          agg.warehouseQty += row.quantityOnHand;
        } else if (storeIds.has(row.facilityId)) {
          agg.storeQty += row.quantityOnHand;
          if (row.aisleShelfLocation?.trim()) agg.aisleShelfLocation = row.aisleShelfLocation;
        } else {
          // Unknown facility type: count toward store (sellable) if only one facility exists
          if (storeIds.size === 0) agg.storeQty += row.quantityOnHand;
        }
        if (row.lastSoldAt) {
          const prev = agg.lastSoldAt ? new Date(agg.lastSoldAt).getTime() : 0;
          const next = new Date(row.lastSoldAt).getTime();
          if (next > prev) agg.lastSoldAt = row.lastSoldAt;
        }
        if (row.expiryDate) agg.expiryDate = row.expiryDate;
      }

      return [...byLot.values()]
        .map((r) => ({
          ...r,
          totalQty: r.warehouseQty + r.storeQty,
          warehouseFacilityId: warehouseId,
          storeFacilityId: storeId,
        }))
        .filter((r) => r.totalQty > 0)
        .sort((a, b) => a.productName.localeCompare(b.productName));
    },

    async listPackingOrders(atFacilityId?: string) {
      const rows = await api<Array<Record<string, unknown>>>(
        opts,
        atFacilityId
          ? `/api/v1/stock/packing?facilityId=${encodeURIComponent(atFacilityId)}`
          : '/api/v1/stock/packing',
      );
      return rows.map((r) => ({
        id: String(r.id),
        facilityId: String(r.facilityId),
        bulkProductId: String(r.bulkProductId),
        status: String(r.status ?? ''),
        totalBulkConsumed: Number(r.totalBulkConsumed ?? 0),
        remark: (r.remark as string | null) ?? null,
        createdAt: String(r.createdAt ?? ''),
        lines: ((r.lines as Array<Record<string, unknown>>) ?? []).map((line) => ({
          id: String(line.id),
          direction: String(line.direction) as 'IN' | 'OUT',
          productId: String(line.productId),
          lotId: String(line.lotId),
          quantity: Number(line.quantity ?? 0),
          unitCost: Number(line.unitCost ?? 0),
        })),
      }));
    },

    async createPacking(input) {
      const row = await api<Record<string, unknown>>(opts, '/api/v1/stock/packing', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      invalidateStockCatalog();
      return {
        id: String(row.id),
        facilityId: String(row.facilityId),
        bulkProductId: String(row.bulkProductId),
        status: String(row.status ?? ''),
        totalBulkConsumed: Number(row.totalBulkConsumed ?? 0),
        remark: (row.remark as string | null) ?? null,
        createdAt: String(row.createdAt ?? ''),
        lines: ((row.lines as Array<Record<string, unknown>>) ?? []).map((line) => ({
          id: String(line.id),
          direction: String(line.direction) as 'IN' | 'OUT',
          productId: String(line.productId),
          lotId: String(line.lotId),
          quantity: Number(line.quantity ?? 0),
          unitCost: Number(line.unitCost ?? 0),
        })),
      };
    },

    async listTransfers() {
      const rows = await api<Array<Record<string, unknown>>>(opts, '/api/v1/stock/transfers');
      return rows.map((r) => ({
        id: String(r.id),
        fromFacilityId: String(r.fromFacilityId),
        toFacilityId: String(r.toFacilityId),
        productId: String(r.productId),
        lotId: (r.lotId as string | null) ?? null,
        quantity: Number(r.quantity ?? 0),
        status: String(r.status ?? ''),
        transportDetail: (r.transportDetail as string | null) ?? null,
        remark: (r.remark as string | null) ?? null,
        createdAt: String(r.createdAt ?? ''),
      }));
    },

    async createTransfer(input) {
      const row = await api<Record<string, unknown>>(opts, '/api/v1/stock/transfers', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      invalidateStockCatalog();
      return {
        id: String(row.id),
        fromFacilityId: String(row.fromFacilityId),
        toFacilityId: String(row.toFacilityId),
        productId: String(row.productId),
        lotId: (row.lotId as string | null) ?? null,
        quantity: Number(row.quantity ?? 0),
        status: String(row.status ?? ''),
        transportDetail: (row.transportDetail as string | null) ?? null,
        remark: (row.remark as string | null) ?? null,
        createdAt: String(row.createdAt ?? ''),
      };
    },

    async dumpStock(input) {
      await api(opts, '/api/v1/stock/dump', {
        method: 'POST',
        body: JSON.stringify({ ...input, facilityId }),
      });
      invalidateStockCatalog();
    },

    async correctStock(input) {
      await api(opts, '/api/v1/stock/correct', {
        method: 'POST',
        body: JSON.stringify({ ...input, facilityId }),
      });
      invalidateStockCatalog();
    },

    async startStocktake(remark) {
      const startedBy = '00000000-0000-0000-0000-000000000003';
      return api(opts, '/api/v1/stock/stocktakes', {
        method: 'POST',
        body: JSON.stringify({ facilityId, startedBy, remark }),
      });
    },
    async listStocktakes() {
      return api(opts, `/api/v1/stock/stocktakes?facilityId=${encodeURIComponent(facilityId)}`);
    },
    async getStocktake(sessionId) {
      return api(opts, `/api/v1/stock/stocktakes/${sessionId}`);
    },
    async updateStocktakeCount(input) {
      return api(opts, '/api/v1/stock/stocktakes/count', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    },
    async commitStocktake(sessionId) {
      const session = await api<MartStocktakeSession>(
        opts,
        `/api/v1/stock/stocktakes/${sessionId}/commit`,
        {
          method: 'POST',
          body: '{}',
        },
      );
      invalidateStockCatalog();
      return session;
    },
    async cancelStocktake(sessionId) {
      return api<MartStocktakeSession>(opts, `/api/v1/stock/stocktakes/${sessionId}/cancel`, {
        method: 'POST',
        body: '{}',
      });
    },

    async listPurchases() {
      const rows = await api<Array<Record<string, unknown>>>(opts, '/api/v1/purchases');
      return rows.map((r) => mapPurchaseRow(r));
    },

    async createPurchase(input) {
      const receiveFacilityId = input.facilityId?.trim() || facilityId;
      const { facilityId: _ignored, ...rest } = input;
      const row = await api<Record<string, unknown>>(opts, '/api/v1/purchases', {
        method: 'POST',
        body: JSON.stringify({ ...rest, facilityId: receiveFacilityId, status: 'COMPLETED' }),
      });
      invalidateStockCatalog();
      void prefetchStockCatalog({ force: true });
      return mapPurchaseRow(row, {
        facilityId: receiveFacilityId,
        supplierId: input.supplierId,
        invoiceDate: input.invoiceDate,
        paidAmount: input.paidAmount,
      });
    },

    async createPurchaseReturn(input) {
      const returnFacilityId = input.facilityId?.trim() || facilityId;
      const row = await api<Record<string, unknown>>(opts, '/api/v1/purchases/returns', {
        method: 'POST',
        body: JSON.stringify({ ...input, facilityId: returnFacilityId }),
      });
      invalidateStockCatalog();
      void prefetchStockCatalog({ force: true });
      return mapPurchaseRow(row, {
        facilityId: returnFacilityId,
        supplierId: input.supplierId,
        invoiceDate: input.returnDate,
      });
    },

    async updatePurchase(purchaseId, input) {
      const row = await api<Record<string, unknown>>(
        opts,
        `/api/v1/purchases/${encodeURIComponent(purchaseId)}`,
        { method: 'PUT', body: JSON.stringify(input) },
      );
      // Lot quantities changed — drop cached stock so billing/search see the corrected counts.
      invalidateStockCatalog();
      void prefetchStockCatalog({ force: true });
      return mapPurchaseRow(row);
    },

    async getProductPurchaseHistory(productId, filters) {
      const params = new URLSearchParams();
      if (filters?.from) params.set('from', filters.from);
      if (filters?.to) params.set('to', filters.to);
      if (filters?.supplierId) params.set('supplierId', filters.supplierId);
      if (filters?.facilityId) params.set('facilityId', filters.facilityId);
      const qs = params.toString();
      const rows = await api<Array<Record<string, unknown>>>(
        opts,
        `/api/v1/purchases/by-product/${encodeURIComponent(productId)}${qs ? `?${qs}` : ''}`,
      );
      return rows.map((r) => ({
        id: String(r.id),
        purchaseId: String(r.purchaseId),
        invoiceNumber: (r.invoiceNumber as string | null) ?? null,
        invoiceDate: String(r.invoiceDate ?? ''),
        supplierId: String(r.supplierId ?? ''),
        supplierName: (r.supplierName as string | null) ?? null,
        facilityId: String(r.facilityId ?? ''),
        productId: String(r.productId),
        productName: String(r.productName ?? ''),
        lotId: (r.lotId as string | null) ?? null,
        quantity: Number(r.quantity ?? 0),
        purchaseRate: Number(r.purchaseRate ?? 0),
        mrp: Number(r.mrp ?? 0),
        saleRate: Number(r.saleRate ?? 0),
        lineTotal: Number(r.lineTotal ?? 0),
      }));
    },

    async listSales(limitOrOptions = 3000) {
      const options =
        typeof limitOrOptions === 'number' ? { limit: limitOrOptions } : limitOrOptions ?? {};
      const limit = options.limit ?? 3000;
      const params = new URLSearchParams();
      params.set('limit', String(limit));
      if (options.from) params.set('from', options.from);
      if (options.to) params.set('to', options.to);
      if (options.query) params.set('query', options.query);
      if (options.customerId) params.set('customerId', options.customerId);
      if (options.customerMobile) params.set('customerMobile', options.customerMobile);
      if (options.sortBy) params.set('sortBy', options.sortBy);
      if (options.sortDir) params.set('sortDir', options.sortDir);
      const rows = await api<Array<Record<string, unknown>>>(
        opts,
        `/api/v1/sales?${params.toString()}`,
      );
      let mapped = enrichSalesWithNet(rows.map((r) => mapSaleRow(r)));
      if (options.sortBy === 'finalPayable') {
        mapped = mapped.sort((a, b) =>
          options.sortDir === 'asc'
            ? a.finalPayable - b.finalPayable
            : b.finalPayable - a.finalPayable,
        );
      }
      return mapped.slice(0, limit);
    },

    async getSale(invoiceId: string) {
      const row = await api<Record<string, unknown>>(opts, `/api/v1/sales/${encodeURIComponent(invoiceId)}`);
      const mapped = mapSaleRow(row);
      // Pull sibling returns so net is accurate even outside the current list filter.
      const siblings = await api<Array<Record<string, unknown>>>(
        opts,
        `/api/v1/sales?limit=200&query=${encodeURIComponent(mapped.invoiceNumber ?? mapped.id)}`,
      ).catch(() => [] as Array<Record<string, unknown>>);
      const enriched = enrichSalesWithNet([mapped, ...siblings.map((r) => mapSaleRow(r))]);
      const sale = enriched.find((r) => r.id === mapped.id) ?? mapped;
      return enrichSaleLinesFromCatalog(sale, async () => {
        const [products, stock] = await Promise.all([
          this.listProducts(),
          (this.listStockAll?.() ?? this.listStock()).catch(() => this.listStock()),
        ]);
        return { products, stock };
      });
    },

    async editSale(input) {
      const row = await api<Record<string, unknown>>(
        opts,
        `/api/v1/sales/${encodeURIComponent(input.invoiceId)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            facilityId,
            saleType: input.saleType,
            paymentChannel: input.paymentChannel,
            customerName: input.customerName,
            customerMobile: input.customerMobile,
            customerId: input.customerId,
            billDiscountPercent: input.billDiscountPercent ?? 0,
            discountTotal: input.billDiscountAmount ?? 0,
            roundOff: input.roundOff ?? 0,
            amountTendered: input.amountTendered,
            remark: input.remark,
            items: input.items.map((i) => ({
              productId: i.productId,
              lotId: i.lotId,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
              id: i.lineId,
              mrp: i.mrp,
              discountPercent: i.discountPercent,
              discountAmount: i.discountAmount,
              barcode: i.barcode,
              batchNumber: i.batchNumber,
            })),
          }),
        },
      );
      invalidateStockCatalog();
      void prefetchStockCatalog({ force: true });
      return mapSaleRow(row);
    },

    async createSale(input) {
      const subtotal = input.items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
      const cashierId = '00000000-0000-0000-0000-000000000003';
      const paymentChannel =
        input.saleType === 'CREDIT_SALE' ? 'CREDIT' : input.paymentChannel;
      const row = await api<Record<string, unknown>>(opts, '/api/v1/sales', {
        method: 'POST',
        body: JSON.stringify({
          facilityId,
          cashierId,
          customerName: input.customerName ?? 'Walk-in',
          customerMobile: input.customerMobile,
          customerId: input.customerId,
          paymentChannel,
          originSource: 'WEB_STOREFRONT',
          discountTotal: input.discountTotal ?? 0,
          saleType: input.saleType ?? 'CASH_SALE',
          returnOfInvoiceId: input.returnOfInvoiceId,
          amountTendered: input.amountTendered,
          items: input.items.map((i) => ({
            productId: i.productId,
            lotId: i.lotId,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            mrp: i.mrp,
            discountPercent: i.discountPercent,
            discountAmount: i.discountAmount,
          })),
        }),
      });
      invalidateStockCatalog();
      void prefetchStockCatalog({ force: true });
      return {
        id: String(row.id),
        invoiceNumber: row.invoiceNumber ? String(row.invoiceNumber) : undefined,
        finalPayable: Number(row.finalPayable ?? Math.max(0, subtotal - (input.discountTotal ?? 0))),
        paymentChannel: String(row.paymentChannel ?? paymentChannel),
        createdAt: String(row.createdAt ?? new Date().toISOString()),
        isSynced: 1,
        customerName: input.customerName,
        amountTendered:
          input.amountTendered != null ? Number(input.amountTendered) : undefined,
        changeDue:
          row.changeDue != null
            ? Number(row.changeDue)
            : input.amountTendered != null
              ? Math.max(
                  0,
                  Math.round(
                    (Number(input.amountTendered) -
                      Number(
                        row.finalPayable ??
                          Math.max(0, subtotal - (input.discountTotal ?? 0)),
                      )) *
                      100,
                  ) / 100,
                )
              : undefined,
      };
    },

    async lookupBarcodeProduct(barcode) {
      const encoded = encodeURIComponent(barcode.trim());
      return api(opts, `/api/v1/catalog/barcode-lookup/${encoded}`);
    },

    async resolveBarcode(barcode) {
      const encoded = encodeURIComponent(barcode.trim());
      const result = await api<Record<string, unknown>>(
        opts,
        `/api/v1/barcode/resolve/${encoded}?facilityId=${facilityId}`,
      );
      const mapLot = (lot: Record<string, unknown> | null | undefined) => {
        if (!lot) return null;
        return {
          id: String(lot.id),
          productId: String(lot.productId ?? result.productId),
          batchNumber: String(lot.batchNumber ?? ''),
          costPrice: Number(lot.costPrice ?? 0),
          mrp: Number(lot.mrp ?? 0),
          saleRate: Number(lot.saleRate ?? lot.mrp ?? 0),
          manufactureDate: String(lot.manufactureDate ?? ''),
          expiryDate: String(lot.expiryDate ?? ''),
          lotBarcode: String(lot.lotBarcode ?? ''),
          quantityOnHand: Number(lot.quantityOnHand ?? 0),
          aisleShelfLocation: (lot.aisleShelfLocation as string | null) ?? null,
        };
      };
      const candidates = Array.isArray(result.candidateLots)
        ? (result.candidateLots as Array<Record<string, unknown>>).map((l) => mapLot(l)!)
        : [];
      return {
        resolutionType: String(result.resolutionType) as
          | 'SINGLE_LOT'
          | 'MULTI_MRP_SELECTION'
          | 'COMPOSITE_LOT_DIRECT',
        productId: String(result.productId),
        productName: String(result.productName),
        productSku: String(result.productSku),
        suggestedLot: mapLot(result.suggestedLot as Record<string, unknown> | null),
        candidateLots: candidates,
        fifoRecommendation: mapLot(result.fifoRecommendation as Record<string, unknown> | null),
      };
    },

    async searchProductsForBilling(query) {
      // Uses in-memory catalog (warmed on app open) — no network per keystroke.
      const rows = await this.listStock(query);
      return aggregateProductsForBilling(rows, 40);
    },

    async searchReturnableLinesForBilling(query) {
      const trimmed = query.trim();
      if (trimmed.length < 1) return [];
      // Digit-heavy queries = invoice no. / mobile → server filter.
      // Text/name queries = scan recent completed sales client-side.
      const digitHeavy =
        /^[\d\s\-_/]+$/.test(trimmed) && trimmed.replace(/\D/g, '').length >= 4;
      const [matchedSales, recentSales, products, stock] = await Promise.all([
        digitHeavy || trimmed.length >= 4
          ? this.listSales({ query: trimmed, limit: 300 })
          : Promise.resolve([]),
        this.listSales({ limit: 400 }),
        this.listProducts(),
        this.listStock(),
      ]);
      // Merge query hits + recent (recent also supplies RETURN rows for remaining-qty).
      const salesById = new Map<string, (typeof recentSales)[number]>();
      for (const sale of [...matchedSales, ...recentSales]) salesById.set(sale.id, sale);
      const sales = [...salesById.values()];

      const nameByProduct = new Map(products.map((p) => [p.id, p]));
      const stockByLot = new Map(stock.map((s) => [s.lotId, s]));
      const returnedByKey = new Map<string, number>();
      for (const sale of sales) {
        if (sale.saleType !== 'RETURN' || !sale.returnOfInvoiceId) continue;
        for (const item of sale.items ?? []) {
          const key = `${sale.returnOfInvoiceId}|${item.productId}|${item.lotId}`;
          returnedByKey.set(key, (returnedByKey.get(key) ?? 0) + item.quantity);
        }
      }

      const hits: MartReturnableLineHit[] = [];
      const qLower = trimmed.toLowerCase();
      const qDigits = trimmed.replace(/\D/g, '');
      const round2 = (n: number) => Math.round(n * 100) / 100;
      for (const sale of sales) {
        if (sale.saleType === 'RETURN') continue;
        if (sale.status && !['COMPLETED', 'RETURNED'].includes(sale.status)) continue;
        const customerName = sale.customerName ?? '';
        const customerMobile = sale.customerMobile ?? '';
        const invoiceNumber = sale.invoiceNumber ?? '';
        const invoiceDigits = invoiceNumber.replace(/\D/g, '');
        const saleItems = sale.items ?? [];
        const invoiceGross = saleItems.reduce(
          (sum, line) => sum + Number(line.unitPrice || 0) * Number(line.quantity || 0),
          0,
        );
        const invoiceDiscountTotal = Number(sale.discountTotal) || 0;
        for (const item of saleItems) {
          const product = nameByProduct.get(item.productId);
          const lot = stockByLot.get(item.lotId);
          const productName = item.productName || product?.name || 'Item';
          const productSku = product?.sku ?? '';
          const baseBarcode = item.barcode || lot?.lotBarcode || product?.baseBarcode || '';
          const company = lot?.productName ? '' : '';
          const unitPrice = item.unitPrice;
          const mrp = item.mrp ?? unitPrice;
          const lineGross = round2(unitPrice * item.quantity);
          const explicitPercent = Number(item.discountPercent) || 0;
          const explicitAmount = Number(item.discountAmount) || 0;
          const storedNet = Number(item.netAmount);
          const hasLineDiscount =
            explicitPercent > 0 ||
            explicitAmount > 0 ||
            (Number.isFinite(storedNet) && storedNet > 0 && storedNet < lineGross - 0.009);
          let discountPercent = explicitPercent;
          let discountAmount = explicitAmount;
          let netAmount =
            Number.isFinite(storedNet) && storedNet > 0 ? storedNet : lineGross;
          // Legacy bills: MRP on lines + header discount only → allocate paid amount.
          if (!hasLineDiscount && invoiceDiscountTotal > 0 && invoiceGross > 0 && lineGross > 0) {
            discountAmount = round2(invoiceDiscountTotal * (lineGross / invoiceGross));
            netAmount = round2(Math.max(0, lineGross - discountAmount));
            const paidUnit = item.quantity > 0 ? netAmount / item.quantity : 0;
            discountPercent =
              mrp > 0 && paidUnit > 0 && paidUnit < mrp
                ? round2(Math.max(0, Math.min(100, ((mrp - paidUnit) / mrp) * 100)))
                : 0;
          }
          const matchesProduct = matchesItemSearch(trimmed, {
            name: productName,
            sku: productSku,
            barcode: baseBarcode,
            company: customerName,
            prices: [mrp, unitPrice, netAmount].filter((n) => Number.isFinite(n) && n > 0),
          });
          const matchesBill =
            customerName.toLowerCase().includes(qLower) ||
            customerMobile.includes(trimmed) ||
            customerMobile.replace(/\D/g, '').includes(qDigits) ||
            invoiceNumber.toLowerCase().includes(qLower) ||
            (qDigits.length >= 4 && invoiceDigits.includes(qDigits)) ||
            (qDigits.length >= 4 && sale.id.replace(/-/g, '').includes(qDigits));
          if (!matchesProduct && !matchesBill) continue;

          const key = `${sale.id}|${item.productId}|${item.lotId}`;
          const quantityReturned = returnedByKey.get(key) ?? 0;
          // Consume returned pool across multiple lines of same lot.
          const prior = hits
            .filter(
              (h) =>
                h.invoiceId === sale.id &&
                h.productId === item.productId &&
                h.lotId === item.lotId,
            )
            .reduce((s, h) => s + h.quantitySold, 0);
          const returnedLeft = Math.max(0, quantityReturned - prior);
          const returnedForThis = Math.min(item.quantity, returnedLeft);
          const quantityReturnable = Math.max(0, item.quantity - returnedForThis);
          if (quantityReturnable <= 0) continue;

          hits.push({
            invoiceId: sale.id,
            invoiceNumber,
            orderItemId: item.lineId,
            productId: item.productId,
            lotId: item.lotId,
            productName,
            productSku,
            baseBarcode,
            company,
            size: product?.size ?? '',
            batchNumber: item.batchNumber ?? lot?.batchNumber ?? '',
            mrp,
            unitPrice,
            discountPercent,
            discountAmount,
            netAmount,
            quantitySold: item.quantity,
            quantityReturned: returnedForThis,
            quantityReturnable,
            customerName: customerName || 'Walk-in',
            customerMobile,
            customerId: sale.customerId ?? null,
            invoiceTotal: sale.finalPayable,
            soldAt: sale.createdAt,
          });
          if (hits.length >= 40) return hits;
        }
      }
      return hits;
    },

    async getReports() {
      return api(opts, '/api/v1/reports');
    },

    async getWhatsAppSettings() {
      return api(opts, '/api/v1/whatsapp/settings');
    },

    async updateWhatsAppSettings(input) {
      return api(opts, '/api/v1/whatsapp/settings', {
        method: 'PUT',
        body: JSON.stringify(input),
      });
    },

    async listWhatsAppMessages(limit = 200) {
      const rows = await api<Array<Record<string, unknown>>>(
        opts,
        `/api/v1/whatsapp/messages?limit=${limit}`,
      );
      return rows.map((r) => ({
        id: String(r.id),
        mobile: String(r.mobile ?? ''),
        message: String(r.message ?? ''),
        status: String(r.status ?? ''),
        purpose: String(r.purpose ?? 'OTHER'),
        templateName: (r.templateName as string | null) ?? null,
        errorMessage: (r.errorMessage as string | null) ?? null,
        createdAt: String(r.createdAt ?? ''),
      }));
    },

    async sendWhatsApp(input) {
      const row = await api<Record<string, unknown>>(opts, '/api/v1/whatsapp/send', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return {
        id: String(row.id),
        mobile: String(row.mobile ?? ''),
        message: String(row.message ?? ''),
        status: String(row.status ?? ''),
        purpose: String(row.purpose ?? 'DIRECT'),
        templateName: (row.templateName as string | null) ?? null,
        errorMessage: (row.errorMessage as string | null) ?? null,
        createdAt: String(row.createdAt ?? ''),
      };
    },

    async listWhatsAppBroadcasts() {
      const rows = await api<Array<Record<string, unknown>>>(opts, '/api/v1/whatsapp/broadcasts');
      return rows.map((r) => ({
        id: String(r.id),
        templateName: String(r.templateName ?? ''),
        status: String(r.status ?? ''),
        totalRecipients: Number(r.totalRecipients ?? 0),
        sentCount: Number(r.sentCount ?? 0),
        failedCount: Number(r.failedCount ?? 0),
        notes: (r.notes as string | null) ?? null,
        createdAt: String(r.createdAt ?? ''),
      }));
    },

    async createWhatsAppBroadcast(input) {
      const row = await api<Record<string, unknown>>(opts, '/api/v1/whatsapp/broadcasts', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return {
        id: String(row.id),
        templateName: String(row.templateName ?? ''),
        status: String(row.status ?? ''),
        totalRecipients: Number(row.totalRecipients ?? 0),
        sentCount: Number(row.sentCount ?? 0),
        failedCount: Number(row.failedCount ?? 0),
        notes: (row.notes as string | null) ?? null,
        createdAt: String(row.createdAt ?? ''),
      };
    },

    async cancelWhatsAppBroadcast(broadcastId) {
      const row = await api<Record<string, unknown>>(
        opts,
        `/api/v1/whatsapp/broadcasts/${broadcastId}/cancel`,
        { method: 'POST', body: '{}' },
      );
      return {
        id: String(row.id),
        templateName: String(row.templateName ?? ''),
        status: String(row.status ?? ''),
        totalRecipients: Number(row.totalRecipients ?? 0),
        sentCount: Number(row.sentCount ?? 0),
        failedCount: Number(row.failedCount ?? 0),
        notes: (row.notes as string | null) ?? null,
        createdAt: String(row.createdAt ?? ''),
      };
    },

    async listSupportTickets(options = {}) {
      const params = new URLSearchParams();
      if (options.status) params.set('status', options.status);
      if (options.category) params.set('category', options.category);
      if (options.query) params.set('query', options.query);
      if (options.allTenants) params.set('allTenants', 'true');
      if (options.filterTenantId) params.set('filterTenantId', options.filterTenantId);
      const qs = params.toString();
      return api(opts, `/api/v1/support/tickets${qs ? `?${qs}` : ''}`);
    },

    async getSupportTicket(ticketId) {
      return api(opts, `/api/v1/support/tickets/${ticketId}`);
    },

    async createSupportTicket(input) {
      return api(opts, '/api/v1/support/tickets', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    },

    async replySupportTicket(ticketId, body) {
      return api(opts, `/api/v1/support/tickets/${ticketId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      });
    },

    async updateSupportTicketStatus(ticketId, status, closeNote) {
      return api(opts, `/api/v1/support/tickets/${ticketId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, closeNote }),
      });
    },

    async getSupportStats(allTenants) {
      const qs = allTenants ? '?allTenants=true' : '';
      return api(opts, `/api/v1/support/stats${qs}`);
    },

    async getReceiptPrintSettings() {
      return api(opts, '/api/v1/receipt-print/settings');
    },

    async updateReceiptPrintSettings(input) {
      return api(opts, '/api/v1/receipt-print/settings', {
        method: 'PUT',
        body: JSON.stringify(input),
      });
    },

    async listReceiptPrintTemplates() {
      return api(opts, '/api/v1/receipt-print/templates');
    },

    async getAppearanceSettings() {
      return api(opts, '/api/v1/appearance/settings');
    },

    async updateAppearanceSettings(input) {
      return api(opts, '/api/v1/appearance/settings', {
        method: 'PUT',
        body: JSON.stringify(input),
      });
    },
  };
}
