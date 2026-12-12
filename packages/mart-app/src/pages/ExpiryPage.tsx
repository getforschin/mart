import { useEffect, useMemo, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import type { MartExpiryDashboard } from '../types';

type PriorityFilter = 'all' | 'CRITICAL' | 'WARNING' | 'NORMAL';
type SortKey = 'days:asc' | 'days:desc' | 'qty:desc' | 'name:asc';

export function ExpiryPage(): JSX.Element {
  const port = useDataPort();
  const [data, setData] = useState<MartExpiryDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [priority, setPriority] = useState<PriorityFilter>('all');
  const [sort, setSort] = useState<SortKey>('days:asc');

  const load = async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      setData(await port.getExpiry());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [port]);

  const alerts = useMemo(() => {
    const all = [...(data?.criticalAlerts ?? []), ...(data?.warningAlerts ?? [])];
    const q = query.trim().toLowerCase();
    let list = all.filter((a) => {
      if (priority !== 'all' && a.priority !== priority) return false;
      if (!q) return true;
      const hay = `${a.productName} ${a.batchNumber} ${a.recommendedAction}`.toLowerCase();
      return hay.includes(q);
    });
    list = [...list].sort((a, b) => {
      if (sort === 'name:asc') return a.productName.localeCompare(b.productName);
      if (sort === 'qty:desc') return Number(b.quantityOnHand) - Number(a.quantityOnHand);
      if (sort === 'days:desc') return Number(b.daysUntilExpiry) - Number(a.daysUntilExpiry);
      return Number(a.daysUntilExpiry) - Number(b.daysUntilExpiry);
    });
    return list;
  }, [data, query, priority, sort]);

  const critical = data?.criticalAlerts?.length ?? 0;
  const warning = data?.warningAlerts?.length ?? 0;

  return (
    <div className="mart-page mod-page mart-page--fill">
      <div className="mod-head">
        <div className="mod-head__title">
          <h2>Expiry</h2>
          <span className="mod-pill">
            {loading ? '…' : `${data?.totalLotsScanned ?? 0} lots · ${critical} critical · ${warning} warning`}
          </span>
        </div>
        <button
          type="button"
          className="mart-btn mart-btn--ghost mart-btn--sm"
          onClick={() => void load()}
          disabled={loading}
        >
          {loading ? '…' : 'Refresh'}
        </button>
      </div>

      {error ? <p className="mart-error">{error}</p> : null}

      <div className="mod-kpi-row">
        <div className="mod-kpi">
          <span>Critical</span>
          <strong>{critical}</strong>
        </div>
        <div className="mod-kpi">
          <span>Warning</span>
          <strong>{warning}</strong>
        </div>
        <div className="mod-kpi">
          <span>Showing</span>
          <strong>{alerts.length}</strong>
        </div>
      </div>

      <div className="mod-toolbar">
        <input
          className="mart-input mod-toolbar__search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search product or batch…"
          aria-label="Search expiry"
        />
        <select
          className="mart-select"
          value={priority}
          onChange={(e) => setPriority(e.target.value as PriorityFilter)}
          aria-label="Filter priority"
        >
          <option value="all">All priorities</option>
          <option value="CRITICAL">Critical</option>
          <option value="WARNING">Warning</option>
          <option value="NORMAL">Normal</option>
        </select>
        <select
          className="mart-select"
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
          aria-label="Sort expiry"
        >
          <option value="days:asc">Days left ↑</option>
          <option value="days:desc">Days left ↓</option>
          <option value="qty:desc">Qty ↓</option>
          <option value="name:asc">Name A–Z</option>
        </select>
      </div>

      {loading && !data ? (
        <MartLoader label="Scanning expiry…" />
      ) : (
        <div className="mart-table-wrap mod-table-wrap">
          <table className="mart-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Batch</th>
                <th>Days</th>
                <th>Qty</th>
                <th>Priority</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {alerts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="mart-muted">
                    No expiry alerts match.
                  </td>
                </tr>
              ) : (
                alerts.map((a) => (
                  <tr key={a.lotId}>
                    <td data-label="Product" data-span="">
                      {a.productName}
                    </td>
                    <td data-label="Batch">{a.batchNumber}</td>
                    <td data-label="Days">{a.daysUntilExpiry}</td>
                    <td data-label="Qty">{a.quantityOnHand}</td>
                    <td data-label="Priority">{a.priority}</td>
                    <td data-label="Action">{a.recommendedAction}</td>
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
