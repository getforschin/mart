import { Worker } from 'worker_threads';
import path from 'path';
import { BrowserWindow } from 'electron';
import { posDatabaseService } from '../database/pos-database.service';
import { logger } from '../diagnostics';
import { SyncPendingCounts, SyncStatusEvent } from '../../shared/types';

/** Push local outbox often; pull admin/web changes every 5 minutes. */
const PUSH_INTERVAL_MS = 30_000;
const PULL_INTERVAL_MS = 5 * 60_000;

const EMPTY_COUNTS: SyncPendingCounts = {
  bills: 0,
  customers: 0,
  purchases: 0,
  stock: 0,
  attendance: 0,
};

const LEGACY_LOCAL_MANAGER_ID = '00000000-0000-0000-0000-000000000004';
const CENTRAL_MANAGER_ID = '00000000-0000-0000-0000-000000000006';
const CENTRAL_CASHIER_ID = '00000000-0000-0000-0000-000000000003';

/** Map local demo cashier ids that do not exist as users on central. */
function resolveCashierIdForSync(cashierId: string): string {
  if (cashierId === LEGACY_LOCAL_MANAGER_ID) return CENTRAL_MANAGER_ID;
  return cashierId || CENTRAL_CASHIER_ID;
}

export class SyncDaemon {
  private worker: Worker | null = null;
  private mainWindow: BrowserWindow | null = null;
  private pendingInvoiceIds: string[] = [];
  private pendingAttendanceIds: string[] = [];
  private pendingCustomerIds: string[] = [];
  private pendingPurchaseIds: string[] = [];
  private pendingSupplierPaymentIds: string[] = [];
  private pendingExpenseIds: string[] = [];
  private pendingExpenseScheduleIds: string[] = [];
  private pendingSupplierIds: string[] = [];
  private pendingStockEventIds: string[] = [];
  private pendingProductDiscardIds: string[] = [];
  private syncInFlight = false;
  /** After internet returns, run one push+pull even if the detecting cycle was push-only. */
  private onlineCatchUpPending = false;

  start(mainWindow: BrowserWindow): void {
    this.mainWindow = mainWindow;
    // Avoid duplicate workers when macOS re-activates after all windows closed.
    if (this.worker) {
      logger.verbose('sync', 'Sync daemon already running — skip duplicate start');
      return;
    }
    const config = posDatabaseService.getConfig();

    const workerPath = path.join(__dirname, 'sync-daemon.worker.js');
    const syncUsername = process.env.POS_SYNC_USERNAME ?? process.env.POS_ADMIN_USERNAME ?? 'admin';
    const syncPassword = process.env.POS_SYNC_PASSWORD ?? process.env.POS_ADMIN_PASSWORD ?? 'admin123';
    logger.info('sync', 'Starting sync daemon', {
      apiBaseUrl: config.apiBaseUrl,
      tenantId: config.tenantId,
      facilityId: config.facilityId,
      deviceId: config.deviceId,
      pushIntervalMs: PUSH_INTERVAL_MS,
      pullIntervalMs: PULL_INTERVAL_MS,
      hasDeviceKey: Boolean(process.env.POS_DEVICE_KEY ?? process.env.SYNC_DEVICE_KEY),
      hasSyncLogin: Boolean(syncUsername && syncPassword),
    });

    this.worker = new Worker(workerPath, {
      workerData: {
        apiBaseUrl: config.apiBaseUrl,
        tenantId: config.tenantId,
        facilityId: config.facilityId,
        deviceId: config.deviceId,
        deviceKey: process.env.POS_DEVICE_KEY ?? process.env.SYNC_DEVICE_KEY ?? '',
        syncUsername,
        syncPassword,
        pushIntervalMs: PUSH_INTERVAL_MS,
        pullIntervalMs: PULL_INTERVAL_MS,
      },
    });

    this.worker.on('message', (message: Record<string, unknown>) => {
      this.handleWorkerMessage(message);
    });

    this.worker.on('error', (error: Error) => {
      this.syncInFlight = false;
      logger.exception('sync', 'Sync worker error', error);
      this.broadcastSyncStatus({
        timestamp: new Date().toISOString(),
        online: false,
        lastApiContactAt: posDatabaseService.getConfigValue('lastApiContactAt'),
        lastSyncAt: posDatabaseService.getConfigValue('lastSyncAt'),
        pending: posDatabaseService.getPendingSyncCounts(),
        lastSynced: EMPTY_COUNTS,
        invoicesSynced: 0,
        attendanceSynced: 0,
        errors: [error.message],
        syncing: false,
      });
    });

    this.worker.postMessage({ type: 'START' });
  }

