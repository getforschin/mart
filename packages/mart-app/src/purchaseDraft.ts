/** Draft purchase lines and saved drafts. Drafts live on this device only and never touch stock. */

/** Numbers are kept as text so the grid cells stay editable while typing. */
export interface DraftLine {
  key: string;
  productId?: string;
  productName: string;
  barcode?: string;
  sku?: string;
  isNewProduct?: boolean;
  gstPercent?: number;
  quantity: string;
  purchaseRate: string;
  mrp: string;
  saleRate: string;
}

export interface PurchaseDraft {
  id: string;
  savedAt: string;
  supplierId: string;
  invoiceNumber: string;
  invoiceDate: string;
  remark: string;
  receiveFacilityId: string;
  paidAmount: string;
  paymentMode: string;
  lines: DraftLine[];
}

const STORAGE_KEY = 'mart.purchaseDrafts.v1';

function readAll(): PurchaseDraft[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PurchaseDraft[]) : [];
  } catch {
    return [];
  }
}

function writeAll(drafts: PurchaseDraft[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts));
  } catch {
    /* storage full / unavailable: drafts are a convenience, never block the page */
  }
}

/** Newest first. */
export function listDrafts(): PurchaseDraft[] {
  return readAll().sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export function saveDraft(draft: PurchaseDraft): void {
  const rest = readAll().filter((d) => d.id !== draft.id);
  writeAll([draft, ...rest]);
}

export function deleteDraft(id: string): void {
  writeAll(readAll().filter((d) => d.id !== id));
}

export function newDraftId(): string {
  return `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
