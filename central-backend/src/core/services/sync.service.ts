import { EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { getDataSource } from '../database/data-source';
import { logError, logInfo, logWarn } from '../logging/logger';
import { publishNotification } from '../redis/redis-client';
import { createAppError } from '../interceptors/error-handler.middleware';
import {
  SyncPushRequestDto,
  SyncPushResponseDto,
  SyncEventResultDto,
  SyncOrderInvoiceDto,
  SyncAttendanceDto,
  SyncCustomerDto,
  SyncSupplierDto,
  SyncPurchaseDto,
  SyncSupplierPaymentDto,
  SyncExpenseDto,
  SyncExpenseScheduleDto,
  SyncStockEventDto,
  SyncProductDiscardDto,
  SyncPullRequestDto,
  SyncPullResponseDto,
} from '../../dtos';
import {
  User,
  UserRole,
  OrderInvoice,
  OrderItem,
  WorkforceAttendance,
  SyncEventLog,
  LotInventoryStock,
  ProductLot,
  Product,
  Customer,
  Supplier,
  StockMovement,
  SyncEventType,
  SyncResultStatus,
  GstMode,
  PurchaseStatus,
  StockMovementType,
  ExpenseCategory,
} from '../../models';
import { erpService } from './erp.service';
import { stockDeltaForSaleType } from './billing-math';

function num(value: unknown): number {
  return Number(value ?? 0);
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: string }).code;
  if (code === '23505') return true;
  const driver = (error as { driverError?: { code?: string } }).driverError;
  return driver?.code === '23505';
}

const LEGACY_POS_MANAGER_AS_WAREHOUSE_ID = '00000000-0000-0000-0000-000000000004';
const DEMO_MANAGER_ID = '00000000-0000-0000-0000-000000000006';
const DEMO_CASHIER_ID = '00000000-0000-0000-0000-000000000003';

export class SyncService {
  /** Insert sync log first to serialize concurrent pushes of the same clientEventId. */
  private async claimSyncEvent(
    clientEventId: string,
    tenantId: string,
    eventType: SyncEventType,
    payload: unknown,
  ): Promise<'claimed' | 'duplicate'> {
    try {
      await getDataSource().transaction(async (manager: EntityManager) => {
        await this.recordSyncEvent(manager, clientEventId, tenantId, eventType, payload);
      });
      return 'claimed';
    } catch (error) {
      if (isUniqueViolation(error)) return 'duplicate';
      throw error;
    }
  }

  private async releaseSyncEventClaim(clientEventId: string): Promise<void> {
    await getDataSource().getRepository(SyncEventLog).delete({ clientEventId });
  }

  async pushOfflineEvents(request: SyncPushRequestDto): Promise<SyncPushResponseDto> {
    const results: SyncEventResultDto[] = [];
    const invoices = request.invoices ?? [];
    const attendanceRecords = request.attendanceRecords ?? [];
    const customers = request.customers ?? [];
    const suppliers = request.suppliers ?? [];
    const purchases = request.purchases ?? [];
    const supplierPayments = request.supplierPayments ?? [];
    const expenses = request.expenses ?? [];
    const expenseSchedules = request.expenseSchedules ?? [];
    const stockEvents = request.stockEvents ?? [];
    const productDiscards = request.productDiscards ?? [];

    logInfo('SyncService.pushOfflineEvents', 'Processing offline sync batch', {
      tenantId: request.tenantId,
      facilityId: request.facilityId,
      deviceId: request.deviceId,
      invoiceCount: invoices.length,
      attendanceCount: attendanceRecords.length,
      customerCount: customers.length,
      supplierCount: suppliers.length,
      purchaseCount: purchases.length,
      supplierPaymentCount: supplierPayments.length,
      expenseCount: expenses.length,
      expenseScheduleCount: expenseSchedules.length,
      stockEventCount: stockEvents.length,
      productDiscardCount: productDiscards.length,
    });

    for (const customer of customers) {
      results.push(await this.processCustomerEvent(customer, request.tenantId));
    }
    for (const supplier of suppliers) {
      results.push(await this.processSupplierEvent(supplier, request.tenantId));
    }
    for (const schedule of expenseSchedules) {
      results.push(await this.processExpenseScheduleEvent(schedule, request.tenantId));
    }
    for (const purchase of purchases) {
      results.push(await this.processPurchaseEvent(purchase, request.tenantId));
    }
    for (const payment of supplierPayments) {
      results.push(await this.processSupplierPaymentEvent(payment, request.tenantId));
    }
    for (const expense of expenses) {
      results.push(await this.processExpenseEvent(expense, request.tenantId));
    }
    for (const stockEvent of stockEvents) {
      results.push(await this.processStockEvent(stockEvent, request.tenantId));
    }
    for (const discard of productDiscards) {
      results.push(await this.processProductDiscardEvent(discard, request.tenantId));
    }
    for (const invoice of invoices) {
      results.push(await this.processInvoiceEvent(invoice, request.tenantId));
    }
    for (const attendance of attendanceRecords) {
      results.push(await this.processAttendanceEvent(attendance, request.tenantId));
    }

    const acceptedCount = results.filter((r) => r.status === SyncResultStatus.ACCEPTED).length;
    const duplicateCount = results.filter((r) => r.status === SyncResultStatus.DUPLICATE).length;
    const rejectedCount = results.filter((r) => r.status === SyncResultStatus.REJECTED).length;

    await publishNotification(`tenant:${request.tenantId}:sync`, {
      deviceId: request.deviceId,
      facilityId: request.facilityId,
      acceptedCount,
      duplicateCount,
      rejectedCount,
      timestamp: new Date().toISOString(),
    });

    return {
      processedCount: results.length,
      acceptedCount,
      duplicateCount,
      rejectedCount,
      results,
    };
  }

