/** Persist UI locale (en | hi). Default en. Survives reload / next login on device. */

export type MartLocale = 'en' | 'hi';

const STORAGE_PREFIX = 'mart.locale.v1';

function storageKey(scopeKey: string): string {
  return `${STORAGE_PREFIX}:${scopeKey || 'default'}`;
}

export function normalizeLocale(value: unknown): MartLocale {
  return value === 'hi' ? 'hi' : 'en';
}

export function resolveLocaleScopeKey(): string {
  if (typeof localStorage === 'undefined') return 'default';
  return (
    localStorage.getItem('mart_user_id')?.trim() ||
    localStorage.getItem('mart_tenant_id')?.trim() ||
    localStorage.getItem('mart_last_tenant_id')?.trim() ||
    'default'
  );
}

export function readCachedLocale(scopeKey?: string): MartLocale | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const key = scopeKey ?? resolveLocaleScopeKey();
    const raw =
      localStorage.getItem(storageKey(key)) || localStorage.getItem(`${STORAGE_PREFIX}:last`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { locale?: unknown };
    return normalizeLocale(parsed.locale);
  } catch {
    return null;
  }
}

export function writeCachedLocale(locale: MartLocale, scopeKey?: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const key = scopeKey ?? resolveLocaleScopeKey();
    const payload = JSON.stringify({ locale: normalizeLocale(locale), updatedAt: new Date().toISOString() });
    localStorage.setItem(storageKey(key), payload);
    localStorage.setItem(`${STORAGE_PREFIX}:last`, payload);
  } catch {
    /* ignore */
  }
}

export function intlLocaleFor(locale: MartLocale): string {
  return locale === 'hi' ? 'hi-IN' : 'en-IN';
}
