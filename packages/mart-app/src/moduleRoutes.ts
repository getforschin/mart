import type { MartModule } from './types';

/** URL path segment for each module (admin SPA deep links). */
export const MODULE_SLUGS: Record<MartModule, string> = {
  dashboard: 'dashboard',
  billing: 'billing',
  customers: 'customers',
  suppliers: 'suppliers',
  purchases: 'purchases',
  expenses: 'expenses',
  stock: 'stock',
  packing: 'packing',
  products: 'products',
  deadStock: 'dead-stock',
  sales: 'sales',
  reports: 'reports',
  expiry: 'expiry',
  whatsapp: 'whatsapp',
  support: 'support',
  printers: 'printers',
  downloads: 'downloads',
  help: 'help',
};

const SLUG_TO_MODULE: Record<string, MartModule> = Object.fromEntries(
  (Object.entries(MODULE_SLUGS) as Array<[MartModule, string]>).map(([module, slug]) => [slug, module]),
) as Record<string, MartModule>;

export function pathForModule(module: MartModule): string {
  return `/${MODULE_SLUGS[module]}`;
}

/** Resolve a pathname like `/customers` or `/dead-stock/` to a module. */
export function moduleFromPath(pathname: string): MartModule | null {
  const raw = pathname.split('?')[0]?.split('#')[0] ?? '';
  const segment = raw.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!segment) return null;
  return SLUG_TO_MODULE[segment] ?? null;
}
