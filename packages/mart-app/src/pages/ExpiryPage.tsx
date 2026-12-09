import { useEffect, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import type { MartExpiryDashboard } from '../types';

export function ExpiryPage(): JSX.Element {
  const port = useDataPort();
  const [data, setData] = useState<MartExpiryDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    void port
      .getExpiry()
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed'))
      .finally(() => setLoading(false));
  }, [port]);

  const alerts = [...(data?.criticalAlerts ?? []), ...(data?.warningAlerts ?? [])];

  return (
    <div className="mart-page mart-page--fill">
      <div className="mart-page-head">
        <h2>Expiry</h2>
        <span className="mart-muted">{loading ? '…' : `${data?.totalLotsScanned ?? 0} lots scanned`}</span>
      </div>
      {error ? <p className="mart-error">{error}</p> : null}
      {loading && !data ? (
        <MartLoader label="Scanning expiry…" />
      ) : (
        <div className="mart-table-wrap">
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
                    No expiry alerts.
                  </td>
                </tr>
              ) : (
                alerts.map((a) => (
                  <tr key={a.lotId}>
                    <td>{a.productName}</td>
                    <td>{a.batchNumber}</td>
                    <td>{a.daysUntilExpiry}</td>
                    <td>{a.quantityOnHand}</td>
                    <td>{a.priority}</td>
                    <td>{a.recommendedAction}</td>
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