  async pullCentralState(request: SyncPullRequestDto): Promise<SyncPullResponseDto> {
    const ds = getDataSource();
    const since = request.since ? new Date(request.since) : null;

    const customerQb = ds
      .getRepository(Customer)
      .createQueryBuilder('c')
      .where('c.tenantId = :tenantId', { tenantId: request.tenantId });
    if (since) customerQb.andWhere('c.updatedAt > :since', { since });
    const customers = await customerQb.orderBy('c.updatedAt', 'ASC').getMany();

    // Suppliers are a small table: always return the full active list (not incremental) so
    // purchase screens on existing installs get suppliers created in admin/imports.
    const suppliers = await ds
      .getRepository(Supplier)
      .find({ where: { tenantId: request.tenantId, isActive: true }, order: { name: 'ASC' } });

    const stockQb = ds
      .getRepository(LotInventoryStock)
      .createQueryBuilder('s')
      .innerJoinAndSelect('s.lot', 'lot')
      .innerJoinAndSelect('lot.product', 'product')
      .where('product.tenantId = :tenantId', { tenantId: request.tenantId })
      .andWhere('s.facilityId = :facilityId', { facilityId: request.facilityId });
    if (since) stockQb.andWhere('s.updatedAt > :since', { since });
    const stocks = await stockQb.getMany();

    const discardQb = ds
      .getRepository(Product)
      .createQueryBuilder('p')
      .where('p.tenantId = :tenantId', { tenantId: request.tenantId })
      .andWhere('(p.isActive = false OR p.discardedAt IS NOT NULL)');
    if (since) discardQb.andWhere('p.updatedAt > :since', { since });
    const discardedProducts = await discardQb.orderBy('p.updatedAt', 'ASC').getMany();

    // Also push restores: active products that were previously discarded (updated recently).
    const restoreQb = ds
      .getRepository(Product)
      .createQueryBuilder('p')
      .where('p.tenantId = :tenantId', { tenantId: request.tenantId })
      .andWhere('p.isActive = true')
      .andWhere('p.discardedAt IS NULL');
    if (since) restoreQb.andWhere('p.updatedAt > :since', { since });
    const restoredProducts = since ? await restoreQb.orderBy('p.updatedAt', 'ASC').getMany() : [];

    const pulledAt = new Date().toISOString();
    const productDiscardMap = new Map<string, Product>();
    for (const p of discardedProducts) productDiscardMap.set(p.id, p);
    for (const p of restoredProducts) {
      if (!productDiscardMap.has(p.id)) productDiscardMap.set(p.id, p);
    }

    return {
      pulledAt,
      customers: customers.map((c) => ({
        id: c.id,
        name: c.name,
        mobile: c.mobile,
        email: c.email,
        address: c.address,
        city: c.city,
        state: c.state,
        pincode: c.pincode,
        previousDue: num(c.outstandingDue),
        membershipCard: c.membershipCard,
        loyaltyPoints: 0,
        whatsappOptIn: Boolean(c.whatsappOptIn),
        updatedAt: c.updatedAt?.toISOString?.() ?? pulledAt,
      })),
      suppliers: suppliers.map((s) => ({
        id: s.id,
        name: s.name,
        mobile: s.mobile,
        email: s.email,
        gstin: s.gstin,
        outstandingDue: num(s.outstandingDue),
        updatedAt: s.updatedAt?.toISOString?.() ?? pulledAt,
      })),
      lots: stocks.map((s) => {
        const lot = s.lot as ProductLot & { product: Product };
        const product = lot.product;
        return {
          id: lot.id,
          productId: product.id,
          productName: product.name,
          productSku: product.sku,
          baseBarcode: product.baseBarcode,
          company: product.brand ?? '',
          size: product.size ?? '',
          color: product.color ?? '',
          hsnCode: product.hsnCode ?? '',
          batchNumber: lot.batchNumber,
          costPrice: num(lot.costPrice),
          mrp: num(lot.mrp),
          saleRate: num(product.saleRate) > 0 ? num(product.saleRate) : num(lot.mrp),
          manufactureDate: lot.manufactureDate instanceof Date ? lot.manufactureDate.toISOString() : String(lot.manufactureDate),
          expiryDate: lot.expiryDate instanceof Date ? lot.expiryDate.toISOString() : String(lot.expiryDate),
          lotBarcode: lot.lotBarcode,
          quantityOnHand: num(s.quantityOnHand),
          aisleShelfLocation: s.aisleShelfLocation,
          facilityId: s.facilityId,
          updatedAt: s.updatedAt instanceof Date ? s.updatedAt.toISOString() : pulledAt,
        };
      }),
      productDiscards: Array.from(productDiscardMap.values()).map((p) => ({
        productId: p.id,
        productName: p.name,
        productSku: p.sku,
        baseBarcode: p.baseBarcode,
        isDiscarded: !p.isActive || Boolean(p.discardedAt),
        discardedAt: p.discardedAt ? p.discardedAt.toISOString() : null,
        discardReason: p.discardReason,
        updatedAt: p.updatedAt instanceof Date ? p.updatedAt.toISOString() : pulledAt,
      })),
    };
  }

  private async processCustomerEvent(
    customer: SyncCustomerDto,
    expectedTenantId: string,
  ): Promise<SyncEventResultDto> {
    if (customer.tenantId !== expectedTenantId) {
      return {
        clientEventId: customer.id,
        eventType: 'CUSTOMER',
        status: SyncResultStatus.REJECTED,
        message: 'Customer tenantId does not match sync request tenant context',
      };
    }

    try {
      const dataSource = getDataSource();
      const existingLog = await dataSource.getRepository(SyncEventLog).findOne({
        where: { clientEventId: customer.id },
      });
      if (existingLog !== null) {
        // Allow re-upsert of customer by unique client event — treat content updates via mobile key
        // Duplicate event id means already accepted once; still upsert latest fields without re-log
        await erpService.upsertCustomer(expectedTenantId, {
          id: customer.id,
          name: customer.name,
          mobile: customer.mobile,
          email: customer.email,
          address: customer.address,
          city: customer.city,
          state: customer.state,
          pincode: customer.pincode,
          membershipCard: customer.membershipCard,
          outstandingDue: customer.previousDue ?? 0,
          whatsappOptIn: customer.whatsappOptIn,
        });
        return {
          clientEventId: customer.id,
          eventType: 'CUSTOMER',
          status: SyncResultStatus.DUPLICATE,
          message: 'Customer already processed (idempotent duplicate)',
        };
      }

      await erpService.upsertCustomer(expectedTenantId, {
        id: customer.id,
        name: customer.name,
        mobile: customer.mobile,
        email: customer.email,
        address: customer.address,
        city: customer.city,
        state: customer.state,
        pincode: customer.pincode,
        membershipCard: customer.membershipCard,
        outstandingDue: customer.previousDue ?? 0,
        whatsappOptIn: customer.whatsappOptIn,
      });
      await dataSource.transaction(async (manager: EntityManager) => {
        await this.recordSyncEvent(manager, customer.id, customer.tenantId, SyncEventType.CUSTOMER, customer);
      });

      return {
        clientEventId: customer.id,
        eventType: 'CUSTOMER',
        status: SyncResultStatus.ACCEPTED,
        message: 'Customer upserted',
      };
    } catch (error) {
      logError('SyncService.processCustomerEvent', error, { clientEventId: customer.id });
      return {
        clientEventId: customer.id,
        eventType: 'CUSTOMER',
        status: SyncResultStatus.REJECTED,
        message: error instanceof Error ? error.message : 'Unknown error during customer processing',
      };
    }
  }

