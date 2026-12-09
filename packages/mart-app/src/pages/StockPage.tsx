import { FormEvent, useEffect, useMemo, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import type { MartStockRow, MartStocktakeSession } from '../types';

type Mode = 'browse' | 'count';
type CountFilter = 'all' | 'pending' | 'mismatch';

function formatWhen(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 19);
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatLastInvoice(value: string | null | undefined): string {
  if (!value) return 'Never billed';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Never billed';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function statusLabel(status: string): string {
  if (status === 'IN_PROGRESS') return 'In progress';
  if (status === 'COMMITTED') return 'Saved to stock';
  if (status === 'CANCELLED') return 'Cancelled';
  return status;
}

function statusClass(status: string): string {
  if (status === 'IN_PROGRESS') return 'stock-pill stock-pill--progress';
  if (status === 'COMMITTED') return 'stock-pill stock-pill--done';
  if (status === 'CANCELLED') return 'stock-pill stock-pill--muted';
  return 'stock-pill';
}

export function StockPage(): JSX.Element {
  const port = useDataPort();
  const canCount = Boolean(port.startStocktake);

  const [mode, setMode] = useState<Mode>('browse');
  const [rows, setRows] = useState<MartStockRow[]>([]);
  const [query, setQuery] = useState('');
  const [countQuery, setCountQuery] = useState('');
  const [countFilter, setCountFilter] = useState<CountFilter>('all');
  const [selected, setSelected] = useState<MartStockRow | null>(null);
  const [qty, setQty] = useState('1');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [stocktake, setStocktake] = useState<MartStocktakeSession | null>(null);
  const [sessions, setSessions] = useState<MartStocktakeSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = async (search = query): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      setRows(await port.listStock(search));
      if (port.listStocktakes) {
        setSessions(await port.listStocktakes());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load stock');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [port]);

  useEffect(() => {
    if (!canCount && mode === 'count') setMode('browse');
  }, [canCount, mode]);

  const openCounts = useMemo(
    () => sessions.filter((s) => s.status === 'IN_PROGRESS'),
    [sessions],
  );

  const countStats = useMemo(() => {
    if (!stocktake) return { total: 0, counted: 0, mismatch: 0, pending: 0 };
    let counted = 0;
    let mismatch = 0;
    for (const line of stocktake.lines) {
      if (line.countedQty == null) continue;
      counted += 1;
      if (line.countedQty !== line.expectedQty) mismatch += 1;
    }
    return {
      total: stocktake.lines.length,
      counted,
      mismatch,
      pending: stocktake.lines.length - counted,
    };
  }, [stocktake]);

  const visibleLines = useMemo(() => {
    if (!stocktake) return [];
    const q = countQuery.trim().toLowerCase();
    return stocktake.lines.filter((line) => {
      if (countFilter === 'pending' && line.countedQty != null) return false;
      if (
        countFilter === 'mismatch' &&
        !(line.countedQty != null && line.countedQty !== line.expectedQty)
      ) {
        return false;
      }
      if (!q) return true;
      const hay = `${line.productName ?? ''} ${line.batchNumber ?? ''} ${line.productId}`.toLowerCase();
      return hay.includes(q);
    });
  }, [stocktake, countQuery, countFilter]);

  const onSearch = (event: FormEvent): void => {
    event.preventDefault();
    void load(query);
  };

  const startStocktake = async (): Promise<void> => {
    if (!port.startStocktake) {
      setError('Physical count is not available on this connection');
      return;
    }
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const session = await port.startStocktake('Physical count');
      setStocktake(session);
      setSessions(await (port.listStocktakes?.() ?? Promise.resolve([])));
      setMode('count');
      setCountFilter('all');
      setCountQuery('');
      setInfo('Count started. Enter the quantity you see on the shelf for each item.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start physical count');
    } finally {
      setBusy(false);
    }
  };

  const openStocktake = async (sessionId: string): Promise<void> => {
    if (!port.getStocktake) return;
    setBusy(true);
    setError(null);
    try {
      const session = await port.getStocktake(sessionId);
      setStocktake(session);
      setMode('count');
      setInfo(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open physical count');
    } finally {
      setBusy(false);
    }
  };

  const saveCount = async (lotId: string, countedQty: number): Promise<void> => {
    if (!port.updateStocktakeCount || !stocktake) return;
    try {
      setStocktake(
        await port.updateStocktakeCount({
          sessionId: stocktake.id,
          lotId,
          countedQty,
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save shelf count');
    }
  };

  const commit = async (): Promise<void> => {
    if (!port.commitStocktake || !stocktake) return;
    if (countStats.pending > 0) {
      const ok = window.confirm(
        `${countStats.pending} item(s) still have no shelf count.\n\nSave counted items only? Uncounted items will keep their current system quantity.`,
      );
      if (!ok) return;
    } else {
      const ok = window.confirm(
        countStats.mismatch > 0
          ? `Update stock for ${countStats.mismatch} item(s) where shelf count differs from system qty?`
          : 'All counts match system qty. Mark this count as saved?',
      );
      if (!ok) return;
    }
    setBusy(true);
    setError(null);
    try {
      const done = await port.commitStocktake(stocktake.id);
      setStocktake(done);
      setInfo('Physical count saved. Stock quantities are updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save counts to stock');
    } finally {
      setBusy(false);
    }
  };

  const cancelCount = async (): Promise<void> => {
    if (!port.cancelStocktake || !stocktake) return;
    const ok = window.confirm(
      'Cancel this physical count? Entered shelf counts will be discarded and stock will not change.',
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const cancelled = await port.cancelStocktake(stocktake.id);
      setStocktake(cancelled);
      setInfo('Physical count cancelled. Stock was not changed.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel count');
    } finally {
      setBusy(false);
    }
  };

  const dumpStock = async (): Promise<void> => {
    if (!selected) return;
    const quantity = Number(qty) || 1;
    const ok = window.confirm(
      `Remove ${quantity} unit(s) of "${selected.productName}" from stock?\n\nUse this for damaged / expired / dumped goods.`,
    );
    if (!ok) return;
    try {
      await port.dumpStock({
        productId: selected.productId,
        lotId: selected.lotId,
        quantity,
      });
      setSelected(null);
      setInfo(`Removed ${quantity} from ${selected.productName}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove stock');
    }
  };

  const setExactQty = async (): Promise<void> => {
    if (!selected) return;
    const newQuantity = Number(qty);
    if (!Number.isFinite(newQuantity) || newQuantity < 0) {
      setError('Enter a valid quantity (0 or more)');
      return;
    }
    const ok = window.confirm(
      `Set "${selected.productName}" stock to exactly ${newQuantity}?\n\nCurrent system qty: ${selected.quantityOnHand}`,
    );
    if (!ok) return;
    try {
      await port.correctStock({
        productId: selected.productId,
        lotId: selected.lotId,
        newQuantity,
      });
      setSelected(null);
      setInfo(`Set ${selected.productName} to ${newQuantity}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set quantity');
    }
  };

  return (
    <div className="mart-page stock-page mart-page--fill">
      <div className="mart-page-head stock-head">
        <h2>Stock</h2>
        {mode === 'browse' ? (
          <form className="stock-search" onSubmit={onSearch}>
            <input
              className="mart-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search product, barcode, lot"
              aria-label="Search stock"
            />
            <button type="submit" className="mart-btn mart-btn--ghost mart-btn--sm" disabled={loading}>
              {loading ? '…' : 'Search'}
            </button>
          </form>
        ) : null}
      </div>

      <div className="stock-modes" role="tablist" aria-label="Stock views">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'browse'}
          className={`stock-mode ${mode === 'browse' ? 'is-active' : ''}`}
          onClick={() => {
            setMode('browse');
            setInfo(null);
          }}
        >
          <span>View stock</span>
          <strong>{rows.length}</strong>
          <em>Browse lots · fix one item</em>
        </button>
        {canCount ? (
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'count'}
            className={`stock-mode ${mode === 'count' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('count');
              setSelected(null);
              setInfo(null);
            }}
          >
            <span>Physical count</span>
            <strong>{openCounts.length}</strong>
            <em>Count shelves · update many items</em>
          </button>
        ) : null}
      </div>

      {error ? <p className="mart-error">{error}</p> : null}
      {info ? <p className="stock-info">{info}</p> : null}

      {mode === 'browse' ? (
        <>
          {selected ? (
            <div className="stock-adjust" role="region" aria-label="Fix one item">
              <div className="stock-adjust__copy">
                <strong>{selected.productName}</strong>
                <span className="mart-muted">
                  Lot {selected.lotBarcode || selected.batchNumber || '—'} · System qty{' '}
                  {selected.quantityOnHand}
                  {' · Where seen '}
                  {selected.aisleShelfLocation?.trim() ? selected.aisleShelfLocation : '—'}
                  {' · Last invoice '}
                  {formatLastInvoice(selected.lastSoldAt)}
                </span>
              </div>
              <label className="stock-adjust__qty">
                Quantity
                <input
                  className="mart-input"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  inputMode="numeric"
                  min={0}
                  type="number"
                />
              </label>
              <div className="stock-adjust__actions">
                <button type="button" className="mart-btn mart-btn--danger" onClick={() => void dumpStock()}>
                  Remove / dump qty
                </button>
                <button type="button" className="mart-btn" onClick={() => void setExactQty()}>
                  Set exact qty
                </button>
                <button
                  type="button"
                  className="mart-btn mart-btn--ghost"
                  onClick={() => setSelected(null)}
                >
                  Close
                </button>
              </div>
              <p className="stock-hint">
                <strong>Remove / dump</strong> subtracts the number you enter (damage, expiry).{' '}
                <strong>Set exact qty</strong> replaces system qty with the number you enter. For a full
                shelf check of many items, use Physical count.
              </p>
            </div>
          ) : null}

          {loading && rows.length === 0 ? (
            <MartLoader label="Loading stock…" />
          ) : (
            <div className="mart-table-wrap stock-table-wrap">
              <table className="mart-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Lot / batch</th>
                    <th>Where seen</th>
                    <th>System qty</th>
                    <th>Last invoice</th>
                    <th>MRP</th>
                    <th>Expiry</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="mart-muted">
                        No stock rows found.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => (
                      <tr key={`${row.lotId}-${row.facilityId}`}>
                        <td>
                          <div className="stock-name">
                            {row.productName}
                            {row.sku ? <span>{row.sku}</span> : null}
                          </div>
                        </td>
                        <td>{row.lotBarcode || row.batchNumber || '—'}</td>
                        <td>{row.aisleShelfLocation?.trim() ? row.aisleShelfLocation : '—'}</td>
                        <td>{row.quantityOnHand}</td>
                        <td className={!row.lastSoldAt ? 'mart-muted' : undefined}>
                          {formatLastInvoice(row.lastSoldAt)}
                        </td>
                        <td>₹{row.mrp.toFixed(2)}</td>
                        <td>{String(row.expiryDate).slice(0, 10)}</td>
                        <td>
                          <button
                            type="button"
                            className="mart-btn mart-btn--ghost mart-btn--sm"
                            onClick={() => {
                              setSelected(row);
                              setQty(String(row.quantityOnHand));
                              setInfo(null);
                            }}
                          >
                            Fix qty
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="stock-count-bar">
            <div className="stock-count-bar__actions">
              <button
                type="button"
                className="mart-btn"
                onClick={() => void startStocktake()}
                disabled={busy}
              >
                Start new count
              </button>
              {sessions.length > 0 ? (
                <label className="stock-count-open">
                  Open saved count
                  <select
                    className="mart-select"
                    value={stocktake?.id ?? ''}
                    onChange={(e) => {
                      const id = e.target.value;
                      if (id) void openStocktake(id);
                      else setStocktake(null);
                    }}
                  >
                    <option value="">Choose…</option>
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {statusLabel(s.status)} · {formatWhen(s.createdAt)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>

            {stocktake ? (
              <div className="stock-count-status">
                <span className={statusClass(stocktake.status)}>{statusLabel(stocktake.status)}</span>
                <span className="stock-count-progress">
                  Counted {countStats.counted}/{countStats.total}
                  {countStats.mismatch > 0 ? ` · ${countStats.mismatch} differ` : ''}
                </span>
                {stocktake.status === 'IN_PROGRESS' ? (
                  <div className="stock-count-status__btns">
                    <button
                      type="button"
                      className="mart-btn"
                      onClick={() => void commit()}
                      disabled={busy || countStats.counted === 0}
                    >
                      Save counts to stock
                    </button>
                    {port.cancelStocktake ? (
                      <button
                        type="button"
                        className="mart-btn mart-btn--ghost"
                        onClick={() => void cancelCount()}
                        disabled={busy}
                      >
                        Cancel count
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="stock-hint stock-hint--block">
                Physical count = walk the shelves and type what you see. System qty is frozen when you
                start. After you finish, tap <strong>Save counts to stock</strong> to update inventory.
              </p>
            )}
          </div>

          {stocktake ? (
            <>
              <div className="mart-toolbar stock-count-filters">
                <input
                  className="mart-input"
                  value={countQuery}
                  onChange={(e) => setCountQuery(e.target.value)}
                  placeholder="Filter by product or batch"
                  aria-label="Filter count lines"
                />
                <div className="stock-filter-pills" role="group" aria-label="Count filters">
                  {(
                    [
                      ['all', 'All'],
                      ['pending', `Not counted (${countStats.pending})`],
                      ['mismatch', `Differ (${countStats.mismatch})`],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`stock-filter ${countFilter === id ? 'is-active' : ''}`}
                      onClick={() => setCountFilter(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mart-table-wrap stock-table-wrap">
                <table className="mart-table stock-count-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Batch</th>
                      <th>System qty</th>
                      <th>Shelf count</th>
                      <th>Difference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleLines.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="mart-muted">
                          No items match this filter.
                        </td>
                      </tr>
                    ) : (
                      visibleLines.map((line) => {
                        const counted = line.countedQty;
                        const variance = counted == null ? null : counted - line.expectedQty;
                        const rowClass =
                          counted == null
                            ? 'stock-row--pending'
                            : variance !== 0
                              ? 'stock-row--diff'
                              : 'stock-row--ok';
                        return (
                          <tr key={line.id} className={rowClass}>
                            <td>{line.productName ?? line.productId}</td>
                            <td>{line.batchNumber ?? '—'}</td>
                            <td>{line.expectedQty}</td>
                            <td>
                              {stocktake.status === 'IN_PROGRESS' ? (
                                <input
                                  key={`${line.id}-${counted ?? 'empty'}`}
                                  className="mart-input stock-count-input"
                                  type="number"
                                  min={0}
                                  inputMode="numeric"
                                  defaultValue={counted ?? ''}
                                  placeholder="Type count"
                                  aria-label={`Shelf count for ${line.productName ?? line.productId}`}
                                  onBlur={(e) => {
                                    const value = Number(e.target.value);
                                    if (!Number.isFinite(value) || value < 0) return;
                                    if (counted != null && value === counted) return;
                                    void saveCount(line.lotId, value);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      (e.target as HTMLInputElement).blur();
                                    }
                                  }}
                                />
                              ) : (
                                counted ?? '—'
                              )}
                            </td>
                            <td>
                              {variance == null ? (
                                <span className="mart-muted">—</span>
                              ) : variance === 0 ? (
                                <span className="stock-diff stock-diff--ok">Match</span>
                              ) : (
                                <span
                                  className={`stock-diff ${variance > 0 ? 'stock-diff--up' : 'stock-diff--down'}`}
                                >
                                  {variance > 0 ? `+${variance}` : variance}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : loading ? (
            <MartLoader label="Loading counts…" />
          ) : null}
        </>
      )}
    </div>
  );
}
