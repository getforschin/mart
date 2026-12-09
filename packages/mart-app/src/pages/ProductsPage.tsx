import { useCallback, useEffect, useMemo, useState } from 'react';
import { humanizeThrownError } from '../apiErrors';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import type { MartProduct, MartProductKind } from '../types';

function formatLastInvoice(value: string | null | undefined): string {
  if (!value) return 'Never billed';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Never billed';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function ProductsPage(): JSX.Element {
  const port = useDataPort();
  const [rows, setRows] = useState<MartProduct[]>([]);
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [brand, setBrand] = useState('');
  const [productKind, setProductKind] = useState<MartProductKind>('STANDARD');
  const [unit, setUnit] = useState('PCS');
  const [packInputProductId, setPackInputProductId] = useState('');
  const [packInputQtyPerOutput, setPackInputQtyPerOutput] = useState('');
  const [packWastagePercent, setPackWastagePercent] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupHint, setLookupHint] = useState<string | null>(null);

  const bulkOptions = useMemo(
    () => rows.filter((r) => r.productKind === 'BULK' || r.productKind === 'STANDARD'),
    [rows],
  );

  const load = async (): Promise<void> => {
    setLoading(true);
    try {
      setRows(await port.listProducts(query));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [port]);

  const lookupBarcode = useCallback(async (): Promise<void> => {
    const code = barcode.trim();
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
        setLookupHint(result.message ?? 'No match — enter name manually.');
        return;
      }
      if (result.name) setName(result.name);
      if (result.sku) setSku(result.sku);
      if (result.brand) setBrand(result.brand);
      setLookupHint(
        result.source === 'local'
          ? result.message ?? 'Already in catalog — edit fields and Save to update.'
          : result.message ??
              'Filled from public database. Confirm name, then Save. Set MRP on Purchases when stocking.',
      );
    } catch (err) {
      setLookupHint(humanizeThrownError(err, 'Barcode lookup failed'));
    } finally {
      setLookupBusy(false);
    }
  }, [barcode, port]);

  const resetForm = (): void => {
    setName('');
    setSku('');
    setBarcode('');
    setBrand('');
    setProductKind('STANDARD');
    setUnit('PCS');
    setPackInputProductId('');
    setPackInputQtyPerOutput('');
    setPackWastagePercent('0');
    setLookupHint(null);
  };

  const onSave = async (): Promise<void> => {
    setError(null);
    try {
      await port.saveProduct({
        name,
        sku: sku || barcode || name.slice(0, 32),
        baseBarcode: barcode || `INT-${Date.now().toString(36)}`,
        brand: brand || undefined,
        unit: productKind === 'BULK' ? unit || 'KG' : unit || 'PCS',
        productKind,
        packInputProductId: productKind === 'PACK' ? packInputProductId || null : null,
        packInputQtyPerOutput:
          productKind === 'PACK' ? Number(packInputQtyPerOutput) || null : null,
        packWastagePercent: productKind === 'PACK' ? Number(packWastagePercent) || 0 : 0,
      });
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    }
  };

  return (
    <div className="mart-page mart-page--fill">
      <div className="mart-page-head">
        <h2>Products</h2>
        <input className="mart-input" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="mart-input" placeholder="SKU" value={sku} onChange={(e) => setSku(e.target.value)} />
        <input
          className="mart-input"
          placeholder="Barcode"
          value={barcode}
          onChange={(e) => {
            setBarcode(e.target.value);
            setLookupHint(null);
          }}
          onBlur={() => {
            if (barcode.trim().length >= 8) void lookupBarcode();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void lookupBarcode();
            }
          }}
        />
        <input
          className="mart-input"
          placeholder="Brand"
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
        />
        <select
          className="mart-input"
          value={productKind}
          onChange={(e) => {
            const kind = e.target.value as MartProductKind;
            setProductKind(kind);
            if (kind === 'BULK') setUnit('KG');
            if (kind === 'PACK' || kind === 'STANDARD') setUnit('PCS');
          }}
          aria-label="Product kind"
        >
          <option value="STANDARD">Standard (buy/sell)</option>
          <option value="BULK">Bulk (warehouse raw)</option>
          <option value="PACK">Pack (sellable, from bulk)</option>
        </select>
        <input
          className="mart-input"
          placeholder="Unit"
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          style={{ maxWidth: 88 }}
        />
        <button
          type="button"
          className="mart-btn mart-btn--ghost mart-btn--sm"
          disabled={lookupBusy || !barcode.trim() || !port.lookupBarcodeProduct}
          onClick={() => void lookupBarcode()}
        >
          {lookupBusy ? '…' : 'Lookup'}
        </button>
        <button type="button" className="mart-btn mart-btn--sm" onClick={() => void onSave()}>
          Save
        </button>
        <input className="mart-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" />
        <button
          type="button"
          className="mart-btn mart-btn--ghost mart-btn--sm"
          onClick={() => void load()}
          disabled={loading}
        >
          {loading ? '…' : 'Search'}
        </button>
      </div>

      {productKind === 'PACK' ? (
        <div className="mart-page-head" style={{ marginTop: 0 }}>
          <select
            className="mart-input"
            value={packInputProductId}
            onChange={(e) => setPackInputProductId(e.target.value)}
            aria-label="Bulk input product"
          >
            <option value="">Bulk input product…</option>
            {bulkOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.sku}
              </option>
            ))}
          </select>
          <input
            className="mart-input"
            placeholder="KG per pack (e.g. 0.5)"
            value={packInputQtyPerOutput}
            onChange={(e) => setPackInputQtyPerOutput(e.target.value)}
            inputMode="decimal"
          />
          <input
            className="mart-input"
            placeholder="Wastage %"
            value={packWastagePercent}
            onChange={(e) => setPackWastagePercent(e.target.value)}
            inputMode="decimal"
            style={{ maxWidth: 100 }}
          />
        </div>
      ) : null}

      {lookupHint ? <p className="mart-muted">{lookupHint}</p> : null}
      {error ? <p className="mart-error">{error}</p> : null}
      {loading && rows.length === 0 ? (
        <MartLoader label="Loading products…" />
      ) : (
        <div className="mart-table-wrap">
          <table className="mart-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Kind</th>
                <th>SKU</th>
                <th>Barcode</th>
                <th>Unit</th>
                <th>Recipe</th>
                <th>Category</th>
                <th>Where seen</th>
                <th>Last invoice</th>
                <th>Brand</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="mart-muted">
                    No products found.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id}>
                    <td>{row.name}</td>
                    <td>{row.productKind ?? 'STANDARD'}</td>
                    <td>{row.sku}</td>
                    <td>{row.baseBarcode}</td>
                    <td>{row.unit ?? '—'}</td>
                    <td>
                      {row.productKind === 'PACK'
                        ? `${row.packInputQtyPerOutput ?? '?'} +${row.packWastagePercent ?? 0}% waste`
                        : '—'}
                    </td>
                    <td>
                      {row.category
                        ? `${row.category}${row.subCategory ? ` › ${row.subCategory}` : ''}`
                        : '—'}
                    </td>
                    <td>{row.aisleShelfLocation?.trim() ? row.aisleShelfLocation : '—'}</td>
                    <td className={!row.lastSoldAt ? 'mart-muted' : undefined}>
                      {formatLastInvoice(row.lastSoldAt)}
                    </td>
                    <td>{row.brand ?? '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
