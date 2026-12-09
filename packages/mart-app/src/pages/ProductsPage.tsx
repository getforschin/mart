import { useEffect, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import type { MartProduct } from '../types';

export function ProductsPage(): JSX.Element {
  const port = useDataPort();
  const [rows, setRows] = useState<MartProduct[]>([]);
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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

  return (
    <div className="mart-page mart-page--fill">
      <div className="mart-page-head">
        <h2>Products</h2>
        <input className="mart-input" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="mart-input" placeholder="SKU" value={sku} onChange={(e) => setSku(e.target.value)} />
        <input className="mart-input" placeholder="Barcode" value={barcode} onChange={(e) => setBarcode(e.target.value)} />
        <button
          type="button"
          className="mart-btn mart-btn--sm"
          onClick={() =>
            void port
              .saveProduct({ name, sku, baseBarcode: barcode })
              .then(() => {
                setName('');
                setSku('');
                setBarcode('');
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
                <th>Brand</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="mart-muted">
                    No products found.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id}>
                    <td>{row.name}</td>
                    <td>{row.sku}</td>
                    <td>{row.baseBarcode}</td>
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
