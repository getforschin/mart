import dotenv from 'dotenv';
import { DataSource, DataSourceOptions } from 'typeorm';
import {
  Tenant,
  User,
  Facility,
  Product,
  ProductLot,
  LotInventoryStock,
  OrderInvoice,
  OrderItem,
  WorkforceAttendance,
  SyncEventLog,
  Customer,
  Supplier,
  Purchase,
  PurchaseItem,
  StockTransfer,
  StockMovement,
  PackingOrder,
  PackingOrderLine,
  Scheme,
  AccountHead,
  AccountEntry,
  SmsMessage,
  WhatsAppBroadcast,
  EcommerceOrder,
  EcommerceOrderItem,
  StorefrontProductMeta,
  Coupon,
  FinancialSession,
  StocktakeSession,
  StocktakeLine,
  Expense,
  ExpenseSchedule,
  SupportTicket,
  SupportTicketMessage,
} from '../../models';

dotenv.config();

const useDatabaseUrl = Boolean(process.env.DATABASE_URL);

const dataSourceOptions: DataSourceOptions = {
  type: 'postgres',
  ...(useDatabaseUrl
    ? { url: process.env.DATABASE_URL }
    : {
        host: process.env.DATABASE_HOST ?? 'localhost',
        port: parseInt(process.env.DATABASE_PORT ?? '5432', 10),
        username: process.env.DATABASE_USER ?? 'mart_admin',
        password: process.env.DATABASE_PASSWORD ?? 'mart_secure_pass_2026',
        database: process.env.DATABASE_NAME ?? 'mart_omnichannel',
      }),
  // Prefer migrations in production. Set TYPEORM_SYNCHRONIZE=true only for first bootstrap.
  synchronize:
    process.env.TYPEORM_SYNCHRONIZE === 'true' || process.env.NODE_ENV !== 'production',
  logging: process.env.NODE_ENV === 'development',
  entities: [
    Tenant,
    User,
    Facility,
    Product,
    ProductLot,
    LotInventoryStock,
    OrderInvoice,
    OrderItem,
    WorkforceAttendance,
    SyncEventLog,
    Customer,
    Supplier,
    Purchase,
    PurchaseItem,
    StockTransfer,
    StockMovement,
    PackingOrder,
    PackingOrderLine,
    Scheme,
    AccountHead,
    AccountEntry,
    SmsMessage,
    WhatsAppBroadcast,
    EcommerceOrder,
    EcommerceOrderItem,
    StorefrontProductMeta,
    Coupon,
    FinancialSession,
    StocktakeSession,
    StocktakeLine,
    Expense,
    ExpenseSchedule,
    SupportTicket,
    SupportTicketMessage,
  ],
  migrations: ['dist/core/database/migrations/*.js'],
  // Railway / managed Postgres often needs TLS; set DATABASE_SSL=true for proxies with self-signed certs.
  ...(process.env.DATABASE_SSL === 'true'
    ? { ssl: { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' } }
    : {}),
  extra: {
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: parseInt(process.env.DATABASE_CONNECT_TIMEOUT_MS ?? '20000', 10),
    // Prefer IPv6 when the host only reaches Railway's proxy that way (set DATABASE_FAMILY=6).
    ...(process.env.DATABASE_FAMILY
      ? { family: parseInt(process.env.DATABASE_FAMILY, 10) }
      : {}),
  },
};

export const AppDataSource = new DataSource(dataSourceOptions);

export async function initializeDatabase(): Promise<DataSource> {
  if (AppDataSource.isInitialized) {
    return AppDataSource;
  }
  await AppDataSource.initialize();
  return AppDataSource;
}

export function getDataSource(): DataSource {
  if (!AppDataSource.isInitialized) {
    throw new Error('Database has not been initialized. Call initializeDatabase() first.');
  }
  return AppDataSource;
}
