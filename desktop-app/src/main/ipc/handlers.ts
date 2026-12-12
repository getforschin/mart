import { ipcMain, IpcMainInvokeEvent } from 'electron';
import { posDatabaseService } from '../database/pos-database.service';
import {
  exportDiagnosticsBundle,
  getDiagnosticsStatus,
  logger,
  openLogsFolder,
} from '../diagnostics';
import { syncDaemon } from '../sync/sync-daemon';
import { getAppMeta } from '../../shared/app-meta';
import {
  checkForPosUpdates,
  getUpdateStatus,
  quitAndInstallUpdate,
} from '../updates/auto-update';
import {
  AppMetaInfo,
  BarcodeResolutionResult,
  CreateInvoicePayload,
  DiagnosticsBundleResult,
  DiagnosticsStatus,
  EditInvoicePayload,
  InventoryRow,
  ListInvoicesOptions,
  LocalAttendanceRecord,
  LocalOrderInvoice,
  LoginRequest,
  PosConfig,
  PosCustomer,
  PosFacility,
  PosSession,
  PosUpdateStatus,
  ProductSearchHit,
  SalesReportSummary,
} from '../../shared/types';

/** High-frequency UI probes — success is silent unless slow. Failures always log. */
const QUIET_IPC_OK = new Set([
  'pos:getSession',
  'pos:getConfig',
  'pos:getAppMeta',
  'pos:getUpdateStatus',
  'pos:getPendingSyncCounts',
  'pos:getSyncMeta',
  'pos:listInventory',
  'pos:searchProducts',
  'pos:searchReturnableLines',
  'pos:searchCustomers',
  'pos:lookupCustomerByMobile',
  'pos:previewNextInvoiceNumber',
  'pos:listDraftInvoices',
  'pos:getDiagnosticsStatus',
  'pos:logClientEvent',
]);

function logIpcOk(channel: string, ms: number): void {
  if (QUIET_IPC_OK.has(channel) && ms < 250) return;
  logger.verbose('ipc', `${channel} ok`, { ms });
}

function isPromiseLike<T>(value: unknown): value is Promise<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

function wrapHandler<TArgs extends unknown[], TResult>(
  channel: string,
  handler: (...args: TArgs) => TResult,
): (...args: TArgs) => TResult {
  return (...args: TArgs): TResult => {
    const started = Date.now();
    try {
      const result = handler(...args);
      if (isPromiseLike<TResult>(result)) {
        return result.then(
          (value) => {
            logIpcOk(channel, Date.now() - started);
            return value;
          },
          (error: unknown) => {
            logger.exception('ipc', `${channel} failed`, error, { ms: Date.now() - started });
            const message = error instanceof Error ? error.message : 'Unknown IPC handler error';
            throw new Error(message);
          },
        ) as TResult;
      }
      logIpcOk(channel, Date.now() - started);
      return result;
    } catch (error) {
      logger.exception('ipc', `${channel} failed`, error, { ms: Date.now() - started });
      const message = error instanceof Error ? error.message : 'Unknown IPC handler error';
      throw new Error(message);
    }
  };
}

