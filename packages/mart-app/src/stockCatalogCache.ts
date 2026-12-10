import { matchesItemSearch } from './itemSearch';
import type { MartProductSearchHit, MartStockRow } from './types';

/** Cache key for {@link DataPort.listStockAll}. */
export const STOCK_CACHE_ALL_KEY = '__all__';

/** Soft TTL — stale rows may still be returned while a background refresh runs. */
export const DEFAULT_STOCK_CACHE_TTL_MS = 60_000;

type CacheEntry = {
  rows: MartStockRow[] | null;
  fetchedAt: number;
  inflight: Promise<MartStockRow[]> | null;
  /** Generation when the in-flight fetch started; must match on write. */
  inflightGeneration: number;
};

export type StockCatalogFetcher = () => Promise<MartStockRow[]>;

/**
 * In-memory facility stock catalog for instant web item search.
 * Dedupes in-flight fetches and drops writes that race past invalidate().
 */
export class StockCatalogCache {
  private readonly entries = new Map<string, CacheEntry>();
  private generation = 0;

  constructor(private readonly ttlMs: number = DEFAULT_STOCK_CACHE_TTL_MS) {}

  invalidate(key?: string): void {
    this.generation += 1;
    if (key == null) {
      this.entries.clear();
      return;
    }
    this.entries.delete(key);
  }

  peek(key: string): MartStockRow[] | null {
    return this.entries.get(key)?.rows ?? null;
  }

  isFresh(key: string, now = Date.now()): boolean {
    const entry = this.entries.get(key);
    if (!entry?.rows) return false;
    return now - entry.fetchedAt < this.ttlMs;
  }

  /**
   * Return catalog rows for a key.
   * - Fresh cache: sync return
   * - Stale cache (not forced): return immediately and revalidate in background
   * - Empty / forced: await network
   */
  async getOrFetch(
    key: string,
    fetcher: StockCatalogFetcher,
    options?: { force?: boolean },
  ): Promise<MartStockRow[]> {
    const force = options?.force === true;
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { rows: null, fetchedAt: 0, inflight: null, inflightGeneration: 0 };
      this.entries.set(key, entry);
    }

    const fresh = entry.rows != null && Date.now() - entry.fetchedAt < this.ttlMs;
    if (!force && fresh && entry.rows) {
      return entry.rows;
    }

    if (!force && entry.rows) {
      if (!entry.inflight) {
        void this.runFetch(key, fetcher);
      }
      return entry.rows;
    }

    if (entry.inflight) {
      return entry.inflight;
    }

    return this.runFetch(key, fetcher);
  }

  private runFetch(key: string, fetcher: StockCatalogFetcher): Promise<MartStockRow[]> {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { rows: null, fetchedAt: 0, inflight: null, inflightGeneration: 0 };
      this.entries.set(key, entry);
    }

    const startedGeneration = this.generation;
    const promise = fetcher()
      .then((rows) => {
        const current = this.entries.get(key);
        if (
          current &&
          current.inflight === promise &&
          current.inflightGeneration === startedGeneration &&
          startedGeneration === this.generation
        ) {
          current.rows = rows;
          current.fetchedAt = Date.now();
          current.inflight = null;
        } else if (current && current.inflight === promise) {
          current.inflight = null;
        }
        return rows;
      })
      .catch((err) => {
        const current = this.entries.get(key);
        if (current && current.inflight === promise) {
          current.inflight = null;
        }
        throw err;
      });

    entry.inflight = promise;
    entry.inflightGeneration = startedGeneration;
    return promise;
  }
}

export function filterStockRows(rows: MartStockRow[], query?: string): MartStockRow[] {
  const q = query?.trim();
  if (!q) return rows;
  return rows.filter((r) =>
    matchesItemSearch(q, {
      name: r.productName,
      sku: r.sku,
      barcode: r.lotBarcode,
      location: r.aisleShelfLocation ?? undefined,
      prices: [r.mrp, r.saleRate],
    }),
  );
}

export function aggregateProductsForBilling(
  rows: MartStockRow[],
  limit = 40,
): MartProductSearchHit[] {
  const byProduct = new Map<string, MartProductSearchHit>();
  for (const row of rows) {
    if (row.quantityOnHand <= 0) continue;
    const existing = byProduct.get(row.productId);
    if (!existing) {
      byProduct.set(row.productId, {
        productId: row.productId,
        productName: row.productName,
        productSku: row.sku,
        baseBarcode: row.lotBarcode,
        quantityOnHand: row.quantityOnHand,
        mrpMin: row.mrp,
        mrpMax: row.mrp,
      });
    } else {
      existing.quantityOnHand += row.quantityOnHand;
      existing.mrpMin = Math.min(existing.mrpMin, row.mrp);
      existing.mrpMax = Math.max(existing.mrpMax, row.mrp);
    }
  }
  return [...byProduct.values()].slice(0, limit);
}
