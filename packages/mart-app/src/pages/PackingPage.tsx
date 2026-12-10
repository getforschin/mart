import { FormEvent, useEffect, useMemo, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import type { MartFacility, MartPackingOrder, MartProduct, MartStockRow } from '../types';

type OutputDraft = { productId: string; quantity: string; mrp: string };
type ViewMode = 'pack' | 'history';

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

export function PackingPage(): JSX.Element {
  const port = useDataPort();
  const canPack = Boolean(port.createPacking && port.listFacilities);

  const [view, setView] = useState<ViewMode>('pack');
  const [facilities, setFacilities] = useState<MartFacility[]>([]);
  const [products, setProducts] = useState<MartProduct[]>([]);
  const [bulkStock, setBulkStock] = useState<MartStockRow[]>([]);
  const [history, setHistory] = useState<MartPackingOrder[]>([]);
  const [historyQuery, setHistoryQuery] = useState('');

  const [facilityId, setFacilityId] = useState('');
  const [bulkProductId, setBulkProductId] = useState('');
  const [bulkLotId, setBulkLotId] = useState('');
  const [outputs, setOutputs] = useState<OutputDraft[]>([{ productId: '', quantity: '', mrp: '' }]);
  const [remark, setRemark] = useState('');

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const bulkProducts = useMemo(
    () => products.filter((p) => p.productKind === 'BULK' || p.productKind === 'STANDARD'),
    [products],
  );

  const packProducts = useMemo(
    () =>
      products.filter(
        (p) => p.productKind === 'PACK' && (!bulkProductId || p.packInputProductId === bulkProductId),
      ),
    [products, bulkProductId],
  );

  const requiredBulk = useMemo(() => {
    let total = 0;
    for (const line of outputs) {
      const pack = packProducts.find((p) => p.id === line.productId);
      const qty = Number(line.quantity);
      if (!pack || !Number.isFinite(qty) || qty <= 0) continue;
      const per = Number(pack.packInputQtyPerOutput ?? 0);
      const waste = Number(pack.packWastagePercent ?? 0);
      total += qty * per * (1 + waste / 100);
    }
    return total;
  }, [outputs, packProducts]);

  const availableBulk = useMemo(() => {
    if (bulkLotId) {
      return bulkStock
        .filter((s) => s.lotId === bulkLotId)
        .reduce((sum, s) => sum + s.quantityOnHand, 0);
    }
    return bulkStock
      .filter((s) => s.productId === bulkProductId)
      .reduce((sum, s) => sum + s.quantityOnHand, 0);
  }, [bulkStock, bulkLotId, bulkProductId]);

  const loadBase = async (): Promise<void> => {
    if (!port.listFacilities) return;
    setLoading(true);
    setError(null);
    try {
      const [facs, prods] = await Promise.all([port.listFacilities(), port.listProducts()]);
      setFacilities(facs);
      setProducts(prods);
      const warehouse = facs.find((f) => f.type === 'WAREHOUSE') ?? facs[0] ?? null;
      if (warehouse && !facilityId) setFacilityId(warehouse.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load packing data');
    } finally {
      setLoading(false);
    }
  };

  const loadFacilityData = async (fid: string): Promise<void> => {
    if (!fid || !port.listStockAtFacility) return;
    try {
      const [stock, orders] = await Promise.all([
        port.listStockAtFacility(fid, undefined, { forceRefresh: true }),
        port.listPackingOrders?.(fid) ?? Promise.resolve([]),
      ]);
      setBulkStock(stock.filter((s) => s.quantityOnHand > 0));
      setHistory(orders);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load warehouse stock');
    }
  };

  useEffect(() => {
    void loadBase();
  }, [port]);

  useEffect(() => {
    if (facilityId) void loadFacilityData(facilityId);
  }, [facilityId, port]);

  const bulkLots = useMemo(
    () => bulkStock.filter((s) => s.productId === bulkProductId && s.quantityOnHand > 0),
    [bulkStock, bulkProductId],
  );

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return history;
    return history.filter((o) => {
      const hay = `${o.id} ${o.remark ?? ''} ${o.totalBulkConsumed}`.toLowerCase();
      return hay.includes(q);
    });
  }, [history, historyQuery]);

  const onSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!port.createPacking) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const outputLines = outputs
        .map((o) => ({
          productId: o.productId,
          quantity: Number(o.quantity),
          mrp: o.mrp.trim() ? Number(o.mrp) : undefined,
        }))
        .filter((o) => o.productId && Number.isFinite(o.quantity) && o.quantity > 0);

      if (!facilityId || !bulkProductId || outputLines.length === 0) {
        throw new Error('Select warehouse, bulk product, and at least one pack output qty');
      }

      const order = await port.createPacking({
        facilityId,
        bulkProductId,
        bulkLotId: bulkLotId || undefined,
        outputs: outputLines,
        remark: remark.trim() || undefined,
      });
      setInfo(
        `Packed — consumed ${order.totalBulkConsumed} bulk. Transfer packs via Stock → Locations.`,
      );
      setOutputs([{ productId: '', quantity: '', mrp: '' }]);
      setRemark('');
      setBulkLotId('');
      await loadFacilityData(facilityId);
      setView('history');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Packing failed');
    } finally {
      setBusy(false);
    }
  };

  if (!canPack) {
    return (
      <div className="mart-page mod-page">
        <div className="mod-head">
          <div className="mod-head__title">
            <h2>Packing</h2>
          </div>
        </div>
        <p className="mart-muted">Packing is available in online admin (warehouse conversion).</p>
      </div>
    );
  }

  return (
    <div className="mart-page mod-page mart-page--fill">
      <div className="mod-head">
        <div className="mod-head__title">
          <h2>Packing</h2>
          <span className="mod-pill">{history.length} jobs</span>
        </div>
        <div className="mod-modes" role="tablist" aria-label="Packing views">
          <button
            type="button"
            role="tab"
            className={`mod-mode ${view === 'pack' ? 'is-active' : ''}`}
            aria-selected={view === 'pack'}
            onClick={() => setView('pack')}
          >
            Pack now
          </button>
          <button
            type="button"
            role="tab"
            className={`mod-mode ${view === 'history' ? 'is-active' : ''}`}
            aria-selected={view === 'history'}
            onClick={() => setView('history')}
          >
            History
            <em>{history.length}</em>
          </button>
        </div>
        <button
          type="button"
          className="mart-btn mart-btn--ghost mart-btn--sm"
          disabled={loading}
          onClick={() => {
            void loadBase();
            if (facilityId) void loadFacilityData(facilityId);
          }}
        >
          {loading ? '…' : 'Refresh'}
        </button>
      </div>

      {error ? <p className="mart-error">{error}</p> : null}
      {info ? <p className="mod-info">{info}</p> : null}

      {loading ? <MartLoader label="Loading packing…" /> : null}

      {!loading && view === 'pack' ? (
        <form className="mod-compose" onSubmit={(e) => void onSubmit(e)}>
          <section className="mod-card">
            <header className="mod-card__head">
              <h3>Source bulk</h3>
              <span className="mart-muted">
                Need ≈ {requiredBulk.toFixed(3)} · have {availableBulk.toFixed(3)}
              </span>
            </header>
            <div className="mod-grid mod-grid--3">
              <label className="mart-field">
                <span className="mart-field__label">Warehouse</span>
                <select
                  className="mart-select"
                  value={facilityId}
                  onChange={(e) => {
                    setFacilityId(e.target.value);
                    setBulkLotId('');
                  }}
                >
                  <option value="">Select…</option>
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.type})
                    </option>
                  ))}
                </select>
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Bulk product</span>
                <select
                  className="mart-select"
                  value={bulkProductId}
                  onChange={(e) => {
                    setBulkProductId(e.target.value);
                    setBulkLotId('');
                    setOutputs([{ productId: '', quantity: '', mrp: '' }]);
                  }}
                >
                  <option value="">Select bulk…</option>
                  {bulkProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.unit ?? 'KG'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Lot (optional)</span>
                <select
                  className="mart-select"
                  value={bulkLotId}
                  onChange={(e) => setBulkLotId(e.target.value)}
                  disabled={!bulkProductId}
                >
                  <option value="">Auto FIFO</option>
                  {bulkLots.map((s) => (
                    <option key={s.lotId} value={s.lotId}>
                      {s.lotBarcode} · qty {s.quantityOnHand}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <section className="mod-card">
            <header className="mod-card__head">
              <h3>Pack outputs</h3>
              <button
                type="button"
                className="mart-btn mart-btn--ghost mart-btn--sm"
                onClick={() => setOutputs([...outputs, { productId: '', quantity: '', mrp: '' }])}
              >
                + Pack size
              </button>
            </header>
            {outputs.map((line, idx) => (
              <div key={idx} className="mod-grid mod-grid--4">
                <label className="mart-field mod-span-2">
                  <span className="mart-field__label">Pack SKU</span>
                  <select
                    className="mart-select"
                    value={line.productId}
                    onChange={(e) => {
                      const next = [...outputs];
                      next[idx] = { ...next[idx], productId: e.target.value };
                      setOutputs(next);
                    }}
                  >
                    <option value="">Select pack…</option>
                    {packProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.packInputQtyPerOutput}/pc
                      </option>
                    ))}
                  </select>
                </label>
                <label className="mart-field">
                  <span className="mart-field__label">Qty</span>
                  <input
                    className="mart-input"
                    inputMode="decimal"
                    value={line.quantity}
                    onChange={(e) => {
                      const next = [...outputs];
                      next[idx] = { ...next[idx], quantity: e.target.value };
                      setOutputs(next);
                    }}
                  />
                </label>
                <label className="mart-field">
                  <span className="mart-field__label">MRP</span>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <input
                      className="mart-input"
                      style={{ flex: 1, minWidth: 0 }}
                      inputMode="decimal"
                      value={line.mrp}
                      onChange={(e) => {
                        const next = [...outputs];
                        next[idx] = { ...next[idx], mrp: e.target.value };
                        setOutputs(next);
                      }}
                      placeholder="Opt"
                    />
                    <button
                      type="button"
                      className="mart-btn mart-btn--ghost mart-btn--sm"
                      onClick={() => setOutputs(outputs.filter((_, i) => i !== idx))}
                      disabled={outputs.length <= 1}
                      aria-label="Remove line"
                    >
                      ✕
                    </button>
                  </div>
                </label>
              </div>
            ))}
            <label className="mart-field">
              <span className="mart-field__label">Remark</span>
              <input
                className="mart-input"
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="Optional"
              />
            </label>
            <button type="submit" className="mart-btn" disabled={busy || !facilityId || !bulkProductId}>
              {busy ? 'Packing…' : 'Post packing conversion'}
            </button>
          </section>
        </form>
      ) : null}

      {!loading && view === 'history' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', minHeight: 0, flex: 1 }}>
          <div className="mod-toolbar">
            <input
              className="mart-input mod-toolbar__search"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Search packing history…"
              aria-label="Search packing"
            />
          </div>
          <div className="mart-table-wrap mod-table-wrap">
            <table className="mart-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Bulk used</th>
                  <th>Outputs</th>
                  <th>Remark</th>
                </tr>
              </thead>
              <tbody>
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="mart-muted">
                      No packing jobs yet at this facility.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((o) => (
                    <tr key={o.id}>
                      <td data-label="When">{formatWhen(o.createdAt)}</td>
                      <td data-label="Bulk used">{o.totalBulkConsumed}</td>
                      <td data-label="Outputs" data-span="">
                        {o.lines
                          .filter((l) => l.direction === 'OUT')
                          .map((l) => `${l.quantity} pcs`)
                          .join(', ') || '—'}
                      </td>
                      <td data-label="Remark">{o.remark ?? '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