  stop(): void {
    if (this.worker !== null) {
      logger.info('sync', 'Stopping sync daemon');
      this.worker.postMessage({ type: 'STOP' });
      void this.worker.terminate();
      this.worker = null;
    }
  }

  /** Manual Sync Now — push local outbox + pull central changes. Non-blocking for POS UI. */
  requestManualSync(): { started: boolean; reason?: string } {
    if (this.worker === null) {
      logger.warn('sync', 'Manual sync requested but daemon not running');
      return { started: false, reason: 'Sync daemon not running' };
    }
    if (this.syncInFlight) {
      logger.verbose('sync', 'Manual sync skipped — already in progress');
      return { started: false, reason: 'Sync already in progress' };
    }
    logger.info('sync', 'Manual sync started');
    this.broadcastSyncStatus({
      timestamp: new Date().toISOString(),
      online: posDatabaseService.getConfigValue('lastOnline') === '1',
      lastApiContactAt: posDatabaseService.getConfigValue('lastApiContactAt'),
      lastSyncAt: posDatabaseService.getConfigValue('lastSyncAt'),
      pending: posDatabaseService.getPendingSyncCounts(),
      lastSynced: EMPTY_COUNTS,
      invoicesSynced: 0,
      attendanceSynced: 0,
      errors: [],
      syncing: true,
    });
    this.triggerSyncCycle({ push: true, pull: true });
    return { started: true };
  }