  private async processSupplierEvent(
    supplier: SyncSupplierDto,
    expectedTenantId: string,
  ): Promise<SyncEventResultDto> {
    if (supplier.tenantId !== expectedTenantId) {
      return {
        clientEventId: supplier.id,
        eventType: 'SUPPLIER',
        status: SyncResultStatus.REJECTED,
        message: 'Supplier tenantId does not match sync request tenant context',
      };
    }

    try {
      const claim = await this.claimSyncEvent(
        supplier.id,
        supplier.tenantId,
        SyncEventType.SUPPLIER,
        supplier,
      );
      if (claim === 'duplicate') {
        await erpService.upsertSupplier(expectedTenantId, {
          id: supplier.id,
          name: supplier.name,
          mobile: supplier.mobile ?? null,
          email: supplier.email ?? null,
          gstin: supplier.gstin ?? null,
          outstandingDue: supplier.outstandingDue,
        });
        return {
          clientEventId: supplier.id,
          eventType: 'SUPPLIER',
          status: SyncResultStatus.DUPLICATE,
          message: 'Supplier already processed (idempotent duplicate)',
        };
      }

      try {
        await erpService.upsertSupplier(expectedTenantId, {
          id: supplier.id,
          name: supplier.name,
          mobile: supplier.mobile ?? null,
          email: supplier.email ?? null,
          gstin: supplier.gstin ?? null,
          outstandingDue: supplier.outstandingDue,
        });
      } catch (applyError) {
        await this.releaseSyncEventClaim(supplier.id);
        throw applyError;
      }

      return {
        clientEventId: supplier.id,
        eventType: 'SUPPLIER',
        status: SyncResultStatus.ACCEPTED,
        message: 'Supplier upserted',
      };
    } catch (error) {
      logError('SyncService.processSupplierEvent', error, { clientEventId: supplier.id });
      return {
        clientEventId: supplier.id,
        eventType: 'SUPPLIER',
        status: SyncResultStatus.REJECTED,
        message: error instanceof Error ? error.message : 'Unknown error during supplier processing',
      };
    }
  }

  private async processExpenseScheduleEvent(
    schedule: SyncExpenseScheduleDto,
    expectedTenantId: string,
  ): Promise<SyncEventResultDto> {
    if (schedule.tenantId !== expectedTenantId) {
      return {
        clientEventId: schedule.id,
        eventType: 'EXPENSE_SCHEDULE',
        status: SyncResultStatus.REJECTED,
        message: 'Expense schedule tenantId does not match sync request tenant context',
      };
    }

    try {
      const claim = await this.claimSyncEvent(
        schedule.id,
        schedule.tenantId,
        SyncEventType.EXPENSE_SCHEDULE,
        schedule,
      );
      if (claim === 'duplicate') {
        return {
          clientEventId: schedule.id,
          eventType: 'EXPENSE_SCHEDULE',
          status: SyncResultStatus.DUPLICATE,
          message: 'Expense schedule already processed (idempotent duplicate)',
        };
      }

      try {
        await erpService.upsertExpenseSchedule(expectedTenantId, {
          id: schedule.id,
          facilityId: schedule.facilityId,
          purpose: schedule.purpose,
          amount: schedule.amount,
          dayOfMonth: schedule.dayOfMonth,
          category: (schedule.category as ExpenseCategory | undefined) ?? ExpenseCategory.MISC,
          paymentMode: schedule.paymentMode,
          payee: schedule.payee,
          notes: schedule.notes,
          isActive: schedule.isActive ?? true,
          startMonth: schedule.startMonth ?? null,
          endMonth: schedule.endMonth ?? null,
        });
      } catch (applyError) {
        await this.releaseSyncEventClaim(schedule.id);
        throw applyError;
      }

      return {
        clientEventId: schedule.id,
        eventType: 'EXPENSE_SCHEDULE',
        status: SyncResultStatus.ACCEPTED,
        message: 'Expense schedule upserted',
      };
    } catch (error) {
      logError('SyncService.processExpenseScheduleEvent', error, { clientEventId: schedule.id });
      return {
        clientEventId: schedule.id,
        eventType: 'EXPENSE_SCHEDULE',
        status: SyncResultStatus.REJECTED,
        message: error instanceof Error ? error.message : 'Unknown error during expense schedule processing',
      };
    }
  }

  private async processPurchaseEvent(
    purchase: SyncPurchaseDto,
    expectedTenantId: string,
  ): Promise<SyncEventResultDto> {
    if (purchase.tenantId !== expectedTenantId) {
      return {
        clientEventId: purchase.id,
        eventType: 'PURCHASE',
        status: SyncResultStatus.REJECTED,
        message: 'Purchase tenantId does not match sync request tenant context',
      };
    }

    try {
      const claim = await this.claimSyncEvent(
        purchase.id,
        purchase.tenantId,
        SyncEventType.PURCHASE,
        purchase,
      );
      if (claim === 'duplicate') {
        return {
          clientEventId: purchase.id,
          eventType: 'PURCHASE',
          status: SyncResultStatus.DUPLICATE,
          message: 'Purchase already processed (idempotent duplicate)',
        };
      }

      try {
        if (purchase.status === PurchaseStatus.RETURNED) {
          // Device already returned the goods: take what stock exists instead of stalling the queue.
          await erpService.createPurchaseReturn(expectedTenantId, {
            id: purchase.id,
            facilityId: purchase.facilityId,
            supplierId: purchase.supplierId,
            debitNoteNumber: purchase.invoiceNumber,
            returnDate: purchase.invoiceDate,
            remark: purchase.remark,
            strict: false,
            items: purchase.items.map((item) => ({
              productId: item.productId,
              productName: item.productName,
              barcode: item.barcode,
              quantity: item.quantity,
              purchaseRate: item.purchaseRate,
              mrp: item.mrp,
              saleRate: item.saleRate,
            })),
          });
          return {
            clientEventId: purchase.id,
            eventType: 'PURCHASE',
            status: SyncResultStatus.ACCEPTED,
            message: 'Purchase return applied',
          };
        }
        await erpService.createPurchase(expectedTenantId, {
          id: purchase.id,
          facilityId: purchase.facilityId,
          supplierId: purchase.supplierId,
          invoiceNumber: purchase.invoiceNumber,
          invoiceDate: purchase.invoiceDate,
          gstMode: (purchase.gstMode as GstMode) ?? GstMode.NON_GST,
          remark: purchase.remark,
          status: (purchase.status as PurchaseStatus) ?? PurchaseStatus.COMPLETED,
          otherCharges: purchase.otherCharges ?? 0,
          paidAmount: purchase.paidAmount ?? 0,
          paymentMode: purchase.paymentMode,
          items: purchase.items.map((item) => ({
            productId: item.productId,
            productName: item.productName,
            barcode: item.barcode,
            sku: item.sku,
            quantity: item.quantity,
            purchaseRate: item.purchaseRate,
            mrp: item.mrp,
            saleRate: item.saleRate,
            gstPercent: item.gstPercent,
            isNewProduct: item.isNewProduct,
          })),
        });
      } catch (applyError) {
        await this.releaseSyncEventClaim(purchase.id);
        throw applyError;
      }

      return {
        clientEventId: purchase.id,
        eventType: 'PURCHASE',
        status: SyncResultStatus.ACCEPTED,
        message: 'Purchase persisted and stock increased',
      };
    } catch (error) {
      logError('SyncService.processPurchaseEvent', error, { clientEventId: purchase.id });
      return {
        clientEventId: purchase.id,
        eventType: 'PURCHASE',
        status: SyncResultStatus.REJECTED,
        message: error instanceof Error ? error.message : 'Unknown error during purchase processing',
      };
    }
  }

