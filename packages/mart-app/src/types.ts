export type MartModule =
  | 'dashboard'
  | 'billing'
  | 'customers'
  | 'suppliers'
  | 'purchases'
  | 'expenses'
  | 'stock'
  | 'packing'
  | 'products'
  | 'deadStock'
  | 'sales'
  | 'reports'
  | 'expiry'
  | 'whatsapp'
  | 'support'
  | 'printers'
  | 'downloads'
  | 'help';

export type SupportTicketCategory =
  | 'SUGGESTION'
  | 'BUG'
  | 'FEATURE'
  | 'COMPLAINT'
  | 'OTHER';

export type SupportTicketPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export type SupportTicketStatus =
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'WAITING_ON_CLIENT'
  | 'RESOLVED'
  | 'CLOSED';

export interface MartSupportTicket {
  id: string;
  tenantId: string;
  tenantName?: string | null;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  subject: string;
  createdByUserId: string;
  createdByName: string;
  createdByRole: string;
  assigneeUserId: string | null;
  assigneeName: string | null;
  closedAt: string | null;
  closedByUserId: string | null;
  closeNote: string | null;
  lastActivityAt: string | null;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
}

export interface MartSupportMessage {
  id: string;
  ticketId: string;
  authorUserId: string;
  authorName: string;
  authorRole: string;
  body: string;
  isInternal: boolean;
  createdAt: string;
}

export interface MartSupportTicketDetail extends MartSupportTicket {
  messages: MartSupportMessage[];
}

export interface MartSupportStats {
  open: number;
  inProgress: number;
  waitingOnClient: number;
  resolved: number;
  closed: number;
  total: number;
}

export interface CreateSupportTicketInput {
  category: SupportTicketCategory;
  priority?: SupportTicketPriority;
  subject: string;
  body: string;
}

export interface ListSupportTicketsOptions {
  status?: SupportTicketStatus;
  category?: SupportTicketCategory;
  query?: string;
  allTenants?: boolean;
  filterTenantId?: string;
}

export type MartProductKind = 'STANDARD' | 'BULK' | 'PACK';

export interface MartFacility {
  id: string;
  name: string;
  type: 'WAREHOUSE' | 'RETAIL_STORE' | string;
}

export interface MartPackingOrderLine {
  id: string;
  direction: 'IN' | 'OUT';
  productId: string;
  lotId: string;
  quantity: number;
  unitCost: number;
}

export interface MartPackingOrder {
  id: string;
  facilityId: string;
  bulkProductId: string;
  status: string;
  totalBulkConsumed: number;
  remark: string | null;
  createdAt: string;
  lines: MartPackingOrderLine[];
}

export interface MartStockTransfer {
  id: string;
  fromFacilityId: string;
  toFacilityId: string;
  productId: string;
  lotId: string | null;
  quantity: number;
  status: string;
  transportDetail: string | null;
  remark: string | null;
  createdAt: string;
}

export type DeadStockLabel = 'DISCARD_CANDIDATE' | 'DEAD_WITH_STOCK' | 'DISCARDED' | 'ACTIVE';

export interface MartDeadStockRow {
  productId: string;
  productName: string;
  sku: string;
  baseBarcode: string;
  brand: string | null;
  category: string | null;
  quantityOnHand: number;
  lastSoldAt: string | null;
  idleDays: number;
  discardedAt: string | null;
  discardReason: string | null;
  label: DeadStockLabel;
}

export interface MartDeadStockReport {
  idleDays: number;
  candidates: MartDeadStockRow[];
  deadWithStock: MartDeadStockRow[];
  discarded: MartDeadStockRow[];
  summary: { candidates: number; deadWithStock: number; discarded: number };
}

export interface SyncPendingCounts {
  bills: number;
  customers: number;
  purchases: number;
  stock: number;
  attendance: number;
}

export interface SyncStatusSnapshot {
  online: boolean;
  timestamp: string;
  lastApiContactAt: string | null;
  lastSyncAt: string | null;
  pending: SyncPendingCounts;
  lastSynced: SyncPendingCounts;
  errors: string[];
  syncing?: boolean;
}

