export interface StorefrontProduct {
  id: string;
  sku: string;
  name: string;
  description: string;
  baseBarcode: string;
  mrp: number;
  inStock: boolean;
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

export interface TenantTheme {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  logoUrl: string;
  fontFamily: string;
}

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';
const TENANT_ID = import.meta.env.VITE_TENANT_ID ?? '';
const FACILITY_ID = import.meta.env.VITE_FACILITY_ID ?? '';
const DEVICE_KEY = import.meta.env.VITE_DEVICE_KEY ?? '';
const CASHIER_ID =
  import.meta.env.VITE_CASHIER_ID ?? '00000000-0000-0000-0000-000000000003';

export function getTenantConfig() {
  return { apiBase: API_BASE, tenantId: TENANT_ID, facilityId: FACILITY_ID, deviceKey: DEVICE_KEY };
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
  // Align with POS/API tax-off billing unless VITE_SHOW_TAX=true.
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
  if (!config.deviceKey) {
    throw new Error('Storefront checkout requires VITE_DEVICE_KEY (matches API SYNC_DEVICE_KEY)');
  }
  if (items.length === 0) {
    throw new Error('Cart is empty');
  }

  const response = await fetch(
    `${config.apiBase}/api/v1/sales?tenantId=${encodeURIComponent(config.tenantId)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-Id': config.tenantId,
        'X-Device-Key': config.deviceKey,
      },
      body: JSON.stringify({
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
      }),
    },
  );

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