  private async processSupplierPaymentEvent(
    payment: SyncSupplierPaymentDto,
    expectedTenantId: string,
  ): Promise<SyncEventResultDto> {
    if (payment.tenantId !== expectedTenantId) {
      return {
        clientEventId: payment.id,
        eventType: 'SUPPLIER_PAYMENT',
        status: SyncResultStatus.REJECTED,
        message: 'Supplier payment tenantId does not match sync request tenant context',
      };
    }

    try {
      const claim = await this.claimSyncEvent(
        payment.id,
        payment.tenantId,
        SyncEventType.SUPPLIER_PAYMENT,
        payment,
      );
      if (claim === 'duplicate') {
        return {
          clientEventId: payment.id,
          eventType: 'SUPPLIER_PAYMENT',
          status: SyncResultStatus.DUPLICATE,
          message: 'Supplier payment already processed (idempotent duplicate)',
        };
      }

      try {
        await erpService.paySupplier(expectedTenantId, {
          id: payment.id,
          supplierId: payment.supplierId,
          amount: payment.amount,
          paymentMode: payment.paymentMode,
          entryDate: payment.entryDate,
          remark: payment.remark,
          referenceNo: payment.referenceNo ?? payment.id,
        }, { strict: false }); // device already recorded it: cap at what is due instead of stalling the sync queue
      } catch (applyError) {
        await this.releaseSyncEventClaim(payment.id);
        throw applyError;
      }

      return {
        clientEventId: payment.id,
        eventType: 'SUPPLIER_PAYMENT',
        status: SyncResultStatus.ACCEPTED,
        message: 'Supplier payment applied',
      };
    } catch (error) {
      logError('SyncService.processSupplierPaymentEvent', error, { clientEventId: payment.id });
      return {
        clientEventId: payment.id,
        eventType: 'SUPPLIER_PAYMENT',
        status: SyncResultStatus.REJECTED,
        message: error instanceof Error ? error.message : 'Unknown error during supplier payment processing',
      };
    }
  }

  private async processExpenseEvent(
    expense: SyncExpenseDto,
    expectedTenantId: string,
  ): Promise<SyncEventResultDto> {
    if (expense.tenantId !== expectedTenantId) {
      return {
        clientEventId: expense.id,
        eventType: 'EXPENSE',
        status: SyncResultStatus.REJECTED,
        message: 'Expense tenantId does not match sync request tenant context',
      };
    }

    try {
      const claim = await this.claimSyncEvent(
        expense.id,
        expense.tenantId,
        SyncEventType.EXPENSE,
        expense,
      );
      if (claim === 'duplicate') {
        return {
          clientEventId: expense.id,
          eventType: 'EXPENSE',
          status: SyncResultStatus.DUPLICATE,
          message: 'Expense already processed (idempotent duplicate)',
        };
      }

      try {
        await erpService.createExpense(expectedTenantId, {
          id: expense.id,
          facilityId: expense.facilityId,
          expenseDate: expense.expenseDate,
          amount: expense.amount,
          purpose: expense.purpose,
          category: (expense.category as ExpenseCategory | undefined) ?? ExpenseCategory.MISC,
          paymentMode: expense.paymentMode,
          payee: expense.payee,
          notes: expense.notes,
          createdBy: expense.createdBy,
          scheduleId: expense.scheduleId,
          periodKey: expense.periodKey,
          isRecurringGenerated: expense.isRecurringGenerated,
        });
      } catch (applyError) {
        await this.releaseSyncEventClaim(expense.id);
        throw applyError;
      }

      return {
        clientEventId: expense.id,
        eventType: 'EXPENSE',
        status: SyncResultStatus.ACCEPTED,
        message: 'Expense persisted',
      };
    } catch (error) {
      logError('SyncService.processExpenseEvent', error, { clientEventId: expense.id });
      return {
        clientEventId: expense.id,
        eventType: 'EXPENSE',
        status: SyncResultStatus.REJECTED,
        message: error instanceof Error ? error.message : 'Unknown error during expense processing',
      };
    }
  }

  private async processStockEvent(
    event: SyncStockEventDto,
    expectedTenantId: string,
  ): Promise<SyncEventResultDto> {
    if (event.tenantId !== expectedTenantId) {
      return {
        clientEventId: event.id,
        eventType: 'STOCK_EVENT',
        status: SyncResultStatus.REJECTED,
        message: 'Stock event tenantId does not match sync request tenant context',
      };
    }

    try {
      const claim = await this.claimSyncEvent(
        event.id,
        event.tenantId,
        SyncEventType.STOCK_EVENT,
        event,
      );
      if (claim === 'duplicate') {
        return {
          clientEventId: event.id,
          eventType: 'STOCK_EVENT',
          status: SyncResultStatus.DUPLICATE,
          message: 'Stock event already processed (idempotent duplicate)',
        };
      }

      try {
        if (event.eventType === 'DUMP') {
          await erpService.dumpStock(expectedTenantId, {
            facilityId: event.facilityId,
            productId: event.productId,
            lotId: event.lotId,
            quantity: event.quantity,
            remark: event.remark,
          });
        } else if (event.eventType === 'CORRECTION') {
          await erpService.correctStock(expectedTenantId, {
            facilityId: event.facilityId,
            productId: event.productId,
            lotId: event.lotId,
            newQuantity: event.newQuantity ?? event.quantity,
            remark: event.remark,
          });
        } else if (event.eventType === 'TRANSFER') {
          if (!event.toFacilityId) {
            throw createAppError('Transfer requires toFacilityId', 400, 'INVALID_TRANSFER');
          }
          await erpService.createTransfer(expectedTenantId, {
            fromFacilityId: event.facilityId,
            toFacilityId: event.toFacilityId,
            productId: event.productId,
            lotId: event.lotId,
            quantity: event.quantity,
            remark: event.remark,
          });
        } else {
          throw createAppError(`Unknown stock event type ${event.eventType}`, 400, 'INVALID_STOCK_EVENT');
        }
      } catch (applyError) {
        await this.releaseSyncEventClaim(event.id);
        throw applyError;
      }

      return {
        clientEventId: event.id,
        eventType: 'STOCK_EVENT',
        status: SyncResultStatus.ACCEPTED,
        message: `Stock ${event.eventType} applied`,
      };
    } catch (error) {
      logError('SyncService.processStockEvent', error, { clientEventId: event.id });
      return {
        clientEventId: event.id,
        eventType: 'STOCK_EVENT',
        status: SyncResultStatus.REJECTED,
        message: error instanceof Error ? error.message : 'Unknown error during stock event processing',
      };
    }
  }

