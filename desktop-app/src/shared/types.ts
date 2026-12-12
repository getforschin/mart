export enum PaymentChannel {
  CASH = 'CASH',
  CARD = 'CARD',
  UPI = 'UPI',
  WALLET = 'WALLET',
  CREDIT = 'CREDIT',
  MIXED = 'MIXED',
}

export enum SaleType {
  CASH_SALE = 'CASH_SALE',
  CREDIT_SALE = 'CREDIT_SALE',
  RETURN = 'RETURN',
}

export enum InvoiceStatus {
  DRAFT = 'DRAFT',
  COMPLETED = 'COMPLETED',
  RETURNED = 'RETURNED',
}

export enum OrderOriginSource {
  OFFLINE_POS = 'OFFLINE_POS',
  WEB_STOREFRONT = 'WEB_STOREFRONT',
}

export enum UserRole {
  SUPERADMIN = 'SUPERADMIN',
  MART_ADMIN = 'MART_ADMIN',
  STORE_MANAGER = 'STORE_MANAGER',
  CASHIER = 'CASHIER',
  DELIVERY_AGENT = 'DELIVERY_AGENT',
}

export interface PosConfig {
  tenantId: string;
  facilityId: string;
  facilityName: string;
  cashierId: string;
  deviceId: string;
  apiBaseUrl: string;
  taxRate: number;
  shopName: string;
}

export type {
  ReceiptPaperWidthMm,
  ReceiptPrintConnection,
  ReceiptTemplateId,
  EscposProfileId,
  ReceiptShopProfile,
  ReceiptPrintSettings,
  ReceiptTemplateMeta,
  SystemPrinterInfo,
  PrintJobResult,
  ReceiptPreviewResult,
  LabelPrintSettings,
  LabelTemplateMeta,
  LabelTemplateId,
  LabelPrintRequestItem,
  LabelJobResult,
  LabelPreviewResult,
} from './print-types';

export interface PosFacility {
  id: string;
  name: string;
  type: string;
}

export interface PosUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  facilityId: string;
  facilityName: string;
}

export interface PosSession {
  user: PosUser;
  facility: PosFacility;
  loggedInAt: string;
}

export interface PosCustomer {
  id: string;
  name: string;
  mobile: string;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  previousDue: number;
  membershipCard: string | null;
  loyaltyPoints: number;
  whatsappOptIn?: boolean;
  isSynced?: number;
}

export interface LocalProductLot {
  id: string;
  productId: string;
  productName: string;
  productSku: string;
  baseBarcode: string;
  company: string;
  size: string;
  color: string;
  hsnCode: string;
  batchNumber: string;
  costPrice: number;
  mrp: number;
  saleRate: number;
  manufactureDate: string;
  expiryDate: string;
  lotBarcode: string;
  quantityOnHand: number;
  aisleShelfLocation: string | null;
  /** Last completed sale invoice date (ISO). Null = never billed. */
  lastSoldAt?: string | null;
  /** Used to pick current catalog MRP after multi-MRP purchases. */
  updatedAt?: string;
}

export interface BarcodeResolutionResult {
  resolutionType: 'SINGLE_LOT' | 'MULTI_MRP_SELECTION' | 'COMPOSITE_LOT_DIRECT';
  productId: string;
  productName: string;
  productSku: string;
  suggestedLot: LocalProductLot | null;
  candidateLots: LocalProductLot[];
  fifoRecommendation: LocalProductLot | null;
}

export interface CartLineItem {
  lineId: string;
  productId: string;
  lotId: string;
  barcode: string;
  productName: string;
  productSku: string;
  company: string;
  size: string;
  color: string;
  hsnCode: string;
  batchNumber: string;
  serialNumber: string;
  priceType: string;
  boxQty: number;
  packetQty: number;
  pieceQty: number;
  quantity: number;
  /** Cap: stock on hand for sales, or returnable qty for returns. */
  maxQuantity?: number;
  purchaseRate: number;
  mrp: number;
  unitPrice: number;
  discountPercent: number;
  discountAmount: number;
  calculatedTax: number;
  netAmount: number;
  expiryDate: string;
}

export interface CreateInvoicePayload {
  /** When set, updates an existing DRAFT instead of creating a new invoice */
  draftId?: string | null;
  items: CartLineItem[];
  saleType: SaleType;
  paymentChannel: PaymentChannel;
  customer: PosCustomer | null;
  customerMobile: string;
  employeeName: string;
  /** @deprecated coupons removed from POS — kept for draft compatibility */
  couponCode?: string;
  /** @deprecated redeem removed from POS */
  redeemAmount?: number;
  billDiscountPercent: number;
  billDiscountAmount: number;
  roundOff: number;
  amountTendered?: number;
  returnOfInvoiceId?: string | null;
  status: InvoiceStatus;
}