export function registerIpcHandlers(): void {
  ipcMain.handle('pos:getAppMeta', wrapHandler('pos:getAppMeta', (): AppMetaInfo => getAppMeta()));

  ipcMain.handle(
    'pos:getUpdateStatus',
    wrapHandler('pos:getUpdateStatus', (): PosUpdateStatus => getUpdateStatus()),
  );
  ipcMain.handle(
    'pos:checkForUpdates',
    wrapHandler('pos:checkForUpdates', (): Promise<PosUpdateStatus> => checkForPosUpdates(true)),
  );
  ipcMain.handle(
    'pos:quitAndInstallUpdate',
    wrapHandler('pos:quitAndInstallUpdate', (): { ok: boolean; reason?: string } =>
      quitAndInstallUpdate(),
    ),
  );

  ipcMain.handle('pos:getConfig', wrapHandler('pos:getConfig', (): PosConfig => posDatabaseService.getConfig()));

  ipcMain.handle('pos:getFacilities', wrapHandler('pos:getFacilities', (): PosFacility[] => posDatabaseService.auth.getFacilities()),
  );

  ipcMain.handle('pos:login', wrapHandler('pos:login', (_event: IpcMainInvokeEvent, credentials: LoginRequest): PosSession => {
      if (!credentials?.username || !credentials?.password || !credentials?.facilityId) {
        throw new Error('Username, password, and center are required');
      }
      logger.info('auth', 'Login attempt', {
        username: credentials.username,
        facilityId: credentials.facilityId,
      });
      const session = posDatabaseService.auth.login(
        credentials.username,
        credentials.password,
        credentials.facilityId,
      );
      logger.info('auth', 'Login success', {
        userId: session.user.id,
        username: session.user.username,
        role: session.user.role,
        facilityId: session.facility.id,
      });
      return session;
    }),
  );

  ipcMain.handle('pos:logout', wrapHandler('pos:logout', (): void => posDatabaseService.auth.logout()));

  ipcMain.handle('pos:getSession', wrapHandler('pos:getSession', (): PosSession | null => posDatabaseService.auth.getSession()),
  );

  ipcMain.handle('pos:lookupCustomerByMobile', wrapHandler('pos:lookupCustomerByMobile', (_event: IpcMainInvokeEvent, mobile: string): PosCustomer | null => {
      return posDatabaseService.lookupCustomerByMobile(mobile);
    }),
  );

  ipcMain.handle('pos:upsertCustomer', wrapHandler('pos:upsertCustomer', 
      (
        _event: IpcMainInvokeEvent,
        input: {
          id?: string;
          name: string;
          mobile: string;
          email?: string | null;
          address?: string | null;
          city?: string | null;
          state?: string | null;
          pincode?: string | null;
          whatsappOptIn?: boolean;
        },
      ): PosCustomer => {
        if (!input || typeof input.name !== 'string' || typeof input.mobile !== 'string') {
          throw new Error('Customer name and mobile are required');
        }
        return posDatabaseService.upsertCustomer(input);
      },
    ),
  );

  ipcMain.handle('pos:searchCustomers', wrapHandler('pos:searchCustomers', (_event: IpcMainInvokeEvent, query: string): PosCustomer[] => {
      if (typeof query !== 'string') throw new Error('Query must be a string');
      return posDatabaseService.searchCustomers(query);
    }),
  );

  ipcMain.handle('pos:resolveBarcode', wrapHandler('pos:resolveBarcode', (_event: IpcMainInvokeEvent, barcode: string): BarcodeResolutionResult => {
      if (typeof barcode !== 'string') throw new Error('Barcode must be a string');
      return posDatabaseService.resolveBarcode(barcode);
    }),
  );

  ipcMain.handle('pos:searchProducts', wrapHandler('pos:searchProducts', (_event: IpcMainInvokeEvent, query: string): ProductSearchHit[] => {
      if (typeof query !== 'string') throw new Error('Query must be a string');
      return posDatabaseService.searchProducts(query);
    }),
  );

  ipcMain.handle(
    'pos:searchReturnableLines',
    wrapHandler('pos:searchReturnableLines', (_event: IpcMainInvokeEvent, query: string) => {
      if (typeof query !== 'string') throw new Error('Query must be a string');
      return posDatabaseService.searchReturnableLines(query);
    }),
  );

  ipcMain.handle('pos:previewNextInvoiceNumber', wrapHandler('pos:previewNextInvoiceNumber', (): string => posDatabaseService.previewNextInvoiceNumber()),
  );

  ipcMain.handle('pos:listInventory', wrapHandler('pos:listInventory', 
      (
        _event: IpcMainInvokeEvent,
        query?: string,
        options?: { inStockOnly?: boolean; sortBy?: 'name' | 'mrp' | 'qty' },
      ): InventoryRow[] => {
        return posDatabaseService.listInventory(typeof query === 'string' ? query : '', options ?? {});
      },
    ),
  );

  ipcMain.handle('pos:listInvoices', wrapHandler('pos:listInvoices', (_event: IpcMainInvokeEvent, limitOrOptions?: number | ListInvoicesOptions): LocalOrderInvoice[] => {
      return posDatabaseService.listInvoices(
        typeof limitOrOptions === 'number' || (limitOrOptions && typeof limitOrOptions === 'object')
          ? limitOrOptions
          : 3000,
      );
    }),
  );

  ipcMain.handle('pos:listDraftInvoices', wrapHandler('pos:listDraftInvoices', (): LocalOrderInvoice[] => posDatabaseService.listDraftInvoices()),
  );

  ipcMain.handle('pos:getInvoice', wrapHandler('pos:getInvoice', (_event: IpcMainInvokeEvent, invoiceId: string): LocalOrderInvoice => {
      if (typeof invoiceId !== 'string' || !invoiceId) throw new Error('Invoice id required');
      return posDatabaseService.getInvoice(invoiceId);
    }),
  );

  ipcMain.handle('pos:editInvoice', wrapHandler('pos:editInvoice', (_event: IpcMainInvokeEvent, payload: EditInvoicePayload): LocalOrderInvoice => {
      if (!payload?.invoiceId) throw new Error('Invalid edit payload');
      return posDatabaseService.editInvoice(payload);
    }),
  );

  ipcMain.handle('pos:listSaleEditLog', wrapHandler('pos:listSaleEditLog', (_event: IpcMainInvokeEvent, invoiceId: string) => {
      if (typeof invoiceId !== 'string' || !invoiceId) throw new Error('Invoice id required');
      return posDatabaseService.listSaleEditLog(invoiceId);
    }),
  );

  ipcMain.handle('pos:deleteDraftInvoice', wrapHandler('pos:deleteDraftInvoice', (_event: IpcMainInvokeEvent, invoiceId: string): void => {
      if (typeof invoiceId !== 'string' || !invoiceId) throw new Error('Invoice id required');
      posDatabaseService.deleteDraftInvoice(invoiceId);
    }),
  );

  ipcMain.handle('pos:getSalesReportSummary', wrapHandler('pos:getSalesReportSummary', (): SalesReportSummary => posDatabaseService.getSalesReportSummary()),
  );

  ipcMain.handle('pos:createInvoice', wrapHandler('pos:createInvoice', 
      (_event: IpcMainInvokeEvent, payload: CreateInvoicePayload): LocalOrderInvoice => {
        if (!payload) throw new Error('Invalid invoice payload');
        return posDatabaseService.createInvoice(payload);
      },
    ),
  );

  ipcMain.handle('pos:getUnsyncedInvoices', wrapHandler('pos:getUnsyncedInvoices', (): LocalOrderInvoice[] => posDatabaseService.getUnsyncedInvoices()),
  );

  ipcMain.handle('pos:getUnsyncedAttendance', wrapHandler('pos:getUnsyncedAttendance', (): LocalAttendanceRecord[] => posDatabaseService.getUnsyncedAttendance()),
  );

  ipcMain.handle('pos:getPendingSyncCounts', wrapHandler('pos:getPendingSyncCounts', () => posDatabaseService.getPendingSyncCounts()),
  );

  ipcMain.handle('pos:getSyncMeta', wrapHandler('pos:getSyncMeta', () => ({
      lastApiContactAt: posDatabaseService.getConfigValue('lastApiContactAt'),
      lastSyncAt: posDatabaseService.getConfigValue('lastSyncAt'),
    })),
  );

  ipcMain.handle('pos:listAllCustomers', wrapHandler('pos:listAllCustomers', (_event: IpcMainInvokeEvent, query?: string): PosCustomer[] => {
      return posDatabaseService.listAllCustomers(typeof query === 'string' ? query : '');
    }),
  );

  ipcMain.handle('pos:listSuppliers', wrapHandler('pos:listSuppliers', () => posDatabaseService.listSuppliersLocal()),
  );

  ipcMain.handle('pos:upsertSupplier', wrapHandler('pos:upsertSupplier', 
      (
        _event: IpcMainInvokeEvent,
        input: { id?: string; name: string; mobile?: string; email?: string; gstin?: string },
      ) => posDatabaseService.upsertSupplierLocal(input),
    ),
  );

  ipcMain.handle('pos:listPurchases', wrapHandler('pos:listPurchases', () => posDatabaseService.listPurchasesLocal()),
  );

  ipcMain.handle('pos:createPurchase', wrapHandler('pos:createPurchase', (_event: IpcMainInvokeEvent, input: Parameters<typeof posDatabaseService.createPurchaseLocal>[0]) =>
      posDatabaseService.createPurchaseLocal(input),
    ),
  );

  ipcMain.handle('pos:createPurchaseReturn', wrapHandler('pos:createPurchaseReturn', (_event: IpcMainInvokeEvent, input: Parameters<typeof posDatabaseService.createPurchaseReturnLocal>[0]) =>
      posDatabaseService.createPurchaseReturnLocal(input),
    ),
  );

  ipcMain.handle('pos:updatePurchase', wrapHandler('pos:updatePurchase', (_event: IpcMainInvokeEvent, purchaseId: string, input: Parameters<typeof posDatabaseService.updatePurchaseLocal>[1]) =>
      posDatabaseService.updatePurchaseLocal(purchaseId, input),
    ),
  );

  ipcMain.handle('pos:getProductPurchaseHistory', wrapHandler('pos:getProductPurchaseHistory', (_event: IpcMainInvokeEvent, productId: string, filters: Parameters<typeof posDatabaseService.getProductPurchaseHistoryLocal>[1]) =>
      posDatabaseService.getProductPurchaseHistoryLocal(productId, filters),
    ),
  );

  ipcMain.handle('pos:dumpStock', wrapHandler('pos:dumpStock', (_event: IpcMainInvokeEvent, input: Parameters<typeof posDatabaseService.dumpStockLocal>[0]) => {
      posDatabaseService.dumpStockLocal(input);
    }),
  );

  ipcMain.handle('pos:correctStock', wrapHandler('pos:correctStock', (_event: IpcMainInvokeEvent, input: Parameters<typeof posDatabaseService.correctStockLocal>[0]) => {
      posDatabaseService.correctStockLocal(input);
    }),
  );

  ipcMain.handle('pos:paySupplier', wrapHandler('pos:paySupplier', (_event: IpcMainInvokeEvent, input: Parameters<typeof posDatabaseService.paySupplierLocal>[0]) =>
      posDatabaseService.paySupplierLocal(input),
    ),
  );
  ipcMain.handle('pos:createExpense', wrapHandler('pos:createExpense', (_event: IpcMainInvokeEvent, input: Parameters<typeof posDatabaseService.createExpenseLocal>[0]) =>
      posDatabaseService.createExpenseLocal(input),
    ),
  );
  ipcMain.handle('pos:listExpenses', wrapHandler('pos:listExpenses', (_event: IpcMainInvokeEvent, from?: string, to?: string) =>
      posDatabaseService.listExpensesLocal(from, to),
    ),
  );
  ipcMain.handle('pos:listExpenseSchedules', wrapHandler('pos:listExpenseSchedules', () => posDatabaseService.listExpenseSchedulesLocal()),
  );
  ipcMain.handle('pos:upsertExpenseSchedule', wrapHandler('pos:upsertExpenseSchedule', 
      (_event: IpcMainInvokeEvent, input: Parameters<typeof posDatabaseService.upsertExpenseScheduleLocal>[0]) =>
        posDatabaseService.upsertExpenseScheduleLocal(input),
    ),
  );
  ipcMain.handle('pos:runExpenseSchedules', wrapHandler('pos:runExpenseSchedules', (_event: IpcMainInvokeEvent, asOf?: string) =>
      posDatabaseService.runExpenseSchedulesLocal(asOf),
    ),
  );
  ipcMain.handle('pos:getProfitLoss', wrapHandler('pos:getProfitLoss', (_event: IpcMainInvokeEvent, from: string, to: string) =>
      posDatabaseService.getLocalProfitLoss(from, to),
    ),
  );

  ipcMain.handle('pos:startStocktake', wrapHandler('pos:startStocktake', (_event: IpcMainInvokeEvent, remark?: string) =>
      posDatabaseService.startStocktake(remark),
    ),
  );
  ipcMain.handle('pos:listStocktakeSessions', wrapHandler('pos:listStocktakeSessions', () => posDatabaseService.listStocktakeSessions()),
  );
  ipcMain.handle('pos:getStocktakeSession', wrapHandler('pos:getStocktakeSession', (_event: IpcMainInvokeEvent, sessionId: string) =>
      posDatabaseService.getStocktakeSession(sessionId),
    ),
  );
  ipcMain.handle('pos:updateStocktakeCount', wrapHandler('pos:updateStocktakeCount', 
      (
        _event: IpcMainInvokeEvent,
        input: { sessionId: string; lotId: string; countedQty: number; remark?: string },
      ) => posDatabaseService.updateStocktakeCount(input),
    ),
  );
  ipcMain.handle('pos:commitStocktake', wrapHandler('pos:commitStocktake', (_event: IpcMainInvokeEvent, sessionId: string) =>
      posDatabaseService.commitStocktake(sessionId),
    ),
  );
  ipcMain.handle('pos:cancelStocktake', wrapHandler('pos:cancelStocktake', (_event: IpcMainInvokeEvent, sessionId: string) =>
      posDatabaseService.cancelStocktake(sessionId),
    ),
  );
  ipcMain.handle('pos:getDashboardSnapshot', wrapHandler('pos:getDashboardSnapshot', () => posDatabaseService.getDashboardSnapshot()),
  );
  ipcMain.handle(
    'pos:listDeadStock',
    wrapHandler('pos:listDeadStock', (_event: IpcMainInvokeEvent, idleDays?: number) =>
      posDatabaseService.listDeadStockLocal(idleDays),
    ),
  );
  ipcMain.handle(
    'pos:discardProduct',
    wrapHandler(
      'pos:discardProduct',
      (_event: IpcMainInvokeEvent, productId: string, reason?: string) =>
        posDatabaseService.discardProductLocal(productId, reason),
    ),
  );
  ipcMain.handle(
    'pos:restoreProduct',
    wrapHandler('pos:restoreProduct', (_event: IpcMainInvokeEvent, productId: string) =>
      posDatabaseService.restoreProductLocal(productId),
    ),
  );
  ipcMain.handle('pos:printReceipt', wrapHandler('pos:printReceipt', async (_event: IpcMainInvokeEvent, invoiceId: string) => {
      const { printInvoiceReceipt } = await import('../print/print-service');
      return printInvoiceReceipt(invoiceId);
    }),
  );

  ipcMain.handle('pos:getReceiptPrintSettings', wrapHandler('pos:getReceiptPrintSettings', async () => {
      const { getReceiptPrintSettings } = await import('../print/print-service');
      return getReceiptPrintSettings();
    }),
  );

  ipcMain.handle('pos:saveReceiptPrintSettings', wrapHandler('pos:saveReceiptPrintSettings', async (_event: IpcMainInvokeEvent, input: Record<string, unknown>) => {
      const { saveReceiptPrintSettings } = await import('../print/print-service');
      return saveReceiptPrintSettings(input as never);
    }),
  );

  ipcMain.handle(
    'pos:saveReceiptConnectionSettings',
    wrapHandler('pos:saveReceiptConnectionSettings', async (_event: IpcMainInvokeEvent, input: Record<string, unknown>) => {
      const { saveReceiptConnectionSettings } = await import('../print/print-service');
      return saveReceiptConnectionSettings(input as never);
    }),
  );

  ipcMain.handle('pos:getReceiptFormatSyncMeta', wrapHandler('pos:getReceiptFormatSyncMeta', async () => {
      const { getReceiptFormatSyncMeta } = await import('../print/print-service');
      return getReceiptFormatSyncMeta();
    }),
  );

  ipcMain.handle('pos:refreshReceiptFormatFromCentral', wrapHandler('pos:refreshReceiptFormatFromCentral', async () => {
      const { refreshReceiptFormatFromCentral } = await import('../print/central-receipt-client');
      return refreshReceiptFormatFromCentral();
    }),
  );

  ipcMain.handle(
    'pos:pushReceiptFormatToCentral',
    wrapHandler('pos:pushReceiptFormatToCentral', async (_event: IpcMainInvokeEvent, input: Record<string, unknown>) => {
      const { pushReceiptFormatToCentral } = await import('../print/central-receipt-client');
      return pushReceiptFormatToCentral(input as never);
    }),
  );

  ipcMain.handle('pos:listReceiptTemplates', wrapHandler('pos:listReceiptTemplates', async () => {
      const { listReceiptTemplates } = await import('../print/print-service');
      return listReceiptTemplates();
    }),
  );

  ipcMain.handle('pos:getAppearanceSettings', wrapHandler('pos:getAppearanceSettings', async () => {
      const { getAppearanceSettings } = await import('../appearance/appearance-service');
      return getAppearanceSettings();
    }),
  );

  ipcMain.handle(
    'pos:updateAppearanceSettings',
    wrapHandler('pos:updateAppearanceSettings', async (_event: IpcMainInvokeEvent, input: { colorScheme: 'light' | 'dark' }) => {
      const { pushAppearanceToCentral } = await import('../appearance/central-appearance-client');
      return pushAppearanceToCentral(input);
    }),
  );

  ipcMain.handle('pos:listSystemPrinters', wrapHandler('pos:listSystemPrinters', async () => {
      const { listSystemPrinters } = await import('../print/print-service');
      return listSystemPrinters();
    }),
  );

  ipcMain.handle('pos:previewReceipt', wrapHandler('pos:previewReceipt', async (_event: IpcMainInvokeEvent, invoiceId: string) => {
      const { previewReceipt } = await import('../print/print-service');
      return previewReceipt(invoiceId);
    }),
  );

  ipcMain.handle('pos:previewReceiptSample', wrapHandler('pos:previewReceiptSample', async (_event: IpcMainInvokeEvent, settings?: Record<string, unknown>) => {
      const { previewReceiptSample } = await import('../print/print-service');
      return previewReceiptSample(settings as never);
    }),
  );

  ipcMain.handle('pos:printTestReceipt', wrapHandler('pos:printTestReceipt', async () => {
      const { printTestReceipt } = await import('../print/print-service');
      return printTestReceipt();
    }),
  );

  ipcMain.handle('pos:getLabelPrintSettings', wrapHandler('pos:getLabelPrintSettings', async () => {
      const { getLabelPrintSettings } = await import('../print/print-service');
      return getLabelPrintSettings();
    }),
  );

  ipcMain.handle('pos:saveLabelPrintSettings', wrapHandler('pos:saveLabelPrintSettings', async (_event: IpcMainInvokeEvent, input: Record<string, unknown>) => {
      const { saveLabelPrintSettings } = await import('../print/print-service');
      return saveLabelPrintSettings(input as never);
    }),
  );

  ipcMain.handle('pos:listLabelTemplates', wrapHandler('pos:listLabelTemplates', async () => {
      const { listLabelTemplates } = await import('../print/print-service');
      return listLabelTemplates();
    }),
  );

  ipcMain.handle('pos:previewLabel', wrapHandler('pos:previewLabel', async (_event: IpcMainInvokeEvent, lotId: string) => {
      const { previewLabel } = await import('../print/print-service');
      return previewLabel(lotId);
    }),
  );

  ipcMain.handle('pos:previewLabelSample', wrapHandler('pos:previewLabelSample', async (_event: IpcMainInvokeEvent, settings?: Record<string, unknown>) => {
      const { previewLabelSample } = await import('../print/print-service');
      return previewLabelSample(settings as never);
    }),
  );

  ipcMain.handle('pos:printLabels', wrapHandler('pos:printLabels', 
      async (
        _event: IpcMainInvokeEvent,
        items: Array<{ lotId: string; copies?: number; barcode?: string }>,
      ) => {
        const { printLabels } = await import('../print/print-service');
        return printLabels(items);
      },
    ),
  );

  ipcMain.handle('pos:printTestLabel', wrapHandler('pos:printTestLabel', async () => {
      const { printTestLabel } = await import('../print/print-service');
      return printTestLabel();
    }),
  );

  ipcMain.handle('pos:generateProductBarcode', wrapHandler('pos:generateProductBarcode', 
      async (
        _event: IpcMainInvokeEvent,
        input: { productId?: string; lotId?: string; assign?: boolean },
      ) => {
        const { generateProductBarcode } = await import('../print/print-service');
        return generateProductBarcode(input ?? {});
      },
    ),
  );

  ipcMain.handle(
    'pos:checkConnectivity',
    async (): Promise<boolean> => {
      // Prefer last known status from sync daemon — avoid blocking POS UI on API.
      const cached = posDatabaseService.getConfigValue('lastOnline');
      if (cached === '1') return true;
      if (cached === '0') return false;
      const config = posDatabaseService.getConfig();
      try {
        const response = await fetch(`${config.apiBaseUrl}/api/v1/health`, {
          method: 'GET',
          signal: AbortSignal.timeout(5000),
        });
        logger.verbose('connectivity', 'Health probe result', {
          ok: response.ok,
          status: response.status,
          apiBaseUrl: config.apiBaseUrl,
        });
        return response.ok;
      } catch (error) {
        logger.warn('connectivity', 'Health probe failed', {
          apiBaseUrl: config.apiBaseUrl,
          error: error instanceof Error ? error.message : String(error),
        });
        return false;
      }
    },
  );

  ipcMain.handle('pos:requestManualSync', wrapHandler('pos:requestManualSync', () => syncDaemon.requestManualSync()));

  ipcMain.handle(
    'pos:getDiagnosticsStatus',
    wrapHandler('pos:getDiagnosticsStatus', (): DiagnosticsStatus => getDiagnosticsStatus()),
  );

  ipcMain.handle(
    'pos:exportDiagnosticsBundle',
    wrapHandler(
      'pos:exportDiagnosticsBundle',
      async (): Promise<DiagnosticsBundleResult> => exportDiagnosticsBundle({ reveal: true }),
    ),
  );

  ipcMain.handle(
    'pos:openLogsFolder',
    wrapHandler('pos:openLogsFolder', async () => openLogsFolder()),
  );

  ipcMain.handle(
    'pos:logClientEvent',
    wrapHandler(
      'pos:logClientEvent',
      (
        _event: IpcMainInvokeEvent,
        input: { level?: 'error' | 'warn' | 'info' | 'verbose'; scope?: string; message: string; meta?: Record<string, unknown> },
      ): void => {
        const level = input?.level ?? 'info';
        const scope = input?.scope ? `ui:${input.scope}` : 'ui';
        const message = input?.message || '(empty ui log)';
        const meta = input?.meta;
        if (level === 'error') logger.error(scope, message, meta);
        else if (level === 'warn') logger.warn(scope, message, meta);
        else if (level === 'verbose') logger.verbose(scope, message, meta);
        else logger.info(scope, message, meta);
      },
    ),
  );
}
