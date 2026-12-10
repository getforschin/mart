import type { MartStockRow } from './types';

const DB_NAME = 'mart-stock-catalog';
const DB_VERSION = 1;
const STORE = 'catalogs';

export type StockCatalogStored = {
  /** `${tenantId}::${facilityKey}` */
  id: string;
  tenantId: string;
  facilityKey: string;
  rows: MartStockRow[];
  fetchedAt: number;
};

function storageId(tenantId: string, facilityKey: string): string {
  return `${tenantId}::${facilityKey}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
  });
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

/** Persist layer for {@link StockCatalogCache} — fails soft when IDB is blocked. */
export function createStockCatalogIdbPersist(tenantId: string): {
  load(key: string): Promise<{ rows: MartStockRow[]; fetchedAt: number } | null>;
  save(key: string, rows: MartStockRow[], fetchedAt: number): Promise<void>;
  remove(key?: string): Promise<void>;
} {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const getDb = (): Promise<IDBDatabase> => {
    if (!dbPromise) {
      dbPromise = openDb().catch((err) => {
        dbPromise = null;
        throw err;
      });
    }
    return dbPromise;
  };

  return {
    async load(key) {
      try {
        const db = await getDb();
        const tx = db.transaction(STORE, 'readonly');
        const row = await idbReq<StockCatalogStored | undefined>(
          tx.objectStore(STORE).get(storageId(tenantId, key)),
        );
        if (!row?.rows?.length) return null;
        if (row.tenantId !== tenantId) return null;
        return { rows: row.rows, fetchedAt: row.fetchedAt };
      } catch {
        return null;
      }
    },

    async save(key, rows, fetchedAt) {
      try {
        const db = await getDb();
        const record: StockCatalogStored = {
          id: storageId(tenantId, key),
          tenantId,
          facilityKey: key,
          rows,
          fetchedAt,
        };
        const tx = db.transaction(STORE, 'readwrite');
        await idbReq(tx.objectStore(STORE).put(record));
      } catch {
        /* private mode / quota — memory cache still works */
      }
    },

    async remove(key) {
      try {
        const db = await getDb();
        const tx = db.transaction(STORE, 'readwrite');
        const store = tx.objectStore(STORE);
        if (key != null) {
          await idbReq(store.delete(storageId(tenantId, key)));
          return;
        }
        // Clear only this tenant's catalogs.
        const all = await idbReq<StockCatalogStored[]>(store.getAll());
        await Promise.all(
          all
            .filter((r) => r.tenantId === tenantId)
            .map((r) => idbReq(store.delete(r.id))),
        );
      } catch {
        /* ignore */
      }
    },
  };
}
