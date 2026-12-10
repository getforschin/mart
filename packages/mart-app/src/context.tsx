import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { MartLoader } from './components/MartLoader';
import type { DataPort } from './DataPort';
import { EMPTY_PENDING, type SyncStatusSnapshot } from './types';

const DataPortContext = createContext<DataPort | null>(null);
const SyncStatusContext = createContext<SyncStatusSnapshot>({
  online: true,
  timestamp: new Date().toISOString(),
  lastApiContactAt: null,
  lastSyncAt: null,
  pending: EMPTY_PENDING,
  lastSynced: EMPTY_PENDING,
  errors: [],
});

export function MartAppProvider({
  port,
  children,
}: {
  port: DataPort;
  children: ReactNode;
}): JSX.Element {
  const needsCatalogWarmup = port.mode === 'online' && Boolean(port.prefetchStockCatalog);
  const [catalogReady, setCatalogReady] = useState(!needsCatalogWarmup);
  const [syncStatus, setSyncStatus] = useState<SyncStatusSnapshot>({
    online: port.mode === 'online',
    timestamp: new Date().toISOString(),
    lastApiContactAt: port.mode === 'online' ? new Date().toISOString() : null,
    lastSyncAt: null,
    pending: EMPTY_PENDING,
    lastSynced: EMPTY_PENDING,
    errors: [],
  });

  useEffect(() => {
    let cancelled = false;

    const refresh = (): void => {
      void port.getSyncStatus().then((status) => {
        if (!cancelled) setSyncStatus(status);
      });
    };

    refresh();
    // Online admin has no push subscription — poll so a brief outage recovers.
    const pollMs = port.mode === 'online' ? 15_000 : 0;
    const timer = pollMs > 0 ? window.setInterval(refresh, pollMs) : undefined;

    const unsubscribe = port.subscribeSyncStatus?.((status) => {
      if (!cancelled) setSyncStatus(status);
    });

    return () => {
      cancelled = true;
      if (timer != null) window.clearInterval(timer);
      unsubscribe?.();
    };
  }, [port]);

  // After login / session restore: fetch stock and push into IndexedDB before the UI mounts.
  useEffect(() => {
    if (!needsCatalogWarmup || !port.prefetchStockCatalog) {
      setCatalogReady(true);
      return;
    }

    let cancelled = false;
    setCatalogReady(false);

    void (async () => {
      try {
        await port.prefetchStockCatalog!({ force: true });
      } catch {
        // Network may be down — still try IDB hydrate so search can use last snapshot.
        try {
          await port.prefetchStockCatalog!();
        } catch {
          /* continue without catalog */
        }
      } finally {
        if (!cancelled) setCatalogReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [port, needsCatalogWarmup]);

  // Keep catalog warm after init; refresh on focus + interval.
  useEffect(() => {
    if (!catalogReady || !needsCatalogWarmup || !port.prefetchStockCatalog) return;

    const refreshCatalog = (): void => {
      void port.prefetchStockCatalog?.({ force: true });
    };

    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') refreshCatalog();
    };

    window.addEventListener('focus', refreshCatalog);
    document.addEventListener('visibilitychange', onVisibility);
    const catalogTimer = window.setInterval(refreshCatalog, 60_000);

    return () => {
      window.removeEventListener('focus', refreshCatalog);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(catalogTimer);
    };
  }, [port, catalogReady, needsCatalogWarmup]);

  return (
    <DataPortContext.Provider value={port}>
      <SyncStatusContext.Provider value={syncStatus}>
        {catalogReady ? (
          children
        ) : (
          <MartLoader label="Initializing application…" />
        )}
      </SyncStatusContext.Provider>
    </DataPortContext.Provider>
  );
}

export function useDataPort(): DataPort {
  const port = useContext(DataPortContext);
  if (!port) throw new Error('useDataPort must be used inside MartAppProvider');
  return port;
}

export function useSyncStatus(): SyncStatusSnapshot {
  return useContext(SyncStatusContext);
}
