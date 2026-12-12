import type { DataPort, ListSalesOptions, MartPurchase } from '@mart/app';
import { EMPTY_PENDING, enrichSalesWithNet, type SyncStatusSnapshot } from '@mart/app';
import { PaymentChannel, SaleType } from '../../shared/types';

function api(): NonNullable<Window['posApi']> {
  if (!window.posApi) throw new Error('posApi is not available');
  return window.posApi;
}

function mapLocalPurchase(
  r: Record<string, unknown>,
  fallback: { supplierId?: string; invoiceDate?: string; paidAmount?: number } = {},
): MartPurchase {
  const itemsRaw = Array.isArray(r.items) ? (r.items as Array<Record<string, unknown>>) : undefined;
  const isSynced = Number(r.is_synced ?? r.isSynced ?? 0);
  return {
    id: String(r.id),
    facilityId: String(r.facility_id ?? r.facilityId ?? ''),
    supplierId: String(r.supplier_id ?? r.supplierId ?? fallback.supplierId ?? ''),
    invoiceNumber: (r.invoice_number as string | null) ?? (r.invoiceNumber as string | null) ?? null,
    invoiceDate: String(r.invoice_date ?? r.invoiceDate ?? fallback.invoiceDate ?? ''),
    grandTotal: Number(r.grand_total ?? r.grandTotal ?? 0),
    paidAmount: Number(r.paid_amount ?? r.paidAmount ?? fallback.paidAmount ?? 0),
    dueAmount: Number(r.due_amount ?? r.dueAmount ?? 0),
    paymentStatus: String(r.payment_status ?? r.paymentStatus ?? ''),
    paymentMode: (r.payment_mode as string | null) ?? (r.paymentMode as string | null) ?? null,
    remark: (r.remark as string | null) ?? null,
    status: String(r.status ?? 'COMPLETED'),
    isSynced,
    // Synced bills belong to the server now; edit them from the Admin portal.
    canEdit: isSynced === 0 && String(r.status ?? 'COMPLETED') === 'COMPLETED',
    createdAt: (r.created_at as string | undefined) ?? undefined,
    items: itemsRaw?.map((i) => ({
      id: String(i.id),
      productId: String(i.product_id ?? i.productId ?? ''),
      productName: String(i.product_name ?? i.productName ?? ''),
      barcode: (i.barcode as string | null) ?? undefined,
      sku: (i.sku as string | null) ?? undefined,
      quantity: Number(i.quantity ?? 0),
      purchaseRate: Number(i.purchase_rate ?? i.purchaseRate ?? 0),
      mrp: Number(i.mrp ?? 0),
      saleRate: Number(i.sale_rate ?? i.saleRate ?? 0),
      gstPercent: Number(i.gst_percent ?? i.gstPercent ?? 0),
    })),
  };
}