  private handleWorkerMessage(message: Record<string, unknown>): void {
    if (message.type === 'REQUEST_PUSH') {
      this.triggerSyncCycle({ push: true, pull: false });
      return;
    }

    if (message.type === 'REQUEST_PULL') {
      // Always push first so local stock/dues deltas reach central before pull
      // overwrites quantity_on_hand / previous_due from the server snapshot.
      this.triggerSyncCycle({ push: true, pull: true });
      return;
    }

    if (message.type === 'SYNC_BUSY') {
      // Worker rejected overlapping TRIGGER_SYNC — clear latch so timers/manual Sync Now can retry.
      this.syncInFlight = false;
      logger.verbose('sync', 'Worker busy — cleared in-flight latch for next cycle');
      return;
    }

    if (message.type === 'CONNECTIVITY_CHANGE') {
      const online = Boolean(message.online);
      const timestamp = String(message.timestamp);
      logger.info('sync', online ? 'Connectivity online' : 'Connectivity offline', { timestamp });
      posDatabaseService.setConfigValue('lastOnline', online ? '1' : '0');
      if (online) {
        posDatabaseService.setConfigValue('lastApiContactAt', timestamp);
        // Detecting cycle may be push-only; schedule a full catch-up after it finishes.
        this.onlineCatchUpPending = true;
      }
      this.broadcastSyncStatus({
        timestamp,
        online,
        lastApiContactAt: posDatabaseService.getConfigValue('lastApiContactAt'),
        lastSyncAt: posDatabaseService.getConfigValue('lastSyncAt'),
        pending: posDatabaseService.getPendingSyncCounts(),
        lastSynced: EMPTY_COUNTS,
        invoicesSynced: 0,
        attendanceSynced: 0,
        errors: [],
        syncing: this.syncInFlight,
      });
      return;
    }

    if (message.type === 'SYNC_COMPLETE') {
      this.syncInFlight = false;
      const online = Boolean(message.online);
      const timestamp = String(message.timestamp);
      posDatabaseService.setConfigValue('lastOnline', online ? '1' : '0');
      if (online) {
        posDatabaseService.setConfigValue('lastApiContactAt', timestamp);
      }

      const acceptedIds = Array.isArray(message.acceptedIds)
        ? (message.acceptedIds as string[])
        : [];
      const acceptedSet = new Set(acceptedIds);

      const invoiceIds = this.pendingInvoiceIds.filter((id) => acceptedSet.has(id));
      const attendanceIds = this.pendingAttendanceIds.filter((id) => acceptedSet.has(id));
      const customerIds = this.pendingCustomerIds.filter((id) => acceptedSet.has(id));
      const purchaseIds = this.pendingPurchaseIds.filter((id) => acceptedSet.has(id));
      const supplierPaymentIds = this.pendingSupplierPaymentIds.filter((id) => acceptedSet.has(id));
      const expenseIds = this.pendingExpenseIds.filter((id) => acceptedSet.has(id));
      const expenseScheduleIds = this.pendingExpenseScheduleIds.filter((id) => acceptedSet.has(id));
      const supplierIds = this.pendingSupplierIds.filter((id) => acceptedSet.has(id));
      const stockIds = this.pendingStockEventIds.filter((id) => acceptedSet.has(id));
      const productDiscardIds = this.pendingProductDiscardIds.filter((id) => acceptedSet.has(id));

      if (
        invoiceIds.length +
          attendanceIds.length +
          customerIds.length +
          purchaseIds.length +
          supplierPaymentIds.length +
          expenseIds.length +
          expenseScheduleIds.length +
          supplierIds.length +
          stockIds.length +
          productDiscardIds.length >
        0
      ) {
        // Short DB writes only — POS billing continues on its own transactions
        posDatabaseService.markInvoicesSynced(invoiceIds);
        posDatabaseService.markAttendanceSynced(attendanceIds);
        posDatabaseService.markCustomersSynced(customerIds);
        posDatabaseService.markPurchasesSynced(purchaseIds);
        posDatabaseService.markSupplierPaymentsSynced(supplierPaymentIds);
        posDatabaseService.markExpensesSynced(expenseIds);
        posDatabaseService.markExpenseSchedulesSynced(expenseScheduleIds);
        posDatabaseService.markSuppliersSynced(supplierIds);
        posDatabaseService.markStockEventsSynced(stockIds);
        posDatabaseService.markProductDiscardsSynced(productDiscardIds);
        posDatabaseService.setConfigValue('lastSyncAt', timestamp);
      }

      const errors = Array.isArray(message.errors) ? (message.errors as string[]) : [];
      if (errors.length > 0) {
        logger.error('sync', 'Sync completed with errors', {
          errors: errors.slice(0, 20),
          online,
          acceptedCount: acceptedIds.length,
        });
        posDatabaseService.setConfigValue('lastSyncRejects', JSON.stringify(errors.slice(0, 20)));
      } else {
        posDatabaseService.setConfigValue('lastSyncRejects', '[]');
        // Quiet success — avoid noisy "Sync cycle complete" every 30s in the operator log view
        logger.verbose('sync', 'Sync cycle complete', {
          online,
          acceptedCount: acceptedIds.length,
          pulled: Boolean(message.pulled),
        });
      }

      const pull = message.pull as
        | {
            customers: unknown[];
            suppliers?: unknown[];
            lots: unknown[];
            productDiscards?: unknown[];
            pulledAt: string;
          }
        | undefined;
      const customerDirectory = Array.isArray(message.customerDirectory)
        ? (message.customerDirectory as Parameters<
            typeof posDatabaseService.hydrateCustomerDirectory
          >[0])
        : null;
      const customerDirectoryHydrated = Boolean(message.customerDirectoryHydrated);
      const receiptPrintSettings =
        message.receiptPrintSettings && typeof message.receiptPrintSettings === 'object'
          ? (message.receiptPrintSettings as {
              paperWidthMm?: 58 | 80;
              templateId?: 'gst-classic' | 'compact-58' | 'upi-fast-pay';
              shopProfile?: Record<string, unknown>;
              updatedAt?: string | null;
              updatedByUserId?: string | null;
            })
          : null;
      const receiptPrintSettingsHydrated = Boolean(message.receiptPrintSettingsHydrated);
      const appearanceSettings =
        message.appearanceSettings && typeof message.appearanceSettings === 'object'
          ? (message.appearanceSettings as {
              colorScheme?: 'light' | 'dark';
              updatedAt?: string | null;
              updatedByUserId?: string | null;
            })
          : null;
      const appearanceSettingsHydrated = Boolean(message.appearanceSettingsHydrated);

      if (
        (pull && online && message.pulled) ||
        (customerDirectory && customerDirectoryHydrated) ||
        (receiptPrintSettings && receiptPrintSettingsHydrated) ||
        (appearanceSettings && appearanceSettingsHydrated)
      ) {
        // Defer apply so this tick doesn't stall renderer IPC
        setImmediate(() => {
          try {
            if (pull && online && message.pulled) {
              posDatabaseService.applyPulledState({
                suppliers: (pull.suppliers ?? []) as NonNullable<
                  Parameters<typeof posDatabaseService.applyPulledState>[0]['suppliers']
                >,
                customers: pull.customers as Parameters<
                  typeof posDatabaseService.applyPulledState
                >[0]['customers'],
                lots: pull.lots as Parameters<typeof posDatabaseService.applyPulledState>[0]['lots'],
                productDiscards: (pull.productDiscards ?? []) as NonNullable<
                  Parameters<typeof posDatabaseService.applyPulledState>[0]['productDiscards']
                >,
              });
              posDatabaseService.setConfigValue('lastPullAt', pull.pulledAt);
            }
            if (customerDirectory && customerDirectoryHydrated) {
              const n = posDatabaseService.hydrateCustomerDirectory(customerDirectory);
              posDatabaseService.setConfigValue('customerAddressHydratePending', '0');
              posDatabaseService.setConfigValue('customerAddressHydrateDone', '1');
              logger.info('sync', 'Hydrated customer addresses from parties API', {
                count: n,
              });
            }
            if (receiptPrintSettings && receiptPrintSettingsHydrated) {
              void import('../print/print-service')
                .then(({ applyCentralReceiptFormatSettings }) => {
                  applyCentralReceiptFormatSettings({
                    paperWidthMm: receiptPrintSettings.paperWidthMm,
                    templateId: receiptPrintSettings.templateId,
                    shopProfile: receiptPrintSettings.shopProfile as never,
                    updatedAt: receiptPrintSettings.updatedAt,
                    updatedByUserId: receiptPrintSettings.updatedByUserId,
                  });
                  logger.info('sync', 'Applied central receipt print format', {
                    templateId: receiptPrintSettings.templateId,
                    paperWidthMm: receiptPrintSettings.paperWidthMm,
                  });
                })
                .catch((error) => {
                  logger.exception('sync', 'Receipt print format apply failed', error);
                });
            }
            if (appearanceSettings && appearanceSettingsHydrated) {
              void import('../appearance/appearance-service')
                .then(({ applyCentralAppearanceSettings }) => {
                  applyCentralAppearanceSettings({
                    colorScheme: appearanceSettings.colorScheme,
                    updatedAt: appearanceSettings.updatedAt,
                    updatedByUserId: appearanceSettings.updatedByUserId,
                  });
                  logger.info('sync', 'Applied central appearance settings', {
                    colorScheme: appearanceSettings.colorScheme,
                  });
                })
                .catch((error) => {
                  logger.exception('sync', 'Appearance settings apply failed', error);
                });
            }
            this.broadcastSyncStatus({
              timestamp: new Date().toISOString(),
              online: true,
              lastApiContactAt: posDatabaseService.getConfigValue('lastApiContactAt'),
              lastSyncAt: posDatabaseService.getConfigValue('lastSyncAt'),
              pending: posDatabaseService.getPendingSyncCounts(),
              lastSynced: EMPTY_COUNTS,
              invoicesSynced: 0,
              attendanceSynced: 0,
              errors: [],
              syncing: false,
            });
          } catch (error) {
            logger.exception('sync', 'Pull apply failed', error);
            this.broadcastSyncStatus({
              timestamp: new Date().toISOString(),
              online: true,
              lastApiContactAt: posDatabaseService.getConfigValue('lastApiContactAt'),
              lastSyncAt: posDatabaseService.getConfigValue('lastSyncAt'),
              pending: posDatabaseService.getPendingSyncCounts(),
              lastSynced: EMPTY_COUNTS,
              invoicesSynced: 0,
              attendanceSynced: 0,
              errors: [error instanceof Error ? error.message : 'Pull apply failed'],
              syncing: false,
            });
          }
        });
      }

      const lastSynced: SyncPendingCounts = {
        bills: invoiceIds.length,
        customers: customerIds.length,
        purchases: purchaseIds.length,
        stock: stockIds.length,
        attendance: attendanceIds.length,
      };

      this.pendingInvoiceIds = [];
      this.pendingAttendanceIds = [];
      this.pendingCustomerIds = [];
      this.pendingPurchaseIds = [];
      this.pendingSupplierPaymentIds = [];
      this.pendingExpenseIds = [];
      this.pendingExpenseScheduleIds = [];
      this.pendingSupplierIds = [];
      this.pendingStockEventIds = [];

      // Never leave the cashier bar stuck on "Syncing…" for background pull apply.
      this.broadcastSyncStatus({
        timestamp,
        online,
        lastApiContactAt: posDatabaseService.getConfigValue('lastApiContactAt'),
        lastSyncAt: posDatabaseService.getConfigValue('lastSyncAt'),
        pending: posDatabaseService.getPendingSyncCounts(),
        lastSynced,
        invoicesSynced: lastSynced.bills,
        attendanceSynced: lastSynced.attendance,
        errors,
        syncing: false,
      });

      if (this.onlineCatchUpPending) {
        const alreadyPulled = Boolean(message.pulled);
        this.onlineCatchUpPending = false;
        if (online && !alreadyPulled) {
          logger.info('sync', 'Scheduling full sync after connectivity restored');
          setImmediate(() => this.triggerSyncCycle({ push: true, pull: true }));
        }
      }
      return;
    }

    if (message.type === 'SYNC_ERROR') {
      this.syncInFlight = false;
      this.broadcastSyncStatus({
        timestamp: String(message.timestamp),
        online: Boolean(message.online),
        lastApiContactAt: posDatabaseService.getConfigValue('lastApiContactAt'),
        lastSyncAt: posDatabaseService.getConfigValue('lastSyncAt'),
        pending: posDatabaseService.getPendingSyncCounts(),
        lastSynced: EMPTY_COUNTS,
        invoicesSynced: 0,
        attendanceSynced: 0,
        errors: Array.isArray(message.errors) ? (message.errors as string[]) : ['Sync error'],
        syncing: false,
      });
      if (this.onlineCatchUpPending && Boolean(message.online)) {
        this.onlineCatchUpPending = false;
        setImmediate(() => this.triggerSyncCycle({ push: true, pull: true }));
      }
    }
  }

