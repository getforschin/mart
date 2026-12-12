import type {
  CreateCustomerInput,
  CreatePurchaseInput,
  UpdatePurchaseInput,
  CreatePurchaseReturnInput,
  CreateSaleInput,
  EditSaleInput,
  ListSalesOptions,
  MartBarcodeLookup,
  MartBarcodeResolution,
  MartCustomer,
  MartDashboard,
  MartDeadStockReport,
  MartExpiryDashboard,
  MartProduct,
  MartProductSearchHit,
  MartProductHistoryFilters,
  MartProductPurchaseHistoryRow,
  MartPurchase,
  MartSaleEditLog,
  MartSaleRow,
  MartSessionInfo,
  MartStockRow,
  MartSupplier,
  MartStocktakeSession,
  MartExpense,
  MartExpenseSchedule,
  MartFacility,
  MartLocationStockRow,
  MartPackingOrder,
  MartProductKind,
  MartStockTransfer,
  MartWhatsAppBroadcast,
  MartWhatsAppMessage,
  MartWhatsAppSettings,
  MartAppearanceSettings,
  MartColorScheme,
  MartReceiptPrintSettings,
  MartReceiptTemplateMeta,
  MartSupportTicket,
  MartSupportTicketDetail,
  MartSupportStats,
  MartOperator,
  CreateSupportTicketInput,
  ListSupportTicketsOptions,
  SupportTicketStatus,
  StockCorrectInput,
  StockDumpInput,
  SyncStatusSnapshot,
} from './types';

/** Runtime data access — online (HTTP) or offline (SQLite/IPC). */
export interface DataPort {
  mode: 'online' | 'offline';
  getSessionInfo(): Promise<MartSessionInfo | null>;
  /** Online: staff users from central DB (for Help roles list). */
  listOperators?(): Promise<MartOperator[]>;
  getSyncStatus(): Promise<SyncStatusSnapshot>;
  subscribeSyncStatus?(callback: (status: SyncStatusSnapshot) => void): () => void;
  /** Offline POS: push outbox + pull central (background). Online admin: no-op or refresh. */
  requestManualSync?(): Promise<{ started: boolean; reason?: string }>;

  getDashboard(): Promise<MartDashboard>;
  getExpiry(): Promise<MartExpiryDashboard>;

  listCustomers(query?: string): Promise<MartCustomer[]>;
  saveCustomer(input: CreateCustomerInput): Promise<MartCustomer>;

  listSuppliers(): Promise<MartSupplier[]>;
  saveSupplier(input: {
    id?: string;
    name: string;
    mobile?: string;
    email?: string;
    gstin?: string;
  }): Promise<MartSupplier>;

  listProducts(query?: string): Promise<MartProduct[]>;
  saveProduct(input: {
    id?: string;
    name: string;
    sku: string;
    baseBarcode: string;
    brand?: string;
    category?: string;
    hsnCode?: string;
    unit?: string;
    productKind?: MartProductKind;
    packInputProductId?: string | null;
    packInputQtyPerOutput?: number | null;
    packWastagePercent?: number;
    mrp?: number;
    saleRate?: number;
  }): Promise<MartProduct>;
  /** Autofill product fields from Mart catalog or public barcode DB. */
  lookupBarcodeProduct?(barcode: string): Promise<MartBarcodeLookup>;
  listFacilities?(): Promise<MartFacility[]>;

  listDeadStock?(idleDays?: number): Promise<MartDeadStockReport>;
  discardProduct?(productId: string, reason?: string): Promise<MartProduct & {
    isActive?: boolean;
    discardedAt?: string | null;
    discardReason?: string | null;
  }>;
  restoreProduct?(productId: string): Promise<MartProduct & {
    isActive?: boolean;
    discardedAt?: string | null;
    discardReason?: string | null;
  }>;

