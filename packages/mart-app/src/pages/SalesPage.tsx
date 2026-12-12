import { useEffect, useMemo, useState } from 'react';
import { useBillingAmend } from '../billingAmendContext';
import { MartLoader } from '../components/MartLoader';
import { SortableTh, compareSortable, nextSortState, type SortDir } from '../components/SortableTh';
import { useDataPort } from '../context';
import { formatDateDisplay, formatDateTimeDisplay } from '../dateFormat';
import { printWebReceipt } from '../printReceipt';
import { DEFAULT_RECEIPT_FORMAT_SETTINGS, type ReceiptFormatSettings } from '../receiptFormatTypes';
import { buildReceiptInputFromSale } from '../saleReceipt';
import { saleLinePaidRate } from '../salesNet';
import type { MartSaleEditLog, MartSaleRow } from '../types';

type SalesView = 'range' | 'lastBills' | 'lastInvoice';

const LAST_BILLS_OPTIONS = [10, 25, 50] as const;

type SalesSortKey = 'invoice' | 'customer' | 'type' | 'amount' | 'pay' | 'when' | 'sync';

interface SalesColumnFilters {
  invoice: string;
  customer: string;
  type: string;
  amount: string;
  pay: string;
  when: string;
  sync: string;
}

const EMPTY_SALES_FILTERS: SalesColumnFilters = {
  invoice: '',
  customer: '',
  type: '',
  amount: '',
  pay: '',
  when: '',
  sync: '',
};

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

