import { useCallback, useEffect, useMemo, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import type { MartDeadStockReport, MartDeadStockRow } from '../types';

type TabKey = 'stillOnShelf' | 'emptyUnused' | 'hidden';

const IDLE_OPTIONS = [
  { days: 60, label: '2 months' },
  { days: 90, label: '3 months' },
  { days: 120, label: '4 months' },
  { days: 180, label: '6 months' },
] as const;

const REASON_PRESETS = [
  'No sale for long time · empty stock',
  'Expired / damaged · cleared from stock',
  'Supplier discontinued · not reordering',
  'Wrong product / duplicate entry',
] as const;

function formatLastSale(value: string | null): string {
  if (!value) return 'Never billed';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Never billed';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatIdle(days: number): string {
  if (days < 30) return `${days} days`;
  const months = Math.floor(days / 30);
  const rem = days % 30;
  if (months >= 12) {
    const years = Math.floor(months / 12);
    const m = months % 12;
    return m > 0 ? `${years}y ${m}mo` : `${years} year${years > 1 ? 's' : ''}`;
  }
  return rem > 0 ? `${months} mo ${rem}d` : `${months} month${months > 1 ? 's' : ''}`;
}

function idlePeriodLabel(days: number): string {
  return IDLE_OPTIONS.find((o) => o.days === days)?.label ?? `${days} days`;
}

export function DeadStockPage(): JSX.Element {
  const port = useDataPort();
  const [idleDays, setIdleDays] = useState(90);
  const [tab, setTab] = useState<TabKey>('stillOnShelf');
  const [data, setData] = useState<MartDeadStockReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [reason, setReason] = useState<string>(REASON_PRESETS[0]);
  const [loading, setLoading] = useState(true);
  const [didAutoTab, setDidAutoTab] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    if (!port.listDeadStock) {
      setError('Unused items is not available on this connection');
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setError(null);
      setData(await port.listDeadStock(idleDays));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load unused items');
    } finally {
      setLoading(false);
    }
  }, [port, idleDays]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!data || didAutoTab) return;
    if ((data.summary.deadWithStock ?? 0) > 0) setTab('stillOnShelf');
    else if ((data.summary.candidates ?? 0) > 0) setTab('emptyUnused');
    else setTab('hidden');
    setDidAutoTab(true);
  }, [data, didAutoTab]);

  const rows = useMemo(() => {
    if (!data) return [] as MartDeadStockRow[];
    const list =
      tab === 'emptyUnused'
        ? data.candidates
        : tab === 'stillOnShelf'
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

  const hideFromBilling = async (row: MartDeadStockRow): Promise<void> => {
    if (!port.discardProduct) {
      setError('Hide from billing is not available on this connection');
      return;
    }
    if (row.quantityOnHand > 0) {
      setError(
        `"${row.productName}" still has ${row.quantityOnHand} in stock. Open Stock → Fix qty → Remove/dump to zero first, then hide it here.`,
      );
      setTab('stillOnShelf');
      return;
    }
    const ok = window.confirm(
      `Hide "${row.productName}" from billing?\n\n` +
        `• Cashiers will not see it when selling\n` +
        `• Old invoices and history stay safe\n` +
        `• You can bring it back later from “Hidden”\n\n` +
        `Reason: ${reason.trim() || 'No reason'}`,
    );
    if (!ok) return;
    setBusyId(row.productId);
    setError(null);
    try {
      await port.discardProduct(row.productId, reason.trim() || undefined);
      setInfo(`Hidden "${row.productName}" from billing.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not hide product');
    } finally {
      setBusyId(null);
    }
  };

  const bringBack = async (row: MartDeadStockRow): Promise<void> => {
    if (!port.restoreProduct) {
      setError('Bring back is not available on this connection');
      return;
    }
    const ok = window.confirm(
      `Show "${row.productName}" in billing again?\n\nCashiers will be able to sell this product.`,
    );
    if (!ok) return;
    setBusyId(row.productId);
    setError(null);
    try {
      await port.restoreProduct(row.productId);
      setInfo(`"${row.productName}" is back in billing.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not bring product back');
    } finally {
      setBusyId(null);
    }
  };

  const guide =
    tab === 'stillOnShelf'
      ? {
          title: 'These items are still in the shop but not selling',
          body: `Only products with no completed bill for ${idlePeriodLabel(idleDays)} or more, and quantity above zero. First clear or dump stock on the Stock page, then hide from billing.`,
        }
      : tab === 'emptyUnused'
        ? {
            title: 'Empty items you can hide from billing',
            body: `Stock is already 0 and there has been no sale for ${idlePeriodLabel(idleDays)} or more. Hiding removes them from the sell screen. Old bills stay safe.`,
          }
        : {
            title: 'All products already hidden from billing',
            body: 'This list is an archive — it does not use the “No sale for” filter. Count stays the same when you change 2 / 3 / 4 / 6 months. “Last sale” can be recent if the product was hidden during cleanup; use Bring back if cashiers still need it.',
          };

  const emptyCopy =
    tab === 'stillOnShelf'
      ? `No items sitting in stock without a sale for ${idlePeriodLabel(idleDays)}. Good.`
      : tab === 'emptyUnused'
        ? 'No empty unused products to hide right now.'
        : 'No hidden products.';

  return (
    <div className="mart-page dead-page mart-page--fill">
      <div className="dead-hero mart-page-head">
        <div className="dead-hero__title">
          <h2>Unused items</h2>
          <p className="dead-hero__sub">Find products that are not selling · clean stock · hide from billing</p>
        </div>
        <div className="dead-hero__controls">
          {tab !== 'hidden' ? (
            <label className="dead-idle">
              No sale for
              <select
                className="mart-select"
                value={idleDays}
                onChange={(e) => {
                  setDidAutoTab(false);
                  setIdleDays(Number(e.target.value));
                }}
                aria-label="How long without a sale (filters Still on shelf and Empty only)"
              >
                {IDLE_OPTIONS.map((opt) => (
                  <option key={opt.days} value={opt.days}>
                    {opt.label}+
                  </option>
                ))}
              </select>
              <span className="dead-idle__hint">filters lists 1 &amp; 2 only</span>
            </label>
          ) : (
            <span className="dead-idle dead-idle--archive">
              Archive of every hidden product · filter does not apply
            </span>
          )}
          <button
            type="button"
            className="mart-btn mart-btn--ghost mart-btn--sm"
            onClick={() => void load()}
            disabled={loading}
          >
            {loading ? '…' : 'Refresh'}
          </button>
        </div>
      </div>

      {error ? <p className="mart-error">{error}</p> : null}
      {info ? <p className="dead-info">{info}</p> : null}
      {loading && !data ? <MartLoader label="Loading unused items…" /> : null}

      {(!loading || data) && (
        <>
          <div className="dead-summary" role="tablist" aria-label="Unused item groups">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'stillOnShelf'}
              className={`dead-summary__card dead-summary__card--warn ${tab === 'stillOnShelf' ? 'is-active' : ''}`}
              onClick={() => {
                setTab('stillOnShelf');
                setInfo(null);
              }}
            >
              <span>1 · Still on shelf</span>
              <strong>{data?.summary.deadWithStock ?? 0}</strong>
              <em>Has stock · no recent sale · clear qty first</em>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'emptyUnused'}
              className={`dead-summary__card ${tab === 'emptyUnused' ? 'is-active' : ''}`}
              onClick={() => {
                setTab('emptyUnused');
                setInfo(null);
              }}
            >
              <span>2 · Empty & unused</span>
              <strong>{data?.summary.candidates ?? 0}</strong>
              <em>0 stock · safe to hide from billing</em>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'hidden'}
              className={`dead-summary__card dead-summary__card--muted ${tab === 'hidden' ? 'is-active' : ''}`}
              onClick={() => {
                setTab('hidden');
                setInfo(null);
              }}
            >
              <span>3 · Hidden (archive)</span>
              <strong>{data?.summary.discarded ?? 0}</strong>
              <em>All hidden products · not filtered by months</em>
            </button>
          </div>

          <div className="dead-guide" role="note">
            <strong>{guide.title}</strong>
            <p>{guide.body}</p>
            {tab === 'stillOnShelf' ? (
              <ol className="dead-steps">
                <li>
                  Open <strong>Stock</strong>
                </li>
                <li>
                  Find the product → <strong>Fix qty</strong>
                </li>
                <li>
                  Use <strong>Remove / dump qty</strong> until on-hand is 0
                </li>
                <li>
                  Come back here → <strong>Empty & unused</strong> → Hide from billing
                </li>
              </ol>
            ) : null}
          </div>

          <div className="mart-toolbar dead-toolbar">
            <input
              className="mart-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, SKU, barcode"
              aria-label="Search unused items"
            />
          </div>

          {tab === 'emptyUnused' ? (
            <div className="dead-reason-block">
              <span className="dead-reason-label">Reason for hiding (saved with the product)</span>
              <div className="dead-reason-pills" role="group" aria-label="Hide reasons">
                {REASON_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`dead-reason-pill ${reason === preset ? 'is-active' : ''}`}
                    onClick={() => setReason(preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                className="mart-input dead-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Or type your own reason"
                aria-label="Custom hide reason"
              />
            </div>
          ) : null}

          <div className="mart-table-wrap dead-table-wrap">
            <table className="mart-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>On hand</th>
                  {tab === 'hidden' ? <th>Hidden on</th> : null}
                  <th>Last sale</th>
                  {tab !== 'hidden' ? <th>No sale for</th> : <th>Note</th>}
                  <th>What to do</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={tab === 'hidden' ? 6 : 5} className="mart-muted">
                      {emptyCopy}
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => {
                    const soldRecently = tab === 'hidden' && row.idleDays < idleDays && row.lastSoldAt;
                    return (
                      <tr key={row.productId} className={soldRecently ? 'dead-row--recent' : undefined}>
                        <td>
                          <div className="dead-name">
                            <strong>{row.productName}</strong>
                            <span>
                              {[row.sku, row.baseBarcode].filter(Boolean).join(' · ') || '—'}
                              {row.brand ? ` · ${row.brand}` : ''}
                            </span>
                            {tab === 'hidden' && row.discardReason ? (
                              <span className="dead-name__reason">Reason: {row.discardReason}</span>
                            ) : null}
                          </div>
                        </td>
                        <td>
                          <strong className={row.quantityOnHand > 0 ? 'dead-qty--warn' : undefined}>
                            {row.quantityOnHand}
                          </strong>
                        </td>
                        {tab === 'hidden' ? (
                          <td className={!row.discardedAt ? 'mart-muted' : undefined}>
                            {row.discardedAt ? formatLastSale(row.discardedAt) : 'Unknown'}
                          </td>
                        ) : null}
                        <td className={!row.lastSoldAt ? 'mart-muted' : undefined}>
                          {formatLastSale(row.lastSoldAt)}
                        </td>
                        {tab !== 'hidden' ? (
                          <td>{formatIdle(row.idleDays)}</td>
                        ) : (
                          <td>
                            {soldRecently ? (
                              <span className="dead-action__hint">
                                Sold {formatIdle(row.idleDays)} ago — maybe Bring back
                              </span>
                            ) : row.lastSoldAt ? (
                              <span className="mart-muted">No sale for {formatIdle(row.idleDays)}</span>
                            ) : (
                              <span className="mart-muted">Never billed</span>
                            )}
                          </td>
                        )}
                        <td>
                          {tab === 'stillOnShelf' ? (
                            <div className="dead-action">
                              <span className="dead-action__hint">Clear stock on Stock page first</span>
                            </div>
                          ) : null}
                          {tab === 'emptyUnused' ? (
                            <button
                              type="button"
                              className="mart-btn mart-btn--danger mart-btn--sm"
                              disabled={busyId === row.productId || !port.discardProduct}
                              onClick={() => void hideFromBilling(row)}
                            >
                              {busyId === row.productId ? '…' : 'Hide from billing'}
                            </button>
                          ) : null}
                          {tab === 'hidden' ? (
                            <button
                              type="button"
                              className="mart-btn mart-btn--ghost mart-btn--sm"
                              disabled={busyId === row.productId || !port.restoreProduct}
                              onClick={() => void bringBack(row)}
                            >
                              {busyId === row.productId ? '…' : 'Bring back'}
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
