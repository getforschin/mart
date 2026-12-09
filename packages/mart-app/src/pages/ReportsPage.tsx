import { useEffect, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';

function money(value: unknown): string {
  return `₹${Number(value ?? 0).toFixed(2)}`;
}

export function ReportsPage(): JSX.Element {
  const port = useDataPort();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [pnl, setPnl] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const monthStart = new Date().toISOString().slice(0, 8) + '01';
    const today = new Date().toISOString().slice(0, 10);
    setLoading(true);
    void Promise.all([
      port.getReports(),
      port.getProfitLoss?.(monthStart, today) ?? Promise.resolve(null),
    ])
      .then(([reports, profitLoss]) => {
        setData(reports);
        setPnl((profitLoss as Record<string, unknown> | null) ?? (reports.profitLoss as Record<string, unknown>) ?? null);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed'))
      .finally(() => setLoading(false));
  }, [port]);

  const summary = (data?.summary as Record<string, unknown> | undefined) ?? {};

  return (
    <div className="mart-page">
      <div className="mart-page-head">
        <h2>Reports</h2>
        <span className="mart-muted">This month · day close</span>
      </div>
      {error ? <p className="mart-error">{error}</p> : null}
      {loading && !data ? <MartLoader label="Loading reports…" /> : null}

      {!loading || data ? (
        <div className="mart-cards">
          <div className="mart-card">
            <span>Income</span>
            <strong>{money(pnl?.income ?? summary.saleTotal)}</strong>
          </div>
          <div className="mart-card">
            <span>Purchases</span>
            <strong>{money(pnl?.costs ?? summary.purchaseTotal)}</strong>
          </div>
          <div className="mart-card">
            <span>Expenses</span>
            <strong>{money(pnl?.expenses ?? summary.expenseTotal)}</strong>
          </div>
          <div className="mart-card">
            <span>P&amp;L</span>
            <strong>{money(pnl?.result ?? summary.profitEstimate)}</strong>
          </div>
          <div className="mart-card">
            <span>Customer due</span>
            <strong>{money(summary.customerDue)}</strong>
          </div>
          <div className="mart-card">
            <span>Supplier due</span>
            <strong>{money(summary.supplierDue)}</strong>
          </div>
          <div className="mart-card">
            <span>Stock value</span>
            <strong>{money(summary.stockValue)}</strong>
          </div>
          <div className="mart-card">
            <span>Today bills</span>
            <strong>{Number(summary.todaySaleCount ?? summary.saleCount ?? 0)}</strong>
          </div>
          <div className="mart-card">
            <span>Today sales</span>
            <strong>{money(summary.todaySaleTotal ?? summary.saleTotal)}</strong>
          </div>
        </div>
      ) : null}
    </div>
  );
}
