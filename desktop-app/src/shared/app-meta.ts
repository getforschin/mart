import { formatDateDisplay } from './dateFormat';

/**
 * Single source for POS build identity shown in UI and release packs.
 * Bump `APP_VERSION` together with package.json "version" when publishing Windows.
 */
export const APP_VERSION = '1.5.0';
/** ISO date (YYYY-MM-DD) of this Windows publish build. */
export const APP_BUILD_DATE = '2026-12-09';
export const APP_PRODUCT_NAME = 'CNP Mart POS';

export interface AppMeta {
  version: string;
  buildDate: string;
  productName: string;
  /** Human label e.g. "v1.5.0 · 09 DEC 26" */
  label: string;
}

export function getAppMeta(): AppMeta {
  return {
    version: APP_VERSION,
    buildDate: APP_BUILD_DATE,
    productName: APP_PRODUCT_NAME,
    label: `v${APP_VERSION} · ${formatDateDisplay(APP_BUILD_DATE, APP_BUILD_DATE)}`,
  };
}
