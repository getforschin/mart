/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL: string;
  readonly VITE_TENANT_ID: string;
  readonly VITE_AUTH_TOKEN: string;
  /** Semver stamped at build / deploy time */
  readonly VITE_APP_VERSION: string;
  /** Full ISO datetime stamped at build / deploy time */
  readonly VITE_APP_BUILD_AT: string;
  /** ISO date (YYYY-MM-DD) stamped at build / deploy time */
  readonly VITE_APP_BUILD_DATE: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
