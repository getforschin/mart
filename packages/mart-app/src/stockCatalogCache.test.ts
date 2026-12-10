import { describe, expect, it, vi } from 'vitest';
import {
  StockCatalogCache,
  type StockCatalogPersist,
  aggregateProductsForBilling,
  filterStockRows,
} from './stockCatalogCache';
import type { MartStockRow } from './types';

function memoryPersist(): StockCatalogPersist & {
  store: Map<string, { rows: MartStockRow[]; fetchedAt: number }>;
} {
  const store = new Map<string, { rows: MartStockRow[]; fetchedAt: number }>();
  return {
    store,
    async load(key) {
      return store.get(key) ?? null;
    },
    async save(key, rows, fetchedAt) {
      store.set(key, { rows, fetchedAt });
    },
    async remove(key) {
      if (key == null) store.clear();
      else store.delete(key);
    },
  };
}

function row(partial: Partial<MartStockRow> & Pick<MartStockRow, 'lotId' | 'productId' | 'productName'>): MartStockRow {
  return {
    sku: '',
    batchNumber: '',
    mrp: 10,
    saleRate: 9,
    costPrice: 8,
    quantityOnHand: 5,
    lotBarcode: '',
    facilityId: 'fac-1',
    expiryDate: '',
    aisleShelfLocation: null,
    lastSoldAt: null,
    ...partial,
  };
}

describe('StockCatalogCache', () => {
  it('returns cached rows without refetching while fresh', async () => {
    const cache = new StockCatalogCache(60_000);
    const fetcher = vi.fn(async () => [row({ lotId: 'l1', productId: 'p1', productName: 'Parle' })]);

    const first = await cache.getOrFetch('fac-1', fetcher);
    const second = await cache.getOrFetch('fac-1', fetcher);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
  });

  it('dedupes concurrent fetches', async () => {
    const cache = new StockCatalogCache(60_000);
    let resolveFetch!: (rows: MartStockRow[]) => void;
    const fetcher = vi.fn(
      () =>
        new Promise<MartStockRow[]>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const a = cache.getOrFetch('fac-1', fetcher, { force: true });
    const b = cache.getOrFetch('fac-1', fetcher, { force: true });
    expect(fetcher).toHaveBeenCalledTimes(1);

    resolveFetch([row({ lotId: 'l1', productId: 'p1', productName: 'Parle' })]);
    await expect(Promise.all([a, b])).resolves.toHaveLength(2);
  });

  it('does not write after invalidate races an in-flight fetch', async () => {
    const cache = new StockCatalogCache(60_000);
    let resolveFetch!: (rows: MartStockRow[]) => void;
    const fetcher = vi.fn(
      () =>
        new Promise<MartStockRow[]>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const pending = cache.getOrFetch('fac-1', fetcher, { force: true });
    cache.invalidate();
    resolveFetch([row({ lotId: 'stale', productId: 'p1', productName: 'Stale' })]);
    await pending;

    expect(cache.peek('fac-1')).toBeNull();
  });

  it('returns stale rows immediately while revalidating', async () => {
    vi.useFakeTimers();
    const cache = new StockCatalogCache(1_000);
    const firstRows = [row({ lotId: 'l1', productId: 'p1', productName: 'Old' })];
    const secondRows = [row({ lotId: 'l2', productId: 'p2', productName: 'New' })];
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(firstRows)
      .mockImplementationOnce(
        () =>
          new Promise<MartStockRow[]>((resolve) => {
            setTimeout(() => resolve(secondRows), 50);
          }),
      );

    await cache.getOrFetch('fac-1', fetcher, { force: true });
    vi.advanceTimersByTime(1_001);

    const stale = await cache.getOrFetch('fac-1', fetcher);
    expect(stale).toEqual(firstRows);
    expect(fetcher).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(50);
    expect(cache.peek('fac-1')).toEqual(secondRows);
    vi.useRealTimers();
  });

  it('hydrates from persist and searches without waiting on network', async () => {
    const persist = memoryPersist();
    const cachedRows = [row({ lotId: 'l1', productId: 'p1', productName: 'From IDB' })];
    await persist.save('fac-1', cachedRows, Date.now() - 120_000);

    let resolveFetch!: (rows: MartStockRow[]) => void;
    const fetcher = vi.fn(
      () =>
        new Promise<MartStockRow[]>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const cache = new StockCatalogCache(60_000, persist);
    const immediate = await cache.getOrFetch('fac-1', fetcher);

    expect(immediate).toEqual(cachedRows);
    expect(fetcher).toHaveBeenCalledTimes(1);

    const nextRows = [row({ lotId: 'l2', productId: 'p2', productName: 'Fresh' })];
    resolveFetch(nextRows);
    await vi.waitFor(() => expect(cache.peek('fac-1')).toEqual(nextRows));
    expect(persist.store.get('fac-1')?.rows).toEqual(nextRows);
  });

  it('clears persist on invalidate', async () => {
    const persist = memoryPersist();
    const cache = new StockCatalogCache(60_000, persist);
    const fetcher = vi.fn(async () => [row({ lotId: 'l1', productId: 'p1', productName: 'X' })]);

    await cache.getOrFetch('fac-1', fetcher, { force: true });
    expect(persist.store.has('fac-1')).toBe(true);

    cache.invalidate();
    await vi.waitFor(() => expect(persist.store.has('fac-1')).toBe(false));
    expect(cache.peek('fac-1')).toBeNull();
  });

  it('awaits persist.save before getOrFetch resolves', async () => {
    let releaseSave!: () => void;
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    let saved = false;
    const persist: StockCatalogPersist = {
      async load() {
        return null;
      },
      async save(key, rows, fetchedAt) {
        await saveGate;
        saved = true;
        void key;
        void rows;
        void fetchedAt;
      },
      async remove() {},
    };
    const cache = new StockCatalogCache(60_000, persist);
    const rows = [row({ lotId: 'l1', productId: 'p1', productName: 'Persisted' })];
    const pending = cache.getOrFetch('fac-1', async () => rows, { force: true });

    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(saved).toBe(false);

    releaseSave();
    await pending;
    expect(saved).toBe(true);
    expect(settled).toBe(true);
  });
});

describe('filterStockRows / aggregateProductsForBilling', () => {
  const rows = [
    row({
      lotId: 'l1',
      productId: 'p1',
      productName: 'Parle Monako',
      sku: 'PM-01',
      lotBarcode: '8901',
      mrp: 10,
      saleRate: 9.6,
      quantityOnHand: 3,
    }),
    row({
      lotId: 'l2',
      productId: 'p1',
      productName: 'Parle Monako',
      sku: 'PM-01',
      lotBarcode: '8901',
      mrp: 12,
      saleRate: 11,
      quantityOnHand: 2,
    }),
    row({
      lotId: 'l3',
      productId: 'p2',
      productName: 'Empty Item',
      quantityOnHand: 0,
    }),
  ];

  it('filters with item search matcher', () => {
    expect(filterStockRows(rows, 'par 10')).toHaveLength(1);
    expect(filterStockRows(rows, 'parle')).toHaveLength(2);
  });

  it('aggregates in-stock lots for billing hits', () => {
    const hits = aggregateProductsForBilling(rows, 40);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      productId: 'p1',
      quantityOnHand: 5,
      mrpMin: 10,
      mrpMax: 12,
      saleRateMin: 9.6,
      saleRateMax: 11,
    });
  });
});
