import { useMemo, useRef, useState } from 'react';
import { formatDateDisplay } from '../dateFormat';
import {
  buildProductPriceIndex,
  comboKey,
  downloadCsv,
  groupRateCombos,
  money,
  summarizeHistory,
  type PickerOption,
} from '../purchaseUtils';
import type { MartProduct, MartStockRow, MartSupplier } from '../types';
import { useProductPurchaseHistory } from '../useProductPurchaseHistory';
import { MartLoader } from './MartLoader';
import { ProductPicker } from './ProductPicker';

interface Props {
  products: MartProduct[];
  suppliers: MartSupplier[];
  stockRows: MartStockRow[];
  /** Jump to the bill list with this purchase opened. */
  onOpenBill: (purchaseId: string, invoiceNumber: string | null) => void;
}

type SortField = 'date' | 'qty' | 'rate';

const RANGES: Array<{ value: string; label: string; days: number }> = [
  { value: 'all', label: 'All time', days: 0 },
  { value: '30', label: 'Last 30 days', days: 30 },
  { value: '90', label: 'Last 90 days', days: 90 },
  { value: '365', label: 'Last year', days: 365 },
];

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

/** Pick a product, see every time it was bought. One search box, one toolbar, one table. */
export function ProductPurchaseHistory({ products, suppliers, stockRows, onOpenBill }: Props): JSX.Element {
  const [query, setQuery] = useState('');
  const [product, setProduct] = useState<MartProduct | null>(null);
  const [range, setRange] = useState('all');
  const [supplierId, setSupplierId] = useState('');
  const [combo, setCombo] = useState<string | null>(null);
  const [sort, setSort] = useState<{ field: SortField; dir: 'asc' | 'desc' }>({ field: 'date', dir: 'desc' });
  const searchRef = useRef<HTMLInputElement>(null);

  const priceIndex = useMemo(() => buildProductPriceIndex(products, stockRows), [products, stockRows]);
  const days = RANGES.find((r) => r.value === range)?.days ?? 0;

  const { rows, loading, error, supported } = useProductPurchaseHistory(product?.id, {
    from: days > 0 ? daysAgoIso(days) : undefined,
    supplierId: supplierId || undefined,
  });

  const combos = useMemo(() => groupRateCombos(rows, stockRows, product?.id), [rows, stockRows, product]);
  const filtered = useMemo(
    () => (combo ? rows.filter((r) => comboKey(r.mrp, r.purchaseRate) === combo) : rows),
    [rows, combo],
  );
  const shown = useMemo(() => {
    const list = [...filtered];
    const mul = sort.dir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (sort.field === 'rate') return (a.purchaseRate - b.purchaseRate) * mul;
      if (sort.field === 'qty') return (a.quantity - b.quantity) * mul;
      return a.invoiceDate.localeCompare(b.invoiceDate) * mul;
    });
    return list;
  }, [filtered, sort]);
  const summary = useMemo(() => summarizeHistory(filtered), [filtered]);
  const supplierName = useMemo(() => new Map(suppliers.map((s) => [s.id, s.name])), [suppliers]);

  const onPick = (option: PickerOption): void => {
    if (!option.product) return;
    setProduct(option.product);
    setQuery('');
    setCombo(null);
    setSupplierId('');
  };

  const toggleSort = (field: SortField): void => {
    setSort((prev) =>
      prev.field === field
        ? { field, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { field, dir: field === 'date' ? 'desc' : 'asc' },
    );
  };
  const arrow = (field: SortField): string =>
    sort.field === field ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : '';

  const exportCsv = (): void => {
    if (!product) return;
    downloadCsv(`purchase-history-${product.sku || product.id.slice(0, 8)}.csv`, [
      ['Date', 'Invoice', 'Supplier', 'Qty', 'Cost', 'MRP', 'Sale', 'Amount'],
      ...shown.map((r) => [
        r.invoiceDate,
        r.invoiceNumber ?? '',
        r.supplierName ?? supplierName.get(r.supplierId) ?? '',
        r.quantity,
        r.purchaseRate,
        r.mrp,
        r.saleRate,
        r.quantity * r.purchaseRate,
      ]),
    ]);
  };

  return (
    <div className="purchases-compose">
      <section className="purchases-card purchases-card--lines">
        <ProductPicker
          id="purchase-history-search"
          products={products}
          stockRows={stockRows}
          priceIndex={priceIndex}
          query={query}
          onQueryChange={setQuery}
          onPick={onPick}
          inputRef={searchRef}
          placeholder="Search a product to see its purchase history…"
          addLabel="Show"
          autoFocus
        />

        {!product ? (
          <p className="purchases-entry__hint">
            Pick a product to see every purchase — rates, suppliers and dates.
          </p>
        ) : !supported ? (
          <p className="mart-muted">Product history is not available in this app.</p>
        ) : (
          <>
            <div className="purchases-ph__bar">
              <strong className="purchases-ph__name">{product.name}</strong>
              <select
                className="mart-select"
                aria-label="Date range"
                value={range}
                onChange={(e) => setRange(e.target.value)}
              >
                {RANGES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
              <select
                className="mart-select"
                aria-label="Supplier"
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
              >
                <option value="">All suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="mart-btn mart-btn--ghost mart-btn--sm"
                disabled={shown.length === 0}
                onClick={exportCsv}
              >
                Export CSV
              </button>
            </div>

            {error ? <p className="mart-error">{error}</p> : null}
            {loading ? <MartLoader label="Loading history…" /> : null}

            {!loading && rows.length === 0 && !error ? (
              <p className="purchases-empty">No purchases found for this product.</p>
            ) : null}

            {rows.length > 0 ? (
              <>
                <p className="purchases-ph__stats">
                  <span>
                    <b>{summary.bills}</b> bills
                  </span>
                  <span>
                    <b>{summary.totalQty}</b> units
                  </span>
                  <span>
                    Avg cost <b>{money(summary.avgCost)}</b>
                  </span>
                  {summary.lowest && summary.highest ? (
                    <span>
                      Range <b>{money(summary.lowest.rate)}</b> – <b>{money(summary.highest.rate)}</b>
                    </span>
                  ) : null}
                  {summary.last ? (
                    <span>
                      Last <b>{money(summary.last.rate)}</b>
                      {summary.last.supplier ? ` from ${summary.last.supplier}` : ''}
                    </span>
                  ) : null}
                </p>

                {combos.length > 1 ? (
                  <div className="purchases-combos__list" role="group" aria-label="Filter by MRP and cost">
                    <button
                      type="button"
                      className={`purchases-chip ${combo === null ? 'is-active' : ''}`}
                      onClick={() => setCombo(null)}
                    >
                      <strong>All rates</strong>
                    </button>
                    {combos.map((c) => (
                      <button
                        key={c.key}
                        type="button"
                        className={`purchases-chip ${combo === c.key ? 'is-active' : ''}`}
                        onClick={() => setCombo(combo === c.key ? null : c.key)}
                      >
                        <strong>
                          {c.mrp.toFixed(0)} / {c.purchaseRate.toFixed(0)}
                        </strong>
                        <small>
                          MRP / cost · bought {c.totalQty}
                          {c.stockQty != null ? ` · stock ${c.stockQty}` : ''}
                        </small>
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="mart-table-wrap purchases-lines-wrap">
                  <table className="mart-table purchases-ph__table">
                    <thead>
                      <tr>
                        <th>
                          <button type="button" className="purchases-th" onClick={() => toggleSort('date')}>
                            Date{arrow('date')}
                          </button>
                        </th>
                        <th>Invoice</th>
                        <th>Supplier</th>
                        <th>
                          <button type="button" className="purchases-th" onClick={() => toggleSort('qty')}>
                            Qty{arrow('qty')}
                          </button>
                        </th>
                        <th>
                          <button type="button" className="purchases-th" onClick={() => toggleSort('rate')}>
                            Cost{arrow('rate')}
                          </button>
                        </th>
                        <th>MRP</th>
                        <th>Sale</th>
                        <th>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((r, idx) => (
                        <tr
                          key={`${r.purchaseId}-${idx}`}
                          className="purchases-row purchases-row--link"
                          title="Open this bill"
                          onClick={() => onOpenBill(r.purchaseId, r.invoiceNumber)}
                        >
                          <td>{formatDateDisplay(r.invoiceDate)}</td>
                          <td>{r.invoiceNumber ?? r.purchaseId.slice(0, 8)}</td>
                          <td>{r.supplierName ?? supplierName.get(r.supplierId) ?? '—'}</td>
                          <td>{r.quantity}</td>
                          <td>{money(r.purchaseRate)}</td>
                          <td>{money(r.mrp)}</td>
                          <td>{money(r.saleRate)}</td>
                          <td>{money(r.quantity * r.purchaseRate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
