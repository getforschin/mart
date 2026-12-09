import { useCallback, useEffect, useMemo, useState } from 'react';
import { humanizeThrownError } from '../apiErrors';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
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

export function PurchasesPage(): JSX.Element {
  const port = useDataPort();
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
  const [loading, setLoading] = useState(true);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupHint, setLookupHint] = useState<string | null>(null);
  const [rateHint, setRateHint] = useState<string | null>(null);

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
        ? `Current catalog: MRP ₹${currentMrp.toFixed(2)}${
            currentCost > 0 ? ` · last cost ₹${currentCost.toFixed(2)}` : ''
          }. Change MRP only if the carton shows a new price (new lot).`
        : 'No current MRP on file — enter rates from the supplier invoice.',
    );
  }, []);

  const load = async (): Promise<void> => {
    setLoading(true);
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
      const nextProductId = productId && productRows.some((p) => p.id === productId)
        ? productId
        : productRows[0]?.id ?? '';
      if (nextProductId) {
        setProductId(nextProductId);
        applyProductRates(productRows.find((p) => p.id === nextProductId));
      }
    } finally {
      setLoading(false);
    }
  };

  const facilityNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of facilities) map.set(f.id, `${f.name} (${f.type})`);
    return map;
  }, [facilities]);

  useEffect(() => {
    void load().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'Load failed');
      setLoading(false);
    });
  }, [port]);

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
        setLookupHint(
          result.message ??
            'Already in your catalog — switched to Existing product. Adjust qty/rates and add line.',
        );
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
          `MRP changed ₹${catalogMrp.toFixed(2)} → ₹${mrpValue.toFixed(2)}. Will stock as a separate lot; product current MRP becomes ₹${mrpValue.toFixed(2)}.`,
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
    setError(null);
  };

  const create = async (): Promise<void> => {
    if (!supplierId || lines.length === 0) {
      setError('Select supplier and add at least one line');
      return;
    }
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
      await load();
    } catch (err) {
      setError(humanizeThrownError(err, 'Create failed'));
    }
  };

  return (
    <div className="mart-page mart-page--fill">
      <div className="mart-page-head">
        <h2>Purchases</h2>
      </div>
      {error ? <p className="mart-error">{error}</p> : null}
      {loading && suppliers.length === 0 && rows.length === 0 ? (
        <MartLoader label="Loading purchases…" />
      ) : null}

      {(!loading || suppliers.length > 0 || rows.length > 0) && (
      <>
      <div className="mart-form mart-form--wide">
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
                {f.name} ({f.type === 'WAREHOUSE' ? 'Warehouse' : f.type === 'RETAIL_STORE' ? 'Store' : f.type})
              </option>
            ))}
          </select>
          <span className="mart-muted" style={{ fontSize: 12 }}>
            Prefer Warehouse for back stock (soup, Diwali). Then use Stock → Locations to put qty on shelf.
          </span>
        </label>
        <label className="mart-field">
          <span className="mart-field__label">Supplier</span>
          <select className="mart-select" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.outstandingDue ? ` · due ₹${Number(s.outstandingDue).toFixed(2)}` : ''}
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
            <span className="mart-field__label">Current due</span>
            <strong>₹{Number(selectedSupplier.outstandingDue).toFixed(2)}</strong>
          </div>
        ) : null}
      </div>

      <div className="mart-toolbar">
        <button
          type="button"
          className={`mart-btn ${mode === 'existing' ? '' : 'mart-btn--ghost'}`}
          onClick={() => {
            setMode('existing');
            applyProductRates(products.find((p) => p.id === productId));
          }}
        >
          Existing product
        </button>
        <button
          type="button"
          className={`mart-btn ${mode === 'new' ? '' : 'mart-btn--ghost'}`}
          onClick={() => {
            setMode('new');
            setRateHint(null);
          }}
        >
          New product
        </button>
      </div>

      <div className="mart-form mart-form--wide">
        {mode === 'existing' ? (
          <label className="mart-field">
            <span className="mart-field__label">Product</span>
            <select
              className="mart-select"
              value={productId}
              onChange={(e) => {
                const id = e.target.value;
                setProductId(id);
                applyProductRates(products.find((p) => p.id === id));
              }}
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {Number(p.mrp ?? 0) > 0 ? ` · MRP ₹${Number(p.mrp).toFixed(0)}` : ''}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <>
            <label className="mart-field">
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
              <input
                className="mart-input"
                placeholder="Scan / type then Lookup"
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
            </label>
            <div className="mart-field mart-field--action">
              <span className="mart-field__label">&nbsp;</span>
              <button
                type="button"
                className="mart-btn mart-btn--ghost"
                disabled={lookupBusy || !newBarcode.trim() || !port.lookupBarcodeProduct}
                onClick={() => void lookupBarcode()}
              >
                {lookupBusy ? <MartLoader variant="inline" label="Lookup…" /> : 'Lookup'}
              </button>
            </div>
          </>
        )}
        {lookupHint ? <p className="mart-muted">{lookupHint}</p> : null}
        {mode === 'existing' && rateHint ? <p className="mart-muted">{rateHint}</p> : null}
        <label className="mart-field">
          <span className="mart-field__label">Qty</span>
          <input className="mart-input" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
        </label>
        <label className="mart-field">
          <span className="mart-field__label">Purchase rate</span>
          <input className="mart-input" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
        </label>
        <label className="mart-field">
          <span className="mart-field__label">MRP</span>
          <input className="mart-input" inputMode="decimal" value={mrp} onChange={(e) => setMrp(e.target.value)} />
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
          <button type="button" className="mart-btn mart-btn--ghost" onClick={addLine}>
            Add line
          </button>
        </div>
      </div>

      {lines.length > 0 ? (
        <div className="mart-table-wrap">
          <table className="mart-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Qty</th>
                <th>Rate</th>
                <th>Amount</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.key}>
                  <td>
                    {line.productName}
                    {line.isNewProduct ? ' · new' : ''}
                  </td>
                  <td>{line.quantity}</td>
                  <td>₹{line.purchaseRate.toFixed(2)}</td>
                  <td>₹{(line.quantity * line.purchaseRate).toFixed(2)}</td>
                  <td>
                    <button
                      type="button"
                      className="mart-btn mart-btn--ghost"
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
      ) : null}

      <div className="mart-form mart-form--wide">
        <div className="mart-field">
          <span className="mart-field__label">Bill total</span>
          <strong>₹{grandTotal.toFixed(2)}</strong>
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
          <span className="mart-field__label">Payment mode</span>
          <select className="mart-select" value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
            <option value="CASH">CASH</option>
            <option value="UPI">UPI</option>
            <option value="BANK">BANK</option>
            <option value="CHEQUE">CHEQUE</option>
          </select>
        </label>
        <div className="mart-field">
          <span className="mart-field__label">Due on supplier</span>
          <strong>₹{due.toFixed(2)}</strong>
        </div>
        <div className="mart-field mart-field--action">
          <span className="mart-field__label">&nbsp;</span>
          <button type="button" className="mart-btn" onClick={() => void create()}>
            Save purchase
          </button>
        </div>
      </div>

      <div className="mart-table-wrap">
        <table className="mart-table">
          <thead>
            <tr>
              <th>Invoice</th>
              <th>Received at</th>
              <th>Date</th>
              <th>Total</th>
              <th>Paid</th>
              <th>Due</th>
              <th>Status</th>
              <th>Sync</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.invoiceNumber ?? row.id.slice(0, 8)}</td>
                <td>{facilityNameById.get(row.facilityId) ?? row.facilityId.slice(0, 8)}</td>
                <td>{row.invoiceDate}</td>
                <td>₹{Number(row.grandTotal).toFixed(2)}</td>
                <td>₹{Number(row.paidAmount ?? 0).toFixed(2)}</td>
                <td>₹{Number(row.dueAmount ?? 0).toFixed(2)}</td>
                <td>{row.paymentStatus ?? row.status}</td>
                <td>
                  {row.isSynced === 0 ? (
                    <span className="mart-badge mart-badge--warn">Pending</span>
                  ) : (
                    <span className="mart-badge">Synced</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </>
      )}
    </div>
  );
}
