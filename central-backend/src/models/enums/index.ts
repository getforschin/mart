export enum TenantStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  PROVISIONING = 'PROVISIONING',
  DECOMMISSIONED = 'DECOMMISSIONED',
}

export enum UserRole {
  SUPERADMIN = 'SUPERADMIN',
  MART_ADMIN = 'MART_ADMIN',
  STORE_MANAGER = 'STORE_MANAGER',
  CASHIER = 'CASHIER',
  DELIVERY_AGENT = 'DELIVERY_AGENT',
  SALESMAN = 'SALESMAN',
  CUSTOMER = 'CUSTOMER',
}

export enum FacilityType {
  WAREHOUSE = 'WAREHOUSE',
  RETAIL_STORE = 'RETAIL_STORE',
}

/** Catalog role for bulk→pack conversion. STANDARD = normal buy/sell SKU. */
export enum ProductKind {
  STANDARD = 'STANDARD',
  BULK = 'BULK',
  PACK = 'PACK',
}

export enum PackingOrderStatus {
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum PackingLineDirection {
  IN = 'IN',
  OUT = 'OUT',
}

export enum PaymentChannel {
  CASH = 'CASH',
  CARD = 'CARD',
  UPI = 'UPI',
  WALLET = 'WALLET',
  CREDIT = 'CREDIT',
  MIXED = 'MIXED',
}

export enum OrderOriginSource {
  OFFLINE_POS = 'OFFLINE_POS',
  WEB_STOREFRONT = 'WEB_STOREFRONT',
}

export enum SyncEventType {
  ORDER_INVOICE = 'ORDER_INVOICE',
  WORKFORCE_ATTENDANCE = 'WORKFORCE_ATTENDANCE',
  CUSTOMER = 'CUSTOMER',
  SUPPLIER = 'SUPPLIER',
  PURCHASE = 'PURCHASE',
  STOCK_EVENT = 'STOCK_EVENT',
  SUPPLIER_PAYMENT = 'SUPPLIER_PAYMENT',
  EXPENSE = 'EXPENSE',
  EXPENSE_SCHEDULE = 'EXPENSE_SCHEDULE',
  PRODUCT_DISCARD = 'PRODUCT_DISCARD',
}

export enum SyncResultStatus {
  ACCEPTED = 'ACCEPTED',
  DUPLICATE = 'DUPLICATE',
  REJECTED = 'REJECTED',
}

export enum PurchaseStatus {
  DRAFT = 'DRAFT',
  COMPLETED = 'COMPLETED',
  RETURNED = 'RETURNED',
  CANCELLED = 'CANCELLED',
}

export enum PurchasePaymentStatus {
  UNPAID = 'UNPAID',
  PARTIAL = 'PARTIAL',
  PAID = 'PAID',
}

export enum ExpenseCategory {
  RENT = 'RENT',
  SALARY = 'SALARY',
  UTILITIES = 'UTILITIES',
  TRANSPORT = 'TRANSPORT',
  MAINTENANCE = 'MAINTENANCE',
  PACKAGING = 'PACKAGING',
  MISC = 'MISC',
}

export enum GstMode {
  NON_GST = 'NON_GST',
  EXCLUSIVE = 'EXCLUSIVE',
  INCLUSIVE = 'INCLUSIVE',
}

export enum StockMovementType {
  DUMP = 'DUMP',
  AUDIT = 'AUDIT',
  CONVERSION = 'CONVERSION',
  CORRECTION = 'CORRECTION',
  TRANSFER_OUT = 'TRANSFER_OUT',
  TRANSFER_IN = 'TRANSFER_IN',
  PURCHASE = 'PURCHASE',
  SALE = 'SALE',
  RETURN = 'RETURN',
}

export enum TransferStatus {
  PENDING = 'PENDING',
  IN_TRANSIT = 'IN_TRANSIT',
  RECEIVED = 'RECEIVED',
  CANCELLED = 'CANCELLED',
}

export enum StocktakeStatus {
  IN_PROGRESS = 'IN_PROGRESS',
  COMMITTED = 'COMMITTED',
  CANCELLED = 'CANCELLED',
}

export enum SchemeType {
  FREE_ITEM = 'FREE_ITEM',
  DISCOUNT_ITEM = 'DISCOUNT_ITEM',
  BILL_DISCOUNT = 'BILL_DISCOUNT',
  PERCENT_OFF = 'PERCENT_OFF',
}

export enum AccountEntryType {
  PAYMENT = 'PAYMENT',
  RECEIPT = 'RECEIPT',
  JOURNAL = 'JOURNAL',
  CONTRA = 'CONTRA',
  BILL = 'BILL',
}

export enum PartyType {
  SUPPLIER = 'SUPPLIER',
  CUSTOMER = 'CUSTOMER',
  EMPLOYEE = 'EMPLOYEE',
}

export enum EcommerceOrderStatus {
  PLACED = 'PLACED',
  CONFIRMED = 'CONFIRMED',
  PACKED = 'PACKED',
  OUT_FOR_DELIVERY = 'OUT_FOR_DELIVERY',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
}

/** Delivery vs counter pickup for Q-commerce orders. */
export enum EcommerceFulfillmentType {
  DELIVERY = 'DELIVERY',
  PICKUP = 'PICKUP',
}

/** Storefront image enrichment state (meta join, not POS master). */
export enum StorefrontImageStatus {
  PENDING = 'PENDING',
  RESOLVED = 'RESOLVED',
  EMPTY = 'EMPTY',
}

export enum StorefrontImageSource {
  PRODUCT = 'PRODUCT',
  OPEN_FOOD_FACTS = 'OPEN_FOOD_FACTS',
  UPCITEMDB = 'UPCITEMDB',
  WEB_SEARCH = 'WEB_SEARCH',
  MANUAL = 'MANUAL',
}

export enum SmsChannel {
  SMS = 'SMS',
  WHATSAPP = 'WHATSAPP',
}

export enum SupportTicketCategory {
  SUGGESTION = 'SUGGESTION',
  BUG = 'BUG',
  FEATURE = 'FEATURE',
  COMPLAINT = 'COMPLAINT',
  OTHER = 'OTHER',
}

export enum SupportTicketPriority {
  LOW = 'LOW',
  NORMAL = 'NORMAL',
  HIGH = 'HIGH',
  URGENT = 'URGENT',
}

export enum SupportTicketStatus {
  OPEN = 'OPEN',
  IN_PROGRESS = 'IN_PROGRESS',
  WAITING_ON_CLIENT = 'WAITING_ON_CLIENT',
  RESOLVED = 'RESOLVED',
  CLOSED = 'CLOSED',
}