export interface EditInvoicePayload {
  invoiceId: string;
  items: CartLineItem[];
  saleType: SaleType;
  paymentChannel: PaymentChannel;
  customer: PosCustomer | null;
  customerMobile: string;
  billDiscountPercent: number;
  billDiscountAmount: number;
  roundOff: number;
  amountTendered?: number;
  remark?: string;
}

export interface ListInvoicesOptions {
  limit?: number;
  from?: string;
  to?: string;
  query?: string;
  customerId?: string;
  customerMobile?: string;
  sortBy?: 'createdAt' | 'finalPayable' | 'invoiceNumber';
  sortDir?: 'asc' | 'desc';
  status?: InvoiceStatus | 'ALL';
}

export interface SaleEditLogEntry {
  id: string;
  invoiceId: string;
  editedByUserId: string;
  editedByName: string;
  editedAt: string;
  remark: string | null;
  beforeJson: string;
  afterJson: string;
  stockDeltaJson: string;
}

export interface LocalOrderInvoice {
  id: string;
  invoiceNumber: string;
  tenantId: string;
  facilityId: string;
  cashierId: string;
  cashierName: string;
  saleType: SaleType;
  status: InvoiceStatus;
  customerPayload: Record<string, string>;
  customerMobile: string;
  subtotal: number;
  taxableValue: number;
  taxTotal: number;
  discountTotal: number;
  redeemAmount: number;
  grossSale: number;
  roundOff: number;
  finalPayable: number;
  paymentChannel: PaymentChannel;
  originSource: OrderOriginSource;
  couponCode: string | null;
  billDiscountPercent: number;
  amountTendered: number;
  changeDue: number;
  returnOfInvoiceId: string | null;
  isSynced: number;
  amendVersion: number;
  syncClientEventId: string | null;
  createdAt: string;
  items: CartLineItem[];
}

export type StocktakeStatus = 'IN_PROGRESS' | 'COMMITTED' | 'CANCELLED';

export interface LocalStocktakeLine {
  id: string;
  sessionId: string;
  productId: string;
  lotId: string;
  productName?: string;
  batchNumber?: string;
  expectedQty: number;
  countedQty: number | null;
  remark: string | null;
}

export interface LocalStocktakeSession {
  id: string;
  tenantId: string;
  facilityId: string;
  startedBy: string;
  status: StocktakeStatus;
  remark: string | null;
  committedAt: string | null;
  isSynced: number;
  createdAt: string;
  updatedAt: string;
  lines: LocalStocktakeLine[];
}

export interface LocalAttendanceRecord {
  id: string;
  tenantId: string;
  userId: string;
  facilityId: string;
  clockIn: string;
  clockOut: string | null;
  biometricSignatureHash: string;
  isSynced: number;
}

export interface SyncPendingCounts {
  bills: number;
  customers: number;
  purchases: number;
  stock: number;
  attendance: number;
}

export interface SyncStatusEvent {
  timestamp: string;
  online: boolean;
  lastApiContactAt: string | null;
  lastSyncAt: string | null;
  pending: SyncPendingCounts;
  lastSynced: SyncPendingCounts;
  /** @deprecated use lastSynced.bills */
  invoicesSynced: number;
  /** @deprecated use lastSynced.attendance */
  attendanceSynced: number;
  errors: string[];
  /** True while a background or manual sync cycle is running */
  syncing?: boolean;
}

export interface LoginRequest {
  username: string;
  password: string;
  facilityId: string;
}

export interface ProductSearchHit {
  productId: string;
  productName: string;
  productSku: string;
  baseBarcode: string;
  company: string;
  size: string;
  quantityOnHand: number;
  mrpMin: number;
  mrpMax: number;
  saleRate: number;
}

/** Sold bill line that can still be returned (RETURN mode search). */
export interface ReturnableLineHit {
  invoiceId: string;
  invoiceNumber: string;
  orderItemId: string;
  productId: string;
  lotId: string;
  productName: string;
  productSku: string;
  baseBarcode: string;
  company: string;
  size: string;
  batchNumber: string;
  mrp: number;
  unitPrice: number;
  discountPercent: number;
  discountAmount?: number;
  netAmount?: number;
  quantitySold: number;
  quantityReturned: number;
  quantityReturnable: number;
  customerName: string;
  customerMobile: string;
  customerId: string | null;
  invoiceTotal: number;
  soldAt: string;
}