export interface MartCustomer {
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

export interface MartWhatsAppSettings {
  configured: boolean;
  featureEnabled: boolean;
  settings: {
    invoiceEnabled: boolean;
    invoiceTemplateName: string;
    marketingTemplateName: string;
    shopDisplayName: string;
    requireOptInForInvoice: boolean;
  };
  optedInCount: number;
}

/** Central thermal receipt format (tenant.metadata.receiptPrint). */
export type {
  ReceiptFormatSettings as MartReceiptPrintSettings,
  ReceiptShopProfile as MartReceiptShopProfile,
  ReceiptTemplateId as MartReceiptTemplateId,
  ReceiptPaperWidthMm as MartReceiptPaperWidthMm,
  ReceiptTemplateMeta as MartReceiptTemplateMeta,
} from './receiptFormatTypes';

export interface MartWhatsAppMessage {
  id: string;
  mobile: string;
  message: string;
  status: string;
  purpose: string;
  templateName: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface MartWhatsAppBroadcast {
  id: string;
  templateName: string;
  status: string;
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
  notes: string | null;
  createdAt: string;
}

export interface MartSupplier {
  id: string;
  name: string;
  mobile: string | null;
  email: string | null;
  gstin: string | null;
  outstandingDue?: number;
}

export interface MartProduct {
  id: string;
  name: string;
  sku: string;
  baseBarcode: string;
  brand: string | null;
  category: string | null;
  subCategory?: string | null;
  size?: string | null;
  unit?: string | null;
  hsnCode: string | null;
  gstPercent?: number;
  /** Current catalog MRP (latest purchase) — prefills Purchases. */
  mrp?: number;
  /** Current sell rate. */
  saleRate?: number;
  /** Last purchase / cost rate. */
  purchaseRate?: number;
  productKind?: MartProductKind;
  packInputProductId?: string | null;
  packInputQtyPerOutput?: number | null;
  packWastagePercent?: number;
  /** Shelf / aisle location(s) where this product is kept. */
  aisleShelfLocation?: string | null;
  /** Last completed sale invoice date (ISO). Null = never billed. */
  lastSoldAt?: string | null;
}

export interface MartStockRow {
  lotId: string;
  productId: string;
  productName: string;
  sku: string;
  batchNumber: string;
  mrp: number;
  saleRate: number;
  costPrice: number;
  quantityOnHand: number;
  lotBarcode: string;
  facilityId: string;
  expiryDate: string;
  aisleShelfLocation: string | null;
  productKind?: MartProductKind;
  unit?: string | null;
  /** Last completed sale invoice date for this product (ISO). Null = never billed. */
  lastSoldAt: string | null;
}

export interface MartPurchaseItemInput {
  /** Saved line id (only present on lines read back from a purchase). */
  id?: string;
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
}

export interface MartPurchase {
  id: string;
  facilityId: string;
  supplierId: string;
  invoiceNumber: string | null;
  invoiceDate: string;
  grandTotal: number;
  paidAmount?: number;
  dueAmount?: number;
  paymentStatus?: string;
  status: string;
  isSynced?: number;
  remark?: string | null;
  paymentMode?: string | null;
  createdAt?: string;
  updatedAt?: string;
  /** True when the bill was changed after it was first saved. */
  isEdited?: boolean;
  /** False when this device cannot edit the bill (e.g. already synced from the offline POS). */
  canEdit?: boolean;
  items?: MartPurchaseItemInput[];
}

/** One purchased line of a product, with its bill context (product purchase history report). */
export interface MartProductPurchaseHistoryRow {
  id: string;
  purchaseId: string;
  invoiceNumber: string | null;
  invoiceDate: string;
  supplierId: string;
  supplierName: string | null;
  facilityId: string;
  productId: string;
  productName: string;
  lotId?: string | null;
  quantity: number;
  purchaseRate: number;
  mrp: number;
  saleRate: number;
  lineTotal: number;
}

export interface MartProductHistoryFilters {
  from?: string;
  to?: string;
  supplierId?: string;
  facilityId?: string;
}

export interface MartExpense {
  id: string;
  expenseDate: string;
  amount: number;
  purpose: string;
  category: string;
  paymentMode?: string | null;
  payee?: string | null;
  notes?: string | null;
  isRecurringGenerated?: boolean;
}

export interface MartExpenseSchedule {
  id: string;
  purpose: string;
  category: string;
  amount: number;
  dayOfMonth: number;
  paymentMode?: string | null;
  payee?: string | null;
  notes?: string | null;
  isActive: boolean;
}

export interface MartSaleLine {
  lineId: string;
  productId: string;
  lotId: string;
  productName: string;
  batchNumber?: string;
  quantity: number;
  unitPrice: number;
  mrp?: number;
  discountPercent?: number;
  discountAmount?: number;
  netAmount: number;
  barcode?: string;
}

export interface MartSaleRow {
  id: string;
  invoiceNumber?: string;
  finalPayable: number;
  paymentChannel: string;
  createdAt: string;
  isSynced?: number;
  customerName?: string;
  customerMobile?: string;
  customerId?: string;
  saleType?: string;
  status?: string;
  subtotal?: number;
  taxTotal?: number;
  discountTotal?: number;
  billDiscountPercent?: number;
  roundOff?: number;
  amountTendered?: number;
  changeDue?: number;
  amendVersion?: number;
  cashierName?: string;
  items?: MartSaleLine[];
  /** Present on RETURN invoices that link back to an original bill. */
  returnOfInvoiceId?: string | null;
  /** Sum of linked RETURN finalPayable amounts against this sale. */
  linkedReturnTotal?: number;
  /** finalPayable − linkedReturnTotal (original bills); same as finalPayable for returns. */
  netPayable?: number;
}

export interface ListSalesOptions {
  limit?: number;
  from?: string;
  to?: string;
  query?: string;
  customerId?: string;
  customerMobile?: string;
  sortBy?: 'createdAt' | 'finalPayable' | 'invoiceNumber';
  sortDir?: 'asc' | 'desc';
  status?: string;
}

export interface EditSaleInput {
  invoiceId: string;
  saleType: 'CASH_SALE' | 'CREDIT_SALE' | 'RETURN';
  paymentChannel: string;
  customerName?: string;
  customerMobile?: string;
  customerId?: string;
  billDiscountPercent?: number;
  billDiscountAmount?: number;
  roundOff?: number;
  amountTendered?: number;
  remark?: string;
  items: Array<{
    lineId?: string;
    productId: string;
    lotId: string;
    productName?: string;
    batchNumber?: string;
    barcode?: string;
    quantity: number;
    unitPrice: number;
    mrp?: number;
    discountPercent?: number;
    discountAmount?: number;
    netAmount?: number;
  }>;
}

export interface MartSaleEditLog {
  id: string;
  invoiceId: string;
  editedByName: string;
  editedAt: string;
  remark: string | null;
}

export interface MartDashboardHourlyPoint {
  hour: number;
  label: string;
  orders: number;
  sales: number;
}

export interface MartDashboardPaymentMix {
  channel: string;
  amount: number;
}

export interface MartDashboardLowStockItem {
  productId: string;
  productName: string;
  sku: string;
  quantityOnHand: number;
  minStock: number;
}

export interface MartDashboard {
  totalProducts?: number;
  productCount?: number;
  totalCustomers?: number;
  customerCount?: number;
  totalSales?: number;
  salesTotal?: number;
  todayNetSales?: number;
  lowStockCount?: number;
  outOfStockCount?: number;
  todayInvoiceCount?: number;
  todayOrderCount?: number;
  newCustomersThisMonth?: number;
  discountTotalToday?: number;
  stockValueAtCost?: number;
  todayHourlyOrders?: MartDashboardHourlyPoint[];
  paymentMixToday?: MartDashboardPaymentMix[];
  lowStockItems?: MartDashboardLowStockItem[];
  recentSales?: Array<{
    id: string;
    invoiceNumber?: string | null;
    finalPayable: number;
    paymentChannel: string;
    createdAt: string;
    customerMobile?: string | null;
  }>;
  [key: string]: unknown;
}

export interface MartStocktakeLine {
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

export interface MartStocktakeSession {
  id: string;
  tenantId?: string;
  facilityId: string;
  startedBy?: string;
  status: 'IN_PROGRESS' | 'COMMITTED' | 'CANCELLED' | string;
  remark: string | null;
  committedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
  lines: MartStocktakeLine[];
}

export interface MartExpiryAlert {
  lotId: string;
  productName: string;
  batchNumber: string;
  expiryDate: string;
  daysUntilExpiry: number;
  quantityOnHand: number;
  priority: string;
  recommendedAction: string;
}

export interface MartExpiryDashboard {
  criticalAlerts: MartExpiryAlert[];
  warningAlerts: MartExpiryAlert[];
  totalLotsScanned: number;
  generatedAt: string;
}

export interface MartSessionInfo {
  displayName: string;
  facilityName: string;
  role?: string;
  /** Tenant id when known (used for per-client preference keys). */
  tenantId?: string;
}

export type { MartColorScheme, MartAppearanceSettings } from './appearance';

/** Staff / operator account for help and admin lists. */
export interface MartOperator {
  id: string;
  fullName: string;
  role: string;
  username?: string | null;
  email?: string;
  isActive?: boolean;
}

export interface CreateCustomerInput {
  id?: string;
  name: string;
  mobile: string;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  whatsappOptIn?: boolean;
}

export interface CreatePurchaseInput {
  supplierId: string;
  invoiceNumber?: string;
  invoiceDate: string;
  remark?: string;
  paidAmount?: number;
  paymentMode?: string;
  /** Receive stock into this facility (Warehouse or Store). Defaults to session facility. */
  facilityId?: string;
  items: MartPurchaseItemInput[];
}

/** Edit a saved purchase. Lines are replaced as a whole; omitted header fields are kept. */
export interface UpdatePurchaseInput {
  supplierId?: string;
  invoiceNumber?: string | null;
  invoiceDate?: string;
  remark?: string | null;
  paidAmount?: number;
  paymentMode?: string;
  facilityId?: string;
  items: MartPurchaseItemInput[];
}

/** Goods sent back to a supplier (debit note). Stock of the exact MRP + cost lot goes down. */
export interface CreatePurchaseReturnInput {
  supplierId: string;
  debitNoteNumber?: string;
  returnDate: string;
  remark?: string;
  facilityId?: string;
  items: MartPurchaseItemInput[];
}

/** Lot stock split across warehouse vs retail store. */
export interface MartLocationStockRow {
  lotId: string;
  productId: string;
  productName: string;
  sku: string;
  lotBarcode: string;
  batchNumber: string;
  mrp: number;
  /** Lot / catalog sell price (falls back to MRP when unset). */
  saleRate: number;
  costPrice: number;
  warehouseQty: number;
  storeQty: number;
  totalQty: number;
  warehouseFacilityId: string | null;
  storeFacilityId: string | null;
  productKind?: MartProductKind;
  expiryDate?: string | null;
  lastSoldAt?: string | null;
  aisleShelfLocation?: string | null;
}

export interface StockDumpInput {
  productId: string;
  lotId: string;
  quantity: number;
  remark?: string;
}

export interface StockCorrectInput {
  productId: string;
  lotId: string;
  newQuantity: number;
  remark?: string;
}

export interface CreateSaleInput {
  customerName?: string;
  customerMobile?: string;
  customerId?: string;
  paymentChannel: string;
  discountTotal?: number;
  saleType?: 'CASH_SALE' | 'CREDIT_SALE' | 'RETURN';
  returnOfInvoiceId?: string;
  /** Cash given by customer (cash sales); used to compute change/return. */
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
}

export interface MartBarcodeLot {
  id: string;
  productId: string;
  batchNumber: string;
  costPrice: number;
  mrp: number;
  saleRate?: number;
  manufactureDate: string;
  expiryDate: string;
  lotBarcode: string;
  quantityOnHand: number;
  aisleShelfLocation: string | null;
  company?: string;
  size?: string;
  color?: string;
  hsnCode?: string;
}

export interface MartBarcodeResolution {
  resolutionType: 'SINGLE_LOT' | 'MULTI_MRP_SELECTION' | 'COMPOSITE_LOT_DIRECT';
  productId: string;
  productName: string;
  productSku: string;
  suggestedLot: MartBarcodeLot | null;
  candidateLots: MartBarcodeLot[];
  fifoRecommendation: MartBarcodeLot | null;
}

/** Autofill draft from catalog or public barcode databases (Purchases / Products). */
export interface MartBarcodeLookup {
  found: boolean;
  source: 'local' | 'openfoodfacts' | 'openproducts' | 'openbeauty' | null;
  barcode: string;
  productId?: string;
  name?: string;
  brand?: string;
  category?: string;
  sku?: string;
  imageUrl?: string;
  mrp?: number | null;
  saleRate?: number | null;
  purchaseRate?: number | null;
  hsnCode?: string | null;
  gstPercent?: number | null;
  unit?: string | null;
  message?: string;
}

export interface MartProductSearchHit {
  productId: string;
  productName: string;
  productSku: string;
  baseBarcode: string;
  quantityOnHand: number;
  mrpMin: number;
  mrpMax: number;
  saleRateMin: number;
  saleRateMax: number;
  company?: string;
}

/** Sold bill line that can still be returned (RETURN mode search). */
export interface MartReturnableLineHit {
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

export const EMPTY_PENDING: SyncPendingCounts = {
  bills: 0,
  customers: 0,
  purchases: 0,
  stock: 0,
  attendance: 0,
};

export const MODULE_LABELS: Record<MartModule, string> = {
  dashboard: 'Dashboard',
  billing: 'Sale / Billing',
  customers: 'Customers',
  suppliers: 'Suppliers',
  purchases: 'Purchases',
  expenses: 'Expenses',
  stock: 'Stock',
  packing: 'Packing',
  products: 'Products',
  deadStock: 'Unused items',
  sales: 'Sales',
  reports: 'Reports',
  expiry: 'Expiry',
  whatsapp: 'WhatsApp',
  support: 'Support',
  printers: 'Printers',
  downloads: 'POS Downloads',
  help: 'Help',
};
