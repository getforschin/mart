import { FormEvent, useEffect, useMemo, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import type { MartFacility, MartPackingOrder, MartProduct, MartStockRow } from '../types';

type OutputDraft = { productId: string; quantity: string; mrp: string };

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

  const [facilities, setFacilities] = useState<MartFacility[]>([]);
  const [products, setProducts] = useState<MartProduct[]>([]);
  const [bulkStock, setBulkStock] = useState<MartStockRow[]>([]);
  const [history, setHistory] = useState<MartPackingOrder[]>([]);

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
      const warehouse =
        facs.find((f) => f.type === 'WAREHOUSE') ?? facs[0] ?? null;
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
        port.listStockAtFacility(fid),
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
        `Packed — consumed ${order.totalBulkConsumed} bulk units. Transfer packs to store when ready.`,
      );
      setOutputs([{ productId: '', quantity: '', mrp: '' }]);
      setRemark('');
      setBulkLotId('');
      await loadFacilityData(facilityId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Packing failed');
    } finally {
      setBusy(false);
    }
  };

  if (!canPack) {
    return (
      <div className="mart-page">
        <div className="mart-page-head">
          <h2>Packing</h2>
        </div>
        <p className="mart-muted">Packing is available in online admin (warehouse conversion).</p>
      </div>
    );
  }

  return (
    <div className="mart-page mart-page--fill">
      <div className="mart-page-head">
        <h2>Packing</h2>
        <p className="mart-muted" style={{ margin: 0 }}>
          Convert bulk warehouse stock into barcode packs, then transfer packs to the store.
        </p>
      </div>

      {error ? <p className="mart-error">{error}</p> : null}
      {info ? <p className="stock-info">{info}</p> : null}

      {loading ? (
        <MartLoader label="Loading packing…" />
      ) : (
        <form className="mart-form" onSubmit={(e) => void onSubmit(e)} style={{ display: 'grid', gap: 12, maxWidth: 720 }}>
          <label>
            Warehouse facility
            <select
              className="mart-input"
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

          <label>
            Bulk product
            <select
              className="mart-input"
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
                  {p.name} · {p.sku} · {p.unit ?? 'KG'}
                </option>
              ))}
            </select>
          </label>

          <label>
            Bulk lot (optional — FIFO if empty)
            <select
              className="mart-input"
              value={bulkLotId}
              onChange={(e) => setBulkLotId(e.target.value)}
              disabled={!bulkProductId}
            >
              <option value="">Auto FIFO</option>
              {bulkLots.map((s) => (
                <option key={s.lotId} value={s.lotId}>
                  {s.lotBarcode} · qty {s.quantityOnHand} · cost {s.costPrice}
                </option>
              ))}
            </select>
          </label>

          <div className="mart-muted">
            Need ≈ <strong>{requiredBulk.toFixed(3)}</strong> bulk · available{' '}
            <strong>{availableBulk.toFixed(3)}</strong>
          </div>

          <fieldset style={{ border: '1px solid var(--mart-border, #ddd)', borderRadius: 8, padding: 12 }}>
            <legend>Pack outputs</legend>
            {outputs.map((line, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr auto', gap: 8, marginBottom: 8 }}>
                <select
                  className="mart-input"
                  value={line.productId}
                  onChange={(e) => {
                    const next = [...outputs];
                    next[idx] = { ...next[idx], productId: e.target.value };
                    setOutputs(next);
                  }}
                >
                  <option value="">Pack SKU…</option>
                  {packProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.packInputQtyPerOutput} {products.find((b) => b.id === bulkProductId)?.unit ?? 'KG'}/pc
                    </option>
                  ))}
                </select>
                <input
                  className="mart-input"
                  placeholder="Qty packs"
                  inputMode="decimal"
                  value={line.quantity}
                  onChange={(e) => {
                    const next = [...outputs];
                    next[idx] = { ...next[idx], quantity: e.target.value };
                    setOutputs(next);
                  }}
                />
                <input
                  className="mart-input"
                  placeholder="MRP (opt)"
                  inputMode="decimal"
                  value={line.mrp}
                  onChange={(e) => {
                    const next = [...outputs];
                    next[idx] = { ...next[idx], mrp: e.target.value };
                    setOutputs(next);
                  }}
                />
                <button
                  type="button"
                  className="mart-btn mart-btn--ghost mart-btn--sm"
                  onClick={() => setOutputs(outputs.filter((_, i) => i !== idx))}
                  disabled={outputs.length <= 1}
                >
                  ✕
                </button>
              </div>
            ))}
            <button
              type="button"
              className="mart-btn mart-btn--ghost mart-btn--sm"
              onClick={() => setOutputs([...outputs, { productId: '', quantity: '', mrp: '' }])}
            >
              + Add pack size
            </button>
          </fieldset>

          <label>
            Remark
            <input className="mart-input" value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="Optional" />
          </label>

          <button type="submit" className="mart-btn" disabled={busy || !facilityId || !bulkProductId}>
            {busy ? 'Packing…' : 'Post packing conversion'}
          </button>
        </form>
      )}

      <h3 style={{ marginTop: 28 }}>Recent packing</h3>
      {history.length === 0 ? (
        <p className="mart-muted">No packing jobs yet at this facility.</p>
      ) : (
        <div className="mart-table-wrap">
          <table className="mart-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Bulk used</th>
                <th>Lines</th>
                <th>Remark</th>
              </tr>
            </thead>
            <tbody>
              {history.map((o) => (
                <tr key={o.id}>
                  <td>{formatWhen(o.createdAt)}</td>
                  <td>{o.totalBulkConsumed}</td>
                  <td>
                    {o.lines
                      .filter((l) => l.direction === 'OUT')
                      .map((l) => `${l.quantity} pcs`)
                      .join(', ') || '—'}
                  </td>
                  <td>{o.remark ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
