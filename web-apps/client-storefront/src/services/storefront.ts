export interface StorefrontProduct {
  id: string;
  sku: string;
  name: string;
  nameHi?: string | null;
  brand: string | null;
  brandHi?: string | null;
  category: string | null;
  categoryHi?: string | null;
  size: string | null;
  sizeHi?: string | null;
  unit: string | null;
  unitHi?: string | null;
  company?: string | null;
  companyHi?: string | null;
  baseBarcode: string;
  mrp: number;
  saleRate: number;
  imageUrl: string | null;
  description?: string;
  inStock?: boolean;
}

export interface CartItem {
  productId: string;
  lotId: string;
  name: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  mrp: number;
}

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';
const TENANT_ID = import.meta.env.VITE_TENANT_ID ?? '';
const FACILITY_ID = import.meta.env.VITE_FACILITY_ID ?? '';
const DEVICE_KEY = import.meta.env.VITE_DEVICE_KEY ?? '';
const CASHIER_ID =
  import.meta.env.VITE_CASHIER_ID ?? '00000000-0000-0000-0000-000000000003';
/** Temporary catalog auth until Railway has public product search deployed. */
const CATALOG_USER = import.meta.env.VITE_CATALOG_USERNAME ?? 'admin';
const CATALOG_PASS = import.meta.env.VITE_CATALOG_PASSWORD ?? 'admin123';

export function getTenantConfig() {
  return { apiBase: API_BASE, tenantId: TENANT_ID, facilityId: FACILITY_ID, deviceKey: DEVICE_KEY };
}

function tenantHeaders(extra?: HeadersInit): HeadersInit {
  const config = getTenantConfig();
  return {
    'X-Tenant-Id': config.tenantId,
    ...(config.deviceKey ? { 'X-Device-Key': config.deviceKey } : {}),
    ...extra,
  };
}

let cachedToken: string | null = null;
let catalogCache: StorefrontProduct[] | null = null;
let catalogLoadPromise: Promise<StorefrontProduct[]> | null = null;

function matchesNameQuery(product: StorefrontProduct, query: string): boolean {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const hay = [
    product.name,
    product.nameHi ?? '',
    product.brand ?? '',
    product.brandHi ?? '',
    product.category ?? '',
    product.categoryHi ?? '',
    product.sku,
    product.baseBarcode,
    product.size ?? '',
  ]
    .join(' ')
    .toLowerCase();
  return tokens.every((t) => hay.includes(t));
}

function mapCatalogRow(p: {
  id: string;
  sku?: string;
  name: string;
  nameHi?: string | null;
  brand?: string | null;
  brandHi?: string | null;
  company?: string | null;
  companyHi?: string | null;
  category?: string | null;
  categoryHi?: string | null;
  size?: string | null;
  sizeHi?: string | null;
  unit?: string | null;
  unitHi?: string | null;
  baseBarcode: string;
  mrp: number;
  saleRate: number;
  imageUrl?: string | null;
  availableStock?: number;
}): StorefrontProduct {
  return {
    id: p.id,
    sku: p.sku ?? p.baseBarcode,
    name: p.name,
    nameHi: p.nameHi ?? null,
    brand: p.brand ?? p.company ?? null,
    brandHi: p.brandHi ?? null,
    category: p.category ?? null,
    categoryHi: p.categoryHi ?? null,
    size: p.size ?? null,
    sizeHi: p.sizeHi ?? null,
    unit: p.unit ?? null,
    unitHi: p.unitHi ?? null,
    company: p.company ?? null,
    companyHi: p.companyHi ?? null,
    baseBarcode: p.baseBarcode,
    mrp: Number(p.mrp) || 0,
    saleRate: Number(p.saleRate) || Number(p.mrp) || 0,
    imageUrl: p.imageUrl ?? null,
    inStock: p.availableStock == null ? true : p.availableStock > 0,
  };
}

