import { useEffect, useMemo, useRef, useState } from 'react';
import { humanizeThrownError } from '../apiErrors';
import { useDataPort } from '../context';
import { formatDateDisplay } from '../dateFormat';
import {
  buildProductPriceIndex,
  comboKey,
  money,
  round2,
  toNum,
  todayIso,
  type PickerOption,
} from '../purchaseUtils';
import type { MartFacility, MartProduct, MartPurchase, MartStockRow, MartSupplier } from '../types';
import { ProductPicker } from './ProductPicker';

interface ReturnLine {
  key: string;
  productId: string;
  productName: string;
  barcode?: string;
  mrp: number;
  purchaseRate: number;
  saleRate: number;
  /** Units the exact MRP + cost lot holds here. */
  maxQty: number;
  quantity: string;
}

interface Props {
  suppliers: MartSupplier[];
  facilities: MartFacility[];
  products: MartProduct[];
  stockRows: MartStockRow[];
  /** Saved debit notes (purchases with status RETURNED), newest first. */
  returns: MartPurchase[];
  defaultFacilityId: string;
  supplierNameById: Map<string, string>;
  onSaved: (message: string) => Promise<void>;
  onError: (message: string | null) => void;
}

function facilityLabel(f: MartFacility): string {
  if (f.type === 'WAREHOUSE') return `${f.name} · Warehouse`;
  if (f.type === 'RETAIL_STORE') return `${f.name} · Store`;
  return `${f.name} · ${f.type}`;
}