function shiftDate(base: string, days: number): string {
  const d = new Date(`${base}T12:00:00`);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function monthStart(base: string): string {
  const d = new Date(`${base}T12:00:00`);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

function canManageSales(role?: string): boolean {
  return role === 'STORE_MANAGER' || role === 'MART_ADMIN' || role === 'SUPERADMIN';
}

function formatRangeLabel(fromDate: string, toDate: string, fromTime: string, toTime: string): string {
  const from = formatDateDisplay(fromDate, fromDate);
  const to = formatDateDisplay(toDate, toDate);
  if (fromDate === toDate) {
    return `${from} · ${fromTime}–${toTime}`;
  }
  return `${from} ${fromTime} → ${to} ${toTime}`;
}

export function SalesPage(): JSX.Element {
  const port = useDataPort();
  const { startAmend, startReturn } = useBillingAmend();
  const [rows, setRows] = useState<MartSaleRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<string | undefined>();
  const [view, setView] = useState<SalesView>('range');
  const [lastBillsCount, setLastBillsCount] = useState<number>(10);
  const [printing, setPrinting] = useState(false);

  const [fromDate, setFromDate] = useState(todayLocal());
  const [toDate, setToDate] = useState(todayLocal());
  const [fromTime, setFromTime] = useState('00:00');
  const [toTime, setToTime] = useState('23:59');
  const [query, setQuery] = useState('');
  const [columnFilters, setColumnFilters] = useState<SalesColumnFilters>(EMPTY_SALES_FILTERS);
  const [sortKey, setSortKey] = useState<SalesSortKey>('when');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [serverSortBy, setServerSortBy] = useState<'createdAt' | 'finalPayable' | 'invoiceNumber'>('createdAt');
  const [serverSortDir, setServerSortDir] = useState<'asc' | 'desc'>('desc');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<MartSaleRow | null>(null);
  const [editLog, setEditLog] = useState<MartSaleEditLog[]>([]);

  const manager = canManageSales(role);
  const today = todayLocal();

  const load = async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const session = await port.getSessionInfo();
      setRole(session?.role);
      if (view !== 'range') {
        const count = view === 'lastInvoice' ? 1 : lastBillsCount;
        const list = await port.listSales({
          limit: count,
          sortBy: 'createdAt',
          sortDir: 'desc',
        });
        const latest = [...list]
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .slice(0, count);
        setRows(latest);
        if (view === 'lastInvoice') {
          if (latest[0]) {
            await openDetail(latest[0].id);
          } else {
            setSelectedId(null);
            setDetail(null);
          }
        }
        return;
      }
      const from = `${fromDate}T${fromTime}:00.000`;
      const to = `${toDate}T${toTime}:59.999`;
      const list = await port.listSales({
        limit: 5000,
        from,
        to,
        query: query.trim() || undefined,
        sortBy: serverSortBy,
        sortDir: serverSortDir,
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
  }, [port, fromDate, toDate, fromTime, toTime, serverSortBy, serverSortDir, view, lastBillsCount]);

  const showView = (next: SalesView): void => {
    setSelectedId(null);
    setDetail(null);
    setEditLog([]);
    setQuery('');
    setColumnFilters(EMPTY_SALES_FILTERS);
    if (next !== 'range') {
      setSortKey('when');
      setSortDir('desc');
    }
    if (next === view) {
      void load();
      return;
    }
    setView(next);
  };

  const printInvoice = async (): Promise<void> => {
    if (!detail) return;
    setPrinting(true);
    setError(null);
    try {
      let format: ReceiptFormatSettings = DEFAULT_RECEIPT_FORMAT_SETTINGS;
      try {
        if (port.getReceiptPrintSettings) format = await port.getReceiptPrintSettings();
      } catch {
        /* fall back to default format */
      }
      const session = await port.getSessionInfo().catch(() => null);
      const shopName = format.shopProfile.legalName.trim() || session?.facilityName || 'CNP Mart';
      const printed = printWebReceipt(buildReceiptInputFromSale(detail, shopName), format);
      if (!printed) setError('Could not open the print dialog — try Print again');
    } finally {
      setPrinting(false);
    }
  };

  const applyPreset = (preset: 'today' | 'yesterday' | '7d' | 'month'): void => {
    setView('range');
    const now = todayLocal();
    if (preset === 'today') {
      setFromDate(now);
      setToDate(now);
    } else if (preset === 'yesterday') {
      const y = shiftDate(now, -1);
      setFromDate(y);
      setToDate(y);
    } else if (preset === '7d') {
      setFromDate(shiftDate(now, -6));
      setToDate(now);
    } else {
      setFromDate(monthStart(now));
      setToDate(now);
    }
    setFromTime('00:00');
    setToTime('23:59');
    setQuery('');
    setColumnFilters(EMPTY_SALES_FILTERS);
  };

  const activeColumnFilters = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(columnFilters).map(([key, value]) => [key, value.trim().toLowerCase()]),
      ) as Record<keyof SalesColumnFilters, string>,
    [columnFilters],
  );
  const hasColumnFilters = Object.values(columnFilters).some((v) => v.trim());

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      const fields = {
        invoice: row.invoiceNumber ?? row.id.slice(0, 8),
        customer: `${row.customerName ?? ''} ${row.customerMobile ?? ''}`,
        type: row.saleType?.replace('_', ' ') ?? '',
        amount: String(row.finalPayable ?? 0),
        pay: row.paymentChannel ?? '',
        when: formatDateTimeDisplay(row.createdAt),
        sync: row.isSynced === 0 ? 'pending' : 'synced',
      };
      if (q) {
        const hay = Object.values(fields).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      for (const key of Object.keys(activeColumnFilters) as Array<keyof SalesColumnFilters>) {
        const needle = activeColumnFilters[key];
        if (!needle) continue;
        if (!fields[key].toLowerCase().includes(needle)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortKey === 'amount') return compareSortable(Number(a.finalPayable || 0), Number(b.finalPayable || 0), sortDir);
      if (sortKey === 'when') {
        return compareSortable(new Date(a.createdAt).getTime(), new Date(b.createdAt).getTime(), sortDir);
      }
      if (sortKey === 'sync') {
        return compareSortable(a.isSynced === 0 ? 0 : 1, b.isSynced === 0 ? 0 : 1, sortDir);
      }
      if (sortKey === 'invoice') {
        return compareSortable(a.invoiceNumber ?? a.id, b.invoiceNumber ?? b.id, sortDir);
      }
      if (sortKey === 'customer') {
        return compareSortable(a.customerName ?? '', b.customerName ?? '', sortDir);
      }
      if (sortKey === 'type') {
        return compareSortable(a.saleType ?? '', b.saleType ?? '', sortDir);
      }
      return compareSortable(a.paymentChannel ?? '', b.paymentChannel ?? '', sortDir);
    });
  }, [rows, query, activeColumnFilters, sortKey, sortDir]);

  const stats = useMemo(() => {
    const total = visibleRows.reduce((s, r) => {
      const amount = Number(r.finalPayable || 0);
      return s + (r.saleType === 'RETURN' ? -amount : amount);
    }, 0);
    const pending = visibleRows.filter((r) => r.isSynced === 0).length;
    return { count: visibleRows.length, total, pending, loaded: rows.length };
  }, [visibleRows, rows.length]);

  const toggleSort = (key: string): void => {
    const next = nextSortState(
      sortKey,
      sortDir,
      key as SalesSortKey,
      key === 'amount' || key === 'when' ? 'desc' : 'asc',
    );
    setSortKey(next.key);
    setSortDir(next.dir);
    if (next.key === 'when') {
      setServerSortBy('createdAt');
      setServerSortDir(next.dir);
    } else if (next.key === 'amount') {
      setServerSortBy('finalPayable');
      setServerSortDir(next.dir);
    } else if (next.key === 'invoice') {
      setServerSortBy('invoiceNumber');
      setServerSortDir(next.dir);
    }
  };

  const setColumnFilter = <K extends keyof SalesColumnFilters>(key: K, value: string): void => {
    setColumnFilters((prev) => ({ ...prev, [key]: value }));
  };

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

  const canReturnSale = (sale: MartSaleRow | null): boolean =>
    Boolean(sale && sale.status === 'COMPLETED' && sale.saleType !== 'RETURN');

  const amendSale = (): void => {
    if (!detail) return;
    startAmend({
      invoiceId: detail.id,
      invoiceNumber: detail.invoiceNumber ?? null,
    });
  };

  const returnSale = (): void => {
    if (!canReturnSale(detail) || !detail) return;
    startReturn({
      invoiceId: detail.id,
      invoiceNumber: detail.invoiceNumber ?? null,
    });
  };

  const activePreset =
    fromTime === '00:00' && toTime === '23:59'
      ? fromDate === toDate && fromDate === today
        ? 'today'
        : fromDate === toDate && fromDate === shiftDate(today, -1)
          ? 'yesterday'
          : fromDate === shiftDate(today, -6) && toDate === today
            ? '7d'
            : fromDate === monthStart(today) && toDate === today
              ? 'month'
              : null
      : null;

  return (
    <div className="mart-page sales-page">
      <div className="sales-toolbar">
        <h2 className="sales-toolbar__title">Sales</h2>
        <span className="sales-pill">
          {loading ? (
            <MartLoader variant="inline" label="Loading…" />
          ) : (
            `${stats.count} bills · ${money(stats.total)}${stats.pending > 0 ? ` · ${stats.pending} pending` : ''}`
          )}
        </span>
        <input
          className="sales-toolbar__search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search invoice / customer / mobile / pay…"
          aria-label="Search sales"
        />
        {(query.trim() || hasColumnFilters) && (
          <button
            type="button"
            className="mart-btn mart-btn--ghost mart-btn--sm"
            onClick={() => {
              setQuery('');
              setColumnFilters(EMPTY_SALES_FILTERS);
            }}
          >
            Clear filters
          </button>
        )}
        <button type="button" className="mart-btn mart-btn--ghost mart-btn--sm" onClick={() => void load()} disabled={loading}>
          Refresh
        </button>
      </div>

      <div className="sales-views" role="group" aria-label="Sales views">
        <button
          type="button"
          className={`sales-range__chip ${view === 'range' ? 'is-active' : ''}`}
          onClick={() => showView('range')}
        >
          Sales by date
        </button>
        <button
          type="button"
          className={`sales-range__chip ${view === 'lastBills' ? 'is-active' : ''}`}
          onClick={() => showView('lastBills')}
        >
          Last bills
        </button>
        <button
          type="button"
          className={`sales-range__chip ${view === 'lastInvoice' ? 'is-active' : ''}`}
          onClick={() => showView('lastInvoice')}
        >
          Last invoice
        </button>
        {view === 'lastBills' ? (
          <label className="sales-views__count">
            Show
            <select
              value={lastBillsCount}
              onChange={(e) => setLastBillsCount(Number(e.target.value))}
              aria-label="Number of last bills"
            >
              {LAST_BILLS_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            bills
          </label>
        ) : null}
      </div>

      {view === 'range' ? (
      <section className="sales-range" aria-label="Date range">
        <div className="sales-range__presets" role="group" aria-label="Quick ranges">
          {(
            [
              ['today', 'Today'],
              ['yesterday', 'Yesterday'],
              ['7d', 'Last 7 days'],
              ['month', 'This month'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`sales-range__chip ${activePreset === id ? 'is-active' : ''}`}
              onClick={() => applyPreset(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="sales-range__editor">
          <div className="sales-range__side">
            <span className="sales-range__label">From</span>
            <div className="sales-range__fields">
              <input
                type="date"
                value={fromDate}
                max={toDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="From date"
              />
              <input
                type="time"
                value={fromTime}
                onChange={(e) => setFromTime(e.target.value)}
                aria-label="From time"
              />
            </div>
          </div>
          <div className="sales-range__connector" aria-hidden>
            →
          </div>
          <div className="sales-range__side">
            <span className="sales-range__label">To</span>
            <div className="sales-range__fields">
              <input
                type="date"
                value={toDate}
                min={fromDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="To date"
              />
              <input type="time" value={toTime} onChange={(e) => setToTime(e.target.value)} aria-label="To time" />
            </div>
          </div>
        </div>

        <p className="sales-range__summary mart-muted">
          Showing {formatRangeLabel(fromDate, toDate, fromTime, toTime)}
          {query.trim() || hasColumnFilters ? ` · ${stats.count} of ${stats.loaded} loaded` : ''}
        </p>
      </section>
      ) : (
        <p className="sales-range__summary mart-muted">
          {view === 'lastInvoice'
            ? 'Most recent invoice — review it and use Print if the receipt was missed.'
            : `Latest ${lastBillsCount} bills, newest first.`}
        </p>
      )}

      {error ? <p className="mart-error">{error}</p> : null}

      <div className={`sales-layout ${selectedId ? 'sales-layout--split' : ''}`}>
        <div className="mart-table-wrap sales-table-wrap">
          <table className="mart-table sales-table">
            <thead>
              <tr>
                <SortableTh label="Invoice" sortKey="invoice" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                <SortableTh label="Customer" sortKey="customer" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                <SortableTh label="Type" sortKey="type" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                <SortableTh label="Amount" sortKey="amount" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                <SortableTh label="Pay" sortKey="pay" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                <SortableTh label="When" sortKey="when" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                <SortableTh label="Sync" sortKey="sync" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
              </tr>
              <tr className="mart-col-filters">
                <th>
                  <input
                    className="mart-input mart-col-filter"
                    placeholder="Filter invoice"
                    value={columnFilters.invoice}
                    onChange={(e) => setColumnFilter('invoice', e.target.value)}
                    aria-label="Filter by invoice"
                  />
                </th>
                <th>
                  <input
                    className="mart-input mart-col-filter"
                    placeholder="Filter customer"
                    value={columnFilters.customer}
                    onChange={(e) => setColumnFilter('customer', e.target.value)}
                    aria-label="Filter by customer"
                  />
                </th>
                <th>
                  <input
                    className="mart-input mart-col-filter"
                    placeholder="Filter type"
                    value={columnFilters.type}
                    onChange={(e) => setColumnFilter('type', e.target.value)}
                    aria-label="Filter by type"
                  />
                </th>
                <th>
                  <input
                    className="mart-input mart-col-filter"
                    placeholder="Filter amount"
                    value={columnFilters.amount}
                    onChange={(e) => setColumnFilter('amount', e.target.value)}
                    aria-label="Filter by amount"
                  />
                </th>
                <th>
                  <input
                    className="mart-input mart-col-filter"
                    placeholder="Filter pay"
                    value={columnFilters.pay}
                    onChange={(e) => setColumnFilter('pay', e.target.value)}
                    aria-label="Filter by payment"
                  />
                </th>
                <th>
                  <input
                    className="mart-input mart-col-filter"
                    placeholder="Filter when"
                    value={columnFilters.when}
                    onChange={(e) => setColumnFilter('when', e.target.value)}
                    aria-label="Filter by when"
                  />
                </th>
                <th>
                  <input
                    className="mart-input mart-col-filter"
                    placeholder="synced / pending"
                    value={columnFilters.sync}
                    onChange={(e) => setColumnFilter('sync', e.target.value)}
                    aria-label="Filter by sync"
                  />
                </th>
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
                ? visibleRows.map((row) => (
                    <tr
                      key={row.id}
                      className={selectedId === row.id ? 'sales-row--active' : undefined}
                      onClick={() => void openDetail(row.id)}
                    >
                      <td>{row.invoiceNumber ?? row.id.slice(0, 8)}</td>
                      <td>{row.customerName ?? '—'}</td>
                      <td>{row.saleType?.replace('_', ' ') ?? '—'}</td>
                      <td>
                        {money(row.netPayable ?? row.finalPayable)}
                        {row.linkedReturnTotal && row.linkedReturnTotal > 0 ? (
                          <div className="mart-muted" style={{ fontSize: '0.85em' }}>
                            gross {money(row.finalPayable)} − ret {money(row.linkedReturnTotal)}
                          </div>
                        ) : null}
                      </td>
                      <td>{row.paymentChannel}</td>
                      <td>{formatDateTimeDisplay(row.createdAt)}</td>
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
              {!loading && visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="mart-muted">
                    {view === 'range' ? 'No sales in this range.' : 'No bills yet.'}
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
                  Net {money(detail.netPayable ?? detail.finalPayable)}
                  {detail.linkedReturnTotal && detail.linkedReturnTotal > 0
                    ? ` (gross ${money(detail.finalPayable)} − returns ${money(detail.linkedReturnTotal)})`
                    : ` · ${money(detail.finalPayable)}`}
                  {' · '}
                  {detail.paymentChannel}
                  {' · '}
                  {formatDateTimeDisplay(detail.createdAt)}
                  {detail.amendVersion ? ` · edit #${detail.amendVersion}` : ''}
                </p>
                <p className="mart-muted">
                  {detail.customerName ?? 'Walk-in'}
                  {detail.customerMobile ? ` · ${detail.customerMobile}` : ''}
                  {detail.saleType ? ` · ${detail.saleType.replace('_', ' ')}` : ''}
                  {detail.returnOfInvoiceId
                    ? ` · against ${detail.returnOfInvoiceId.slice(0, 8)}`
                    : ''}
                  {detail.status ? ` · ${detail.status}` : ''}
                </p>
              </div>
              <div className="sales-detail__actions">
                <button
                  type="button"
                  className="mart-btn mart-btn--sm"
                  onClick={() => void printInvoice()}
                  disabled={printing}
                >
                  {printing ? 'Preparing…' : 'Print invoice'}
                </button>
                {manager && detail.status === 'COMPLETED' ? (
                  <button type="button" className="mart-btn mart-btn--sm" onClick={amendSale}>
                    Amend in Billing
                  </button>
                ) : null}
                {canReturnSale(detail) ? (
                  <button type="button" className="mart-btn mart-btn--sm" onClick={returnSale}>
                    Return in Billing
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
                  {(detail.items ?? []).map((line) => {
                    const meta = [line.batchNumber, line.barcode].filter(Boolean).join(' · ');
                    return (
                      <tr key={line.lineId}>
                        <td>
                          <div>{line.productName || line.productId.slice(0, 8)}</div>
                          {meta ? <div className="mart-muted">{meta}</div> : null}
                        </td>
                        <td>{line.quantity}</td>
                        <td>{money(saleLinePaidRate(line))}</td>
                        <td>{money(line.netAmount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="sales-edit-log">
              <h4>Edit history</h4>
              {editLog.length > 0 ? (
                <ul>
                  {editLog.map((entry) => (
                    <li key={entry.id}>
                      {formatDateTimeDisplay(entry.editedAt)} · {entry.editedByName}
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