  private triggerSyncCycle(options: { push: boolean; pull: boolean }): void {
    if (this.worker === null) return;
    if (this.syncInFlight) return;
    this.syncInFlight = true;

    // Heal seed-vs-cloud lot UUID duplicates before reading the outbox.
    try {
      const healed = posDatabaseService.reconcileDuplicateLots();
      if (healed.orphansRemoved > 0) {
        logger.info('sync', 'Reconciled duplicate local lots before push', healed);
      }
    } catch (error) {
      logger.exception('sync', 'Lot reconcile failed', error);
    }

    const unsyncedInvoices = options.push ? posDatabaseService.getUnsyncedInvoices() : [];
    const unsyncedAttendance = options.push ? posDatabaseService.getUnsyncedAttendance() : [];
    const unsyncedCustomers = options.push ? posDatabaseService.getUnsyncedCustomers() : [];
    const unsyncedSuppliers = options.push ? posDatabaseService.getUnsyncedSuppliers() : [];
    const unsyncedPurchases = options.push ? posDatabaseService.getUnsyncedPurchases() : [];
    const unsyncedSupplierPayments = options.push
      ? posDatabaseService.getUnsyncedSupplierPayments()
      : [];
    const unsyncedExpenses = options.push ? posDatabaseService.getUnsyncedExpenses() : [];
    const unsyncedExpenseSchedules = options.push
      ? posDatabaseService.getUnsyncedExpenseSchedules()
      : [];
    const unsyncedStockEvents = options.push ? posDatabaseService.getUnsyncedStockEvents() : [];
    const unsyncedProductDiscards = options.push
      ? posDatabaseService.getUnsyncedProductDiscards()
      : [];
    const config = posDatabaseService.getConfig();

    this.pendingInvoiceIds = unsyncedInvoices.map((inv) => inv.id);
    this.pendingAttendanceIds = unsyncedAttendance.map((att) => att.id);
    this.pendingCustomerIds = unsyncedCustomers.map((c) => String(c.id));
    this.pendingSupplierIds = unsyncedSuppliers.map((s) => String(s.id));
    this.pendingPurchaseIds = unsyncedPurchases.map((p) => String(p.id));
    this.pendingSupplierPaymentIds = unsyncedSupplierPayments.map((p) => String(p.id));
    this.pendingExpenseIds = unsyncedExpenses.map((e) => String(e.id));
    this.pendingExpenseScheduleIds = unsyncedExpenseSchedules.map((e) => String(e.id));
    this.pendingStockEventIds = unsyncedStockEvents.map((e) => String(e.id));
    this.pendingProductDiscardIds = unsyncedProductDiscards.map((e) => String(e.sync_id));

    // Keep syncInFlight true until SYNC_COMPLETE/SYNC_BUSY/SYNC_ERROR — clearing it
    // early here allowed overlapping TRIGGER_SYNC and a stuck "busy" latch.

    const invoicePayloads = unsyncedInvoices.map((invoice) => ({
      id: invoice.id,
      tenantId: invoice.tenantId,
      facilityId: invoice.facilityId,
      cashierId: resolveCashierIdForSync(String(invoice.cashierId)),
      cashierName: invoice.cashierName,
      customerPayload: invoice.customerPayload,
      invoiceNumber: invoice.invoiceNumber,
      saleType: invoice.saleType,
      status: invoice.status,
      customerMobile: invoice.customerMobile,
      subtotal: invoice.subtotal,
      taxableValue: invoice.taxableValue,
      taxTotal: invoice.taxTotal,
      discountTotal: invoice.discountTotal,
      billDiscountPercent: invoice.billDiscountPercent,
      redeemAmount: invoice.redeemAmount,
      grossSale: invoice.grossSale,
      roundOff: invoice.roundOff,
      amountTendered: invoice.amountTendered,
      changeDue: invoice.changeDue,
      returnOfInvoiceId: invoice.returnOfInvoiceId,
      finalPayable: invoice.finalPayable,
      paymentChannel: invoice.paymentChannel,
      originSource: invoice.originSource,
      createdAt: invoice.createdAt,
      amendVersion: invoice.amendVersion ?? 0,
      isAmend: (invoice.amendVersion ?? 0) > 0,
      syncClientEventId: invoice.syncClientEventId || undefined,
      items: invoice.items.map((item) => ({
        id: item.lineId || `${invoice.id}-${item.lotId}`,
        productId: item.productId,
        lotId: item.lotId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        calculatedTax: item.calculatedTax,
        netAmount: item.netAmount,
        barcode: item.barcode,
        batchNumber: item.batchNumber,
        mrp: item.mrp,
        discountPercent: item.discountPercent,
        discountAmount: item.discountAmount,
      })),
    }));

    const attendancePayloads = unsyncedAttendance.map((record) => ({
      id: record.id,
      tenantId: record.tenantId,
      userId: record.userId,
      facilityId: record.facilityId,
      clockIn: record.clockIn,
      clockOut: record.clockOut,
      biometricSignatureHash: record.biometricSignatureHash,
    }));

    const customerPayloads = unsyncedCustomers.map((c) => ({
      id: String(c.id),
      tenantId: config.tenantId,
      name: String(c.name),
      mobile: String(c.mobile),
      email: c.email ? String(c.email) : null,
      address: c.address ? String(c.address) : null,
      city: c.city ? String(c.city) : null,
      state: c.state ? String(c.state) : null,
      pincode: c.pincode ? String(c.pincode) : null,
      previousDue: Number(c.previous_due ?? 0),
      membershipCard: c.membership_card ? String(c.membership_card) : null,
      loyaltyPoints: Number(c.loyalty_points ?? 0),
      whatsappOptIn: Number(c.whatsapp_opt_in ?? 0) === 1,
      updatedAt: String(c.updated_at ?? new Date().toISOString()),
    }));

    const supplierPayloads = unsyncedSuppliers.map((s) => ({
      id: String(s.id),
      tenantId: config.tenantId,
      name: String(s.name),
      mobile: s.mobile ? String(s.mobile) : null,
      email: s.email ? String(s.email) : null,
      gstin: s.gstin ? String(s.gstin) : null,
      outstandingDue: Number(s.outstanding_due ?? 0),
      updatedAt: String(s.updated_at ?? new Date().toISOString()),
    }));

    const expenseSchedulePayloads = unsyncedExpenseSchedules.map((e) => ({
      id: String(e.id),
      tenantId: String(e.tenant_id ?? config.tenantId),
      facilityId: e.facility_id ? String(e.facility_id) : undefined,
      purpose: String(e.purpose),
      amount: Number(e.amount),
      dayOfMonth: Number(e.day_of_month ?? 1),
      category: String(e.category ?? 'MISC'),
      paymentMode: e.payment_mode ? String(e.payment_mode) : undefined,
      payee: e.payee ? String(e.payee) : undefined,
      notes: e.notes ? String(e.notes) : undefined,
      isActive: Number(e.is_active ?? 1) === 1,
      startMonth: e.start_month ? String(e.start_month) : null,
      endMonth: e.end_month ? String(e.end_month) : null,
    }));

    const purchasePayloads = unsyncedPurchases.map((p) => {
      const items = (p.items as Array<Record<string, unknown>> | undefined) ?? [];
      return {
        id: String(p.id),
        tenantId: String(p.tenant_id),
        facilityId: String(p.facility_id),
        supplierId: String(p.supplier_id),
        invoiceNumber: p.invoice_number ? String(p.invoice_number) : undefined,
        invoiceDate: String(p.invoice_date),
        gstMode: String(p.gst_mode ?? 'NON_GST'),
        remark: p.remark ? String(p.remark) : undefined,
        status: String(p.status ?? 'COMPLETED'),
        otherCharges: Number(p.other_charges ?? 0),
        paidAmount: Number(p.paid_amount ?? 0),
        paymentMode: p.payment_mode ? String(p.payment_mode) : undefined,
        items: items.map((item) => ({
          productId: item.product_id ? String(item.product_id) : undefined,
          productName: String(item.product_name),
          barcode: item.barcode ? String(item.barcode) : undefined,
          sku: item.sku ? String(item.sku) : undefined,
          quantity: Number(item.quantity),
          purchaseRate: Number(item.purchase_rate),
          mrp: Number(item.mrp),
          saleRate: Number(item.sale_rate),
          gstPercent: Number(item.gst_percent ?? 0),
          lotId: item.lot_id ? String(item.lot_id) : null,
          isNewProduct: Number(item.is_new_product ?? 0) === 1,
        })),
      };
    });

    const supplierPaymentPayloads = unsyncedSupplierPayments.map((p) => ({
      id: String(p.id),
      tenantId: String(p.tenant_id),
      supplierId: String(p.supplier_id),
      amount: Number(p.amount),
      paymentMode: String(p.payment_mode ?? 'CASH'),
      entryDate: String(p.entry_date),
      remark: p.remark ? String(p.remark) : undefined,
      referenceNo: p.reference_no ? String(p.reference_no) : String(p.id),
    }));

    const expensePayloads = unsyncedExpenses.map((e) => ({
      id: String(e.id),
      tenantId: String(e.tenant_id),
      facilityId: e.facility_id ? String(e.facility_id) : undefined,
      expenseDate: String(e.expense_date),
      amount: Number(e.amount),
      purpose: String(e.purpose),
      category: String(e.category ?? 'MISC'),
      paymentMode: e.payment_mode ? String(e.payment_mode) : undefined,
      payee: e.payee ? String(e.payee) : undefined,
      notes: e.notes ? String(e.notes) : undefined,
      scheduleId: e.schedule_id ? String(e.schedule_id) : undefined,
      periodKey: e.period_key ? String(e.period_key) : undefined,
      isRecurringGenerated: Number(e.is_recurring_generated ?? 0) === 1,
      createdBy: e.created_by ? String(e.created_by) : undefined,
    }));

    const stockEventPayloads = unsyncedStockEvents.map((e) => ({
      id: String(e.id),
      tenantId: String(e.tenant_id),
      facilityId: String(e.facility_id),
      eventType: String(e.event_type) as 'DUMP' | 'CORRECTION' | 'TRANSFER',
      productId: String(e.product_id),
      lotId: String(e.lot_id),
      quantity: Number(e.quantity ?? 0),
      newQuantity:
        e.new_quantity !== null && e.new_quantity !== undefined ? Number(e.new_quantity) : undefined,
      toFacilityId: e.to_facility_id ? String(e.to_facility_id) : undefined,
      remark: e.remark ? String(e.remark) : undefined,
      createdAt: String(e.created_at),
    }));

    const productDiscardPayloads = unsyncedProductDiscards.map((e) => ({
      id: String(e.sync_id),
      tenantId: config.tenantId,
      productId: String(e.product_id),
      action: Number(e.is_discarded) === 1 ? ('DISCARD' as const) : ('RESTORE' as const),
      reason: e.discard_reason ? String(e.discard_reason) : undefined,
      createdAt: String(e.updated_at ?? new Date().toISOString()),
    }));

    this.worker.postMessage({
      type: 'TRIGGER_SYNC',
      push: options.push,
      pull: options.pull,
      hydrateCustomerDirectory:
        posDatabaseService.getConfigValue('customerAddressHydratePending') === '1',
      unsyncedData: {
        invoices: invoicePayloads,
        attendanceRecords: attendancePayloads,
        customers: customerPayloads,
        suppliers: supplierPayloads,
        purchases: purchasePayloads,
        supplierPayments: supplierPaymentPayloads,
        expenses: expensePayloads,
        expenseSchedules: expenseSchedulePayloads,
        stockEvents: stockEventPayloads,
        productDiscards: productDiscardPayloads,
      },
      since: posDatabaseService.getConfigValue('lastPullAt') || null,
    });
  }

  private broadcastSyncStatus(event: SyncStatusEvent): void {
    if (this.mainWindow !== null && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('sync:status', event);
    }
  }
}

export const syncDaemon = new SyncDaemon();
