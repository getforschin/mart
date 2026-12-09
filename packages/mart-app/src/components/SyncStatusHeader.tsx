import { useEffect, useState } from 'react';
import { useDataPort, useSyncStatus } from '../context';
import { humanizeSyncErrors } from '../syncMessages';
import type { SyncPendingCounts } from '../types';

function formatRelative(iso: string | null): string {
  if (!iso) return 'never';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 'never';
  const diffMs = Date.now() - then;
  const sec = Math.floor(diffMs / 1000);
  if (sec < 45) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 48) return `${hr} hour${hr === 1 ? '' : 's'} ago`;
  const days = Math.floor(hr / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function formatPending(pending: SyncPendingCounts): string {
  const parts: string[] = [];
  if (pending.bills > 0) parts.push(`${pending.bills} billing`);
  if (pending.customers > 0) parts.push(`${pending.customers} customers`);
  if (pending.purchases > 0) parts.push(`${pending.purchases} purchases`);
  if (pending.stock > 0) parts.push(`${pending.stock} stock`);
  if (pending.attendance > 0) parts.push(`${pending.attendance} attendance`);
  if (parts.length === 0) return 'All synced';
  return `${parts.join(' · ')} waiting to upload`;
}

export function SyncStatusHeader({ compact = false }: { compact?: boolean }): JSX.Element {
  const port = useDataPort();
  const status = useSyncStatus();
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [dismissedError, setDismissedError] = useState<string | null>(null);

  const operatorErrors = humanizeSyncErrors(status.errors);
  const activeError =
    operatorErrors[0] && operatorErrors[0] !== dismissedError ? operatorErrors[0] : null;

  useEffect(() => {
    // New successful cycle (no errors) clears dismiss state for next failure.
    if (!status.errors?.length) setDismissedError(null);
  }, [status.errors]);

  const totalPending =
    status.pending.bills +
    status.pending.customers +
    status.pending.purchases +
    status.pending.stock +
    status.pending.attendance;

  // Only show "Syncing…" for cashier-triggered Sync Now — not every background tick.
  const syncing = busy;
  const isOnlineMode = port.mode === 'online';
  const showManual = !isOnlineMode && typeof port.requestManualSync === 'function';

  const onSyncNow = async (): Promise<void> => {
    if (!port.requestManualSync || syncing) return;
    setBusy(true);
    setHint(null);
    setDismissedError(null);
    try {
      const result = await port.requestManualSync();
      if (!result.started) {
        setHint(result.reason ?? 'Sync not started');
        setBusy(false);
      } else {
        setHint('Updating from cloud…');
        window.setTimeout(() => {
          setBusy(false);
          setHint(null);
        }, 8000);
      }
    } catch (err) {
      setHint(err instanceof Error ? err.message : 'Sync failed');
      setBusy(false);
    }
  };

  const stateLabel = syncing
    ? isOnlineMode
      ? 'Checking…'
      : 'Updating…'
    : status.online
      ? isOnlineMode
        ? 'Connected'
        : 'Online'
      : isOnlineMode
        ? 'Server unreachable'
        : 'Offline · bills saved here';

  return (
    <div
      className={`mart-sync ${status.online ? 'mart-sync--online' : 'mart-sync--offline'} ${
        activeError ? 'mart-sync--error' : ''
      } ${compact ? 'mart-sync--compact' : ''}`}
      title={status.errors[0] ? `Support detail: ${status.errors[0]}` : undefined}
    >
      <span className="mart-sync__dot" />
      <span className="mart-sync__state">{stateLabel}</span>
      {!compact ? (
        <>
          <span className="mart-sync__sep">·</span>
          <span className="mart-sync__meta">
            {isOnlineMode ? 'API' : 'Cloud'} {formatRelative(status.lastApiContactAt)}
          </span>
        </>
      ) : null}
      {!isOnlineMode ? (
        <>
          <span className="mart-sync__sep">·</span>
          <span className={`mart-sync__pending ${totalPending > 0 ? 'mart-sync__pending--warn' : ''}`}>
            {formatPending(status.pending)}
          </span>
        </>
      ) : null}
      {showManual ? (
        <button
          type="button"
          className="mart-sync__btn"
          disabled={syncing}
          onClick={() => void onSyncNow()}
          title="Upload local bills and download cloud updates"
        >
          {syncing ? 'Updating…' : 'Sync Now'}
        </button>
      ) : null}
      {hint && !activeError ? <span className="mart-sync__hint">{hint}</span> : null}
      {activeError ? (
        <span className="mart-sync__error" role="status">
          {activeError}
          <button
            type="button"
            className="mart-sync__dismiss"
            onClick={() => setDismissedError(activeError)}
            title="Hide this message"
          >
            OK
          </button>
        </span>
      ) : null}
    </div>
  );
}
