import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { humanizeThrownError } from '../apiErrors';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import { formatDateDisplay } from '../dateFormat';
import type {
  MartFacility,
  MartProduct,
  MartPurchase,
  MartPurchaseItemInput,
  MartSupplier,
} from '../types';

interface DraftLine extends MartPurchaseItemInput {
  key: string;
}

type ViewMode = 'compose' | 'history';
type HistorySort =
  | 'date:desc'
  | 'date:asc'
  | 'total:desc'
  | 'total:asc'
  | 'invoice:asc'
  | 'invoice:desc'
  | 'due:desc';

function money(value: number): string {
  return `₹${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function facilityLabel(f: MartFacility): string {
  if (f.type === 'WAREHOUSE') return `${f.name} · Warehouse`;
  if (f.type === 'RETAIL_STORE') return `${f.name} · Store`;
  return `${f.name} · ${f.type}`;
}

export function PurchasesPage(): JSX.Element {
  const port = useDataPort();
  const [view, setView] = useState<ViewMode>('compose');
  const [rows, setRows] = useState<MartPurchase[]>([]);
  const [suppliers, setSuppliers] = useState<MartSupplier[]>([]);
  const [products, setProducts] = useState<MartProduct[]>([]);
  const [facilities, setFacilities] = useState<MartFacility[]>([]);
  const [receiveFacilityId, setReceiveFacilityId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [productId, setProductId] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [newName, setNewName] = useState('');
  const [newSku, setNewSku] = useState('');
  const [newBarcode, setNewBarcode] = useState('');
  const [qty, setQty] = useState('1');
  const [rate, setRate] = useState('0');
  const [mrp, setMrp] = useState('0');
  const [saleRate, setSaleRate] = useState('0');
  const [paidAmount, setPaidAmount] = useState('0');
  const [paymentMode, setPaymentMode] = useState('CASH');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupHint, setLookupHint] = useState<string | null>(null);
  const [rateHint, setRateHint] = useState<string | null>(null);

  const [historyQuery, setHistoryQuery] = useState('');
  const [historySort, setHistorySort] = useState<HistorySort>('date:desc');
  const [historyFacility, setHistoryFacility] = useState('all');
  const [historyStatus, setHistoryStatus] = useState('all');

  const applyProductRates = useCallback((product: MartProduct | undefined): void => {
    if (!product) {
      setRateHint(null);
      return;
    }
    const currentMrp = Number(product.mrp ?? 0);
    const currentSale = Number(product.saleRate ?? 0);
    const currentCost = Number(product.purchaseRate ?? 0);
    if (currentMrp > 0) setMrp(String(currentMrp));
    if (currentSale > 0) setSaleRate(String(currentSale));
    else if (currentMrp > 0) setSaleRate(String(currentMrp));
    if (currentCost > 0) setRate(String(currentCost));
    setRateHint(
      currentMrp > 0
        ? `Catalog MRP ₹${currentMrp.toFixed(2)}${
            currentCost > 0 ? ` · last cost ₹${currentCost.toFixed(2)}` : ''
          }`
        : 'No catalog MRP — enter rates from the supplier invoice.',
    );
  }, []);

  const load = async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const [purchases, supplierRows, productRows, facilityRows] = await Promise.all([
        port.listPurchases(),
        port.listSuppliers(),
        port.listProducts(),
        port.listFacilities?.() ?? Promise.resolve([]),
      ]);
      setRows(purchases);
      setSuppliers(supplierRows);
      setProducts(productRows);
      setFacilities(facilityRows);
      if (!supplierId && supplierRows[0]) setSupplierId(supplierRows[0].id);
      if (!receiveFacilityId && facilityRows.length > 0) {
        const warehouse = facilityRows.find((f) => f.type === 'WAREHOUSE');
        setReceiveFacilityId((warehouse ?? facilityRows[0]).id);
      }
      if (!productId && productRows[0]) {
        setProductId(productRows[0].id);
        applyProductRates(productRows[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Load failed');
    } finally {
      setLoading(false);
    }
  };

  const facilityNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of facilities) {
      map.set(
        f.id,
        f.type === 'WAREHOUSE' ? 'Warehouse' : f.type === 'RETAIL_STORE' ? 'Store' : f.name,
      );
    }
    return map;
  }, [facilities]);

  const supplierNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of suppliers) map.set(s.id, s.name);
    return map;
  }, [suppliers]);

  useEffect(() => {
    void load();
  }, [port]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 80);
    return products
      .filter((p) => {
        const hay = `${p.name} ${p.sku} ${p.baseBarcode} ${p.brand ?? ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 80);
  }, [products, productSearch]);

  const selectedProduct = products.find((p) => p.id === productId);

  const lookupBarcode = useCallback(async (): Promise<void> => {
    const code = newBarcode.trim();
    if (!code || !port.lookupBarcodeProduct) {
      setLookupHint(null);
      return;
    }
    setLookupBusy(true);
    setLookupHint(null);
    setError(null);
    try {
      const result = await port.lookupBarcodeProduct(code);
      if (!result.found) {
        setLookupHint(result.message ?? 'No match — enter name and MRP manually.');
        return;
      }
      if (result.name) setNewName(result.name);
      if (result.sku) setNewSku(result.sku);
      if (result.mrp != null && result.mrp > 0) {
        setMrp(String(result.mrp));
        if (!Number(saleRate) || saleRate === '0') setSaleRate(String(result.saleRate ?? result.mrp));
      }
      if (result.purchaseRate != null && result.purchaseRate > 0 && (!Number(rate) || rate === '0')) {
        setRate(String(result.purchaseRate));
      }
      if (result.source === 'local' && result.productId) {
        setMode('existing');
        setProductId(result.productId);
        setProductSearch(result.name ?? '');
        const catalog = products.find((p) => p.id === result.productId);
        applyProductRates(
          catalog ?? {
            id: result.productId,
            name: result.name ?? '',
            sku: result.sku ?? '',
            baseBarcode: result.barcode,
            brand: result.brand ?? null,
            category: result.category ?? null,
            hsnCode: result.hsnCode ?? null,
            mrp: result.mrp ?? undefined,
            saleRate: result.saleRate ?? undefined,
            purchaseRate: result.purchaseRate ?? undefined,
          },
        );
        setLookupHint('Matched catalog product — adjust qty/rates and add line.');
      } else {
        setLookupHint(
          result.message ??
            `Filled from ${result.source ?? 'lookup'}. Confirm MRP / purchase rate before adding.`,
        );
      }
    } catch (err) {
      setLookupHint(humanizeThrownError(err, 'Barcode lookup failed'));
    } finally {
      setLookupBusy(false);
    }
  }, [applyProductRates, newBarcode, port, products, rate, saleRate]);

  const selectedSupplier = suppliers.find((s) => s.id === supplierId);
  const grandTotal = useMemo(
    () => lines.reduce((sum, line) => sum + line.quantity * line.purchaseRate, 0),
    [lines],
  );
  const paid = Math.min(Math.max(0, Number(paidAmount) || 0), grandTotal);
  const due = Math.round((grandTotal - paid) * 100) / 100;

  const historyStats = useMemo(() => {
    const total = rows.reduce((s, r) => s + Number(r.grandTotal || 0), 0);
    const unpaid = rows.reduce((s, r) => s + Number(r.dueAmount || 0), 0);
    return { count: rows.length, total, unpaid };
  }, [rows]);

  const historyRows = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    let list = rows.filter((row) => {
      if (historyFacility !== 'all' && row.facilityId !== historyFacility) return false;
      const status = String(row.paymentStatus ?? row.status ?? '').toUpperCase();
      if (historyStatus === 'unpaid' && !(Number(row.dueAmount ?? 0) > 0)) return false;
      if (historyStatus === 'paid' && Number(row.dueAmount ?? 0) > 0) return false;
      if (historyStatus === 'pending_sync' && row.isSynced !== 0) return false;
      if (!q) return true;
      const supplier = supplierNameById.get(row.supplierId) ?? '';
      const facility = facilityNameById.get(row.facilityId) ?? '';
      const hay = `${row.invoiceNumber ?? ''} ${row.id} ${supplier} ${facility} ${status}`.toLowerCase();
      return hay.includes(q);
    });

    const [field, dir] = historySort.split(':') as [string, 'asc' | 'desc'];
    const mul = dir === 'asc' ? 1 : -1;
    list = [...list].sort((a, b) => {
      if (field === 'total') return (Number(a.grandTotal) - Number(b.grandTotal)) * mul;
      if (field === 'due') return (Number(a.dueAmount ?? 0) - Number(b.dueAmount ?? 0)) * mul;
      if (field === 'invoice') {
        const ai = String(a.invoiceNumber ?? a.id);
        const bi = String(b.invoiceNumber ?? b.id);
        return ai.localeCompare(bi, undefined, { numeric: true }) * mul;
      }
      return String(a.invoiceDate).localeCompare(String(b.invoiceDate)) * mul;
    });
    return list;
  }, [
    rows,
    historyQuery,
    historySort,
    historyFacility,
    historyStatus,
    supplierNameById,
    facilityNameById,
  ]);

  const addLine = (): void => {
    const quantity = Number(qty) || 1;
    const purchaseRate = Number(rate) || 0;
    const mrpValue = Number(mrp) || 0;
    const sale = Number(saleRate) || mrpValue;
    if (mode === 'existing') {
      const product = products.find((p) => p.id === productId);
      if (!product) {
        setError('Select a product');
        return;
      }
      const catalogMrp = Number(product.mrp ?? 0);
      if (catalogMrp > 0 && mrpValue > 0 && Math.abs(catalogMrp - mrpValue) > 0.001) {
        setRateHint(
          `MRP changed ₹${catalogMrp.toFixed(2)} → ₹${mrpValue.toFixed(2)} (new lot).`,
        );
      }
      setLines((prev) => [
        ...prev,
        {
          key: `${product.id}-${Date.now()}`,
          productId: product.id,
          productName: product.name,
          barcode: product.baseBarcode,
          quantity,
          purchaseRate,
          mrp: mrpValue,
          saleRate: sale,
          isNewProduct: false,
        },
      ]);
    } else {
      if (!newName.trim()) {
        setError('New product name required');
        return;
      }
      setLines((prev) => [
        ...prev,
        {
          key: `new-${Date.now()}`,
          productName: newName.trim(),
          sku: newSku.trim() || undefined,
          barcode: newBarcode.trim() || undefined,
          quantity,
          purchaseRate,
          mrp: mrpValue,
          saleRate: sale,
          isNewProduct: true,
        },
      ]);
      setNewName('');
      setNewSku('');
      setNewBarcode('');
    }
    setQty('1');
    setError(null);
    setInfo(null);
  };

  const create = async (): Promise<void> => {
    if (!supplierId || lines.length === 0) {
      setError('Select supplier and add at least one line');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await port.createPurchase({
        supplierId,
        invoiceNumber: invoiceNumber || undefined,
        invoiceDate: new Date().toISOString().slice(0, 10),
        paidAmount: paid,
        paymentMode: paid > 0 ? paymentMode : undefined,
        facilityId: receiveFacilityId || undefined,
        items: lines.map(({ key: _key, ...item }) => item),
      });
      setInvoiceNumber('');
      setLines([]);
      setPaidAmount('0');
      setInfo('Purchase saved. Use Stock → Locations to put warehouse qty on the shelf.');
      await load();
      setView('history');
    } catch (err) {
      setError(humanizeThrownError(err, 'Create failed'));
    } finally {
      setSaving(false);
    }
  };

  const onHistorySearch = (e: FormEvent): void => {
    e.preventDefault();
  };

  if (loading && suppliers.length === 0 && rows.length === 0) {
    return (
      <div className="mart-page purchases-page mart-page--fill">
        <MartLoader label="Loading purchases…" />
      </div>
    );
  }

  return (
    <div className="mart-page purchases-page mart-page--fill">
      <div className="purchases-head">
        <div className="purchases-head__title">
          <h2>Purchases</h2>
          <span className="purchases-pill">
            {historyStats.count} bills · {money(historyStats.total)}
            {historyStats.unpaid > 0 ? ` · due ${money(historyStats.unpaid)}` : ''}
          </span>
        </div>
        <div className="purchases-modes" role="tablist" aria-label="Purchases views">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'compose'}
            className={`purchases-mode ${view === 'compose' ? 'is-active' : ''}`}
            onClick={() => {
              setView('compose');
              setError(null);
            }}
          >
            New purchase
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'history'}
            className={`purchases-mode ${view === 'history' ? 'is-active' : ''}`}
            onClick={() => {
              setView('history');
              setError(null);
            }}
          >
            History
            <em>{rows.length}</em>
          </button>
        </div>
      </div>

      {error ? <p className="mart-error">{error}</p> : null}
      {info ? <p className="purchases-info">{info}</p> : null}

      {view === 'compose' ? (
        <div className="purchases-compose">
          <section className="purchases-card">
            <header className="purchases-card__head">
              <h3>Bill header</h3>
            </header>
            <div className="purchases-grid purchases-grid--header">
              <label className="mart-field">
                <span className="mart-field__label">Receive into</span>
                <select
                  className="mart-select"
                  value={receiveFacilityId}
                  onChange={(e) => setReceiveFacilityId(e.target.value)}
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
              <label className="mart-field">
                <span className="mart-field__label">Supplier</span>
                <select
                  className="mart-select"
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                >
                  {suppliers.length === 0 ? (
                    <option value="">No suppliers — add one in Suppliers</option>
                  ) : null}
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.outstandingDue ? ` · due ${money(Number(s.outstandingDue))}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Supplier invoice #</span>
                <input
                  className="mart-input"
                  placeholder="Optional"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                />
              </label>
              {selectedSupplier?.outstandingDue ? (
                <div className="mart-field">
                  <span className="mart-field__label">Supplier due</span>
                  <strong className="purchases-due">
                    {money(Number(selectedSupplier.outstandingDue))}
                  </strong>
                </div>
              ) : null}
            </div>
            <p className="purchases-hint">
              Prefer Warehouse for back stock. Then Stock → Locations → Put on shelf.
            </p>
          </section>

          <section className="purchases-card">
            <header className="purchases-card__head">
              <h3>Add products</h3>
              <div className="purchases-seg" role="group" aria-label="Product mode">
                <button
                  type="button"
                  className={mode === 'existing' ? 'is-active' : ''}
                  onClick={() => {
                    setMode('existing');
                    applyProductRates(products.find((p) => p.id === productId));
                    setLookupHint(null);
                  }}
                >
                  Existing
                </button>
                <button
                  type="button"
                  className={mode === 'new' ? 'is-active' : ''}
                  onClick={() => {
                    setMode('new');
                    setRateHint(null);
                  }}
                >
                  New
                </button>
              </div>
            </header>

            {mode === 'existing' ? (
              <div className="purchases-product-pick">
                <label className="mart-field purchases-product-pick__search">
                  <span className="mart-field__label">Search product</span>
                  <input
                    className="mart-input"
                    placeholder="Name, SKU, barcode, brand"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                  />
                </label>
                <label className="mart-field purchases-product-pick__list">
                  <span className="mart-field__label">
                    Results {filteredProducts.length}
                    {selectedProduct ? ` · ${selectedProduct.name}` : ''}
                  </span>
                  <select
                    className="mart-select"
                    size={Math.min(6, Math.max(3, filteredProducts.length || 3))}
                    value={productId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setProductId(id);
                      applyProductRates(products.find((p) => p.id === id));
                    }}
                  >
                    {filteredProducts.length === 0 ? (
                      <option value="">No products match</option>
                    ) : (
                      filteredProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {Number(p.mrp ?? 0) > 0 ? ` · MRP ₹${Number(p.mrp).toFixed(0)}` : ''}
                          {p.sku ? ` · ${p.sku}` : ''}
                        </option>
                      ))
                    )}
                  </select>
                </label>
              </div>
            ) : (
              <div className="purchases-grid purchases-grid--new">
                <label className="mart-field purchases-span-2">
                  <span className="mart-field__label">Product name</span>
                  <input
                    className="mart-input"
                    placeholder="Required"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                </label>
                <label className="mart-field">
                  <span className="mart-field__label">SKU</span>
                  <input
                    className="mart-input"
                    placeholder="Optional"
                    value={newSku}
                    onChange={(e) => setNewSku(e.target.value)}
                  />
                </label>
                <label className="mart-field">
                  <span className="mart-field__label">Barcode</span>
                  <div className="purchases-barcode-row">
                    <input
                      className="mart-input"
                      placeholder="Scan / type"
                      value={newBarcode}
                      onChange={(e) => {
                        setNewBarcode(e.target.value);
                        setLookupHint(null);
                      }}
                      onBlur={() => {
                        if (newBarcode.trim().length >= 8) void lookupBarcode();
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void lookupBarcode();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="mart-btn mart-btn--ghost mart-btn--sm"
                      disabled={lookupBusy || !newBarcode.trim() || !port.lookupBarcodeProduct}
                      onClick={() => void lookupBarcode()}
                    >
                      {lookupBusy ? '…' : 'Lookup'}
                    </button>
                  </div>
                </label>
              </div>
            )}

            {lookupHint ? <p className="mart-muted">{lookupHint}</p> : null}
            {mode === 'existing' && rateHint ? <p className="mart-muted">{rateHint}</p> : null}

            <div className="purchases-grid purchases-grid--rates">
              <label className="mart-field">
                <span className="mart-field__label">Qty</span>
                <input
                  className="mart-input"
                  inputMode="numeric"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                />
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Purchase rate</span>
                <input
                  className="mart-input"
                  inputMode="decimal"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                />
              </label>
              <label className="mart-field">
                <span className="mart-field__label">MRP</span>
                <input
                  className="mart-input"
                  inputMode="decimal"
                  value={mrp}
                  onChange={(e) => setMrp(e.target.value)}
                />
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Sale rate</span>
                <input
                  className="mart-input"
                  inputMode="decimal"
                  value={saleRate}
                  onChange={(e) => setSaleRate(e.target.value)}
                />
              </label>
              <div className="mart-field mart-field--action">
                <span className="mart-field__label">&nbsp;</span>
                <button type="button" className="mart-btn" onClick={addLine}>
                  Add line
                </button>
              </div>
            </div>
          </section>

          <section className="purchases-card purchases-card--lines">
            <header className="purchases-card__head">
              <h3>Draft lines</h3>
              <span className="mart-muted">{lines.length} item{lines.length === 1 ? '' : 's'}</span>
            </header>
            {lines.length === 0 ? (
              <p className="purchases-empty">No lines yet. Search a product and add qty/rates.</p>
            ) : (
              <div className="mart-table-wrap purchases-lines-wrap">
                <table className="mart-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Qty</th>
                      <th>Rate</th>
                      <th>MRP</th>
                      <th>Amount</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line) => (
                      <tr key={line.key}>
                        <td>
                          <div className="purchases-line-name">
                            {line.productName}
                            {line.isNewProduct ? <span>new</span> : null}
                          </div>
                        </td>
                        <td>{line.quantity}</td>
                        <td>{money(line.purchaseRate)}</td>
                        <td>{money(line.mrp)}</td>
                        <td>{money(line.quantity * line.purchaseRate)}</td>
                        <td>
                          <button
                            type="button"
                            className="mart-btn mart-btn--ghost mart-btn--sm"
                            onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="purchases-paybar">
              <div className="purchases-paybar__totals">
                <div>
                  <span>Bill total</span>
                  <strong>{money(grandTotal)}</strong>
                </div>
                <div>
                  <span>Due</span>
                  <strong>{money(due)}</strong>
                </div>
              </div>
              <label className="mart-field">
                <span className="mart-field__label">Paid now</span>
                <input
                  className="mart-input"
                  inputMode="decimal"
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                />
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Mode</span>
                <select
                  className="mart-select"
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value)}
                >
                  <option value="CASH">CASH</option>
                  <option value="UPI">UPI</option>
                  <option value="BANK">BANK</option>
                  <option value="CHEQUE">CHEQUE</option>
                </select>
              </label>
              <button
                type="button"
                className="mart-btn purchases-paybar__save"
                disabled={saving || lines.length === 0}
                onClick={() => void create()}
              >
                {saving ? 'Saving…' : 'Save purchase'}
              </button>
            </div>
          </section>
        </div>
      ) : (
        <div className="purchases-history">
          <form className="purchases-toolbar" onSubmit={onHistorySearch}>
            <input
              className="mart-input purchases-toolbar__search"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Search invoice, supplier, facility…"
              aria-label="Search purchases"
            />
            <select
              className="mart-select"
              value={historySort}
              aria-label="Sort purchases"
              onChange={(e) => setHistorySort(e.target.value as HistorySort)}
            >
              <option value="date:desc">Newest date</option>
              <option value="date:asc">Oldest date</option>
              <option value="total:desc">Amount ↓</option>
              <option value="total:asc">Amount ↑</option>
              <option value="due:desc">Due ↓</option>
              <option value="invoice:asc">Invoice A–Z</option>
              <option value="invoice:desc">Invoice Z–A</option>
            </select>
            <select
              className="mart-select"
              value={historyFacility}
              aria-label="Filter facility"
              onChange={(e) => setHistoryFacility(e.target.value)}
            >
              <option value="all">All locations</option>
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {facilityLabel(f)}
                </option>
              ))}
            </select>
            <select
              className="mart-select"
              value={historyStatus}
              aria-label="Filter status"
              onChange={(e) => setHistoryStatus(e.target.value)}
            >
              <option value="all">All status</option>
              <option value="paid">Paid</option>
              <option value="unpaid">Has due</option>
              <option value="pending_sync">Sync pending</option>
            </select>
            <button
              type="button"
              className="mart-btn mart-btn--ghost mart-btn--sm"
              onClick={() => void load()}
              disabled={loading}
            >
              {loading ? '…' : 'Refresh'}
            </button>
          </form>

          <p className="purchases-toolbar__meta">
            Showing <strong>{historyRows.length}</strong> of {rows.length}
          </p>

          <div className="mart-table-wrap purchases-history-wrap">
            <table className="mart-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Supplier</th>
                  <th>Location</th>
                  <th>Date</th>
                  <th>Total</th>
                  <th>Paid</th>
                  <th>Due</th>
                  <th>Status</th>
                  <th>Sync</th>
                </tr>
              </thead>
              <tbody>
                {historyRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="mart-muted">
                      No purchases match this search/filter.
                    </td>
                  </tr>
                ) : (
                  historyRows.map((row) => (
                    <tr key={row.id}>
                      <td>{row.invoiceNumber ?? row.id.slice(0, 8)}</td>
                      <td>{supplierNameById.get(row.supplierId) ?? '—'}</td>
                      <td>{facilityNameById.get(row.facilityId) ?? '—'}</td>
                      <td>{formatDateDisplay(row.invoiceDate)}</td>
                      <td>{money(Number(row.grandTotal))}</td>
                      <td>{money(Number(row.paidAmount ?? 0))}</td>
                      <td className={Number(row.dueAmount ?? 0) > 0 ? 'purchases-due' : undefined}>
                        {money(Number(row.dueAmount ?? 0))}
                      </td>
                      <td>{row.paymentStatus ?? row.status}</td>
                      <td>
                        {row.isSynced === 0 ? (
                          <span className="mart-badge mart-badge--warn">Pending</span>
                        ) : (
                          <span className="mart-badge">Synced</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