  private async processProductDiscardEvent(
    event: SyncProductDiscardDto,
    expectedTenantId: string,
  ): Promise<SyncEventResultDto> {
    if (event.tenantId !== expectedTenantId) {
      return {
        clientEventId: event.id,
        eventType: 'PRODUCT_DISCARD',
        status: SyncResultStatus.REJECTED,
        message: 'Product discard tenantId does not match sync request tenant context',
      };
    }

    try {
      const claim = await this.claimSyncEvent(
        event.id,
        event.tenantId,
        SyncEventType.PRODUCT_DISCARD,
        event,
      );
      if (claim === 'duplicate') {
        return {
          clientEventId: event.id,
          eventType: 'PRODUCT_DISCARD',
          status: SyncResultStatus.DUPLICATE,
          message: 'Product discard already processed (idempotent duplicate)',
        };
      }

      try {
        if (event.action === 'DISCARD') {
          await erpService.discardProduct(expectedTenantId, event.productId, event.reason);
        } else {
          await erpService.restoreProduct(expectedTenantId, event.productId);
        }
        return {
          clientEventId: event.id,
          eventType: 'PRODUCT_DISCARD',
          status: SyncResultStatus.ACCEPTED,
          message: `Product ${event.action.toLowerCase()} applied`,
        };
      } catch (error) {
        await this.releaseSyncEventClaim(event.id);
        throw error;
      }
    } catch (error) {
      logError('SyncService.processProductDiscardEvent', error, { clientEventId: event.id });
      return {
        clientEventId: event.id,
        eventType: 'PRODUCT_DISCARD',
        status: SyncResultStatus.REJECTED,
        message:
          error instanceof Error ? error.message : 'Unknown error during product discard processing',
      };
    }
  }

  private async resolveCashierIdForSync(
    manager: EntityManager,
    cashierId: string,
    tenantId: string,
  ): Promise<string> {
    const userRepo = manager.getRepository(User);
    const candidates = [cashierId];
    if (cashierId === LEGACY_POS_MANAGER_AS_WAREHOUSE_ID) {
      candidates.push(DEMO_MANAGER_ID, DEMO_CASHIER_ID);
    }
    for (const id of candidates) {
      const found = await userRepo.findOne({ where: { id } });
      if (found) return found.id;
    }
    const fallback = await userRepo.findOne({
      where: { tenantId, role: UserRole.CASHIER, isActive: true },
    });
    if (fallback) return fallback.id;
    const anyUser = await userRepo.findOne({ where: { tenantId, isActive: true } });
    if (anyUser) return anyUser.id;
    return cashierId;
  }

  /**
   * POS seed lots may use different UUIDs than central for the same barcode/batch.
   * Remap invoice lines to catalog rows central already owns before stock writes.
   */
  private async remapInvoiceItemsToCentralCatalog(
    manager: EntityManager,
    invoice: SyncOrderInvoiceDto,
  ): Promise<void> {
    const productRepo = manager.getRepository(Product);
    const lotRepo = manager.getRepository(ProductLot);

    for (const item of invoice.items) {
      let product = await productRepo.findOne({
        where: { id: item.productId, tenantId: invoice.tenantId },
      });
      if (!product) {
        const barcode = String(item.barcode ?? '').trim();
        if (barcode) {
          product = await productRepo.findOne({
            where: { tenantId: invoice.tenantId, baseBarcode: barcode },
          });
        }
      }
      if (!product) {
        throw createAppError(
          `Unknown product ${item.productId} on offline invoice — sync catalog/purchases first`,
          409,
          'PRODUCT_NOT_FOUND',
          { productId: item.productId, invoiceId: invoice.id, barcode: item.barcode ?? null },
        );
      }

      let lot = await lotRepo.findOne({ where: { id: item.lotId, productId: product.id } });
      if (!lot) {
        const batch = String(item.batchNumber ?? '').trim();
        if (batch) {
          lot = await lotRepo.findOne({
            where: { productId: product.id, batchNumber: batch },
          });
        }
      }
      if (!lot) {
        throw createAppError(
          `Unknown lot ${item.lotId} on offline invoice — sync purchases/stock first`,
          409,
          'LOT_NOT_FOUND',
          {
            lotId: item.lotId,
            productId: product.id,
            invoiceId: invoice.id,
            batchNumber: item.batchNumber ?? null,
          },
        );
      }

      if (item.productId !== product.id || item.lotId !== lot.id) {
        logWarn('SyncService.remapInvoiceItemsToCentralCatalog', 'Remapped POS catalog ids', {
          invoiceId: invoice.id,
          fromProductId: item.productId,
          toProductId: product.id,
          fromLotId: item.lotId,
          toLotId: lot.id,
          barcode: item.barcode ?? null,
          batchNumber: item.batchNumber ?? null,
        });
        item.productId = product.id;
        item.lotId = lot.id;
      }
    }
  }