async function getCatalogToken(): Promise<string> {
  if (cachedToken) return cachedToken;
  const config = getTenantConfig();
  const response = await fetch(`${config.apiBase}/api/v1/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Tenant-Id': config.tenantId,
    },
    body: JSON.stringify({ username: CATALOG_USER, password: CATALOG_PASS }),
  });
  if (!response.ok) {
    throw new Error('Could not sign in for catalog search');
  }
  const body = (await response.json()) as { token?: string };
  if (!body.token) throw new Error('Catalog login returned no token');
  cachedToken = body.token;
  return cachedToken;
}

async function loadFullCatalog(): Promise<StorefrontProduct[]> {
  if (catalogCache) return catalogCache;
  if (catalogLoadPromise) return catalogLoadPromise;

  catalogLoadPromise = (async () => {
    const config = getTenantConfig();
    const token = await getCatalogToken();
    const params = new URLSearchParams({ tenantId: config.tenantId });
    const response = await fetch(
      `${config.apiBase}/api/v1/catalog/products?${params.toString()}`,
      {
        headers: {
          'X-Tenant-Id': config.tenantId,
          Authorization: `Bearer ${token}`,
        },
      },
    );
    if (!response.ok) {
      cachedToken = null;
      throw new Error(`Catalog load failed (${response.status})`);
    }
    const rows = (await response.json()) as Array<Parameters<typeof mapCatalogRow>[0]>;
    catalogCache = rows.map(mapCatalogRow);
    return catalogCache;
  })();

  try {
    return await catalogLoadPromise;
  } finally {
    catalogLoadPromise = null;
  }
}

/**
 * Customer name/brand search against the same POS catalog.
 * Uses server `q` when available; otherwise filters a cached catalog locally.
 */
export async function searchProductsByName(query: string): Promise<StorefrontProduct[]> {
  const q = query.trim();
  if (q.length < 1) return [];

  const config = getTenantConfig();
  const params = new URLSearchParams({
    tenantId: config.tenantId,
    facilityId: config.facilityId,
    q,
    limit: '48',
  });

  try {
    const ecomRes = await fetch(
      `${config.apiBase}/api/v1/ecommerce/catalog?${params.toString()}`,
      { headers: tenantHeaders() },
    );
    if (ecomRes.ok) {
      const rows = (await ecomRes.json()) as Array<Parameters<typeof mapCatalogRow>[0]>;
      return rows.map(mapCatalogRow);
    }
  } catch {
    // fall through
  }

  // Prefer server-side q on catalog/products (works after API redeploy / local backend).
  try {
    const catalogParams = new URLSearchParams({
      tenantId: config.tenantId,
      q,
      limit: '48',
    });
    const token = await getCatalogToken();
    const response = await fetch(
      `${config.apiBase}/api/v1/catalog/products?${catalogParams.toString()}`,
      {
        headers: {
          'X-Tenant-Id': config.tenantId,
          Authorization: `Bearer ${token}`,
        },
      },
    );
    if (response.ok) {
      const rows = (await response.json()) as Array<Parameters<typeof mapCatalogRow>[0]>;
      // Older API ignores `q` and returns the full list — detect and client-filter.
      if (rows.length > 120) {
        catalogCache = rows.map(mapCatalogRow);
        return catalogCache.filter((p) => matchesNameQuery(p, q)).slice(0, 48);
      }
      return rows.map(mapCatalogRow).filter((p) => matchesNameQuery(p, q));
    }
  } catch {
    // fall through to full-catalog cache
  }

  const all = await loadFullCatalog();
  return all.filter((p) => matchesNameQuery(p, q)).slice(0, 48);
}

export async function resolveProductBarcode(barcode: string): Promise<{
  productId: string;
  productName: string;
  productSku: string;
  suggestedLot: { id: string; mrp: number; expiryDate: string } | null;
  candidateLots: Array<{ id: string; mrp: number; expiryDate: string; quantityOnHand: number }>;
}> {
  const config = getTenantConfig();
  const params = new URLSearchParams({
    tenantId: config.tenantId,
    facilityId: config.facilityId,
  });

  const response = await fetch(
    `${config.apiBase}/api/v1/barcode/resolve/${encodeURIComponent(barcode)}?${params.toString()}`,
    {
      headers: { 'X-Tenant-Id': config.tenantId },
    },
  );

  if (!response.ok) {
    throw new Error(`Product lookup failed: ${response.status}`);
  }

  return response.json();
}

export function calculateCartTotals(items: CartItem[], taxRate: number): {
  subtotal: number;
  taxTotal: number;
  finalPayable: number;
} {
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const applyTax = Number(taxRate) > 0 && import.meta.env.VITE_SHOW_TAX === 'true';
  const taxTotal = applyTax
    ? items.reduce((sum, item) => sum + item.unitPrice * item.quantity * (taxRate / 100), 0)
    : 0;
  return {
    subtotal: Math.round(subtotal * 100) / 100,
    taxTotal: Math.round(taxTotal * 100) / 100,
    finalPayable: Math.round((subtotal + taxTotal) * 100) / 100,
  };
}

export async function checkoutCart(
  items: CartItem[],
  customer: { name: string; mobile: string },
): Promise<{ id: string; invoiceNumber?: string; finalPayable: number }> {
  const config = getTenantConfig();
  if (items.length === 0) {
    throw new Error('Cart is empty');
  }

  const saleBody = {
    facilityId: config.facilityId,
    cashierId: CASHIER_ID,
    customerName: customer.name || 'Web customer',
    customerMobile: customer.mobile || undefined,
    paymentChannel: 'UPI',
    originSource: 'WEB_STOREFRONT',
    saleType: 'CASH_SALE',
    discountTotal: 0,
    items: items.map((item) => ({
      productId: item.productId,
      lotId: item.lotId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    })),
  };

  const postSale = (auth: HeadersInit) =>
    fetch(`${config.apiBase}/api/v1/sales?tenantId=${encodeURIComponent(config.tenantId)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-Id': config.tenantId,
        ...auth,
      },
      body: JSON.stringify(saleBody),
    });

  let response = config.deviceKey
    ? await postSale({ 'X-Device-Key': config.deviceKey })
    : await postSale({ Authorization: `Bearer ${await getCatalogToken()}` });

  // Railway may not have SYNC_DEVICE_KEY — retry with catalog JWT (same as POS sync fallback).
  if (!response.ok && response.status === 401 && config.deviceKey) {
    response = await postSale({ Authorization: `Bearer ${await getCatalogToken()}` });
  }

  if (!response.ok) {
    throw new Error((await response.text()) || `Checkout failed (${response.status})`);
  }

  const row = (await response.json()) as {
    id: string;
    invoiceNumber?: string;
    finalPayable?: number;
  };
  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    finalPayable: Number(row.finalPayable ?? 0),
  };
}