export interface InventoryRow extends LocalProductLot {
  facilityId: string;
}

export interface SalesReportSummary {
  invoiceCount: number;
  salesTotal: number;
  lastHourInvoiceCount: number;
  lastHourSalesTotal: number;
}

export interface AppMetaInfo {
  version: string;
  buildDate: string;
  productName: string;
  label: string;
}

export type PosUpdateChannel = 'nsis' | 'portable' | 'unsupported';
export type PosUpdateState =
  | 'idle'
  | 'checking'
  | 'not-available'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'error';

export interface PosUpdateStatus {
  channel: PosUpdateChannel;
  state: PosUpdateState;
  currentVersion: string;
  availableVersion: string | null;
  percent: number | null;
  message: string | null;
  downloadUrl: string | null;
  mandatory: boolean;
}

export interface DiagnosticsStatus {
  logsDir: string;
  activeLogPath: string;
  errorLogPath: string;
  systemInfoPath: string;
  logFiles: Array<{ name: string; sizeBytes: number; mtime: string }>;
  sessionId: string;
}

export interface DiagnosticsBundleResult {
  ok: boolean;
  bundlePath: string;
  message: string;
}

export interface ClientLogEvent {
  level?: 'error' | 'warn' | 'info' | 'verbose';
  scope?: string;
  message: string;
  meta?: Record<string, unknown>;
}

