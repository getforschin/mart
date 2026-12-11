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
  /** True after we've tried IndexedDB (or skipped) for this key. */
  hydrated: boolean;
};

export type StockCatalogFetcher = () => Promise<MartStockRow[]>;

/** Optional durable store (IndexedDB) behind the in-memory catalog. */
export type StockCatalogPersist = {
  load(key: string): Promise<{ rows: MartStockRow[]; fetchedAt: number } | null>;
  save(key: string, rows: MartStockRow[], fetchedAt: number): Promise<void>;
  remove(key?: string): Promise<void>;
};

/**
 * Facility stock catalog for instant web item search.
 * Dedupes in-flight fetches, drops writes that race past invalidate(),
 * and optionally hydrates / persists via IndexedDB.
 */
export class StockCatalogCache {
  private readonly entries = new Map<string, CacheEntry>();
  private generation = 0;
  private readonly hydrateInflight = new Map<string, Promise<void>>();

  constructor(
    private readonly ttlMs: number = DEFAULT_STOCK_CACHE_TTL_MS,
    private readonly persist?: StockCatalogPersist,
  ) {}

  invalidate(key?: string): void {
    this.generation += 1;
    if (key == null) {
      this.entries.clear();
      this.hydrateInflight.clear();
      void this.persist?.remove();
      return;
    }
    this.entries.delete(key);
    this.hydrateInflight.delete(key);
    void this.persist?.remove(key);
  }

  /** Seed memory from a known snapshot (tests / callers). Does not write IDB. */
  seed(key: string, rows: MartStockRow[], fetchedAt = Date.now()): void {
    this.entries.set(key, {
      rows,
      fetchedAt,
      inflight: null,
      inflightGeneration: 0,
      hydrated: true,
    });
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
   * - Stale / IDB hydrate (not forced): return immediately and revalidate in background
   * - Empty / forced: await network
   */
  async getOrFetch(
    key: string,
    fetcher: StockCatalogFetcher,
    options?: { force?: boolean },
  ): Promise<MartStockRow[]> {
    const force = options?.force === true;
    // Only await when IDB is configured — otherwise stay sync until fetcher
    // so concurrent getOrFetch callers still share one in-flight promise.
    if (this.persist) {
      await this.ensureHydrated(key);
    }

    let entry = this.entries.get(key);
    if (!entry) {
      entry = {
        rows: null,
        fetchedAt: 0,
        inflight: null,
        inflightGeneration: 0,
        hydrated: true,
      };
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

  private async ensureHydrated(key: string): Promise<void> {
    if (!this.persist) return;
    const existing = this.entries.get(key);
    if (existing?.hydrated || existing?.rows) {
      if (existing && !existing.hydrated) existing.hydrated = true;
      return;
    }

    const pending = this.hydrateInflight.get(key);
    if (pending) {
      await pending;
      return;
    }

    const task = (async () => {
      const stored = await this.persist!.load(key);
      const current = this.entries.get(key);
      // Don't overwrite a concurrent network fill.
      if (current?.rows) {
        current.hydrated = true;
        return;
      }
      if (stored?.rows?.length) {
        this.entries.set(key, {
          rows: stored.rows,
          fetchedAt: stored.fetchedAt,
          inflight: current?.inflight ?? null,
          inflightGeneration: current?.inflightGeneration ?? 0,
          hydrated: true,
        });
      } else {
        this.entries.set(key, {
          rows: null,
          fetchedAt: 0,
          inflight: current?.inflight ?? null,
          inflightGeneration: current?.inflightGeneration ?? 0,
          hydrated: true,
        });
      }
    })().finally(() => {
      this.hydrateInflight.delete(key);
    });

    this.hydrateInflight.set(key, task);
    await task;
  }

  private runFetch(key: string, fetcher: StockCatalogFetcher): Promise<MartStockRow[]> {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = {
        rows: null,
        fetchedAt: 0,
        inflight: null,
        inflightGeneration: 0,
        hydrated: true,
      };
      this.entries.set(key, entry);
    }

    const startedGeneration = this.generation;
    const promise = fetcher()
      .then(async (rows) => {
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
          current.hydrated = true;
          // Await durable write so post-login init can gate on IndexedDB being ready.
          await this.persist?.save(key, rows, current.fetchedAt);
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
      name: [r.productName, r.productNameHi, r.brand, r.brandHi, r.category, r.categoryHi, r.company, r.companyHi]
        .filter(Boolean)
        .join(' '),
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
    const sale = row.saleRate > 0 ? row.saleRate : row.mrp;
    const existing = byProduct.get(row.productId);
    if (!existing) {
      byProduct.set(row.productId, {
        productId: row.productId,
        productName: row.productName,
        productNameHi: row.productNameHi ?? null,
        productSku: row.sku,
        baseBarcode: row.lotBarcode,
        quantityOnHand: row.quantityOnHand,
        mrpMin: row.mrp,
        mrpMax: row.mrp,
        saleRateMin: sale,
        saleRateMax: sale,
      });
    } else {
      existing.quantityOnHand += row.quantityOnHand;
      existing.mrpMin = Math.min(existing.mrpMin, row.mrp);
      existing.mrpMax = Math.max(existing.mrpMax, row.mrp);
      existing.saleRateMin = Math.min(existing.saleRateMin, sale);
      existing.saleRateMax = Math.max(existing.saleRateMax, sale);
    }
  }
  return [...byProduct.values()].slice(0, limit);
}
