import { FormEvent, useEffect, useMemo, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import { formatDateTimeDisplay } from '../dateFormat';
import type { MartFacility, MartPackingOrder, MartProduct, MartStockRow } from '../types';

type OutputDraft = { productId: string; quantity: string; mrp: string; saleRate: string };
type ViewMode = 'pack' | 'history';

function money(n: number): string {
  return `₹${n.toFixed(2)}`;
}

function formatWhen(value: string): string {
  return formatDateTimeDisplay(value, String(value).slice(0, 19));
}

function emptyOutput(): OutputDraft {
  return { productId: '', quantity: '', mrp: '', saleRate: '' };
}

function bulkNeededForPack(pack: MartProduct | undefined, qty: number): number {
  if (!pack || !Number.isFinite(qty) || qty <= 0) return 0;
  const per = Number(pack.packInputQtyPerOutput ?? 0);
  if (per <= 0) return 0;
  const waste = Math.max(0, Number(pack.packWastagePercent ?? 0));
  return qty * per * (1 + waste / 100);
}

function facilityLabel(f: MartFacility): string {
  if (f.type === 'WAREHOUSE') return `${f.name} · Warehouse`;
  if (f.type === 'RETAIL_STORE') return `${f.name} · Mart`;
  return `${f.name} · ${f.type}`;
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
  const [outputs, setOutputs] = useState<OutputDraft[]>([emptyOutput()]);
  const [remark, setRemark] = useState('');

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const bulkProducts = useMemo(() => {
    const withStock = new Set(
      bulkStock.filter((s) => s.quantityOnHand > 0).map((s) => s.productId),
    );
    return products
      .filter((p) => p.productKind === 'BULK' || p.productKind === 'STANDARD')
      .filter((p) => withStock.has(p.id) || p.id === bulkProductId)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [products, bulkStock, bulkProductId]);

  const packProducts = useMemo(
    () =>
      products
        .filter(
          (p) => p.productKind === 'PACK' && (!bulkProductId || p.packInputProductId === bulkProductId),
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [products, bulkProductId],
  );

  const selectedBulk = productById.get(bulkProductId);
  const bulkUnit = selectedBulk?.unit?.trim() || 'kg';

  const bulkLots = useMemo(
    () =>
      bulkStock
        .filter((s) => s.productId === bulkProductId && s.quantityOnHand > 0)
        .sort((a, b) => a.lotBarcode.localeCompare(b.lotBarcode)),
    [bulkStock, bulkProductId],
  );

  const selectedLot: MartStockRow | null = useMemo(() => {
    if (!bulkProductId) return null;
    if (bulkLotId) return bulkLots.find((s) => s.lotId === bulkLotId) ?? null;
    return bulkLots[0] ?? null;
  }, [bulkProductId, bulkLotId, bulkLots]);

  const availableBulk = useMemo(() => {
    if (bulkLotId) {
      return bulkLots.filter((s) => s.lotId === bulkLotId).reduce((sum, s) => sum + s.quantityOnHand, 0);
    }
    return bulkLots.reduce((sum, s) => sum + s.quantityOnHand, 0);
  }, [bulkLots, bulkLotId]);

  const avgBulkCost = useMemo(() => {
    const lots = bulkLotId ? bulkLots.filter((s) => s.lotId === bulkLotId) : bulkLots;
    const qty = lots.reduce((sum, s) => sum + s.quantityOnHand, 0);
    if (qty <= 0) return selectedLot?.costPrice ?? 0;
    const cost = lots.reduce((sum, s) => sum + s.quantityOnHand * s.costPrice, 0);
    return cost / qty;
  }, [bulkLots, bulkLotId, selectedLot]);

  const plannedLines = useMemo(() => {
    return outputs.map((line, index) => {
      const pack = productById.get(line.productId);
      const qty = Number(line.quantity);
      const needed = bulkNeededForPack(pack, qty);
      const mrp = line.mrp.trim() ? Number(line.mrp) : Number(pack?.mrp ?? 0);
      const sale = line.saleRate.trim()
        ? Number(line.saleRate)
        : Number(pack?.saleRate ?? 0) > 0
          ? Number(pack?.saleRate)
          : mrp;
      const unitCost = needed > 0 && qty > 0 ? (needed * avgBulkCost) / qty : 0;
      return {
        index,
        pack,
        qty: Number.isFinite(qty) && qty > 0 ? qty : 0,
        needed,
        mrp: Number.isFinite(mrp) ? mrp : 0,
        sale: Number.isFinite(sale) ? sale : 0,
        unitCost,
        per: Number(pack?.packInputQtyPerOutput ?? 0),
        waste: Number(pack?.packWastagePercent ?? 0),
      };
    });
  }, [outputs, productById, avgBulkCost]);

  const requiredBulk = useMemo(
    () => plannedLines.reduce((sum, line) => sum + line.needed, 0),
    [plannedLines],
  );

  const packCount = useMemo(
    () => plannedLines.reduce((sum, line) => sum + line.qty, 0),
    [plannedLines],
  );

  const remainingAfter = availableBulk - requiredBulk;
  const enoughStock = requiredBulk <= 0 || remainingAfter >= -1e-9;
  const fillPct =
    availableBulk > 0 ? Math.min(100, Math.round((requiredBulk / availableBulk) * 100)) : requiredBulk > 0 ? 100 : 0;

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

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return history;
    return history.filter((o) => {
      const bulkName = productById.get(o.bulkProductId)?.name ?? '';
      const outNames = o.lines
        .filter((l) => l.direction === 'OUT')
        .map((l) => productById.get(l.productId)?.name ?? '')
        .join(' ');
      const hay = `${o.id} ${o.remark ?? ''} ${o.totalBulkConsumed} ${bulkName} ${outNames}`.toLowerCase();
      return hay.includes(q);
    });
  }, [history, historyQuery, productById]);

  const setOutput = (index: number, patch: Partial<OutputDraft>): void => {
    setOutputs((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const selectPack = (index: number, productId: string): void => {
    const pack = productById.get(productId);
    setOutput(index, {
      productId,
      mrp: pack?.mrp != null && pack.mrp > 0 ? String(pack.mrp) : '',
      saleRate:
        pack?.saleRate != null && pack.saleRate > 0
          ? String(pack.saleRate)
          : pack?.mrp != null && pack.mrp > 0
            ? String(pack.mrp)
            : '',
    });
  };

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
          saleRate: o.saleRate.trim() ? Number(o.saleRate) : undefined,
        }))
        .filter((o) => o.productId && Number.isFinite(o.quantity) && o.quantity > 0);

      if (!facilityId || !bulkProductId || outputLines.length === 0) {
        throw new Error('Choose warehouse bulk and at least one pack quantity');
      }
      if (!enoughStock) {
        throw new Error(
          `Not enough bulk: need ${requiredBulk.toFixed(3)} ${bulkUnit}, have ${availableBulk.toFixed(3)} ${bulkUnit}`,
        );
      }

      const order = await port.createPacking({
        facilityId,
        bulkProductId,
        bulkLotId: bulkLotId || undefined,
        outputs: outputLines,
        remark: remark.trim() || undefined,
      });
      setInfo(
        `Packed ${packCount} pcs · used ${Number(order.totalBulkConsumed).toFixed(3)} ${bulkUnit}. Move packs to Mart from Stock → Move stock.`,
      );
      setOutputs([emptyOutput()]);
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
      <div className="mart-page pack-page">
        <div className="pack-head">
          <div className="pack-head__title">
            <h2>Packing</h2>
          </div>
        </div>
        <p className="mart-muted">Open packing on online admin to convert warehouse bulk into retail packs.</p>
      </div>
    );
  }

  return (
    <div className="mart-page pack-page mart-page--fill">
      <div className="pack-head">
        <div className="pack-head__title">
          <h2>Packing</h2>
          <span className="pack-pill">{history.length} conversions</span>
        </div>
        <div className="pack-modes" role="tablist" aria-label="Packing views">
          <button
            type="button"
            role="tab"
            className={`pack-mode ${view === 'pack' ? 'is-active' : ''}`}
            aria-selected={view === 'pack'}
            onClick={() => {
              setView('pack');
              setError(null);
            }}
          >
            Convert now
          </button>
          <button
            type="button"
            role="tab"
            className={`pack-mode ${view === 'history' ? 'is-active' : ''}`}
            aria-selected={view === 'history'}
            onClick={() => {
              setView('history');
              setError(null);
            }}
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
      {info ? <p className="pack-info">{info}</p> : null}

      {loading ? <MartLoader label="Loading warehouse packing…" /> : null}

      {!loading && view === 'pack' ? (
        <form className="pack-compose" onSubmit={(e) => void onSubmit(e)}>
          <div className="pack-flow" aria-hidden="true">
            <span className="pack-flow__step is-on">1 · Warehouse lot</span>
            <span className="pack-flow__arrow" />
            <span className={`pack-flow__step ${bulkProductId ? 'is-on' : ''}`}>2 · Pack sizes</span>
            <span className="pack-flow__arrow" />
            <span className={`pack-flow__step ${packCount > 0 ? 'is-on' : ''}`}>3 · Post to stock</span>
          </div>

          <div className="pack-layout">
            <section className="pack-panel" aria-labelledby="pack-source-title">
              <header className="pack-panel__head">
                <div>
                  <p className="pack-kicker">From warehouse</p>
                  <h3 id="pack-source-title">Bulk source</h3>
                </div>
                <p className="pack-panel__note">Cost rolls into packs. Sell price is set on each pack.</p>
              </header>

              <div className="pack-fields">
                <label className="mart-field">
                  <span className="mart-field__label">Warehouse</span>
                  <select
                    className="mart-select"
                    value={facilityId}
                    onChange={(e) => {
                      setFacilityId(e.target.value);
                      setBulkLotId('');
                      setBulkProductId('');
                      setOutputs([emptyOutput()]);
                    }}
                  >
                    <option value="">Select warehouse…</option>
                    {facilities.map((f) => (
                      <option key={f.id} value={f.id}>
                        {facilityLabel(f)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="mart-field">
                  <span className="mart-field__label">Bulk item in stock</span>
                  <select
                    className="mart-select"
                    value={bulkProductId}
                    onChange={(e) => {
                      setBulkProductId(e.target.value);
                      setBulkLotId('');
                      setOutputs([emptyOutput()]);
                    }}
                    disabled={!facilityId}
                  >
                    <option value="">Select bulk…</option>
                    {bulkProducts.map((p) => {
                      const qty = bulkStock
                        .filter((s) => s.productId === p.id)
                        .reduce((sum, s) => sum + s.quantityOnHand, 0);
                      return (
                        <option key={p.id} value={p.id}>
                          {p.name} · {qty.toFixed(qty % 1 ? 2 : 0)} {p.unit ?? 'kg'}
                        </option>
                      );
                    })}
                  </select>
                </label>

                <label className="mart-field">
                  <span className="mart-field__label">Lot to consume</span>
                  <select
                    className="mart-select"
                    value={bulkLotId}
                    onChange={(e) => setBulkLotId(e.target.value)}
                    disabled={!bulkProductId}
                  >
                    <option value="">Auto — oldest lot first (FIFO)</option>
                    {bulkLots.map((s) => (
                      <option key={s.lotId} value={s.lotId}>
                        {s.lotBarcode || s.batchNumber} · {s.quantityOnHand} {bulkUnit} · cost{' '}
                        {money(s.costPrice)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {selectedBulk ? (
                <div className="pack-lotcard">
                  <div className="pack-lotcard__top">
                    <strong>{selectedBulk.name}</strong>
                    <span>{bulkLotId ? 'Selected lot' : 'FIFO pool'}</span>
                  </div>
                  <dl className="pack-lotcard__grid">
                    <div>
                      <dt>Available</dt>
                      <dd>
                        {availableBulk.toFixed(availableBulk % 1 ? 3 : 0)} {bulkUnit}
                      </dd>
                    </div>
                    <div>
                      <dt>Cost / {bulkUnit}</dt>
                      <dd>{money(avgBulkCost)}</dd>
                    </div>
                    <div>
                      <dt>Lot MRP</dt>
                      <dd>{selectedLot ? money(selectedLot.mrp) : '—'}</dd>
                    </div>
                    <div>
                      <dt>Lot sell</dt>
                      <dd>
                        {selectedLot
                          ? money(selectedLot.saleRate > 0 ? selectedLot.saleRate : selectedLot.mrp)
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                  {selectedLot?.lotBarcode ? (
                    <p className="pack-lotcard__meta">
                      Lot {selectedLot.lotBarcode}
                      {selectedLot.batchNumber ? ` · batch ${selectedLot.batchNumber}` : ''}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="pack-empty">Pick a bulk item that already has warehouse stock.</p>
              )}
            </section>

            <section className="pack-panel pack-panel--outputs" aria-labelledby="pack-out-title">
              <header className="pack-panel__head">
                <div>
                  <p className="pack-kicker">To retail packs</p>
                  <h3 id="pack-out-title">Pack entry</h3>
                </div>
                <button
                  type="button"
                  className="mart-btn mart-btn--ghost mart-btn--sm"
                  onClick={() => setOutputs((prev) => [...prev, emptyOutput()])}
                  disabled={!bulkProductId}
                >
                  + Pack size
                </button>
              </header>

              {!bulkProductId ? (
                <p className="pack-empty">Select warehouse bulk first — only matching pack SKUs will show.</p>
              ) : packProducts.length === 0 ? (
                <p className="pack-empty">
                  No PACK products linked to this bulk. Create pack SKUs with recipe qty / piece in Products.
                </p>
              ) : (
                <div className="pack-lines">
                  <div className="pack-lines__head" aria-hidden="true">
                    <span>Pack SKU</span>
                    <span>Qty</span>
                    <span>MRP</span>
                    <span>Sell</span>
                    <span>Uses</span>
                    <span />
                  </div>
                  {plannedLines.map((line) => (
                    <div key={line.index} className="pack-line">
                      <label className="mart-field pack-line__sku">
                        <span className="mart-field__label">Pack SKU</span>
                        <select
                          className="mart-select"
                          value={outputs[line.index]?.productId ?? ''}
                          onChange={(e) => selectPack(line.index, e.target.value)}
                        >
                          <option value="">Select pack…</option>
                          {packProducts.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                              {p.size ? ` · ${p.size}` : ''} · {p.packInputQtyPerOutput ?? '?'}{' '}
                              {bulkUnit}/pc
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="mart-field">
                        <span className="mart-field__label">Packs</span>
                        <input
                          className="mart-input"
                          inputMode="decimal"
                          value={outputs[line.index]?.quantity ?? ''}
                          onChange={(e) => setOutput(line.index, { quantity: e.target.value })}
                          placeholder="0"
                        />
                      </label>
                      <label className="mart-field">
                        <span className="mart-field__label">MRP</span>
                        <input
                          className="mart-input"
                          inputMode="decimal"
                          value={outputs[line.index]?.mrp ?? ''}
                          onChange={(e) => setOutput(line.index, { mrp: e.target.value })}
                          placeholder="0"
                        />
                      </label>
                      <label className="mart-field">
                        <span className="mart-field__label">Sell</span>
                        <input
                          className="mart-input"
                          inputMode="decimal"
                          value={outputs[line.index]?.saleRate ?? ''}
                          onChange={(e) => setOutput(line.index, { saleRate: e.target.value })}
                          placeholder="0"
                        />
                      </label>
                      <div className="pack-line__uses">
                        <span className="mart-field__label">Uses</span>
                        <strong>
                          {line.needed > 0 ? `${line.needed.toFixed(line.needed % 1 ? 3 : 0)} ${bulkUnit}` : '—'}
                        </strong>
                        {line.pack && line.qty > 0 ? (
                          <em>
                            {line.per} {bulkUnit}/pc
                            {line.waste > 0 ? ` · +${line.waste}% waste` : ''}
                            {line.unitCost > 0 ? ` · cost ~${money(line.unitCost)}` : ''}
                          </em>
                        ) : (
                          <em>Recipe preview</em>
                        )}
                      </div>
                      <button
                        type="button"
                        className="mart-btn mart-btn--ghost mart-btn--sm pack-line__remove"
                        onClick={() =>
                          setOutputs((prev) =>
                            prev.length <= 1 ? [emptyOutput()] : prev.filter((_, i) => i !== line.index),
                          )
                        }
                        aria-label="Remove pack line"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="pack-summary" aria-label="Conversion summary">
            <div className="pack-summary__meter">
              <div className="pack-summary__labels">
                <span>
                  Will use <strong>{requiredBulk.toFixed(requiredBulk % 1 ? 3 : 0)}</strong> {bulkUnit}
                </span>
                <span className={enoughStock ? undefined : 'is-warn'}>
                  {enoughStock
                    ? `Left ${Math.max(0, remainingAfter).toFixed(remainingAfter % 1 ? 3 : 0)} ${bulkUnit}`
                    : `Short by ${Math.abs(remainingAfter).toFixed(3)} ${bulkUnit}`}
                </span>
              </div>
              <div
                className={`pack-summary__bar ${enoughStock ? '' : 'is-over'}`}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={fillPct}
              >
                <span style={{ width: `${fillPct}%` }} />
              </div>
              <p className="pack-summary__hint">
                {packCount > 0
                  ? `${packCount} packs · avg bulk cost ${money(avgBulkCost)} / ${bulkUnit}`
                  : 'Enter pack quantities to preview bulk use and pack cost'}
              </p>
            </div>

            <label className="mart-field pack-summary__remark">
              <span className="mart-field__label">Remark</span>
              <input
                className="mart-input"
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="e.g. Morning pack — 1kg & 500g"
              />
            </label>

            <button
              type="submit"
              className="mart-btn pack-summary__cta"
              disabled={busy || !facilityId || !bulkProductId || packCount <= 0 || !enoughStock}
            >
              {busy ? 'Converting…' : `Convert to ${packCount || 0} packs`}
            </button>
          </section>
        </form>
      ) : null}

      {!loading && view === 'history' ? (
        <div className="pack-history">
          <div className="pack-history__toolbar">
            <input
              className="mart-input pack-history__search"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Search bulk, packs, remark…"
              aria-label="Search packing history"
            />
            <p className="pack-history__meta">{filteredHistory.length} shown</p>
          </div>
          <div className="mart-table-wrap pack-history__table">
            <table className="mart-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Bulk used</th>
                  <th>Packs made</th>
                  <th>Remark</th>
                </tr>
              </thead>
              <tbody>
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="mart-muted">
                      No packing conversions yet at this warehouse.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((o) => {
                    const bulkName = productById.get(o.bulkProductId)?.name ?? 'Bulk';
                    const unit = productById.get(o.bulkProductId)?.unit ?? 'kg';
                    const outs = o.lines.filter((l) => l.direction === 'OUT');
                    return (
                      <tr key={o.id}>
                        <td data-label="When">{formatWhen(o.createdAt)}</td>
                        <td data-label="Bulk used">
                          <div className="pack-hist-cell">
                            <strong>
                              {Number(o.totalBulkConsumed).toFixed(
                                Number(o.totalBulkConsumed) % 1 ? 3 : 0,
                              )}{' '}
                              {unit}
                            </strong>
                            <span>{bulkName}</span>
                          </div>
                        </td>
                        <td data-label="Packs made" data-span="">
                          {outs.length === 0 ? (
                            '—'
                          ) : (
                            <ul className="pack-hist-outs">
                              {outs.map((l) => (
                                <li key={l.id}>
                                  <strong>{l.quantity}</strong>{' '}
                                  {productById.get(l.productId)?.name ?? 'Pack'}
                                  <span>· cost {money(l.unitCost)}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                        <td data-label="Remark">{o.remark ?? '—'}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
