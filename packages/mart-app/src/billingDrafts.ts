/** Device-local billing drafts for admin/web (until cloud draft API is deployed). */

export interface BillingDraftCartLine {
  lineId: string;
  productId: string;
  lotId: string;
  barcode: string;
  productName: string;
  productSku: string;
  company: string;
  size: string;
  batchNumber: string;
  quantity: number;
  mrp: number;
  unitPrice: number;
  discountPercent: number;
  discountAmount: number;
  netAmount: number;
}

export interface BillingDraftRecord {
  id: string;
  label: string;
  updatedAt: string;
  saleType: 'CASH_SALE' | 'CREDIT_SALE' | 'RETURN';
  paymentChannel: 'CASH' | 'CARD' | 'UPI' | 'CREDIT';
  customerId: string | null;
  customerName: string;
  customerMobile: string;
  cart: BillingDraftCartLine[];
  redeemAmount: number;
  couponCode: string;
  netPay: number;
}

function storageKey(tenantKey: string): string {
  return `mart.billing.drafts.v1:${tenantKey || 'default'}`;
}

function readAll(tenantKey: string): BillingDraftRecord[] {
  try {
    const raw = localStorage.getItem(storageKey(tenantKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as BillingDraftRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(tenantKey: string, drafts: BillingDraftRecord[]): void {
  localStorage.setItem(storageKey(tenantKey), JSON.stringify(drafts));
}

export function listBillingDrafts(tenantKey: string): BillingDraftRecord[] {
  return readAll(tenantKey).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getBillingDraft(tenantKey: string, draftId: string): BillingDraftRecord | null {
  return readAll(tenantKey).find((d) => d.id === draftId) ?? null;
}

export function saveBillingDraft(
  tenantKey: string,
  draft: Omit<BillingDraftRecord, 'updatedAt'> & { updatedAt?: string },
): BillingDraftRecord {
  const next: BillingDraftRecord = {
    ...draft,
    updatedAt: draft.updatedAt ?? new Date().toISOString(),
  };
  const all = readAll(tenantKey).filter((d) => d.id !== next.id);
  all.unshift(next);
  writeAll(tenantKey, all.slice(0, 40));
  return next;
}

export function deleteBillingDraft(tenantKey: string, draftId: string): void {
  writeAll(
    tenantKey,
    readAll(tenantKey).filter((d) => d.id !== draftId),
  );
}
