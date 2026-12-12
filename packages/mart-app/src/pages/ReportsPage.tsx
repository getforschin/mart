import { useEffect, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';

function money(value: unknown): string {
  return `₹${Number(value ?? 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function ReportsPage(): JSX.Element {
  const port = useDataPort();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [pnl, setPnl] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async (): Promise<void> => {
    const monthStart = new Date().toISOString().slice(0, 8) + '01';
    const today = new Date().toISOString().slice(0, 10);
    setLoading(true);
    setError(null);
    try {
      const [reports, profitLoss] = await Promise.all([
        port.getReports(),
        port.getProfitLoss?.(monthStart, today) ?? Promise.resolve(null),
      ]);
      setData(reports);
      setPnl(
        (profitLoss as Record<string, unknown> | null) ??
          (reports.profitLoss as Record<string, unknown>) ??
          null,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [port]);

  const summary = (data?.summary as Record<string, unknown> | undefined) ?? {};

  const cards = [
    { label: 'Income', value: money(pnl?.income ?? summary.saleTotal) },
    { label: 'Purchases', value: money(pnl?.costs ?? summary.purchaseTotal) },
    { label: 'Expenses', value: money(pnl?.expenses ?? summary.expenseTotal) },
    { label: 'Cash P&L (income − purchases − expenses)', value: money(pnl?.result ?? summary.profitEstimate) },
    ...(pnl?.profitOnGoodsSold !== undefined
      ? [
          { label: 'Cost of goods sold', value: money(pnl.costOfGoodsSold) },
          { label: 'Profit on goods sold (income − cost of goods sold − expenses)', value: money(pnl.profitOnGoodsSold) },
        ]
      : []),
    { label: 'Customer due', value: money(summary.customerDue) },
    { label: 'Supplier due', value: money(summary.supplierDue) },
    { label: 'Stock value', value: money(summary.stockValue) },
    { label: 'Today bills', value: String(Number(summary.todaySaleCount ?? summary.saleCount ?? 0)) },
    { label: 'Today sales', value: money(summary.todaySaleTotal ?? summary.saleTotal) },
  ];

  return (
    <div className="mart-page mod-page mart-page--fill">
      <div className="mod-head">
        <div className="mod-head__title">
          <h2>Reports</h2>
          <span className="mod-pill">This month · day close</span>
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
      {loading && !data ? <MartLoader label="Loading reports…" /> : null}

      {!loading || data ? (
        <div className="mod-kpi-row" style={{ overflow: 'auto' }}>
          {cards.map((c) => (
            <div key={c.label} className="mod-kpi">
              <span>{c.label}</span>
              <strong>{c.value}</strong>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