  private async processInvoiceEvent(
    invoice: SyncOrderInvoiceDto,
    expectedTenantId: string,
  ): Promise<SyncEventResultDto> {
    // Always echo invoice.id so POS markInvoicesSynced matches pending ids.
    const resultClientEventId = invoice.id;
    const syncLogEventId = invoice.syncClientEventId || invoice.id;

    if (invoice.tenantId !== expectedTenantId) {
      logWarn('SyncService.processInvoiceEvent', 'Tenant mismatch in invoice', {
        clientEventId: resultClientEventId,
        expectedTenantId,
        invoiceTenantId: invoice.tenantId,
      });
      return {
        clientEventId: resultClientEventId,
        eventType: 'ORDER_INVOICE',
        status: SyncResultStatus.REJECTED,
        message: 'Invoice tenantId does not match sync request tenant context',
      };
    }

    try {
      const dataSource = getDataSource();
      try {
        await dataSource.transaction(async (manager: EntityManager) => {
          await this.remapInvoiceItemsToCentralCatalog(manager, invoice);
          // Claim sync id inside the same txn as stock writes to close races.
          await this.recordSyncEvent(
            manager,
            syncLogEventId,
            invoice.tenantId,
            SyncEventType.ORDER_INVOICE,
            invoice,
          );
          const isAmend = Boolean(invoice.isAmend) || Number(invoice.amendVersion ?? 0) > 0;
          if (isAmend) {
            await this.amendInvoiceWithReplace(manager, invoice);
          } else {
            await this.persistInvoiceWithDeltaStockReduction(manager, invoice);
          }
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          logInfo('SyncService.processInvoiceEvent', 'Duplicate invoice event detected', {
            clientEventId: resultClientEventId,
            syncLogEventId,
          });
          return {
            clientEventId: resultClientEventId,
            eventType: 'ORDER_INVOICE',
            status: SyncResultStatus.DUPLICATE,
            message: 'Invoice already processed (idempotent duplicate)',
          };
        }
        throw error;
      }

      const isAmend = Boolean(invoice.isAmend) || Number(invoice.amendVersion ?? 0) > 0;
      logInfo('SyncService.processInvoiceEvent', 'Invoice accepted', {
        clientEventId: resultClientEventId,
        syncLogEventId,
        isAmend,
      });

      if (!isAmend && String(invoice.status ?? 'COMPLETED').toUpperCase() === 'COMPLETED') {
        void import('./whatsapp.service').then(async ({ whatsappService }) => {
          const saved = await getDataSource().getRepository(OrderInvoice).findOne({
            where: { id: invoice.id, tenantId: expectedTenantId },
          });
          if (saved) {
            await whatsappService.enqueueInvoiceNotification(expectedTenantId, saved);
          }
        });
      }

      return {
        clientEventId: resultClientEventId,
        eventType: 'ORDER_INVOICE',
        status: SyncResultStatus.ACCEPTED,
        message: 'Invoice persisted and inventory adjusted via delta operations',
      };
    } catch (error) {
      logError('SyncService.processInvoiceEvent', error, { clientEventId: resultClientEventId });
      return {
        clientEventId: resultClientEventId,
        eventType: 'ORDER_INVOICE',
        status: SyncResultStatus.REJECTED,
        message: error instanceof Error ? error.message : 'Unknown error during invoice processing',
      };
    }
  }


  /**
   * Ensure a facility stock row exists for an already-known lot.
   * Does NOT invent products/lots — missing catalog rows reject so POS outbox stays visible.
   */
  private async ensureStockRowForInvoiceItem(
    manager: EntityManager,
    invoice: SyncOrderInvoiceDto,
    item: SyncOrderInvoiceDto['items'][number],
    isReturn: boolean,
  ): Promise<LotInventoryStock> {
    const productRepo = manager.getRepository(Product);
    const lotRepo = manager.getRepository(ProductLot);
    const stockRepo = manager.getRepository(LotInventoryStock);

    // IDs should already be remapped in processInvoiceEvent; keep a hard check here.
    const product = await productRepo.findOne({ where: { id: item.productId, tenantId: invoice.tenantId } });
    if (!product) {
      throw createAppError(
        `Unknown product ${item.productId} on offline invoice — sync catalog/purchases first`,
        409,
        'PRODUCT_NOT_FOUND',
        { productId: item.productId, invoiceId: invoice.id },
      );
    }

    const lot = await lotRepo.findOne({ where: { id: item.lotId, productId: product.id } });
    if (!lot) {
      throw createAppError(
        `Unknown lot ${item.lotId} on offline invoice — sync purchases/stock first`,
        409,
        'LOT_NOT_FOUND',
        { lotId: item.lotId, invoiceId: invoice.id },
      );
    }

    // Missing facility stock row only: start at 0 (sale may clamp; return can add).
    void isReturn;
    const created = stockRepo.create({
      lotId: item.lotId,
      facilityId: invoice.facilityId,
      quantityOnHand: 0,
      aisleShelfLocation: null,
    });
    await stockRepo.save(created);
    logWarn('SyncService.ensureStockRowForInvoiceItem', 'Created missing facility stock row (qty 0)', {
      lotId: item.lotId,
      facilityId: invoice.facilityId,
      invoiceId: invoice.id,
    });

    const locked = await stockRepo.findOne({
      where: { lotId: item.lotId, facilityId: invoice.facilityId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!locked) {
      throw createAppError(
        `Failed to create inventory stock for lot ${item.lotId} at facility ${invoice.facilityId}`,
        500,
        'STOCK_CREATE_FAILED',
        { lotId: item.lotId, facilityId: invoice.facilityId },
      );
    }
    return locked;
  }

  private async applyStockDeltaForItem(
    manager: EntityManager,
    invoice: SyncOrderInvoiceDto,
    item: SyncOrderInvoiceDto['items'][number],
    signedDelta: number,
    remark: string,
    movementType: StockMovementType,
  ): Promise<void> {
    const stockRepository = manager.getRepository(LotInventoryStock);
    const movementRepository = manager.getRepository(StockMovement);
    let stockRecord = await stockRepository.findOne({
      where: { lotId: item.lotId, facilityId: invoice.facilityId },
      lock: { mode: 'pessimistic_write' },
    });
    if (stockRecord === null) {
      stockRecord = await this.ensureStockRowForInvoiceItem(
        manager,
        invoice,
        item,
        signedDelta > 0,
      );
    }
    const currentQuantity = Number(stockRecord.quantityOnHand);
    let newQuantity = currentQuantity + signedDelta;
    if (newQuantity < 0) {
      logWarn('SyncService.applyStockDeltaForItem', 'Clamping negative stock after amend', {
        lotId: item.lotId,
        facilityId: invoice.facilityId,
        currentQuantity,
        signedDelta,
      });
      newQuantity = 0;
    }
    stockRecord.quantityOnHand = newQuantity;
    await stockRepository.save(stockRecord);
    await movementRepository.save(
      movementRepository.create({
        tenantId: invoice.tenantId,
        facilityId: invoice.facilityId,
        productId: item.productId,
        lotId: item.lotId,
        movementType,
        quantity: Math.abs(signedDelta),
        remark,
        referenceId: invoice.id,
      }),
    );
  }

  private async adjustCustomerDueForSale(
    manager: EntityManager,
    tenantId: string,
    customerPayload: Record<string, unknown> | null | undefined,
    customerMobile: string | null | undefined,
    saleType: string,
    amount: number,
    direction: 'apply' | 'reverse',
  ): Promise<void> {
    if (saleType !== 'CREDIT_SALE' && saleType !== 'RETURN') return;
    if (!amount) return;

    let customerId =
      customerPayload && typeof customerPayload.id === 'string' ? customerPayload.id : null;
    if (!customerId && customerMobile) {
      const byMobile = await manager.getRepository(Customer).findOne({
        where: { tenantId, mobile: String(customerMobile).trim() },
      });
      customerId = byMobile?.id ?? null;
    }
    if (!customerId) return;

    const customer = await manager.getRepository(Customer).findOne({
      where: { id: customerId, tenantId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!customer) return;

    const delta =
      saleType === 'CREDIT_SALE'
        ? direction === 'apply'
          ? amount
          : -amount
        : direction === 'apply'
          ? -amount
          : amount;
    customer.outstandingDue = Math.max(0, num(customer.outstandingDue) + delta);
    await manager.save(customer);
  }

  /**
   * Replace an already-synced invoice: reverse old stock/dues, rewrite header+lines, apply new.
   * If the order was never received centrally, fall back to create.
   */
  private async amendInvoiceWithReplace(
    manager: EntityManager,
    invoice: SyncOrderInvoiceDto,
  ): Promise<void> {
    const orderRepository = manager.getRepository(OrderInvoice);
    const itemRepository = manager.getRepository(OrderItem);
    const existingOrder = await orderRepository.findOne({ where: { id: invoice.id } });
    if (existingOrder === null) {
      await this.persistInvoiceWithDeltaStockReduction(manager, invoice);
      return;
    }

    const oldItems = await itemRepository.find({ where: { orderId: invoice.id } });
    const oldSaleType = existingOrder.saleType ?? 'CASH_SALE';

    for (const old of oldItems) {
      const originalDelta = stockDeltaForSaleType(oldSaleType, Number(old.quantity));
      await this.applyStockDeltaForItem(
        manager,
        invoice,
        {
          id: old.id,
          productId: old.productId,
          lotId: old.lotId,
          quantity: Number(old.quantity),
          unitPrice: Number(old.unitPrice),
          calculatedTax: Number(old.calculatedTax),
          netAmount: Number(old.netAmount),
        },
        -originalDelta,
        `Amend reverse ${invoice.id}`,
        oldSaleType === 'RETURN' ? StockMovementType.SALE : StockMovementType.RETURN,
      );
    }

    await this.adjustCustomerDueForSale(
      manager,
      invoice.tenantId,
      existingOrder.customerPayload as unknown as Record<string, unknown>,
      existingOrder.customerMobile,
      oldSaleType,
      num(existingOrder.finalPayable),
      'reverse',
    );

    await itemRepository.delete({ orderId: invoice.id });

    const cashierId = await this.resolveCashierIdForSync(
      manager,
      invoice.cashierId,
      invoice.tenantId,
    );
    const saleType = invoice.saleType ?? 'CASH_SALE';
    const isReturn = saleType === 'RETURN';

    existingOrder.cashierId = cashierId;
    existingOrder.cashierName = invoice.cashierName ?? existingOrder.cashierName;
    existingOrder.customerPayload = invoice.customerPayload;
    existingOrder.customerMobile = invoice.customerMobile ?? null;
    existingOrder.saleType = saleType;
    existingOrder.status = invoice.status ?? 'COMPLETED';
    existingOrder.subtotal = invoice.subtotal;
    existingOrder.taxableValue = invoice.taxableValue ?? invoice.subtotal;
    existingOrder.taxTotal = invoice.taxTotal;
    existingOrder.discountTotal = invoice.discountTotal;
    existingOrder.billDiscountPercent = invoice.billDiscountPercent ?? 0;
    existingOrder.redeemAmount = invoice.redeemAmount ?? 0;
    existingOrder.grossSale = invoice.grossSale ?? invoice.finalPayable;
    existingOrder.roundOff = invoice.roundOff ?? 0;
    existingOrder.amountTendered = invoice.amountTendered ?? 0;
    existingOrder.changeDue = invoice.changeDue ?? 0;
    existingOrder.finalPayable = invoice.finalPayable;
    existingOrder.paymentChannel = invoice.paymentChannel;
    existingOrder.isSynced = true;
    await orderRepository.save(existingOrder);

    for (const item of invoice.items) {
      const signedDelta = stockDeltaForSaleType(saleType, item.quantity);
      await this.applyStockDeltaForItem(
        manager,
        invoice,
        item,
        signedDelta,
        `Amend apply ${invoice.id}`,
        isReturn ? StockMovementType.RETURN : StockMovementType.SALE,
      );
      await itemRepository.save(
        itemRepository.create({
          id: item.id,
          orderId: invoice.id,
          productId: item.productId,
          lotId: item.lotId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          barcode: item.barcode ?? null,
          batchNumber: item.batchNumber ?? null,
          mrp: item.mrp ?? 0,
          discountPercent: item.discountPercent ?? 0,
          discountAmount: item.discountAmount ?? 0,
          calculatedTax: item.calculatedTax,
          netAmount: item.netAmount,
        }),
      );
    }

    await this.adjustCustomerDueForSale(
      manager,
      invoice.tenantId,
      invoice.customerPayload as unknown as Record<string, unknown>,
      invoice.customerMobile,
      saleType,
      invoice.finalPayable,
      'apply',
    );

    logInfo('SyncService.amendInvoiceWithReplace', 'Invoice amended', {
      invoiceId: invoice.id,
      amendVersion: invoice.amendVersion ?? null,
      oldItemCount: oldItems.length,
      newItemCount: invoice.items.length,
    });
  }

  private async persistInvoiceWithDeltaStockReduction(
    manager: EntityManager,
    invoice: SyncOrderInvoiceDto,
  ): Promise<void> {
    const orderRepository = manager.getRepository(OrderInvoice);
    const itemRepository = manager.getRepository(OrderItem);
    const stockRepository = manager.getRepository(LotInventoryStock);
    const movementRepository = manager.getRepository(StockMovement);
    const saleType = invoice.saleType ?? 'CASH_SALE';
    const isReturn = saleType === 'RETURN';

    const existingOrder = await orderRepository.findOne({ where: { id: invoice.id } });
    if (existingOrder !== null) {
      throw createAppError('Order invoice already exists', 409, 'DUPLICATE_ORDER', {
        orderId: invoice.id,
      });
    }

    const cashierId = await this.resolveCashierIdForSync(
      manager,
      invoice.cashierId,
      invoice.tenantId,
    );

    const orderEntity = orderRepository.create({
      id: invoice.id,
      tenantId: invoice.tenantId,
      facilityId: invoice.facilityId,
      cashierId,
      cashierName: invoice.cashierName ?? null,
      customerPayload: invoice.customerPayload,
      invoiceNumber: invoice.invoiceNumber ?? null,
      saleType,
      status: invoice.status ?? 'COMPLETED',
      customerMobile: invoice.customerMobile ?? null,
      subtotal: invoice.subtotal,
      taxableValue: invoice.taxableValue ?? invoice.subtotal,
      taxTotal: invoice.taxTotal,
      discountTotal: invoice.discountTotal,
      billDiscountPercent: invoice.billDiscountPercent ?? 0,
      redeemAmount: invoice.redeemAmount ?? 0,
      grossSale: invoice.grossSale ?? invoice.finalPayable,
      roundOff: invoice.roundOff ?? 0,
      amountTendered: invoice.amountTendered ?? 0,
      changeDue: invoice.changeDue ?? 0,
      returnOfInvoiceId: invoice.returnOfInvoiceId ?? null,
      finalPayable: invoice.finalPayable,
      paymentChannel: invoice.paymentChannel,
      originSource: invoice.originSource,
      isSynced: true,
      createdAt: new Date(invoice.createdAt),
    });

    await orderRepository.save(orderEntity);

    if (isReturn && invoice.returnOfInvoiceId) {
      await this.refreshOriginalReturnStatusOnSync(
        manager,
        invoice.tenantId,
        invoice.returnOfInvoiceId,
      );
    }

    for (const item of invoice.items) {
      const signedDelta = stockDeltaForSaleType(saleType, item.quantity);
      let stockRecord = await stockRepository.findOne({
        where: { lotId: item.lotId, facilityId: invoice.facilityId },
        lock: { mode: 'pessimistic_write' },
      });

      if (stockRecord === null) {
        // Offline POS may sell lots that exist locally (stock import / purchase)
        // before central has a facility stock row. Auto-heal instead of rejecting forever.
        stockRecord = await this.ensureStockRowForInvoiceItem(manager, invoice, item, isReturn);
      }

      const currentQuantity = Number(stockRecord.quantityOnHand);
      let newQuantity = currentQuantity + signedDelta;

      if (newQuantity < 0) {
        // Trust POS: it already completed the sale offline. Clamp rather than reject.
        logWarn('SyncService.persistInvoiceWithDeltaStockReduction', 'Clamping negative stock after offline sale', {
          lotId: item.lotId,
          facilityId: invoice.facilityId,
          currentQuantity,
          signedDelta,
        });
        newQuantity = 0;
      }

      stockRecord.quantityOnHand = newQuantity;
      await stockRepository.save(stockRecord);

      const orderItem = itemRepository.create({
        id: item.id,
        orderId: invoice.id,
        productId: item.productId,
        lotId: item.lotId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        barcode: item.barcode ?? null,
        batchNumber: item.batchNumber ?? null,
        mrp: item.mrp ?? 0,
        discountPercent: item.discountPercent ?? 0,
        discountAmount: item.discountAmount ?? 0,
        calculatedTax: item.calculatedTax,
        netAmount: item.netAmount,
      });

      await itemRepository.save(orderItem);

      await movementRepository.save(
        movementRepository.create({
          tenantId: invoice.tenantId,
          facilityId: invoice.facilityId,
          productId: item.productId,
          lotId: item.lotId,
          movementType: isReturn ? StockMovementType.RETURN : StockMovementType.SALE,
          quantity: Math.abs(signedDelta),
          remark: isReturn ? `Return ${invoice.id}` : `Sale ${invoice.id}`,
          referenceId: invoice.id,
        }),
      );

      logInfo('SyncService.persistInvoiceWithDeltaStockReduction', 'Delta stock applied', {
        lotId: item.lotId,
        facilityId: invoice.facilityId,
        previousQuantity: currentQuantity,
        signedDelta,
        newQuantity,
        saleType,
      });
    }
  }

  /** Partial returns keep original COMPLETED until every sold qty is covered. */
  private async refreshOriginalReturnStatusOnSync(
    manager: EntityManager,
    tenantId: string,
    originalInvoiceId: string,
  ): Promise<void> {
    const original = await manager.findOne(OrderInvoice, {
      where: { id: originalInvoiceId, tenantId },
    });
    if (!original || original.saleType === 'RETURN') return;
    if (!['COMPLETED', 'RETURNED'].includes(String(original.status))) return;

    const soldItems = await manager.find(OrderItem, { where: { orderId: originalInvoiceId } });
    const sold = new Map<string, number>();
    for (const item of soldItems) {
      const key = `${item.productId}|${item.lotId}`;
      sold.set(key, (sold.get(key) ?? 0) + Number(item.quantity));
    }

    const returns = await manager
      .getRepository(OrderInvoice)
      .createQueryBuilder('o')
      .leftJoinAndSelect('o.items', 'items')
      .where('o.tenantId = :tenantId', { tenantId })
      .andWhere('o.returnOfInvoiceId = :originalInvoiceId', { originalInvoiceId })
      .andWhere(`o.saleType = 'RETURN'`)
      .andWhere(`o.status = 'COMPLETED'`)
      .getMany();
    const returned = new Map<string, number>();
    for (const ret of returns) {
      for (const item of ret.items ?? []) {
        const key = `${item.productId}|${item.lotId}`;
        returned.set(key, (returned.get(key) ?? 0) + Number(item.quantity));
      }
    }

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

  private async processAttendanceEvent(
    attendance: SyncAttendanceDto,
    expectedTenantId: string,
  ): Promise<SyncEventResultDto> {
    if (attendance.tenantId !== expectedTenantId) {
      return {
        clientEventId: attendance.id,
        eventType: 'WORKFORCE_ATTENDANCE',
        status: SyncResultStatus.REJECTED,
        message: 'Attendance tenantId does not match sync request tenant context',
      };
    }

    try {
      const dataSource = getDataSource();
      const existingLog = await dataSource.getRepository(SyncEventLog).findOne({
        where: { clientEventId: attendance.id },
      });

      if (existingLog !== null) {
        return {
          clientEventId: attendance.id,
          eventType: 'WORKFORCE_ATTENDANCE',
          status: SyncResultStatus.DUPLICATE,
          message: 'Attendance record already processed (idempotent duplicate)',
        };
      }

      await dataSource.transaction(async (manager: EntityManager) => {
        const attendanceRepository = manager.getRepository(WorkforceAttendance);
        const existing = await attendanceRepository.findOne({ where: { id: attendance.id } });

        if (existing !== null) {
          throw createAppError('Attendance record already exists', 409, 'DUPLICATE_ATTENDANCE', {
            attendanceId: attendance.id,
          });
        }

        const entity = attendanceRepository.create({
          id: attendance.id,
          tenantId: attendance.tenantId,
          userId: attendance.userId,
          facilityId: attendance.facilityId,
          clockIn: new Date(attendance.clockIn),
          clockOut: attendance.clockOut ? new Date(attendance.clockOut) : null,
          biometricSignatureHash: attendance.biometricSignatureHash,
          isSynced: true,
        });

        await attendanceRepository.save(entity);
        await this.recordSyncEvent(
          manager,
          attendance.id,
          attendance.tenantId,
          SyncEventType.WORKFORCE_ATTENDANCE,
          attendance,
        );
      });

      return {
        clientEventId: attendance.id,
        eventType: 'WORKFORCE_ATTENDANCE',
        status: SyncResultStatus.ACCEPTED,
        message: 'Attendance record persisted',
      };
    } catch (error) {
      logError('SyncService.processAttendanceEvent', error, { clientEventId: attendance.id });
      return {
        clientEventId: attendance.id,
        eventType: 'WORKFORCE_ATTENDANCE',
        status: SyncResultStatus.REJECTED,
        message: error instanceof Error ? error.message : 'Unknown error during attendance processing',
      };
    }
  }

  private async recordSyncEvent(
    manager: EntityManager,
    clientEventId: string,
    tenantId: string,
    eventType: SyncEventType,
    payload: unknown,
  ): Promise<void> {
    const syncLogRepository = manager.getRepository(SyncEventLog);
    const logEntry = syncLogRepository.create({
      id: uuidv4(),
      clientEventId,
      tenantId,
      eventType,
      payloadSnapshot: payload as Record<string, unknown>,
    });
    await syncLogRepository.save(logEntry);
  }
}

export const syncService = new SyncService();