  listStock(query?: string, options?: { forceRefresh?: boolean }): Promise<MartStockRow[]>;
  /** List stock at a specific facility (packing / transfer). Falls back to session facility. */
  listStockAtFacility?(
    facilityId: string,
    query?: string,
    options?: { forceRefresh?: boolean },
  ): Promise<MartStockRow[]>;
  /** All facilities — used for warehouse vs store locations pivot. */
  listStockAll?(query?: string, options?: { forceRefresh?: boolean }): Promise<MartStockRow[]>;
  /** Aggregated warehouse / store qty per lot. */
  listLocationStock?(
    query?: string,
    options?: { forceRefresh?: boolean },
  ): Promise<MartLocationStockRow[]>;
  /**
   * Online web: warm/refresh the stock catalog (memory + IndexedDB) for instant item search.
   * Resolves after the network fetch and durable IndexedDB write finish.
   * Safe to call often — dedupes in-flight fetches.
   */
  prefetchStockCatalog?(options?: { force?: boolean }): Promise<void>;
  /** Drop cached stock so the next list/search hits the network. */
  invalidateStockCatalog?(): void;
  dumpStock(input: StockDumpInput): Promise<void>;
  correctStock(input: StockCorrectInput): Promise<void>;
  startStocktake?(remark?: string): Promise<MartStocktakeSession>;
  listStocktakes?(): Promise<MartStocktakeSession[]>;
  getStocktake?(sessionId: string): Promise<MartStocktakeSession>;
  updateStocktakeCount?(input: {
    sessionId: string;
    lotId: string;
    countedQty: number;
    remark?: string;
  }): Promise<MartStocktakeSession>;
  commitStocktake?(sessionId: string): Promise<MartStocktakeSession>;
  cancelStocktake?(sessionId: string): Promise<MartStocktakeSession>;

  listPackingOrders?(facilityId?: string): Promise<MartPackingOrder[]>;
  createPacking?(input: {
    facilityId: string;
    bulkProductId: string;
    bulkLotId?: string;
    outputs: Array<{ productId: string; quantity: number; mrp?: number; saleRate?: number }>;
    remark?: string;
  }): Promise<MartPackingOrder>;

  listTransfers?(): Promise<MartStockTransfer[]>;
  createTransfer?(input: {
    fromFacilityId: string;
    toFacilityId: string;
    productId: string;
    lotId: string;
    quantity: number;
    transportDetail?: string;
    remark?: string;
  }): Promise<MartStockTransfer>;

  listPurchases(): Promise<MartPurchase[]>;
  createPurchase(input: CreatePurchaseInput): Promise<MartPurchase>;
  /**
   * Edit a saved purchase (qty / rates / paid). Stock, supplier due and ledger are reversed and
   * re-applied; refused when the edit would remove units that were already sold or moved.
   */
  updatePurchase?(purchaseId: string, input: UpdatePurchaseInput): Promise<MartPurchase>;
  /** Debit note: return goods to a supplier (stock and supplier due go down). Rows come back from listPurchases with status RETURNED. */
  createPurchaseReturn?(input: CreatePurchaseReturnInput): Promise<MartPurchase>;
  /** Every purchased line of one product, newest first (product purchase history). */
  getProductPurchaseHistory?(
    productId: string,
    filters?: MartProductHistoryFilters,
  ): Promise<MartProductPurchaseHistoryRow[]>;
  paySupplier?(input: {
    supplierId: string;
    amount: number;
    paymentMode: string;
    entryDate: string;
    remark?: string;
  }): Promise<{ outstandingDue: number }>;
  getSupplierLedger?(supplierId: string): Promise<Record<string, unknown>>;

  listExpenses?(from?: string, to?: string): Promise<MartExpense[]>;
  createExpense?(input: {
    expenseDate: string;
    amount: number;
    purpose: string;
    category?: string;
    paymentMode?: string;
    payee?: string;
    notes?: string;
  }): Promise<MartExpense>;
  listExpenseSchedules?(): Promise<MartExpenseSchedule[]>;
  upsertExpenseSchedule?(input: {
    id?: string;
    purpose: string;
    amount: number;
    dayOfMonth: number;
    category?: string;
    paymentMode?: string;
    payee?: string;
    notes?: string;
    isActive?: boolean;
  }): Promise<MartExpenseSchedule>;
  runExpenseSchedules?(asOf?: string): Promise<{ posted: number | MartExpense[] }>;
  getProfitLoss?(from: string, to: string): Promise<Record<string, unknown>>;