/** Debit note: search an item (or scan a barcode), pick the lot, set the quantity going back. */
export function PurchaseReturnPanel({
  suppliers,
  facilities,
  products,
  stockRows,
  returns,
  defaultFacilityId,
  supplierNameById,
  onSaved,
  onError,
}: Props): JSX.Element {
  const port = useDataPort();
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? '');
  const [facilityId, setFacilityId] = useState(defaultFacilityId);
  const [noteNumber, setNoteNumber] = useState('');
  const [returnDate, setReturnDate] = useState(todayIso());
  const [remark, setRemark] = useState('');
  const [lines, setLines] = useState<ReturnLine[]>([]);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const cellRefs = useRef(new Map<string, HTMLInputElement>());
  const seq = useRef(0);
  const [focusReq, setFocusReq] = useState<{ key: string; n: number } | null>(null);

  useEffect(() => {
    if (!supplierId && suppliers[0]) setSupplierId(suppliers[0].id);
  }, [suppliers, supplierId]);
  useEffect(() => {
    if (!facilityId && defaultFacilityId) setFacilityId(defaultFacilityId);
  }, [defaultFacilityId, facilityId]);

  // Only the chosen location's stock can go back.
  const scopedStock = useMemo(
    () => stockRows.filter((s) => !facilityId || s.facilityId === facilityId),
    [stockRows, facilityId],
  );
  const priceIndex = useMemo(() => buildProductPriceIndex(products, scopedStock), [products, scopedStock]);

  useEffect(() => {
    if (!focusReq) return;
    const el = cellRefs.current.get(focusReq.key);
    el?.focus();
    el?.select();
  }, [focusReq]);

  // A different location means different lots: drop lines that no longer apply.
  useEffect(() => {
    setLines([]);
  }, [facilityId]);

  const supplier = suppliers.find((s) => s.id === supplierId);
  const totalQty = lines.reduce((s, l) => s + toNum(l.quantity), 0);
  const total = round2(lines.reduce((s, l) => s + toNum(l.quantity) * l.purchaseRate, 0));
  const supplierDue = Number(supplier?.outstandingDue ?? 0);
  const dueReduced = Math.min(supplierDue, total);

  const onPick = (option: PickerOption): void => {
    if (!option.product) return;
    const product = option.product;
    onError(null);
    const same = lines.find(
      (l) =>
        l.productId === product.id &&
        comboKey(l.mrp, l.purchaseRate) === comboKey(option.mrp, option.purchaseRate),
    );
    setQuery('');
    if (same) {
      setLines((prev) =>
        prev.map((l) =>
          l.key === same.key ? { ...l, quantity: String(Math.min(l.maxQty, toNum(l.quantity) + 1)) } : l,
        ),
      );
      setFocusReq({ key: same.key, n: Date.now() });
      return;
    }
    seq.current += 1;
    const key = `ret-${Date.now()}-${seq.current}`;
    setLines((prev) => [
      ...prev,
      {
        key,
        productId: product.id,
        productName: product.name,
        barcode: product.baseBarcode,
        mrp: option.mrp,
        purchaseRate: option.purchaseRate,
        saleRate: option.saleRate,
        maxQty: option.stockQty ?? 0,
        quantity: '1',
      },
    ]);
    setFocusReq({ key, n: Date.now() });
  };

  const problem = (): string | null => {
    if (!supplierId) return 'Select a supplier';
    if (lines.length === 0) return 'Add at least one item to return';
    for (const l of lines) {
      const q = toNum(l.quantity);
      if (!Number.isInteger(q) || q <= 0) return `${l.productName}: quantity must be a whole number greater than 0`;
      if (q > l.maxQty) return `${l.productName}: only ${l.maxQty} in stock at this MRP / cost`;
    }
    return null;
  };

  const save = async (): Promise<void> => {
    const issue = problem();
    if (issue) {
      onError(issue);
      return;
    }
    if (!port.createPurchaseReturn) {
      onError('Purchase return is not available here.');
      return;
    }
    setSaving(true);
    onError(null);
    try {
      await port.createPurchaseReturn({
        supplierId,
        debitNoteNumber: noteNumber.trim() || undefined,
        returnDate: returnDate || todayIso(),
        remark: remark.trim() || undefined,
        facilityId: facilityId || undefined,
        items: lines.map((l) => ({
          productId: l.productId,
          productName: l.productName,
          barcode: l.barcode,
          quantity: toNum(l.quantity),
          purchaseRate: l.purchaseRate,
          mrp: l.mrp,
          saleRate: l.saleRate,
        })),
      });
      const message = `Purchase return saved: ${totalQty} unit${totalQty === 1 ? '' : 's'}, ${money(total)} back to ${
        supplier?.name ?? 'supplier'
      }. Stock and supplier due were reduced.`;
      setLines([]);
      setNoteNumber('');
      setRemark('');
      setQuery('');
      await onSaved(message);
    } catch (err) {
      onError(humanizeThrownError(err, 'Purchase return failed'));
    } finally {
      setSaving(false);
    }
  };

  // Ctrl+S saves, same as the purchase screen.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="purchases-compose">
      <section className="purchases-card purchases-card--bill">
        <div className="purchases-grid purchases-grid--header purchases-grid--return">
          <label className="mart-field purchases-span-2">
            <span className="mart-field__label">
              Supplier
              {supplierDue > 0 ? <em className="purchases-due"> · owes {money(supplierDue)}</em> : null}
            </span>
            <select className="mart-select" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              {suppliers.length === 0 ? <option value="">No suppliers</option> : null}
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="mart-field">
            <span className="mart-field__label">Debit note #</span>
            <input
              className="mart-input"
              placeholder="Optional"
              value={noteNumber}
              onChange={(e) => setNoteNumber(e.target.value)}
            />
          </label>
          <label className="mart-field">
            <span className="mart-field__label">Return date</span>
            <input
              type="date"
              className="mart-input"
              value={returnDate}
              onChange={(e) => setReturnDate(e.target.value)}
            />
          </label>
          <label className="mart-field">
            <span className="mart-field__label">Return from</span>
            <select
              className="mart-select"
              value={facilityId}
              onChange={(e) => setFacilityId(e.target.value)}
              disabled={facilities.length === 0}
            >
              {facilities.length === 0 ? <option value="">Session facility</option> : null}
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {facilityLabel(f)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="purchases-card purchases-card--lines">
        <ProductPicker
          id="purchase-return-search"
          products={products}
          stockRows={scopedStock}
          priceIndex={priceIndex}
          query={query}
          onQueryChange={setQuery}
          onPick={onPick}
          inputRef={searchRef}
          inStockOnly
          autoFocus
          placeholder="Search an item to return — name, SKU, barcode or price (only items in stock)"
        />

        <div className="mart-table-wrap purchases-lines-wrap purchases-grid-wrap">
          <table className="mart-table purchases-grid-table">
            <thead>
              <tr>
                <th className="purchases-col-x"></th>
                <th>Barcode</th>
                <th>Item name</th>
                <th className="num">MRP</th>
                <th className="num">Purchase rate</th>
                <th className="num">In stock</th>
                <th className="num">Return qty</th>
                <th className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 ? (
                <tr>
                  <td colSpan={8} className="purchases-empty">
                    Search an item above — each MRP / rate shows as its own row, pick the one you are returning.
                  </td>
                </tr>
              ) : (
                lines.map((l) => (
                  <tr key={l.key}>
                    <td className="purchases-col-x">
                      <button
                        type="button"
                        className="purchases-x"
                        aria-label={`Remove ${l.productName}`}
                        onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
                      >
                        ×
                      </button>
                    </td>
                    <td>{l.barcode ?? '—'}</td>
                    <td>{l.productName}</td>
                    <td className="num">{money(l.mrp)}</td>
                    <td className="num">{money(l.purchaseRate)}</td>
                    <td className="num">{l.maxQty}</td>
                    <td className="num">
                      <input
                        ref={(el) => {
                          if (el) cellRefs.current.set(l.key, el);
                          else cellRefs.current.delete(l.key);
                        }}
                        className="mart-input purchases-cell-input"
                        inputMode="numeric"
                        aria-label={`Return quantity for ${l.productName}`}
                        value={l.quantity}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((x) => (x.key === l.key ? { ...x, quantity: e.target.value } : x)),
                          )
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            searchRef.current?.focus();
                          }
                        }}
                      />
                    </td>
                    <td className="num">{money(toNum(l.quantity) * l.purchaseRate)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {returns.length > 0 ? (
          <details className="purchases-recent">
            <summary>Recent purchase returns ({returns.length})</summary>
            <table className="mart-table">
              <thead>
                <tr>
                  <th>Debit note</th>
                  <th>Date</th>
                  <th>Supplier</th>
                  <th>Items</th>
                  <th className="num">Amount</th>
                  <th>Sync</th>
                </tr>
              </thead>
              <tbody>
                {returns.slice(0, 30).map((r) => (
                  <tr key={r.id}>
                    <td>{r.invoiceNumber ?? r.id.slice(0, 8)}</td>
                    <td>{formatDateDisplay(r.invoiceDate)}</td>
                    <td>{supplierNameById.get(r.supplierId) ?? '—'}</td>
                    <td title={(r.items ?? []).map((i) => `${i.productName} × ${i.quantity}`).join('\n')}>
                      {(r.items ?? []).length || '—'}
                    </td>
                    <td className="num">{money(Number(r.grandTotal))}</td>
                    <td>
                      {r.isSynced === 0 ? (
                        <span className="mart-badge mart-badge--warn">Pending</span>
                      ) : (
                        <span className="mart-badge">Synced</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        ) : null}
      </section>

      <section className="purchases-card purchases-remark">
        <label className="mart-field">
          <span className="mart-field__label">Remark</span>
          <textarea
            className="mart-input purchases-remark__text"
            rows={2}
            maxLength={500}
            placeholder="Reason for return — damaged, expired, wrong item…"
            aria-label="Return remark"
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
          />
        </label>
      </section>

      <div className="purchases-bar">
        <div className="purchases-bar__stats">
          <span>
            Items <b>{lines.length}</b>
          </span>
          <span>
            Qty <b>{totalQty}</b>
          </span>
          {total > 0 && supplierDue > 0 ? (
            <span className="purchases-bar__note">Reduces supplier due by {money(dueReduced)}</span>
          ) : null}
        </div>
        <div className="purchases-bar__actions">
          <button
            type="button"
            className="mart-btn purchases-bar__save"
            disabled={saving || lines.length === 0}
            onClick={() => void save()}
          >
            {saving ? 'Saving…' : 'Save Purchase Return'}
          </button>
        </div>
        <div className="purchases-bar__total">
          <span>Total return value</span>
          <strong>{money(total)}</strong>
        </div>
      </div>
    </div>
  );
}
