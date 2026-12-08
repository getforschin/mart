import { useEffect, useState } from 'react';
import { AppMetaInfo, SyncStatusEvent } from '../../../shared/types';

interface SyncStatusBarProps {
  isOnline: boolean;
  syncStatus: SyncStatusEvent | null;
}

function formatRelative(iso: string | null | undefined): string {
  if (!iso) return 'never';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 'never';
  const sec = Math.floor((Date.now() - then) / 1000);
  if (sec < 45) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 48) return `${hr} hour${hr === 1 ? '' : 's'} ago`;
  return `${Math.floor(hr / 24)} days ago`;
}

function humanize(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('401') || lower.includes('unauthorized') || lower.includes('authentication')) {
    return 'Cloud login failed. Ask manager to check POS password / device key.';
  }
  if (lower.includes('timeout') || lower.includes('timed out')) {
    return 'Server is slow. Bills are safe on this PC — sync will retry.';
  }
  if (lower.includes('unknown product') || lower.includes('unknown lot')) {
    return 'A bill has a product the cloud does not recognize yet. Sync keeps retrying.';
  }
  if (lower.includes('pull')) {
    return 'Could not download updates. Sync retries automatically — or tap Sync Now.';
  }
  if (lower.includes('push')) {
    return 'Could not upload bills. Sync retries automatically. Bills stay on this PC.';
  }
  if (lower.includes('500') || lower.includes('internal')) {
    return 'Cloud server error. Billing still works offline.';
  }
  return raw.length > 120 ? `${raw.slice(0, 117)}…` : raw;
}

export function SyncStatusBar({ isOnline, syncStatus }: SyncStatusBarProps): JSX.Element {
  const [appMeta, setAppMeta] = useState<AppMetaInfo | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);

  useEffect(() => {
    void window.posApi?.getAppMeta().then(setAppMeta).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!syncStatus?.errors?.length) setDismissed(null);
  }, [syncStatus?.errors]);

  const handleExportLogs = (): void => {
    if (!window.posApi?.exportDiagnosticsBundle) return;
    setExporting(true);
    setExportMsg(null);
    void window.posApi
      .exportDiagnosticsBundle()
      .then((result) => {
        setExportMsg(result.message);
      })
      .catch((err: unknown) => {
        setExportMsg(err instanceof Error ? err.message : 'Export failed');
      })
      .finally(() => setExporting(false));
  };

  const pending = syncStatus?.pending;
  const parts: string[] = [];
  if (pending) {
    if (pending.bills > 0) parts.push(`${pending.bills} billing`);
    if (pending.customers > 0) parts.push(`${pending.customers} customers`);
    if (pending.purchases > 0) parts.push(`${pending.purchases} purchases`);
    if (pending.stock > 0) parts.push(`${pending.stock} stock`);
    if (pending.attendance > 0) parts.push(`${pending.attendance} attendance`);
  }

  const rawError = syncStatus?.errors?.[0] ?? null;
  const operatorError = rawError ? humanize(rawError) : null;
  const showError = operatorError && operatorError !== dismissed;

  return (
    <div
      className={`sync-bar ${isOnline ? 'sync-bar--online' : 'sync-bar--offline'}${
        showError ? ' sync-bar--error' : ''
      }`}
      title={rawError ? `Support detail: ${rawError}` : undefined}
    >
      <span className="sync-bar__indicator" />
      <span>{isOnline ? 'Online' : 'Offline — bills saved on this PC'}</span>
      <span className="sync-bar__detail">Cloud {formatRelative(syncStatus?.lastApiContactAt)}</span>
      <span className="sync-bar__detail">
        {parts.length > 0 ? `${parts.join(' · ')} waiting to upload` : 'All synced'}
      </span>
      {appMeta ? <span className="sync-bar__version">{appMeta.label}</span> : null}
      <button
        type="button"
        className="sync-bar__logs-btn"
        onClick={handleExportLogs}
        disabled={exporting}
        title="Export support logs for this PC"
      >
        {exporting ? 'Exporting…' : 'Export logs'}
      </button>
      {exportMsg ? (
        <span className="sync-bar__detail" title={exportMsg}>
          Logs ready
        </span>
      ) : null}
      {showError ? (
        <span className="sync-bar__error" role="status">
          {operatorError}
          <button type="button" className="sync-bar__dismiss" onClick={() => setDismissed(operatorError)}>
            OK
          </button>
        </span>
      ) : null}
    </div>
  );
}