  listSales(limitOrOptions?: number | ListSalesOptions): Promise<MartSaleRow[]>;
  getSale?(invoiceId: string): Promise<MartSaleRow>;
  createSale?(input: CreateSaleInput): Promise<MartSaleRow>;
  editSale?(input: EditSaleInput): Promise<MartSaleRow>;
  listSaleEditLog?(invoiceId: string): Promise<MartSaleEditLog[]>;

  /** POS-parity helpers for billing (optional — online port implements these). */
  resolveBarcode?(barcode: string): Promise<MartBarcodeResolution>;
  searchProductsForBilling?(query: string): Promise<MartProductSearchHit[]>;
  /** RETURN mode: search previously sold lines still returnable. */
  searchReturnableLinesForBilling?(
    query: string,
  ): Promise<import('./types').MartReturnableLineHit[]>;

  getReports(): Promise<Record<string, unknown>>;

  /** WhatsApp Cloud API admin (online only). */
  getWhatsAppSettings?(): Promise<MartWhatsAppSettings>;
  updateWhatsAppSettings?(input: {
    enableWhatsApp?: boolean;
    invoiceEnabled?: boolean;
    invoiceTemplateName?: string;
    marketingTemplateName?: string;
    shopDisplayName?: string;
    requireOptInForInvoice?: boolean;
  }): Promise<MartWhatsAppSettings>;
  listWhatsAppMessages?(limit?: number): Promise<MartWhatsAppMessage[]>;
  sendWhatsApp?(input: {
    mobile: string;
    message?: string;
    templateName?: string;
    templateParams?: string[];
  }): Promise<MartWhatsAppMessage>;
  listWhatsAppBroadcasts?(): Promise<MartWhatsAppBroadcast[]>;
  createWhatsAppBroadcast?(input: {
    templateName?: string;
    templateParams?: string[];
    notes?: string;
  }): Promise<MartWhatsAppBroadcast>;
  cancelWhatsAppBroadcast?(broadcastId: string): Promise<MartWhatsAppBroadcast>;

  /** Central receipt print format (online; shared by web + POS). */
  getReceiptPrintSettings?(): Promise<MartReceiptPrintSettings>;
  updateReceiptPrintSettings?(input: {
    paperWidthMm?: 58 | 80;
    templateId?: 'gst-classic' | 'compact-58' | 'upi-fast-pay';
    shopProfile?: Partial<MartReceiptPrintSettings['shopProfile']>;
  }): Promise<MartReceiptPrintSettings>;
  listReceiptPrintTemplates?(): Promise<MartReceiptTemplateMeta[]>;

  /** Tenant light/dark appearance (persists across login for this client). */
  getAppearanceSettings?(): Promise<MartAppearanceSettings>;
  updateAppearanceSettings?(input: {
    colorScheme: MartColorScheme;
  }): Promise<MartAppearanceSettings>;

  /** Support tickets (online admin only). */
  listSupportTickets?(options?: ListSupportTicketsOptions): Promise<MartSupportTicket[]>;
  getSupportTicket?(ticketId: string): Promise<MartSupportTicketDetail>;
  createSupportTicket?(input: CreateSupportTicketInput): Promise<MartSupportTicketDetail>;
  replySupportTicket?(ticketId: string, body: string): Promise<MartSupportTicketDetail>;
  updateSupportTicketStatus?(
    ticketId: string,
    status: SupportTicketStatus,
    closeNote?: string,
  ): Promise<MartSupportTicketDetail>;
  getSupportStats?(allTenants?: boolean): Promise<MartSupportStats>;
}
