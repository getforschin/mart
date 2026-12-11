export type { DataPort } from './DataPort';
export {
  MartApiError,
  humanizeApiErrorCode,
  humanizeThrownError,
  isSessionExpiredError,
  parseApiErrorBody,
  toMartApiError,
} from './apiErrors';
export {
  AUTH_NOTICE_KEY,
  IDLE_LOGOUT_MS,
  authNoticeMessage,
  consumeAuthNotice,
  setAuthNotice,
} from './authSession';
export type { AuthNotice } from './authSession';
export { MartAppProvider, useDataPort, useSyncStatus } from './context';
export { AppShell } from './components/AppShell';
export type { AppShellProps } from './components/AppShell';
export { getAppBuildMeta, setAppBuildMeta } from './buildMeta';
export type { AppBuildMeta } from './buildMeta';
export {
  formatDateDisplay,
  formatDateTimeDisplay,
  parseDisplayDate,
} from './dateFormat';
export { MODULE_SLUGS, moduleFromPath, pathForModule } from './moduleRoutes';
export { BrandMark } from './components/BrandMark';
export { MartLoader } from './components/MartLoader';
export type { MartLoaderProps } from './components/MartLoader';
export { SyncStatusHeader } from './components/SyncStatusHeader';
export {
  BillingAmendProvider,
  useBillingAmend,
  useBillingAmendOptional,
} from './billingAmendContext';
export type { BillingAmendSession, BillingReturnSession } from './billingAmendContext';
export {
  BillingSurfaceActiveProvider,
  useBillingSurfaceActive,
} from './billingSurfaceContext';
export {
  BILLING_SHORTCUT_KEYS,
  BILLING_SHORTCUT_BAR,
  BILLING_SHORTCUT_HELP_LINES,
  BILLING_MOBILE_LABEL_HINT,
  BILLING_MOBILE_PLACEHOLDER,
  BILLING_NAME_PLACEHOLDER,
  BILLING_DISC_HEADER,
  BILLING_QTY_HEADER,
  BILLING_BTN_HINT,
  billingScanPlaceholder,
  formatShortcutBarItem,
} from './billingShortcuts';
export { createOnlinePort } from './ports/onlinePort';
export type { OnlinePortOptions } from './ports/onlinePort';
export { matchesItemSearch, parseItemSearchQuery } from './itemSearch';
export type { ItemSearchFields, ParsedItemSearchQuery } from './itemSearch';
export {
  STOCK_CACHE_ALL_KEY,
  DEFAULT_STOCK_CACHE_TTL_MS,
  StockCatalogCache,
  aggregateProductsForBilling,
  filterStockRows,
} from './stockCatalogCache';
export type { StockCatalogPersist } from './stockCatalogCache';
export { createStockCatalogIdbPersist } from './stockCatalogIdb';
export {
  enrichSaleLinesWithPaidAmounts,
  enrichSalesWithNet,
  saleLinePaidRate,
} from './salesNet';
export { matchesCustomerSearch, rankCustomerMatch } from './customerSearch';
export type { CustomerSearchFields } from './customerSearch';
export { buildWebReceiptHtml, buildSampleReceiptHtml, printWebReceipt } from './printReceipt';
export type { PrintReceiptInput, PrintReceiptLine } from './printReceipt';
export {
  RECEIPT_TEMPLATE_CATALOG,
  DEFAULT_RECEIPT_FORMAT_SETTINGS,
  DEFAULT_RECEIPT_SHOP_PROFILE,
  canEditReceiptPrintSettings,
  validateReceiptFormatSettings,
} from './receiptFormatTypes';
export type {
  ReceiptFormatSettings,
  ReceiptShopProfile,
  ReceiptTemplateId,
  ReceiptPaperWidthMm,
  ReceiptTemplateMeta,
} from './receiptFormatTypes';
export { PrinterSettingsPage } from './pages/PrinterSettingsPage';
export { ThemeToggle } from './components/ThemeToggle';
export type { ThemeToggleProps } from './components/ThemeToggle';
export {
  DEFAULT_APPEARANCE_SETTINGS,
  applyCachedAppearance,
  applyColorScheme,
  mergeAppearanceSettings,
  normalizeColorScheme,
  normalizeUiLocale,
  readCachedAppearance,
  readCachedAppearanceLocale,
  resolveAppearanceTenantKey,
  writeCachedAppearance,
} from './appearance';
export type { MartAppearanceSettings, MartColorScheme, MartUiLocale } from './appearance';
export * from './types';

export {
  initMartI18n,
  setMartLocale,
  getMartLocale,
  LanguageSwitcher,
  displayProductName,
  displayCatalogField,
  catalogSearchBlob,
  useTranslation,
} from '@mart/i18n';
export type { MartLocale } from '@mart/i18n';