export function createOfflinePort(): DataPort {
  return {
    mode: 'offline',

    async getSessionInfo() {
      const [session, config] = await Promise.all([api().getSession(), api().getConfig()]);
      if (!session) return null;
      return {
        displayName: session.user.displayName,
        facilityName: session.facility.name,
        role: session.user.role,
        tenantId: config.tenantId,
      };
    },

    async getAppearanceSettings() {
      return api().getAppearanceSettings();
    },

    async updateAppearanceSettings(input) {
      return api().updateAppearanceSettings(input);
    },

    async getSyncStatus(): Promise<SyncStatusSnapshot> {
      // Local only — never wait on API for status reads
      const [pending, meta] = await Promise.all([
        api().getPendingSyncCounts(),
        api().getSyncMeta(),
      ]);
      return {
        online: Boolean(meta.lastApiContactAt),
        timestamp: new Date().toISOString(),
        lastApiContactAt: meta.lastApiContactAt,
        lastSyncAt: meta.lastSyncAt,
        pending,
        lastSynced: EMPTY_PENDING,
        errors: [],
        syncing: false,
      };
    },

    subscribeSyncStatus(callback) {
      return api().onSyncStatus((event) => {
        callback({
          online: event.online,
          timestamp: event.timestamp,
          lastApiContactAt: event.lastApiContactAt,
          lastSyncAt: event.lastSyncAt,
          pending: event.pending ?? EMPTY_PENDING,
          lastSynced: event.lastSynced ?? EMPTY_PENDING,
          errors: event.errors,
          syncing: event.syncing,
        });
      });
    },

    async requestManualSync() {
      return api().requestManualSync();
    },

    async getDashboard() {
      return api().getDashboardSnapshot();
    },

    async getExpiry() {
      const rows = await api().listInventory('', { inStockOnly: true });
      const now = Date.now();
      const alerts = rows
        .map((row) => {
          const expiry = new Date(row.expiryDate).getTime();
          const daysUntilExpiry = Math.ceil((expiry - now) / (24 * 3600 * 1000));
          return {
            lotId: row.id,
            productName: row.productName,
            batchNumber: row.batchNumber,
            expiryDate: row.expiryDate,
            daysUntilExpiry,
            quantityOnHand: row.quantityOnHand,
            priority: daysUntilExpiry <= 7 ? 'CRITICAL' : daysUntilExpiry <= 30 ? 'WARNING' : 'NORMAL',
            recommendedAction: daysUntilExpiry <= 7 ? 'Clearance / dump' : 'Promote',
          };
        })
        .filter((a) => a.daysUntilExpiry <= 60);
      return {
        criticalAlerts: alerts.filter((a) => a.priority === 'CRITICAL'),
        warningAlerts: alerts.filter((a) => a.priority === 'WARNING'),
        totalLotsScanned: rows.length,
        generatedAt: new Date().toISOString(),
      };
    },

    async listCustomers(query) {
      const rows = await api().listAllCustomers(query);
      return rows.map((r) => ({
        ...r,
        isSynced: r.isSynced ?? 1,
      }));
    },

    async saveCustomer(input) {
      const row = await api().upsertCustomer(input);
      return { ...row, isSynced: row.isSynced ?? 0 };
    },

    async listSuppliers() {
      return api().listSuppliers();
    },

    async saveSupplier(input) {
      return api().upsertSupplier(input);
    },

    async paySupplier(input) {
      return api().paySupplier(input);
    },

    async createExpense(input) {
      const row = await api().createExpense(input);
      return {
        id: String(row.id),
        expenseDate: String(row.expenseDate ?? input.expenseDate),
        amount: Number(row.amount ?? input.amount),
        purpose: String(row.purpose ?? input.purpose),
        category: String(row.category ?? input.category ?? 'MISC'),
        paymentMode: (row.paymentMode as string | null) ?? input.paymentMode ?? null,
        payee: (row.payee as string | null) ?? input.payee ?? null,
        notes: (row.notes as string | null) ?? input.notes ?? null,
      };
    },

    async listExpenses(from, to) {
      const rows = await api().listExpenses(from, to);
      return rows.map((r) => ({
        id: String(r.id),
        expenseDate: String(r.expense_date ?? r.expenseDate),
        amount: Number(r.amount),
        purpose: String(r.purpose),
        category: String(r.category ?? 'MISC'),
        paymentMode: r.payment_mode ? String(r.payment_mode) : (r.paymentMode as string | null) ?? null,
        payee: r.payee ? String(r.payee) : null,
        notes: r.notes ? String(r.notes) : null,
        isRecurringGenerated: Boolean(r.is_recurring_generated ?? r.isRecurringGenerated),
      }));
    },

    async listExpenseSchedules() {
      const rows = await api().listExpenseSchedules();
      return rows.map((r) => ({
        id: String(r.id),
        purpose: String(r.purpose),
        category: String(r.category ?? 'MISC'),
        amount: Number(r.amount),
        dayOfMonth: Number(r.day_of_month ?? r.dayOfMonth),
        paymentMode: r.payment_mode ? String(r.payment_mode) : null,
        payee: r.payee ? String(r.payee) : null,
        notes: r.notes ? String(r.notes) : null,
        isActive: Number(r.is_active ?? r.isActive ?? 1) === 1,
      }));
    },

    async upsertExpenseSchedule(input) {
      const row = await api().upsertExpenseSchedule(input);
      return {
        id: String(row.id),
        purpose: String(row.purpose ?? input.purpose),
        category: String(row.category ?? input.category ?? 'MISC'),
        amount: Number(row.amount ?? input.amount),
        dayOfMonth: Number(row.dayOfMonth ?? row.day_of_month ?? input.dayOfMonth),
        paymentMode: (row.paymentMode as string | null) ?? input.paymentMode ?? null,
        payee: (row.payee as string | null) ?? input.payee ?? null,
        notes: (row.notes as string | null) ?? input.notes ?? null,
        isActive: input.isActive !== false,
      };
    },

    async runExpenseSchedules(asOf) {
      return api().runExpenseSchedules(asOf);
    },

    async getProfitLoss(from, to) {
      return api().getProfitLoss(from, to);
    },

    async listProducts(query) {
      const rows = await api().listInventory(query ?? '', { inStockOnly: false });
      // Prefer the latest-touched lot as "current" catalog rates (after MRP-change purchases).
      const byProduct = new Map<string, (typeof rows)[number]>();
      const locations = new Map<string, Set<string>>();
      for (const row of rows) {
        const loc = (row.aisleShelfLocation ?? '').trim();
        if (loc) {
          const set = locations.get(row.productId) ?? new Set<string>();
          set.add(loc);
          locations.set(row.productId, set);
        }
        const prev = byProduct.get(row.productId);
        if (!prev) {
          byProduct.set(row.productId, row);
          continue;
        }
        const prevTs = Date.parse(String(prev.updatedAt ?? '')) || 0;
        const nextTs = Date.parse(String(row.updatedAt ?? '')) || 0;
        if (nextTs >= prevTs) byProduct.set(row.productId, row);
      }
      return [...byProduct.values()].map((r) => ({
        id: r.productId,
        name: r.productName,
        sku: r.productSku,
        baseBarcode: r.baseBarcode,
        brand: r.company || null,
        category: null,
        size: (r as { size?: string | null }).size || null,
        hsnCode: r.hsnCode || null,
        gstPercent: Number((r as { gstPercent?: number }).gstPercent ?? 0),
        mrp: Number(r.mrp ?? 0),
        saleRate: Number(r.saleRate ?? r.mrp ?? 0),
        purchaseRate: Number(r.costPrice ?? 0),
        aisleShelfLocation: locations.has(r.productId)
          ? [...locations.get(r.productId)!].sort().join(' · ')
          : null,
        lastSoldAt: r.lastSoldAt ?? null,
      }));
    },

    async saveProduct() {
      throw new Error('Create products on Admin (online) or via purchase inbound lots on POS');
    },

    async listDeadStock(idleDays = 90) {
      const data = await api().listDeadStock(idleDays);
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
      return {
        idleDays: data.idleDays,
        candidates: data.candidates.map(mapRow),
        deadWithStock: data.deadWithStock.map(mapRow),
        discarded: data.discarded.map(mapRow),
        summary: data.summary,
      };
    },

    async discardProduct(productId, reason) {
      const row = await api().discardProduct(productId, reason);
      return {
        id: String(row.id),
        name: String(row.name ?? ''),
        sku: String(row.sku ?? ''),
        baseBarcode: String(row.baseBarcode ?? ''),
        brand: null,
        category: null,
        hsnCode: null,
        isActive: false,
        discardedAt: row.discardedAt ? String(row.discardedAt) : null,
        discardReason: (row.discardReason as string | null) ?? null,
      };
    },

    async restoreProduct(productId) {
      const row = await api().restoreProduct(productId);
      return {
        id: String(row.id),
        name: String(row.name ?? ''),
        sku: String(row.sku ?? ''),
        baseBarcode: String(row.baseBarcode ?? ''),
        brand: null,
        category: null,
        hsnCode: null,
        isActive: true,
        discardedAt: null,
        discardReason: null,
      };
    },

    async listStock(query) {
      const rows = await api().listInventory(query ?? '', { inStockOnly: false });
      return rows.map((r) => ({
        lotId: r.id,
        productId: r.productId,
        productName: r.productName,
        sku: r.productSku,
        batchNumber: r.batchNumber,
        mrp: r.mrp,
        saleRate: r.saleRate || r.mrp,
        costPrice: r.costPrice,
        quantityOnHand: r.quantityOnHand,
        lotBarcode: r.lotBarcode,
        facilityId: r.facilityId,
        expiryDate: r.expiryDate,
        aisleShelfLocation: r.aisleShelfLocation,
        lastSoldAt: r.lastSoldAt ?? null,
      }));
    },

    async dumpStock(input) {
      await api().dumpStock(input);
    },

    async correctStock(input) {
      await api().correctStock(input);
    },

    async startStocktake(remark) {
      return api().startStocktake(remark);
    },
    async listStocktakes() {
      return api().listStocktakeSessions();
    },
    async getStocktake(sessionId) {
      return api().getStocktakeSession(sessionId);
    },
    async updateStocktakeCount(input) {
      return api().updateStocktakeCount(input);
    },
    async commitStocktake(sessionId) {
      return api().commitStocktake(sessionId);
    },
    async cancelStocktake(sessionId) {
      return api().cancelStocktake(sessionId);
    },

    async listPurchases() {
      const rows = await api().listPurchases();
      return rows.map((r) => mapLocalPurchase(r));
    },

    async createPurchase(input) {
      const row = await api().createPurchase(input);
      return mapLocalPurchase(row, {
        supplierId: input.supplierId,
        invoiceDate: input.invoiceDate,
        paidAmount: input.paidAmount,
      });
    },

    async createPurchaseReturn(input) {
      const row = await api().createPurchaseReturn(input);
      return mapLocalPurchase(row, { supplierId: input.supplierId, invoiceDate: input.returnDate });
    },

    async updatePurchase(purchaseId, input) {
      const row = await api().updatePurchase(purchaseId, input);
      return mapLocalPurchase(row, {
        supplierId: input.supplierId,
        invoiceDate: input.invoiceDate,
        paidAmount: input.paidAmount,
      });
    },

    async getProductPurchaseHistory(productId, filters) {
      const rows = await api().getProductPurchaseHistory(productId, filters);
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

    async getReports() {
      const monthStart = new Date().toISOString().slice(0, 8) + '01';
      const today = new Date().toISOString().slice(0, 10);
      const pnl = await api().getProfitLoss(monthStart, today);
      return {
        summary: {
          saleTotal: pnl.income,
          purchaseTotal: pnl.costs,
          expenseTotal: pnl.expenses,
          profitEstimate: pnl.result,
          supplierDue: (await api().listSuppliers()).reduce((s, x) => s + Number(x.outstandingDue ?? 0), 0),
        },
        profitLoss: pnl,
      };
    },

    async listSales(limitOrOptions: number | ListSalesOptions = 3000) {
      const options =
        typeof limitOrOptions === 'number'
          ? { limit: limitOrOptions }
          : {
              limit: limitOrOptions.limit,
              from: limitOrOptions.from,
              to: limitOrOptions.to,
              query: limitOrOptions.query,
              customerId: limitOrOptions.customerId,
              customerMobile: limitOrOptions.customerMobile,
              sortBy: limitOrOptions.sortBy,
              sortDir: limitOrOptions.sortDir,
            };
      const rows = await api().listInvoices(options);
      return enrichSalesWithNet(
        rows.map((r) => ({
          id: r.id,
          invoiceNumber: r.invoiceNumber,
          finalPayable: r.finalPayable,
          paymentChannel: r.paymentChannel,
          createdAt: r.createdAt,
          isSynced: r.isSynced,
          customerName: r.customerPayload?.name,
          customerMobile: r.customerMobile || r.customerPayload?.phone,
          customerId: r.customerPayload?.id,
          saleType: r.saleType,
          status: r.status,
          subtotal: r.subtotal,
          taxTotal: r.taxTotal,
          discountTotal: r.discountTotal,
          billDiscountPercent: r.billDiscountPercent,
          roundOff: r.roundOff,
          amountTendered: r.amountTendered,
          changeDue: r.changeDue,
          amendVersion: r.amendVersion,
          cashierName: r.cashierName,
          returnOfInvoiceId: r.returnOfInvoiceId,
          items: r.items.map((item) => ({
            lineId: item.lineId,
            productId: item.productId,
            lotId: item.lotId,
            productName: item.productName,
            batchNumber: item.batchNumber,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            mrp: item.mrp,
            discountPercent: item.discountPercent,
            discountAmount: item.discountAmount,
            netAmount: item.netAmount,
            barcode: item.barcode,
          })),
        })),
      );
    },

    async getSale(invoiceId: string) {
      const r = await api().getInvoice(invoiceId);
      const mapped = {
        id: r.id,
        invoiceNumber: r.invoiceNumber,
        finalPayable: r.finalPayable,
        paymentChannel: r.paymentChannel,
        createdAt: r.createdAt,
        isSynced: r.isSynced,
        customerName: r.customerPayload?.name,
        customerMobile: r.customerMobile || r.customerPayload?.phone,
        customerId: r.customerPayload?.id,
        saleType: r.saleType,
        status: r.status,
        subtotal: r.subtotal,
        taxTotal: r.taxTotal,
        discountTotal: r.discountTotal,
        billDiscountPercent: r.billDiscountPercent,
        roundOff: r.roundOff,
        amountTendered: r.amountTendered,
        changeDue: r.changeDue,
        amendVersion: r.amendVersion,
        cashierName: r.cashierName,
        returnOfInvoiceId: r.returnOfInvoiceId,
        items: r.items.map((item) => ({
          lineId: item.lineId,
          productId: item.productId,
          lotId: item.lotId,
          productName: item.productName,
          batchNumber: item.batchNumber,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          mrp: item.mrp,
          discountPercent: item.discountPercent,
          discountAmount: item.discountAmount,
          netAmount: item.netAmount,
          barcode: item.barcode,
        })),
      };
      const siblings = await api().listInvoices({ limit: 500 });
      const enriched = enrichSalesWithNet([
        mapped,
        ...siblings
          .filter((s) => s.id === r.id || s.returnOfInvoiceId === r.id)
          .map((s) => ({
            id: s.id,
            invoiceNumber: s.invoiceNumber,
            finalPayable: s.finalPayable,
            paymentChannel: s.paymentChannel,
            createdAt: s.createdAt,
            saleType: s.saleType,
            returnOfInvoiceId: s.returnOfInvoiceId,
          })),
      ]);
      return enriched.find((row) => row.id === r.id) ?? mapped;
    },

    async searchReturnableLinesForBilling(query: string) {
      return api().searchReturnableLines(query);
    },

    async editSale(input) {
      const customer =
        input.customerId || input.customerMobile
          ? {
              id: input.customerId || `walkin-${input.customerMobile || 'x'}`,
              name: input.customerName || 'Customer',
              mobile: input.customerMobile || '',
              email: null,
              address: null,
              city: null,
              state: null,
              pincode: null,
              previousDue: 0,
              membershipCard: null,
              loyaltyPoints: 0,
            }
          : null;

      const items = input.items.map((item, index) => {
        const qty = Math.max(1, Number(item.quantity) || 1);
        const unitPrice = Number(item.unitPrice) || 0;
        const discountPercent = Number(item.discountPercent) || 0;
        const discountAmount =
          Number(item.discountAmount) ||
          Math.round(((unitPrice * qty * discountPercent) / 100) * 100) / 100;
        const netAmount =
          Number(item.netAmount) ||
          Math.round((unitPrice * qty - discountAmount) * 100) / 100;
        return {
          lineId: item.lineId || `line-${index}-${item.lotId}`,
          productId: item.productId,
          lotId: item.lotId,
          barcode: item.barcode || '',
          productName: item.productName || '',
          productSku: '',
          company: '',
          size: '',
          color: '',
          hsnCode: '',
          batchNumber: item.batchNumber || '',
          serialNumber: '',
          priceType: 'MRP',
          boxQty: 0,
          packetQty: 0,
          pieceQty: qty,
          quantity: qty,
          purchaseRate: 0,
          mrp: Number(item.mrp) || unitPrice,
          unitPrice,
          discountPercent,
          discountAmount,
          calculatedTax: 0,
          netAmount,
          expiryDate: '',
        };
      });

      const saleType =
        input.saleType === 'CREDIT_SALE'
          ? SaleType.CREDIT_SALE
          : input.saleType === 'RETURN'
            ? SaleType.RETURN
            : SaleType.CASH_SALE;
      const payKey = (input.paymentChannel || 'CASH') as keyof typeof PaymentChannel;
      const paymentChannel = PaymentChannel[payKey] ?? PaymentChannel.CASH;

      const updated = await api().editInvoice({
        invoiceId: input.invoiceId,
        items,
        saleType,
        paymentChannel,
        customer,
        customerMobile: input.customerMobile || '',
        billDiscountPercent: input.billDiscountPercent ?? 0,
        billDiscountAmount: input.billDiscountAmount ?? 0,
        roundOff: input.roundOff ?? 0,
        amountTendered: input.amountTendered,
        remark: input.remark,
      });

      return {
        id: updated.id,
        invoiceNumber: updated.invoiceNumber,
        finalPayable: updated.finalPayable,
        paymentChannel: updated.paymentChannel,
        createdAt: updated.createdAt,
        isSynced: updated.isSynced,
        customerName: updated.customerPayload?.name,
        customerMobile: updated.customerMobile,
        saleType: updated.saleType,
        status: updated.status,
        amendVersion: updated.amendVersion,
        items: updated.items.map((item) => ({
          lineId: item.lineId,
          productId: item.productId,
          lotId: item.lotId,
          productName: item.productName,
          batchNumber: item.batchNumber,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          mrp: item.mrp,
          discountPercent: item.discountPercent,
          discountAmount: item.discountAmount,
          netAmount: item.netAmount,
          barcode: item.barcode,
        })),
      };
    },

    async listSaleEditLog(invoiceId: string) {
      const rows = await api().listSaleEditLog(invoiceId);
      return rows.map((r) => ({
        id: r.id,
        invoiceId: r.invoiceId,
        editedByName: r.editedByName,
        editedAt: r.editedAt,
        remark: r.remark,
      }));
    },
  };
}
