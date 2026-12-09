import { useEffect, useMemo, useState } from 'react';
import { useBillingAmend } from '../billingAmendContext';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import type { MartSaleEditLog, MartSaleRow } from '../types';

function money(value: number): string {
  return `₹${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function todayLocal(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function canManageSales(role?: string): boolean {
  return role === 'STORE_MANAGER' || role === 'MART_ADMIN' || role === 'SUPERADMIN';
}

export function SalesPage(): JSX.Element {
  const port = useDataPort();
  const { startAmend } = useBillingAmend();
  const [rows, setRows] = useState<MartSaleRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<string | undefined>();

  const [fromDate, setFromDate] = useState(todayLocal());
  const [toDate, setToDate] = useState(todayLocal());
  const [fromTime, setFromTime] = useState('00:00');
  const [toTime, setToTime] = useState('23:59');
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'createdAt' | 'finalPayable' | 'invoiceNumber'>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<MartSaleRow | null>(null);
  const [editLog, setEditLog] = useState<MartSaleEditLog[]>([]);

  const manager = canManageSales(role);

  const load = async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const session = await port.getSessionInfo();
      setRole(session?.role);
      const from = `${fromDate}T${fromTime}:00.000`;
      const to = `${toDate}T${toTime}:59.999`;
      const list = await port.listSales({
        limit: 5000,
        from,
        to,
        query: query.trim() || undefined,
        sortBy,
        sortDir,
      });
      setRows(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sales');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [port, fromDate, toDate, fromTime, toTime, sortBy, sortDir]);

  const stats = useMemo(() => {
    const total = rows.reduce((s, r) => s + Number(r.finalPayable || 0), 0);
    const pending = rows.filter((r) => r.isSynced === 0).length;
    return { count: rows.length, total, pending };
  }, [rows]);

  const openDetail = async (id: string): Promise<void> => {
    setSelectedId(id);
    setError(null);
    try {
      const sale = port.getSale ? await port.getSale(id) : rows.find((r) => r.id === id) ?? null;
      if (!sale) throw new Error('Sale not found');
      setDetail(sale);
      if (port.listSaleEditLog) {
        setEditLog(await port.listSaleEditLog(id));
      } else {
        setEditLog([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open sale');
    }
  };

  const amendSale = (): void => {
    if (!detail) return;
    startAmend({
      invoiceId: detail.id,
      invoiceNumber: detail.invoiceNumber ?? null,
    });
  };

  const filteredQueryHint = query.trim()
    ? rows.filter((r) => {
        const hay = `${r.invoiceNumber ?? ''} ${r.customerName ?? ''} ${r.customerMobile ?? ''}`.toLowerCase();
        return hay.includes(query.trim().toLowerCase());
      })
    : rows;

  return (
    <div className="mart-page sales-page">
      <div className="sales-toolbar">
        <h2 className="sales-toolbar__title">Sales</h2>
        <span className="sales-pill">
          {stats.count} bills · {money(stats.total)}
          {stats.pending > 0 ? ` · ${stats.pending} pending` : ''}
        </span>
        <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} aria-label="From date" />
        <input type="time" value={fromTime} onChange={(e) => setFromTime(e.target.value)} aria-label="From time" />
        <span className="sales-toolbar__sep">–</span>
        <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} aria-label="To date" />
        <input type="time" value={toTime} onChange={(e) => setToTime(e.target.value)} aria-label="To time" />
        <select
          value={`${sortBy}:${sortDir}`}
          aria-label="Sort"
          onChange={(e) => {
            const [by, dir] = e.target.value.split(':') as [
              'createdAt' | 'finalPayable' | 'invoiceNumber',
              'asc' | 'desc',
            ];
            setSortBy(by);
            setSortDir(dir);
          }}
        >
          <option value="createdAt:desc">Newest</option>
          <option value="createdAt:asc">Oldest</option>
          <option value="finalPayable:desc">Amount ↓</option>
          <option value="finalPayable:asc">Amount ↑</option>
          <option value="invoiceNumber:asc">Invoice A–Z</option>
          <option value="invoiceNumber:desc">Invoice Z–A</option>
        </select>
        <input
          className="sales-toolbar__search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Invoice / customer / mobile"
          onKeyDown={(e) => {
            if (e.key === 'Enter') void load();
          }}
        />
        <button type="button" className="mart-btn mart-btn--sm" onClick={() => void load()} disabled={loading}>
          {loading ? <MartLoader variant="inline" label="Apply" /> : 'Apply'}
        </button>
        <button
          type="button"
          className="mart-btn mart-btn--ghost mart-btn--sm"
          onClick={() => {
            setFromDate(todayLocal());
            setToDate(todayLocal());
            setFromTime('00:00');
            setToTime('23:59');
            setQuery('');
          }}
        >
          Today
        </button>
      </div>

      {error ? <p className="mart-error">{error}</p> : null}

      <div className={`sales-layout ${selectedId ? 'sales-layout--split' : ''}`}>
        <div className="mart-table-wrap sales-table-wrap">
          <table className="mart-table sales-table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Customer</th>
                <th>Type</th>
                <th>Amount</th>
                <th>Pay</th>
                <th>When</th>
                <th>Sync</th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <MartLoader variant="inline" label="Loading sales…" />
                  </td>
                </tr>
              ) : null}
              {!loading || rows.length > 0
                ? filteredQueryHint.map((row) => (
                    <tr
                      key={row.id}
                      className={selectedId === row.id ? 'sales-row--active' : undefined}
                      onClick={() => void openDetail(row.id)}
                    >
                      <td>{row.invoiceNumber ?? row.id.slice(0, 8)}</td>
                      <td>{row.customerName ?? '—'}</td>
                      <td>{row.saleType?.replace('_', ' ') ?? '—'}</td>
                      <td>{money(row.finalPayable)}</td>
                      <td>{row.paymentChannel}</td>
                      <td>{String(row.createdAt).replace('T', ' ').slice(0, 19)}</td>
                      <td>
                        {row.isSynced === 0 ? (
                          <span className="mart-badge mart-badge--warn">Pending</span>
                        ) : (
                          <span className="mart-badge">Synced</span>
                        )}
                      </td>
                    </tr>
                  ))
                : null}
              {!loading && filteredQueryHint.length === 0 ? (
                <tr>
                  <td colSpan={7} className="mart-muted">
                    No sales in this range.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        {detail ? (
          <aside className="sales-detail">
            <div className="sales-detail__head">
              <div>
                <h3>{detail.invoiceNumber ?? detail.id.slice(0, 8)}</h3>
                <p className="mart-muted">
                  {money(detail.finalPayable)} · {detail.paymentChannel}
                  {' · '}
                  {String(detail.createdAt).replace('T', ' ').slice(0, 16)}
                  {detail.amendVersion ? ` · edit #${detail.amendVersion}` : ''}
                </p>
                <p className="mart-muted">
                  {detail.customerName ?? 'Walk-in'}
                  {detail.customerMobile ? ` · ${detail.customerMobile}` : ''}
                  {detail.saleType ? ` · ${detail.saleType.replace('_', ' ')}` : ''}
                </p>
              </div>
              <div className="sales-detail__actions">
                {manager && detail.status === 'COMPLETED' ? (
                  <button type="button" className="mart-btn mart-btn--sm" onClick={amendSale}>
                    Amend in Billing
                  </button>
                ) : null}
                <button
                  type="button"
                  className="mart-btn mart-btn--ghost mart-btn--sm"
                  onClick={() => {
                    setSelectedId(null);
                    setDetail(null);
                  }}
                >
                  Close
                </button>
              </div>
            </div>

            <div className="mart-table-wrap">
              <table className="mart-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Qty</th>
                    <th>Rate</th>
                    <th>Net</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail.items ?? []).map((line) => (
                    <tr key={line.lineId}>
                      <td>
                        <div>{line.productName || line.productId.slice(0, 8)}</div>
                        <div className="mart-muted">{line.batchNumber || line.barcode || ''}</div>
                      </td>
                      <td>{line.quantity}</td>
                      <td>{money(line.unitPrice)}</td>
                      <td>{money(line.netAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="sales-edit-log">
              <h4>Edit history</h4>
              {editLog.length > 0 ? (
                <ul>
                  {editLog.map((entry) => (
                    <li key={entry.id}>
                      {String(entry.editedAt).replace('T', ' ').slice(0, 19)} · {entry.editedByName}
                      {entry.remark ? ` — ${entry.remark}` : ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mart-muted">No amendments yet. Manager amendments open in Billing and are logged here.</p>
              )}
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
