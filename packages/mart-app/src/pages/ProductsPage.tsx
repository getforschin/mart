import { useCallback, useEffect, useState } from 'react';
import { humanizeThrownError } from '../apiErrors';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import type { MartProduct } from '../types';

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
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupHint, setLookupHint] = useState<string | null>(null);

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
        <button
          type="button"
          className="mart-btn mart-btn--ghost mart-btn--sm"
          disabled={lookupBusy || !barcode.trim() || !port.lookupBarcodeProduct}
          onClick={() => void lookupBarcode()}
        >
          {lookupBusy ? '…' : 'Lookup'}
        </button>
        <button
          type="button"
          className="mart-btn mart-btn--sm"
          onClick={() =>
            void port
              .saveProduct({
                name,
                sku: sku || barcode || name.slice(0, 32),
                baseBarcode: barcode,
                brand: brand || undefined,
              })
              .then(() => {
                setName('');
                setSku('');
                setBarcode('');
                setBrand('');
                setLookupHint(null);
                return load();
              })
              .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Save failed'))
          }
        >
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
                <th>SKU</th>
                <th>Barcode</th>
                <th>Category</th>
                <th>Where seen</th>
                <th>Last invoice</th>
                <th>Size</th>
                <th>HSN</th>
                <th>GST%</th>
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
                    <td>{row.sku}</td>
                    <td>{row.baseBarcode}</td>
                    <td>
                      {row.category
                        ? `${row.category}${row.subCategory ? ` › ${row.subCategory}` : ''}`
                        : '—'}
                    </td>
                    <td>{row.aisleShelfLocation?.trim() ? row.aisleShelfLocation : '—'}</td>
                    <td className={!row.lastSoldAt ? 'mart-muted' : undefined}>
                      {formatLastInvoice(row.lastSoldAt)}
                    </td>
                    <td>{row.size ?? '—'}</td>
                    <td>{row.hsnCode ?? '—'}</td>
                    <td>{row.gstPercent != null && row.gstPercent > 0 ? row.gstPercent : row.hsnCode ? '0' : '—'}</td>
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
