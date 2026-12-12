/** Tenant-scoped light/dark preference (web + POS). */

export type MartColorScheme = 'light' | 'dark';

export interface MartAppearanceSettings {
  colorScheme: MartColorScheme;
  updatedAt: string | null;
  updatedByUserId: string | null;
}

export const DEFAULT_APPEARANCE_SETTINGS: MartAppearanceSettings = {
  colorScheme: 'light',
  updatedAt: null,
  updatedByUserId: null,
};

const STORAGE_PREFIX = 'mart.appearance.v1';

function storageKey(tenantKey: string): string {
  return `${STORAGE_PREFIX}:${tenantKey || 'default'}`;
}

export function normalizeColorScheme(value: unknown): MartColorScheme {
  return value === 'dark' ? 'dark' : 'light';
}

export function readCachedAppearance(tenantKey: string): MartColorScheme | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw =
      localStorage.getItem(storageKey(tenantKey)) ||
      (tenantKey === 'default' || !tenantKey
        ? localStorage.getItem(`${STORAGE_PREFIX}:last`)
        : null);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { colorScheme?: unknown };
    return normalizeColorScheme(parsed.colorScheme);
  } catch {
    return null;
  }
}

/** Resolve tenant key for cache before session is available. */
export function resolveAppearanceTenantKey(): string {
  if (typeof localStorage === 'undefined') return 'default';
  return (
    localStorage.getItem('mart_tenant_id')?.trim() ||
    localStorage.getItem('mart_last_tenant_id')?.trim() ||
    'default'
  );
}

export function writeCachedAppearance(tenantKey: string, colorScheme: MartColorScheme): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const payload = JSON.stringify({ colorScheme, updatedAt: new Date().toISOString() });
    localStorage.setItem(storageKey(tenantKey), payload);
    localStorage.setItem(`${STORAGE_PREFIX}:last`, payload);
    if (tenantKey && tenantKey !== 'default') {
      localStorage.setItem('mart_last_tenant_id', tenantKey);
    }
  } catch {
    /* ignore quota / private mode */
  }
}

export function applyColorScheme(colorScheme: MartColorScheme): void {
  if (typeof document === 'undefined') return;
  const scheme = normalizeColorScheme(colorScheme);
  document.documentElement.setAttribute('data-theme', scheme);
  document.documentElement.style.colorScheme = scheme;
  if (document.body) {
    document.body.dataset.theme = scheme;
  }
}

/** Apply cached theme as early as possible to avoid a flash on reload / re-login. */
export function applyCachedAppearance(tenantKey: string): MartColorScheme {
  const cached = readCachedAppearance(tenantKey) ?? 'light';
  applyColorScheme(cached);
  return cached;
}

export function mergeAppearanceSettings(
  input?: Partial<MartAppearanceSettings> | null,
): MartAppearanceSettings {
  return {
    colorScheme: normalizeColorScheme(input?.colorScheme),
    updatedAt: input?.updatedAt?.trim() || null,
    updatedByUserId: input?.updatedByUserId?.trim() || null,
  };
}