export interface PosApi {
  getAppMeta: () => Promise<AppMetaInfo>;
  getConfig: () => Promise<PosConfig>;
  getFacilities: () => Promise<PosFacility[]>;
  login: (credentials: LoginRequest) => Promise<PosSession>;
  logout: () => Promise<void>;
  getSession: () => Promise<PosSession | null>;
  lookupCustomerByMobile: (mobile: string) => Promise<PosCustomer | null>;
  searchCustomers: (query: string) => Promise<PosCustomer[]>;
  upsertCustomer: (input: {
    id?: string;
    name: string;
    mobile: string;
    email?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    pincode?: string | null;
    whatsappOptIn?: boolean;
  }) => Promise<PosCustomer>;
  resolveBarcode: (barcode: string) => Promise<BarcodeResolutionResult>;
  searchProducts: (query: string) => Promise<ProductSearchHit[]>;
  searchReturnableLines: (query: string) => Promise<ReturnableLineHit[]>;
  previewNextInvoiceNumber: () => Promise<string>;
  listInventory: (
    query?: string,
    options?: { inStockOnly?: boolean; sortBy?: 'name' | 'mrp' | 'qty' },
  ) => Promise<InventoryRow[]>;
  listInvoices: (limitOrOptions?: number | ListInvoicesOptions) => Promise<LocalOrderInvoice[]>;
  listDraftInvoices: () => Promise<LocalOrderInvoice[]>;
  getInvoice: (invoiceId: string) => Promise<LocalOrderInvoice>;
  editInvoice: (payload: EditInvoicePayload) => Promise<LocalOrderInvoice>;
  listSaleEditLog: (invoiceId: string) => Promise<SaleEditLogEntry[]>;
  deleteDraftInvoice: (invoiceId: string) => Promise<void>;
  getSalesReportSummary: () => Promise<SalesReportSummary>;
  createInvoice: (payload: CreateInvoicePayload) => Promise<LocalOrderInvoice>;
  getUnsyncedInvoices: () => Promise<LocalOrderInvoice[]>;
  getUnsyncedAttendance: () => Promise<LocalAttendanceRecord[]>;
  getPendingSyncCounts: () => Promise<SyncPendingCounts>;
  getSyncMeta: () => Promise<{ lastApiContactAt: string | null; lastSyncAt: string | null }>;
  listAllCustomers: (query?: string) => Promise<PosCustomer[]>;
  listSuppliers: () => Promise<
    Array<{
      id: string;
      name: string;
      mobile: string | null;
      email: string | null;
      gstin: string | null;
      outstandingDue: number;
    }>
  >;
  upsertSupplier: (input: {
    id?: string;
    name: string;
    mobile?: string;
    email?: string;
    gstin?: string;
  }) => Promise<{
    id: string;
    name: string;
    mobile: string | null;
    email: string | null;
    gstin: string | null;
    outstandingDue: number;
  }>;
  listPurchases: () => Promise<Array<Record<string, unknown>>>;
  createPurchase: (input: {
    supplierId: string;
    invoiceNumber?: string;
    invoiceDate: string;
    remark?: string;
    paidAmount?: number;
    paymentMode?: string;
    items: Array<{
      productId?: string;
      productName: string;
      barcode?: string;
      sku?: string;
      quantity: number;
      purchaseRate: number;
      mrp: number;
      saleRate: number;
      gstPercent?: number;
      isNewProduct?: boolean;
    }>;
  }) => Promise<Record<string, unknown>>;
  createPurchaseReturn: (input: {
    supplierId: string;
    debitNoteNumber?: string;
    returnDate: string;
    remark?: string;
    items: Array<{
      productId?: string;
      productName: string;
      barcode?: string;
      sku?: string;
      quantity: number;
      purchaseRate: number;
      mrp: number;
      saleRate?: number;
    }>;
  }) => Promise<Record<string, unknown>>;
  updatePurchase: (
    purchaseId: string,
    input: {
      supplierId?: string;
      invoiceNumber?: string | null;
      invoiceDate?: string;
      remark?: string | null;
      paidAmount?: number;
      paymentMode?: string;
      items: Array<{
        productId?: string;
        productName: string;
        barcode?: string;
        sku?: string;
        quantity: number;
        purchaseRate: number;
        mrp: number;
        saleRate: number;
        gstPercent?: number;
        isNewProduct?: boolean;
      }>;
    },
  ) => Promise<Record<string, unknown>>;
  getProductPurchaseHistory: (
    productId: string,
    filters?: { from?: string; to?: string; supplierId?: string; facilityId?: string },
  ) => Promise<Array<Record<string, unknown>>>;
  dumpStock: (input: {
    productId: string;
    lotId: string;
    quantity: number;
    remark?: string;
  }) => Promise<void>;
  correctStock: (input: {
    productId: string;
    lotId: string;
    newQuantity: number;
    remark?: string;
  }) => Promise<void>;
  paySupplier: (input: {
    supplierId: string;
    amount: number;
    paymentMode: string;
    entryDate: string;
    remark?: string;
  }) => Promise<{ outstandingDue: number; paymentId: string }>;
  createExpense: (input: {
    expenseDate: string;
    amount: number;
    purpose: string;
    category?: string;
    paymentMode?: string;
    payee?: string;
    notes?: string;
  }) => Promise<Record<string, unknown>>;
  listExpenses: (from?: string, to?: string) => Promise<Array<Record<string, unknown>>>;
  listExpenseSchedules: () => Promise<Array<Record<string, unknown>>>;
  upsertExpenseSchedule: (input: {
    id?: string;
    purpose: string;
    amount: number;
    dayOfMonth: number;
    category?: string;
    paymentMode?: string;
    payee?: string;
    notes?: string;
    isActive?: boolean;
  }) => Promise<Record<string, unknown>>;
  runExpenseSchedules: (asOf?: string) => Promise<{ posted: number }>;
  getProfitLoss: (from: string, to: string) => Promise<Record<string, unknown>>;
  startStocktake: (remark?: string) => Promise<LocalStocktakeSession>;
  listStocktakeSessions: () => Promise<LocalStocktakeSession[]>;
  getStocktakeSession: (sessionId: string) => Promise<LocalStocktakeSession>;
  updateStocktakeCount: (input: {
    sessionId: string;
    lotId: string;
    countedQty: number;
    remark?: string;
  }) => Promise<LocalStocktakeSession>;
  commitStocktake: (sessionId: string) => Promise<LocalStocktakeSession>;
  cancelStocktake: (sessionId: string) => Promise<LocalStocktakeSession>;
  getDashboardSnapshot: () => Promise<Record<string, unknown>>;
  listDeadStock: (idleDays?: number) => Promise<{
    idleDays: number;
    candidates: Array<Record<string, unknown>>;
    deadWithStock: Array<Record<string, unknown>>;
    discarded: Array<Record<string, unknown>>;
    summary: { candidates: number; deadWithStock: number; discarded: number };
  }>;
  discardProduct: (productId: string, reason?: string) => Promise<Record<string, unknown>>;
  restoreProduct: (productId: string) => Promise<Record<string, unknown>>;
  printReceipt: (invoiceId: string) => Promise<import('./print-types').PrintJobResult>;
  getReceiptPrintSettings: () => Promise<import('./print-types').ReceiptPrintSettings>;
  saveReceiptPrintSettings: (
    input: Partial<import('./print-types').ReceiptPrintSettings>,
  ) => Promise<import('./print-types').ReceiptPrintSettings>;
  /** Save only this terminal's printer connection — keeps central format fields. */
  saveReceiptConnectionSettings: (
    input: Partial<import('./print-types').ReceiptPrintSettings>,
  ) => Promise<import('./print-types').ReceiptPrintSettings>;
  getReceiptFormatSyncMeta: () => Promise<{
    syncedAt: string | null;
    updatedAt: string | null;
    updatedByUserId: string | null;
  }>;
  refreshReceiptFormatFromCentral: () => Promise<{
    settings: import('./print-types').ReceiptPrintSettings;
    syncMeta: {
      syncedAt: string | null;
      updatedAt: string | null;
      updatedByUserId: string | null;
    };
  }>;
  pushReceiptFormatToCentral: (
    input: Partial<import('./print-types').ReceiptPrintSettings>,
  ) => Promise<{
    settings: import('./print-types').ReceiptPrintSettings;
    syncMeta: {
      syncedAt: string | null;
      updatedAt: string | null;
      updatedByUserId: string | null;
    };
  }>;
  listReceiptTemplates: () => Promise<import('./print-types').ReceiptTemplateMeta[]>;
  getAppearanceSettings: () => Promise<{
    colorScheme: 'light' | 'dark';
    updatedAt: string | null;
    updatedByUserId: string | null;
  }>;
  updateAppearanceSettings: (input: {
    colorScheme: 'light' | 'dark';
  }) => Promise<{
    colorScheme: 'light' | 'dark';
    updatedAt: string | null;
    updatedByUserId: string | null;
  }>;
  listSystemPrinters: () => Promise<import('./print-types').SystemPrinterInfo[]>;
  previewReceipt: (invoiceId: string) => Promise<import('./print-types').ReceiptPreviewResult>;
  previewReceiptSample: (
    settings?: Partial<import('./print-types').ReceiptPrintSettings>,
  ) => Promise<import('./print-types').ReceiptPreviewResult>;
  printTestReceipt: () => Promise<import('./print-types').PrintJobResult>;
  getLabelPrintSettings: () => Promise<import('./print-types').LabelPrintSettings>;
  saveLabelPrintSettings: (
    input: Partial<import('./print-types').LabelPrintSettings>,
  ) => Promise<import('./print-types').LabelPrintSettings>;
  listLabelTemplates: () => Promise<import('./print-types').LabelTemplateMeta[]>;
  previewLabel: (lotId: string) => Promise<import('./print-types').LabelPreviewResult>;
  previewLabelSample: (
    settings?: Partial<import('./print-types').LabelPrintSettings>,
  ) => Promise<import('./print-types').LabelPreviewResult>;
  printLabels: (
    items: import('./print-types').LabelPrintRequestItem[],
  ) => Promise<import('./print-types').LabelJobResult>;
  printTestLabel: () => Promise<import('./print-types').LabelJobResult>;
  generateProductBarcode: (input: {
    productId?: string;
    lotId?: string;
    assign?: boolean;
  }) => Promise<{ barcode: string; productId: string | null; assignedLots: number }>;
  onSyncStatus: (callback: (event: SyncStatusEvent) => void) => () => void;
  getUpdateStatus: () => Promise<PosUpdateStatus>;
  checkForUpdates: () => Promise<PosUpdateStatus>;
  quitAndInstallUpdate: () => Promise<{ ok: boolean; reason?: string }>;
  onUpdateStatus: (callback: (event: PosUpdateStatus) => void) => () => void;
  /** Optional health probe — do not call on billing hot path */
  checkConnectivity: () => Promise<boolean>;
  /** Push local outbox + pull central changes now (background; does not block billing) */
  requestManualSync: () => Promise<{ started: boolean; reason?: string }>;
  /** Support diagnostics — log paths / sizes for this PC */
  getDiagnosticsStatus: () => Promise<DiagnosticsStatus>;
  /** Export rotating logs + system-info.json into a folder the client can send */
  exportDiagnosticsBundle: () => Promise<DiagnosticsBundleResult>;
  /** Open the live logs folder in the OS file manager */
  openLogsFolder: () => Promise<{ ok: boolean; path: string; message: string }>;
  /** Renderer → main file logger (for UI errors/verbose) */
  logClientEvent: (input: ClientLogEvent) => Promise<void>;
}

declare global {
  interface Window {
    posApi?: PosApi;
  }
}

export {};
