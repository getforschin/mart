import { matchesItemSearch } from './itemSearch';
import type { MartProduct, MartProductPurchaseHistoryRow, MartStockRow } from './types';

export function money(value: number): string {
  return `₹${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function round2(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/** Parse a text input; empty / invalid becomes 0. */
export function toNum(value: string | number | null | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** One distinct (MRP, cost) combination a product was bought at — matches how stock lots are split. */
export interface RateCombo {
  key: string;
  mrp: number;
  purchaseRate: number;
  saleRate: number;
  totalQty: number;
  bills: number;
  lastDate: string;
  lastSupplier: string | null;
  /** Units still on hand in lots with this MRP + cost (all locations). */
  stockQty: number | null;
}

export function comboKey(mrp: number, purchaseRate: number): string {
  return `${round2(mrp).toFixed(2)}|${round2(purchaseRate).toFixed(2)}`;
}

/** Group a product's purchase lines by (MRP, cost), newest combination first. */
export function groupRateCombos(
  rows: MartProductPurchaseHistoryRow[],
  stockRows: MartStockRow[] = [],
  productId?: string,
): RateCombo[] {
  const stockByCombo = new Map<string, number>();
  for (const s of stockRows) {
    if (productId && s.productId !== productId) continue;
    const key = comboKey(s.mrp, s.costPrice);
    stockByCombo.set(key, (stockByCombo.get(key) ?? 0) + Number(s.quantityOnHand ?? 0));
  }

  const map = new Map<string, RateCombo>();
  const purchases = new Map<string, Set<string>>();
  for (const row of rows) {
    const key = comboKey(row.mrp, row.purchaseRate);
    const prev = map.get(key);
    if (!prev) {
      map.set(key, {
        key,
        mrp: round2(row.mrp),
        purchaseRate: round2(row.purchaseRate),
        saleRate: round2(row.saleRate),
        totalQty: row.quantity,
        bills: 1,
        lastDate: row.invoiceDate,
        lastSupplier: row.supplierName,
        stockQty: stockByCombo.has(key) ? (stockByCombo.get(key) as number) : null,
      });
      purchases.set(key, new Set([row.purchaseId]));
      continue;
    }
    prev.totalQty += row.quantity;
    purchases.get(key)?.add(row.purchaseId);
    prev.bills = purchases.get(key)?.size ?? prev.bills;
    if (row.invoiceDate > prev.lastDate) {
      prev.lastDate = row.invoiceDate;
      prev.saleRate = round2(row.saleRate);
      prev.lastSupplier = row.supplierName;
    }
  }
  return [...map.values()].sort((a, b) => b.lastDate.localeCompare(a.lastDate));
}

export interface HistorySummary {
  totalQty: number;
  totalSpend: number;
  avgCost: number;
  lowest: { rate: number; supplier: string | null; date: string } | null;
  highest: { rate: number; supplier: string | null; date: string } | null;
  last: { rate: number; supplier: string | null; date: string; qty: number } | null;
  bills: number;
}

export function summarizeHistory(rows: MartProductPurchaseHistoryRow[]): HistorySummary {
  let totalQty = 0;
  let totalSpend = 0;
  let lowest: HistorySummary['lowest'] = null;
  let highest: HistorySummary['highest'] = null;
  const bills = new Set<string>();
  for (const r of rows) {
    totalQty += r.quantity;
    totalSpend += r.quantity * r.purchaseRate;
    bills.add(r.purchaseId);
    const point = { rate: r.purchaseRate, supplier: r.supplierName, date: r.invoiceDate };
    if (!lowest || r.purchaseRate < lowest.rate) lowest = point;
    if (!highest || r.purchaseRate > highest.rate) highest = point;
  }
  // rows arrive newest first
  const first = rows[0];
  return {
    totalQty,
    totalSpend: round2(totalSpend),
    avgCost: totalQty > 0 ? round2(totalSpend / totalQty) : 0,
    lowest,
    highest,
    last: first
      ? { rate: first.purchaseRate, supplier: first.supplierName, date: first.invoiceDate, qty: first.quantity }
      : null,
    bills: bills.size,
  };
}

function csvCell(value: string | number | null | undefined): string {
  const text = value == null ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function downloadCsv(filename: string, rows: Array<Array<string | number | null | undefined>>): void {
  const body = rows.map((r) => r.map(csvCell).join(',')).join('\n');
  const blob = new Blob([`\ufeff${body}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Every MRP / sale / cost a product has (catalog + all stock lots) so "scooter 250" finds it. */
export function buildProductPriceIndex(
  products: MartProduct[],
  stockRows: MartStockRow[],
): Map<string, number[]> {
  const index = new Map<string, number[]>();
  const push = (id: string, ...values: Array<number | undefined | null>): void => {
    const list = index.get(id) ?? [];
    for (const v of values) if (v != null && Number(v) > 0) list.push(Number(v));
    index.set(id, list);
  };
  for (const p of products) push(p.id, p.mrp, p.saleRate, p.purchaseRate);
  for (const s of stockRows) push(s.productId, s.mrp, s.saleRate, s.costPrice);
  return index;
}

/** One row in the product search dropdown: a product, optionally pinned to one (MRP, cost) lot. */
export interface PickerOption {
  key: string;
  type: 'product' | 'new';
  product?: MartProduct;
  mrp: number;
  purchaseRate: number;
  saleRate: number;
  /** Units on hand in this lot (or all lots when the row is not lot specific). Null = unknown. */
  stockQty: number | null;
  title: string;
  subtitle: string;
}

interface LotCombo {
  mrp: number;
  cost: number;
  sale: number;
  qty: number;
}

function lotCombosByProduct(stockRows: MartStockRow[]): Map<string, LotCombo[]> {
  const byProduct = new Map<string, Map<string, LotCombo>>();
  for (const s of stockRows) {
    const key = comboKey(s.mrp, s.costPrice);
    const map = byProduct.get(s.productId) ?? new Map<string, LotCombo>();
    const prev = map.get(key);
    if (prev) {
      prev.qty += Number(s.quantityOnHand ?? 0);
    } else {
      map.set(key, {
        mrp: round2(s.mrp),
        cost: round2(s.costPrice),
        sale: round2(s.saleRate > 0 ? s.saleRate : s.mrp),
        qty: Number(s.quantityOnHand ?? 0),
      });
    }
    byProduct.set(s.productId, map);
  }
  const out = new Map<string, LotCombo[]>();
  for (const [id, map] of byProduct) {
    out.set(
      id,
      [...map.values()].sort((a, b) => (b.qty > 0 ? 1 : 0) - (a.qty > 0 ? 1 : 0) || b.mrp - a.mrp || b.cost - a.cost),
    );
  }
  return out;
}

function rateText(mrp: number, cost: number, sale: number): string {
  const parts: string[] = [];
  if (mrp > 0) parts.push(`MRP ₹${round2(mrp)}`);
  if (cost > 0) parts.push(`Cost ₹${round2(cost)}`);
  if (sale > 0) parts.push(`Sale ₹${round2(sale)}`);
  return parts.length > 0 ? parts.join(' · ') : 'No rates yet';
}

/**
 * Dropdown rows for the purchase product search. With `combos`, a product that exists in several
 * (MRP, cost) lots gets one row per lot — "Scooter 250/219", "Scooter 250/199", "Scooter 300/249".
 */
export function buildPickerOptions(
  products: MartProduct[],
  stockRows: MartStockRow[],
  priceIndex: Map<string, number[]>,
  query: string,
  opts: {
    combos: boolean;
    allowNew: boolean;
    /** Purchase return: only lots that still have units, no catalog-only rows. */
    inStockOnly?: boolean;
    maxProducts?: number;
    maxCombos?: number;
  },
): PickerOption[] {
  const q = query.trim();
  if (!q) return [];
  const maxProducts = opts.maxProducts ?? 8;
  const maxCombos = opts.maxCombos ?? 6;
  const lower = q.toLowerCase();

  let matches = filterProductsForPurchase(products, q, priceIndex, 200);
  const exact = (p: MartProduct): boolean =>
    p.baseBarcode?.toLowerCase() === lower || p.sku?.toLowerCase() === lower;
  matches = [...matches.filter(exact), ...matches.filter((p) => !exact(p))].slice(0, maxProducts);

  const lots = opts.combos || opts.inStockOnly ? lotCombosByProduct(stockRows) : new Map<string, LotCombo[]>();
  const out: PickerOption[] = [];
  for (const p of matches) {
    const tag = [p.sku, p.brand].filter(Boolean).join(' · ');
    const combos = (lots.get(p.id) ?? []).filter((c) => !opts.inStockOnly || c.qty > 0);
    if (opts.inStockOnly && combos.length === 0) continue;
    if (combos.length === 0) {
      const mrp = Number(p.mrp ?? 0);
      const cost = Number(p.purchaseRate ?? 0);
      const sale = Number(p.saleRate ?? 0) || mrp;
      out.push({
        key: `p-${p.id}`,
        type: 'product',
        product: p,
        mrp,
        purchaseRate: cost,
        saleRate: sale,
        stockQty: null,
        title: p.name,
        subtitle: [rateText(mrp, cost, sale), tag].filter(Boolean).join(' · '),
      });
      continue;
    }
    for (const c of combos.slice(0, maxCombos)) {
      out.push({
        key: `p-${p.id}-${comboKey(c.mrp, c.cost)}`,
        type: 'product',
        product: p,
        mrp: c.mrp,
        purchaseRate: c.cost,
        saleRate: c.sale,
        stockQty: c.qty,
        title: p.name,
        subtitle: [`Stock ${c.qty}`, rateText(c.mrp, c.cost, c.sale), tag].filter(Boolean).join(' · '),
      });
    }
  }
  if (opts.allowNew) {
    out.push({
      key: 'new',
      type: 'new',
      mrp: 0,
      purchaseRate: 0,
      saleRate: 0,
      stockQty: null,
      title: `+ New product "${q}"`,
      subtitle: 'Not in catalog — enter name, MRP and rates',
    });
  }
  return out;
}

/** Stock on hand in the exact (MRP, cost) lot, or null when this combination has no lot yet. */
export function lotStockFor(
  stockRows: MartStockRow[],
  productId: string,
  mrp: number,
  cost: number,
): number | null {
  const key = comboKey(mrp, cost);
  let found = false;
  let qty = 0;
  for (const s of stockRows) {
    if (s.productId !== productId || comboKey(s.mrp, s.costPrice) !== key) continue;
    found = true;
    qty += Number(s.quantityOnHand ?? 0);
  }
  return found ? qty : null;
}

export function filterProductsForPurchase(
  products: MartProduct[],
  query: string,
  priceIndex: Map<string, number[]>,
  limit = 200,
): MartProduct[] {
  const q = query.trim();
  if (!q) return products.slice(0, limit);
  const out: MartProduct[] = [];
  // A purely numeric query of 4+ digits is a barcode / SKU fragment first, a price second.
  const codeLike = /^\d{4,}$/.test(q);
  for (const p of products) {
    if (
      (codeLike && (p.baseBarcode?.includes(q) || p.sku?.includes(q))) ||
      matchesItemSearch(q, {
        name: p.name,
        sku: p.sku,
        barcode: p.baseBarcode,
        company: [p.brand, p.category].filter(Boolean).join(' '),
        prices: priceIndex.get(p.id),
      })
    ) {
      out.push(p);
      if (out.length >= limit) break;
    }
  }
  return out;
}
