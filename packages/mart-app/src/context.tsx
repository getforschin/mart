import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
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

  // Warm stock catalog for instant billing/stock search; refresh on focus + interval.
  useEffect(() => {
    if (port.mode !== 'online' || !port.prefetchStockCatalog) return;

    void port.prefetchStockCatalog();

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
  }, [port]);

  return (
    <DataPortContext.Provider value={port}>
      <SyncStatusContext.Provider value={syncStatus}>{children}</SyncStatusContext.Provider>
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
