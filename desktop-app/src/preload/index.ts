import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';
import {
  BarcodeResolutionResult,
  CreateInvoicePayload,
  EditInvoicePayload,
  InventoryRow,
  ListInvoicesOptions,
  LocalAttendanceRecord,
  LocalOrderInvoice,
  LocalStocktakeSession,
  LoginRequest,
  PosApi,
  PosConfig,
  PosCustomer,
  PosFacility,
  PosSession,
  PosUpdateStatus,
  ProductSearchHit,
  SaleEditLogEntry,
  SalesReportSummary,
  SyncStatusEvent,
} from '../shared/types';

const posApi: PosApi = {
  getAppMeta: () => ipcRenderer.invoke('pos:getAppMeta'),
  getUpdateStatus: (): Promise<PosUpdateStatus> => ipcRenderer.invoke('pos:getUpdateStatus'),
  checkForUpdates: (): Promise<PosUpdateStatus> => ipcRenderer.invoke('pos:checkForUpdates'),
  quitAndInstallUpdate: (): Promise<{ ok: boolean; reason?: string }> =>
    ipcRenderer.invoke('pos:quitAndInstallUpdate'),
  onUpdateStatus: (callback: (event: PosUpdateStatus) => void): (() => void) => {
    const listener = (_ipcEvent: IpcRendererEvent, updateEvent: PosUpdateStatus): void => {
      callback(updateEvent);
    };
    ipcRenderer.on('pos:update-status', listener);
    return () => ipcRenderer.removeListener('pos:update-status', listener);
  },
  getConfig: (): Promise<PosConfig> => ipcRenderer.invoke('pos:getConfig'),
  getFacilities: (): Promise<PosFacility[]> => ipcRenderer.invoke('pos:getFacilities'),
  login: (credentials: LoginRequest): Promise<PosSession> =>
    ipcRenderer.invoke('pos:login', credentials),
  logout: (): Promise<void> => ipcRenderer.invoke('pos:logout'),
  getSession: (): Promise<PosSession | null> => ipcRenderer.invoke('pos:getSession'),
  lookupCustomerByMobile: (mobile: string): Promise<PosCustomer | null> =>
    ipcRenderer.invoke('pos:lookupCustomerByMobile', mobile),
  searchCustomers: (query: string): Promise<PosCustomer[]> =>
    ipcRenderer.invoke('pos:searchCustomers', query),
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
  }): Promise<PosCustomer> => ipcRenderer.invoke('pos:upsertCustomer', input),
  resolveBarcode: (barcode: string): Promise<BarcodeResolutionResult> =>
    ipcRenderer.invoke('pos:resolveBarcode', barcode),
  searchProducts: (query: string): Promise<ProductSearchHit[]> =>
    ipcRenderer.invoke('pos:searchProducts', query),
  searchReturnableLines: (query: string): Promise<import('../shared/types').ReturnableLineHit[]> =>
    ipcRenderer.invoke('pos:searchReturnableLines', query),
  previewNextInvoiceNumber: (): Promise<string> =>
    ipcRenderer.invoke('pos:previewNextInvoiceNumber'),
  listInventory: (
    query?: string,
    options?: { inStockOnly?: boolean; sortBy?: 'name' | 'mrp' | 'qty' },
  ): Promise<InventoryRow[]> => ipcRenderer.invoke('pos:listInventory', query ?? '', options ?? {}),
  listInvoices: (limitOrOptions?: number | ListInvoicesOptions): Promise<LocalOrderInvoice[]> =>
    ipcRenderer.invoke('pos:listInvoices', limitOrOptions ?? 3000),
  listDraftInvoices: (): Promise<LocalOrderInvoice[]> =>
    ipcRenderer.invoke('pos:listDraftInvoices'),
  getInvoice: (invoiceId: string): Promise<LocalOrderInvoice> =>
    ipcRenderer.invoke('pos:getInvoice', invoiceId),
  editInvoice: (payload: EditInvoicePayload): Promise<LocalOrderInvoice> =>
    ipcRenderer.invoke('pos:editInvoice', payload),
  listSaleEditLog: (invoiceId: string): Promise<SaleEditLogEntry[]> =>
    ipcRenderer.invoke('pos:listSaleEditLog', invoiceId),
  deleteDraftInvoice: (invoiceId: string): Promise<void> =>
    ipcRenderer.invoke('pos:deleteDraftInvoice', invoiceId),
  getSalesReportSummary: (): Promise<SalesReportSummary> =>
    ipcRenderer.invoke('pos:getSalesReportSummary'),
  createInvoice: (payload: CreateInvoicePayload): Promise<LocalOrderInvoice> =>
    ipcRenderer.invoke('pos:createInvoice', payload),
  getUnsyncedInvoices: (): Promise<LocalOrderInvoice[]> =>
    ipcRenderer.invoke('pos:getUnsyncedInvoices'),
  getUnsyncedAttendance: (): Promise<LocalAttendanceRecord[]> =>
    ipcRenderer.invoke('pos:getUnsyncedAttendance'),
  getPendingSyncCounts: () => ipcRenderer.invoke('pos:getPendingSyncCounts'),
  getSyncMeta: () => ipcRenderer.invoke('pos:getSyncMeta'),
  listAllCustomers: (query?: string) => ipcRenderer.invoke('pos:listAllCustomers', query ?? ''),
  listSuppliers: () => ipcRenderer.invoke('pos:listSuppliers'),
  upsertSupplier: (input) => ipcRenderer.invoke('pos:upsertSupplier', input),
  listPurchases: () => ipcRenderer.invoke('pos:listPurchases'),
  createPurchase: (input) => ipcRenderer.invoke('pos:createPurchase', input),
  createPurchaseReturn: (input) => ipcRenderer.invoke('pos:createPurchaseReturn', input),
  updatePurchase: (purchaseId, input) => ipcRenderer.invoke('pos:updatePurchase', purchaseId, input),
  getProductPurchaseHistory: (productId, filters) =>
    ipcRenderer.invoke('pos:getProductPurchaseHistory', productId, filters ?? {}),
  dumpStock: (input) => ipcRenderer.invoke('pos:dumpStock', input),
  correctStock: (input) => ipcRenderer.invoke('pos:correctStock', input),
  paySupplier: (input: {
    supplierId: string;
    amount: number;
    paymentMode: string;
    entryDate: string;
    remark?: string;
  }) => ipcRenderer.invoke('pos:paySupplier', input),
  createExpense: (input: {
    expenseDate: string;
    amount: number;
    purpose: string;
    category?: string;
    paymentMode?: string;
    payee?: string;
    notes?: string;
  }) => ipcRenderer.invoke('pos:createExpense', input),
  listExpenses: (from?: string, to?: string) => ipcRenderer.invoke('pos:listExpenses', from, to),
  listExpenseSchedules: () => ipcRenderer.invoke('pos:listExpenseSchedules'),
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
  }) => ipcRenderer.invoke('pos:upsertExpenseSchedule', input),
  runExpenseSchedules: (asOf?: string) => ipcRenderer.invoke('pos:runExpenseSchedules', asOf),
  getProfitLoss: (from: string, to: string) => ipcRenderer.invoke('pos:getProfitLoss', from, to),
  startStocktake: (remark?: string): Promise<LocalStocktakeSession> =>
    ipcRenderer.invoke('pos:startStocktake', remark),
  listStocktakeSessions: (): Promise<LocalStocktakeSession[]> =>
    ipcRenderer.invoke('pos:listStocktakeSessions'),
  getStocktakeSession: (sessionId: string): Promise<LocalStocktakeSession> =>
    ipcRenderer.invoke('pos:getStocktakeSession', sessionId),
  updateStocktakeCount: (input: {
    sessionId: string;
    lotId: string;
    countedQty: number;
    remark?: string;
  }): Promise<LocalStocktakeSession> => ipcRenderer.invoke('pos:updateStocktakeCount', input),
  commitStocktake: (sessionId: string): Promise<LocalStocktakeSession> =>
    ipcRenderer.invoke('pos:commitStocktake', sessionId),
  cancelStocktake: (sessionId: string): Promise<LocalStocktakeSession> =>
    ipcRenderer.invoke('pos:cancelStocktake', sessionId),
  getDashboardSnapshot: (): Promise<Record<string, unknown>> =>
    ipcRenderer.invoke('pos:getDashboardSnapshot'),
  listDeadStock: (idleDays?: number) => ipcRenderer.invoke('pos:listDeadStock', idleDays),
  discardProduct: (productId: string, reason?: string) =>
    ipcRenderer.invoke('pos:discardProduct', productId, reason),
  restoreProduct: (productId: string) => ipcRenderer.invoke('pos:restoreProduct', productId),
  printReceipt: (invoiceId: string) => ipcRenderer.invoke('pos:printReceipt', invoiceId),
  getReceiptPrintSettings: () => ipcRenderer.invoke('pos:getReceiptPrintSettings'),
  saveReceiptPrintSettings: (input) => ipcRenderer.invoke('pos:saveReceiptPrintSettings', input),
  saveReceiptConnectionSettings: (input) =>
    ipcRenderer.invoke('pos:saveReceiptConnectionSettings', input),
  getReceiptFormatSyncMeta: () => ipcRenderer.invoke('pos:getReceiptFormatSyncMeta'),
  refreshReceiptFormatFromCentral: () => ipcRenderer.invoke('pos:refreshReceiptFormatFromCentral'),
  pushReceiptFormatToCentral: (input) => ipcRenderer.invoke('pos:pushReceiptFormatToCentral', input),
  listReceiptTemplates: () => ipcRenderer.invoke('pos:listReceiptTemplates'),
  getAppearanceSettings: () => ipcRenderer.invoke('pos:getAppearanceSettings'),
  updateAppearanceSettings: (input) => ipcRenderer.invoke('pos:updateAppearanceSettings', input),
  listSystemPrinters: () => ipcRenderer.invoke('pos:listSystemPrinters'),
  previewReceipt: (invoiceId: string) => ipcRenderer.invoke('pos:previewReceipt', invoiceId),
  previewReceiptSample: (settings) => ipcRenderer.invoke('pos:previewReceiptSample', settings),
  printTestReceipt: () => ipcRenderer.invoke('pos:printTestReceipt'),
  getLabelPrintSettings: () => ipcRenderer.invoke('pos:getLabelPrintSettings'),
  saveLabelPrintSettings: (input) => ipcRenderer.invoke('pos:saveLabelPrintSettings', input),
  listLabelTemplates: () => ipcRenderer.invoke('pos:listLabelTemplates'),
  previewLabel: (lotId: string) => ipcRenderer.invoke('pos:previewLabel', lotId),
  previewLabelSample: (settings) => ipcRenderer.invoke('pos:previewLabelSample', settings),
  printLabels: (items) => ipcRenderer.invoke('pos:printLabels', items),
  printTestLabel: () => ipcRenderer.invoke('pos:printTestLabel'),
  generateProductBarcode: (input) => ipcRenderer.invoke('pos:generateProductBarcode', input),
  checkConnectivity: (): Promise<boolean> => ipcRenderer.invoke('pos:checkConnectivity'),
  requestManualSync: (): Promise<{ started: boolean; reason?: string }> =>
    ipcRenderer.invoke('pos:requestManualSync'),
  getDiagnosticsStatus: () => ipcRenderer.invoke('pos:getDiagnosticsStatus'),
  exportDiagnosticsBundle: () => ipcRenderer.invoke('pos:exportDiagnosticsBundle'),
  openLogsFolder: () => ipcRenderer.invoke('pos:openLogsFolder'),
  logClientEvent: (input) => ipcRenderer.invoke('pos:logClientEvent', input),
  onSyncStatus: (callback: (event: SyncStatusEvent) => void): (() => void) => {
    const listener = (_ipcEvent: IpcRendererEvent, syncEvent: SyncStatusEvent): void => {
      callback(syncEvent);
    };
    ipcRenderer.on('sync:status', listener);
    return () => ipcRenderer.removeListener('sync:status', listener);
  },
};

contextBridge.exposeInMainWorld('posApi', posApi);
