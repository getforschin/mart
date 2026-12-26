import { useCallback, useEffect, useState } from 'react';
import { useDataPort } from '../context';
import { formatDateTimeDisplay } from '../dateFormat';
import { printSavedSale } from '../printSavedSale';
import { saleLinePaidRate } from '../salesNet';
import type { MartSaleRow } from '../types';

type RecentMode = 'bills' | 'invoice';

const RECENT_BILLS_LIMIT = 10;

function money(value: number): string {
  return `₹${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function newestFirst(rows: MartSaleRow[]): MartSaleRow[] {
  return [...rows].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

interface RecentBillsDialogProps {
  mode: RecentMode;
  onClose: () => void;
  /** Override printing (e.g. POS thermal printer). Defaults to the browser print dialog. */
  onPrintSale?: (sale: MartSaleRow) => Promise<void>;
}

export function RecentBillsDialog({ mode, onClose, onPrintSale }: RecentBillsDialogProps): JSX.Element {
  const port = useDataPort();
  const [rows, setRows] = useState<MartSaleRow[]>([]);
  const [detail, setDetail] = useState<MartSaleRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const openSale = useCallback(
    async (row: MartSaleRow): Promise<void> => {
      setError(null);
      setNotice(null);
      try {
        const full = row.items?.length || !port.getSale ? row : await port.getSale(row.id);
        setDetail(full);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to open bill');
      }
    },
    [port],
  );

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const limit = mode === 'invoice' ? 1 : RECENT_BILLS_LIMIT;
      const list = await port.listSales({ limit, sortBy: 'createdAt', sortDir: 'desc' });
      const latest = newestFirst(list).slice(0, limit);
      setRows(latest);
      setDetail(null);
      if (mode === 'invoice' && latest[0]) await openSale(latest[0]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bills');
    } finally {
      setLoading(false);
    }
  }, [mode, port, openSale]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const printSale = async (sale: MartSaleRow): Promise<void> => {
    setPrinting(true);
    setError(null);
    setNotice(null);
    try {
      if (onPrintSale) {
        await onPrintSale(sale);
        setNotice(`Sent ${sale.invoiceNumber ?? sale.id.slice(0, 8)} to the printer`);
      } else {
        const opened = await printSavedSale(port, sale);
        if (!opened) setError('Could not open the print dialog — try Print again');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Print failed');
    } finally {
      setPrinting(false);
    }
  };

  const title = mode === 'invoice' ? 'Last invoice' : 'Last bills';

  return (
    <div className="recent-bills__overlay" role="presentation" onClick={onClose}>
      <div
        className="recent-bills"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="recent-bills__head">
          <h3>{title}</h3>
          <div className="recent-bills__head-actions">
            <button type="button" className="mart-btn mart-btn--ghost mart-btn--sm" onClick={() => void load()} disabled={loading}>
              Refresh
            </button>
            <button type="button" className="mart-btn mart-btn--ghost mart-btn--sm" onClick={onClose}>
              Close
            </button>
          </div>
        </header>

        {error ? <p className="mart-error">{error}</p> : null}
        {notice ? <p className="recent-bills__notice">{notice}</p> : null}
        {loading ? <p className="mart-muted">Loading…</p> : null}
        {!loading && rows.length === 0 ? <p className="mart-muted">No bills yet.</p> : null}

        {mode === 'bills' && rows.length > 0 ? (
          <div className="recent-bills__table-wrap">
            <table className="mart-table recent-bills__table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Time</th>
                  <th>Customer</th>
                  <th>Pay</th>
                  <th>Amount</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className={detail?.id === row.id ? 'sales-row--active' : undefined}
                    onClick={() => void openSale(row)}
                  >
                    <td>{row.invoiceNumber ?? row.id.slice(0, 8)}</td>
                    <td>{formatDateTimeDisplay(row.createdAt)}</td>
                    <td>{row.customerName ?? '—'}</td>
                    <td>{row.paymentChannel}</td>
                    <td>{money(row.finalPayable)}</td>
                    <td>
                      <button
                        type="button"
                        className="mart-btn mart-btn--ghost mart-btn--sm"
                        disabled={printing}
                        onClick={(e) => {
                          e.stopPropagation();
                          void (async () => {
                            if (row.items?.length || !port.getSale) {
                              await printSale(row);
                              return;
                            }
                            try {
                              await printSale(await port.getSale(row.id));
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Failed to open bill');
                            }
                          })();
                        }}
                      >
                        Print
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {detail ? (
          <section className="recent-bills__detail">
            <div className="recent-bills__detail-head">
              <div>
                <strong>{detail.invoiceNumber ?? detail.id.slice(0, 8)}</strong>
                <p className="mart-muted">
                  {formatDateTimeDisplay(detail.createdAt)} · {detail.customerName ?? 'Walk-in'}
                  {detail.customerMobile ? ` · ${detail.customerMobile}` : ''}
                  {detail.saleType ? ` · ${detail.saleType.replace('_', ' ')}` : ''} · {detail.paymentChannel}
                </p>
              </div>
              <button
                type="button"
                className="mart-btn mart-btn--sm"
                disabled={printing}
                onClick={() => void printSale(detail)}
              >
                {printing ? 'Printing…' : 'Print invoice'}
              </button>
            </div>
            <div className="recent-bills__table-wrap">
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
                      <td>{line.productName || line.productId.slice(0, 8)}</td>
                      <td>{line.quantity}</td>
                      <td>{money(saleLinePaidRate(line))}</td>
                      <td>{money(line.netAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="recent-bills__total">
              Total <strong>{money(detail.finalPayable)}</strong>
            </p>
          </section>
        ) : null}
      </div>
    </div>
  );
}

interface RecentBillsButtonsProps {
  onPrintSale?: (sale: MartSaleRow) => Promise<void>;
}

/** "Last bills" / "Last invoice" shortcuts for the billing screen. */
export function RecentBillsButtons({ onPrintSale }: RecentBillsButtonsProps): JSX.Element {
  const [mode, setMode] = useState<RecentMode | null>(null);
  return (
    <>
      <div className="recent-bills__buttons" role="group" aria-label="Previous bills">
        <button type="button" className="recent-bills__btn" onClick={() => setMode('bills')}>
          Last bills
        </button>
        <button type="button" className="recent-bills__btn" onClick={() => setMode('invoice')}>
          Last invoice
        </button>
      </div>
      {mode ? <RecentBillsDialog mode={mode} onClose={() => setMode(null)} onPrintSale={onPrintSale} /> : null}
    </>
  );
}
