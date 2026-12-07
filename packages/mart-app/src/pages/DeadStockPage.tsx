import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDataPort } from '../context';
import type { MartDeadStockReport, MartDeadStockRow } from '../types';

type TabKey = 'candidates' | 'deadWithStock' | 'discarded';

function formatDate(value: string | null): string {
  if (!value) return 'Never billed';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function LabelPill({ label }: { label: MartDeadStockRow['label'] }): JSX.Element {
  const text =
    label === 'DISCARD_CANDIDATE'
      ? 'Ready to discard'
      : label === 'DEAD_WITH_STOCK'
        ? 'Idle with stock'
        : label === 'DISCARDED'
          ? 'Discarded'
          : 'Active';
  return <span className={`dead-pill dead-pill--${label.toLowerCase()}`}>{text}</span>;
}

export function DeadStockPage(): JSX.Element {
  const port = useDataPort();
  const [idleDays, setIdleDays] = useState(90);
  const [tab, setTab] = useState<TabKey>('candidates');
  const [data, setData] = useState<MartDeadStockReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [reason, setReason] = useState('No sales for 3+ months · zero stock');

  const load = useCallback(async (): Promise<void> => {
    if (!port.listDeadStock) {
      setError('Dead stock is not available on this connection');
      return;
    }
    try {
      setError(null);
      setData(await port.listDeadStock(idleDays));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dead stock');
    }
  }, [port, idleDays]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => {
    if (!data) return [] as MartDeadStockRow[];
    const list =
      tab === 'candidates'
        ? data.candidates
        : tab === 'deadWithStock'
          ? data.deadWithStock
          : data.discarded;
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (r) =>
        r.productName.toLowerCase().includes(q) ||
        r.sku.toLowerCase().includes(q) ||
        r.baseBarcode.toLowerCase().includes(q),
    );
  }, [data, tab, query]);

  const discard = async (row: MartDeadStockRow): Promise<void> => {
    if (!port.discardProduct) {
      setError('Discard is not available on this connection');
      return;
    }
    if (row.quantityOnHand > 0) {
      setError('Dump remaining stock to zero on Stock before discarding.');
      return;
    }
    setBusyId(row.productId);
    try {
      await port.discardProduct(row.productId, reason.trim() || undefined);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Discard failed');
    } finally {
      setBusyId(null);
    }
  };

  const restore = async (row: MartDeadStockRow): Promise<void> => {
    if (!port.restoreProduct) {
      setError('Restore is not available on this connection');
      return;
    }
    setBusyId(row.productId);
    try {
      await port.restoreProduct(row.productId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mart-page dead-page">
      <div className="dead-hero">
        <div>
          <p className="dead-kicker">Catalog hygiene · {port.mode === 'offline' ? 'POS' : 'Admin'}</p>
          <h2>Dead &amp; discard stock</h2>
          <p className="lead">
            Products with no bills for {idleDays} days. Zero-qty idle items leave Low Stock and can be
            soft-retired from billing.
          </p>
        </div>
        <div className="dead-hero__controls">
          <label className="dead-idle">
            Idle window
            <select
              className="mart-select"
              value={idleDays}
              onChange={(e) => setIdleDays(Number(e.target.value))}
            >
              <option value={60}>60 days</option>
              <option value={90}>90 days</option>
              <option value={120}>120 days</option>
              <option value={180}>180 days</option>
            </select>
          </label>
          <button type="button" className="mart-btn mart-btn--ghost" onClick={() => void load()}>
            Refresh
          </button>
        </div>
      </div>

      {error ? <p className="mart-error">{error}</p> : null}

      <div className="dead-summary">
        <button
          type="button"
          className={`dead-summary__card ${tab === 'candidates' ? 'is-active' : ''}`}
          onClick={() => setTab('candidates')}
        >
          <span>Ready to discard</span>
          <strong>{data?.summary.candidates ?? 0}</strong>
          <em>0 stock · no recent bills</em>
        </button>
        <button
          type="button"
          className={`dead-summary__card dead-summary__card--warn ${tab === 'deadWithStock' ? 'is-active' : ''}`}
          onClick={() => setTab('deadWithStock')}
        >
          <span>Idle with stock</span>
          <strong>{data?.summary.deadWithStock ?? 0}</strong>
          <em>Dump stock first, then discard</em>
        </button>
        <button
          type="button"
          className={`dead-summary__card dead-summary__card--muted ${tab === 'discarded' ? 'is-active' : ''}`}
          onClick={() => setTab('discarded')}
        >
          <span>Discarded</span>
          <strong>{data?.summary.discarded ?? 0}</strong>
          <em>Hidden from billing · history kept</em>
        </button>
      </div>

      <div className="mart-toolbar dead-toolbar">
        <input
          className="mart-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, SKU, barcode"
        />
        {tab === 'candidates' ? (
          <input
            className="mart-input dead-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Discard reason"
          />
        ) : null}
      </div>

      <div className="mart-table-wrap dead-table-wrap">
        <table className="mart-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU</th>
              <th>Qty</th>
              <th>Last billed</th>
              <th>Idle</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="mart-muted">
                  {data ? 'Nothing in this bucket.' : 'Loading…'}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.productId}>
                  <td>
                    <div className="dead-name">
                      <strong>{row.productName}</strong>
                      <span>{row.baseBarcode || '—'}</span>
                    </div>
                  </td>
                  <td>{row.sku || '—'}</td>
                  <td>{row.quantityOnHand}</td>
                  <td>{formatDate(row.lastSoldAt)}</td>
                  <td>{row.idleDays}d</td>
                  <td>
                    <LabelPill label={row.label} />
                  </td>
                  <td>
                    {tab === 'candidates' ? (
                      <button
                        type="button"
                        className="mart-btn mart-btn--danger"
                        disabled={busyId === row.productId}
                        onClick={() => void discard(row)}
                      >
                        {busyId === row.productId ? '…' : 'Discard'}
                      </button>
                    ) : null}
                    {tab === 'deadWithStock' ? (
                      <span className="mart-muted">Use Stock → Dump</span>
                    ) : null}
                    {tab === 'discarded' ? (
                      <button
                        type="button"
                        className="mart-btn mart-btn--ghost"
                        disabled={busyId === row.productId}
                        onClick={() => void restore(row)}
                      >
                        {busyId === row.productId ? '…' : 'Restore'}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
