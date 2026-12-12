/** Pure helpers for purchase line validation and edit (reverse + re-apply) stock/finance maths. */

import { round2 } from './purchase-finance';

export interface PurchaseLineInput {
  productName?: string;
  quantity: number;
  purchaseRate: number;
  mrp: number;
  saleRate?: number;
}

/**
 * Stock is tracked as whole units per lot (LotInventoryStock.quantityOnHand is an integer), so
 * a purchase line must be a positive whole quantity with non-negative, finite rates.
 * Returns a human-readable error, or null when every line is valid.
 */
export function validatePurchaseLines(items: PurchaseLineInput[] | undefined | null): string | null {
  if (!items || items.length === 0) return 'Purchase needs at least one line';
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const label = item.productName?.trim() ? `"${item.productName.trim()}"` : `Line ${i + 1}`;
    const qty = Number(item.quantity);
    if (!Number.isFinite(qty) || qty <= 0) return `${label}: quantity must be greater than 0`;
    if (!Number.isInteger(qty)) return `${label}: quantity must be a whole number`;
    for (const [field, value] of [
      ['purchase rate', item.purchaseRate],
      ['MRP', item.mrp],
      ['sale rate', item.saleRate ?? 0],
    ] as const) {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0) return `${label}: ${field} must be 0 or more`;
    }
  }
  return null;
}

export interface LotDelta {
  lotId: string;
  facilityId: string;
  productId: string;
  delta: number;
}

/** Merge deltas that hit the same (lot, facility) so an unchanged line nets to zero. */
export function mergeLotDeltas(deltas: LotDelta[]): LotDelta[] {
  const merged = new Map<string, LotDelta>();
  for (const d of deltas) {
    const key = `${d.lotId}|${d.facilityId}`;
    const prev = merged.get(key);
    if (prev) prev.delta += d.delta;
    else merged.set(key, { ...d });
  }
  return [...merged.values()];
}

/** Stock on hand after applying a delta; negative means the edit would oversell the lot. */
export function stockAfterDelta(onHand: number, delta: number): number {
  return Number(onHand ?? 0) + delta;
}

/** Supplier outstanding after a change; never goes below zero (later payments may have cleared it). */
export function adjustSupplierDue(outstanding: number, change: number): number {
  return round2(Math.max(0, Number(outstanding ?? 0) + change));
}

export interface SupplierDueChange {
  supplierId: string;
  change: number;
}

/**
 * Supplier balance changes for editing a purchase: remove the old due from the old supplier,
 * add the new due to the new supplier (net when it is the same supplier).
 */
export function supplierDueChanges(
  oldSupplierId: string,
  oldDue: number,
  newSupplierId: string,
  newDue: number,
): SupplierDueChange[] {
  if (oldSupplierId === newSupplierId) {
    const change = round2(newDue - oldDue);
    return change === 0 ? [] : [{ supplierId: newSupplierId, change }];
  }
  const out: SupplierDueChange[] = [];
  if (round2(oldDue) !== 0) out.push({ supplierId: oldSupplierId, change: -round2(oldDue) });
  if (round2(newDue) !== 0) out.push({ supplierId: newSupplierId, change: round2(newDue) });
  return out;
}

export interface ReturnLotStock {
  lotId: string;
  onHand: number;
}

/**
 * Take `qty` units for a purchase return from lots that share a product + MRP + cost.
 * Lots are drained in the given order; `short` > 0 means the stock could not cover the return.
 */
export function allocateReturn(
  lots: ReturnLotStock[],
  qty: number,
): { takes: Array<{ lotId: string; take: number }>; short: number } {
  let remaining = qty;
  const takes: Array<{ lotId: string; take: number }> = [];
  for (const lot of lots) {
    if (remaining <= 0) break;
    const available = Math.max(0, Math.floor(Number(lot.onHand) || 0));
    const take = Math.min(available, remaining);
    if (take > 0) {
      takes.push({ lotId: lot.lotId, take });
      remaining -= take;
    }
  }
  return { takes, short: remaining };
}
