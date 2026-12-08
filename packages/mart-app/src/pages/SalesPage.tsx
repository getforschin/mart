import { useEffect, useMemo, useState } from 'react';
import { useDataPort } from '../context';
import type { EditSaleInput, MartSaleEditLog, MartSaleLine, MartSaleRow } from '../types';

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

type EditLine = MartSaleLine & { key: string };

export function SalesPage(): JSX.Element {
  const port = useDataPort();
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
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [editSaleType, setEditSaleType] = useState<'CASH_SALE' | 'CREDIT_SALE' | 'RETURN'>('CASH_SALE');
  const [editPay, setEditPay] = useState('CASH');
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerMobile, setEditCustomerMobile] = useState('');
  const [editCustomerId, setEditCustomerId] = useState<string | undefined>();
  const [editRemark, setEditRemark] = useState('');
  const [editBillDisc, setEditBillDisc] = useState(0);
  const [editLines, setEditLines] = useState<EditLine[]>([]);
  const [scan, setScan] = useState('');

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
    setEditing(false);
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

  const startEdit = (): void => {
    if (!detail) return;
    setEditing(true);
    setEditSaleType((detail.saleType as 'CASH_SALE' | 'CREDIT_SALE' | 'RETURN') || 'CASH_SALE');
    setEditPay(detail.paymentChannel || 'CASH');
    setEditCustomerName(detail.customerName || '');
    setEditCustomerMobile(detail.customerMobile || '');
    setEditCustomerId(detail.customerId);
    setEditRemark('');
    setEditBillDisc(Number(detail.billDiscountPercent || 0));
    setEditLines(
      (detail.items ?? []).map((line, i) => ({
        ...line,
        key: line.lineId || `edit-${i}`,
      })),
    );
  };

  const updateLine = (key: string, patch: Partial<EditLine>): void => {
    setEditLines((prev) =>
      prev.map((line) => {
        if (line.key !== key) return line;
        const next = { ...line, ...patch };
        const qty = Math.max(1, Number(next.quantity) || 1);
        const unit = Number(next.unitPrice) || 0;
        const discPct = Math.max(0, Number(next.discountPercent) || 0);
        const discAmt = Math.round(((unit * qty * discPct) / 100) * 100) / 100;
        return {
          ...next,
          quantity: qty,
          unitPrice: unit,
          discountPercent: discPct,
          discountAmount: discAmt,
          netAmount: Math.round((unit * qty - discAmt) * 100) / 100,
        };
      }),
    );
  };

  const removeLine = (key: string): void => {
    setEditLines((prev) => prev.filter((l) => l.key !== key));
  };

  const addByBarcode = async (): Promise<void> => {
    const code = scan.trim();
    if (!code || !port.resolveBarcode) return;
    try {
      const resolution = await port.resolveBarcode(code);
      const lot = resolution.suggestedLot || resolution.candidateLots[0];
      if (!lot) throw new Error('No lot for barcode');
      setEditLines((prev) => {
        const existing = prev.find((l) => l.lotId === lot.id);
        if (existing) {
          return prev.map((l) =>
            l.lotId === lot.id
              ? {
                  ...l,
                  quantity: l.quantity + 1,
                  netAmount: Math.round((l.unitPrice * (l.quantity + 1) - (l.discountAmount || 0)) * 100) / 100,
                }
              : l,
          );
        }
        const unitPrice = lot.saleRate && lot.saleRate > 0 ? lot.saleRate : lot.mrp;
        return [
          ...prev,
          {
            key: `new-${lot.id}-${Date.now()}`,
            lineId: `new-${lot.id}-${Date.now()}`,
            productId: lot.productId,
            lotId: lot.id,
            productName: resolution.productName,
            batchNumber: lot.batchNumber,
            quantity: 1,
            unitPrice,
            mrp: lot.mrp,
            discountPercent: 0,
            discountAmount: 0,
            netAmount: unitPrice,
            barcode: code,
          },
        ];
      });
      setScan('');
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Barcode lookup failed');
    }
  };

  const saveEdit = async (): Promise<void> => {
    if (!detail || !port.editSale) {
      setError('Edit is not available');
      return;
    }
    if (editLines.length === 0) {
      setError('Keep at least one line item');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const input: EditSaleInput = {
        invoiceId: detail.id,
        saleType: editSaleType,
        paymentChannel: editSaleType === 'CREDIT_SALE' ? 'CREDIT' : editPay,
        customerName: editCustomerName || undefined,
        customerMobile: editCustomerMobile || undefined,
        customerId: editCustomerId,
        billDiscountPercent: editBillDisc,
        billDiscountAmount: 0,
        roundOff: detail.roundOff ?? 0,
        amountTendered: detail.amountTendered,
        remark: editRemark.trim() || undefined,
        items: editLines.map((l) => ({
          lineId: l.lineId.startsWith('new-') ? undefined : l.lineId,
          productId: l.productId,
          lotId: l.lotId,
          productName: l.productName,
          batchNumber: l.batchNumber,
          barcode: l.barcode,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          mrp: l.mrp,
          discountPercent: l.discountPercent,
          discountAmount: l.discountAmount,
          netAmount: l.netAmount,
        })),
      };
      const updated = await port.editSale(input);
      setEditing(false);
      setDetail(updated);
      await load();
      if (port.listSaleEditLog) {
        setEditLog(await port.listSaleEditLog(detail.id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const filteredQueryHint = query.trim()
    ? rows.filter((r) => {
        const hay = `${r.invoiceNumber ?? ''} ${r.customerName ?? ''} ${r.customerMobile ?? ''}`.toLowerCase();
        return hay.includes(query.trim().toLowerCase());
      })
    : rows;

  return (
    <div className="mart-page sales-page">
      <header className="cust-hero">
        <div>
          <p className="dash-kicker">Register</p>
          <h2>Sales</h2>
          <p className="lead">Filter by date/time, open a bill for detail, managers can amend with stock correction.</p>
        </div>
        <div className="mart-cards cust-stats">
          <div className="mart-card">
            <span>Bills</span>
            <strong>{stats.count}</strong>
          </div>
          <div className="mart-card">
            <span>Total</span>
            <strong>{money(stats.total)}</strong>
          </div>
          <div className="mart-card">
            <span>Unsynced</span>
            <strong>{stats.pending}</strong>
          </div>
        </div>
      </header>

      <div className="sales-filters">
        <label>
          From
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        </label>
        <label>
          Time
          <input type="time" value={fromTime} onChange={(e) => setFromTime(e.target.value)} />
        </label>
        <label>
          To
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </label>
        <label>
          Time
          <input type="time" value={toTime} onChange={(e) => setToTime(e.target.value)} />
        </label>
        <label>
          Sort
          <select
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [by, dir] = e.target.value.split(':') as [
                'createdAt' | 'finalPayable' | 'invoiceNumber',
                'asc' | 'desc',
              ];
              setSortBy(by);
              setSortDir(dir);
            }}
          >
            <option value="createdAt:desc">Newest first</option>
            <option value="createdAt:asc">Oldest first</option>
            <option value="finalPayable:desc">Amount high → low</option>
            <option value="finalPayable:asc">Amount low → high</option>
            <option value="invoiceNumber:asc">Invoice A → Z</option>
            <option value="invoiceNumber:desc">Invoice Z → A</option>
          </select>
        </label>
        <label className="sales-filters__search">
          Search
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Invoice, customer, mobile"
            onKeyDown={(e) => {
              if (e.key === 'Enter') void load();
            }}
          />
        </label>
        <button type="button" className="mart-btn" onClick={() => void load()} disabled={loading}>
          {loading ? 'Loading…' : 'Apply'}
        </button>
        <button
          type="button"
          className="mart-btn mart-btn--ghost"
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
        <div className="mart-table-wrap cust-table-wrap">
          <table className="mart-table">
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
              {filteredQueryHint.map((row) => (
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
              ))}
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
                <p className="dash-kicker">Sale detail</p>
                <h3>{detail.invoiceNumber ?? detail.id.slice(0, 8)}</h3>
                <p className="mart-muted">
                  {String(detail.createdAt).replace('T', ' ').slice(0, 19)}
                  {detail.cashierName ? ` · ${detail.cashierName}` : ''}
                  {detail.amendVersion ? ` · edit #${detail.amendVersion}` : ''}
                </p>
              </div>
              <div className="sales-detail__actions">
                {manager && !editing && detail.status === 'COMPLETED' && port.editSale ? (
                  <button type="button" className="mart-btn" onClick={startEdit}>
                    Edit
                  </button>
                ) : null}
                {editing ? (
                  <>
                    <button type="button" className="mart-btn" disabled={saving} onClick={() => void saveEdit()}>
                      {saving ? 'Saving…' : 'Save'}
                    </button>
                    <button
                      type="button"
                      className="mart-btn mart-btn--ghost"
                      disabled={saving}
                      onClick={() => setEditing(false)}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="mart-btn mart-btn--ghost"
                    onClick={() => {
                      setSelectedId(null);
                      setDetail(null);
                      setEditing(false);
                    }}
                  >
                    Close
                  </button>
                )}
              </div>
            </div>

            {!editing ? (
              <>
                <dl className="sales-meta">
                  <div>
                    <dt>Customer</dt>
                    <dd>
                      {detail.customerName ?? 'Walk-in'}
                      {detail.customerMobile ? ` · ${detail.customerMobile}` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt>Payment</dt>
                    <dd>
                      {detail.saleType?.replace('_', ' ')} · {detail.paymentChannel}
                    </dd>
                  </div>
                  <div>
                    <dt>Total</dt>
                    <dd>{money(detail.finalPayable)}</dd>
                  </div>
                </dl>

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

                {editLog.length > 0 ? (
                  <div className="sales-edit-log">
                    <h4>Edit history</h4>
                    <ul>
                      {editLog.map((entry) => (
                        <li key={entry.id}>
                          {String(entry.editedAt).replace('T', ' ').slice(0, 19)} · {entry.editedByName}
                          {entry.remark ? ` — ${entry.remark}` : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="sales-edit">
                <div className="sales-edit__grid">
                  <label>
                    Sale type
                    <select
                      value={editSaleType}
                      onChange={(e) => {
                        const next = e.target.value as 'CASH_SALE' | 'CREDIT_SALE' | 'RETURN';
                        setEditSaleType(next);
                        if (next === 'CREDIT_SALE') setEditPay('CREDIT');
                      }}
                    >
                      <option value="CASH_SALE">Cash sale</option>
                      <option value="CREDIT_SALE">Credit sale</option>
                      <option value="RETURN">Return</option>
                    </select>
                  </label>
                  <label>
                    Payment
                    <select
                      value={editPay}
                      disabled={editSaleType === 'CREDIT_SALE'}
                      onChange={(e) => setEditPay(e.target.value)}
                    >
                      {['CASH', 'CARD', 'UPI', 'WALLET', 'CREDIT', 'MIXED'].map((ch) => (
                        <option key={ch} value={ch}>
                          {ch}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Customer
                    <input value={editCustomerName} onChange={(e) => setEditCustomerName(e.target.value)} />
                  </label>
                  <label>
                    Mobile
                    <input value={editCustomerMobile} onChange={(e) => setEditCustomerMobile(e.target.value)} />
                  </label>
                  <label>
                    Bill discount %
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={editBillDisc}
                      onChange={(e) => setEditBillDisc(Number(e.target.value) || 0)}
                    />
                  </label>
                  <label className="sales-edit__span">
                    Remark
                    <input
                      value={editRemark}
                      onChange={(e) => setEditRemark(e.target.value)}
                      placeholder="Why was this bill changed?"
                    />
                  </label>
                </div>

                {port.resolveBarcode ? (
                  <div className="sales-edit__scan">
                    <input
                      value={scan}
                      onChange={(e) => setScan(e.target.value)}
                      placeholder="Scan / type barcode to add line"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void addByBarcode();
                        }
                      }}
                    />
                    <button type="button" className="mart-btn" onClick={() => void addByBarcode()}>
                      Add
                    </button>
                  </div>
                ) : null}

                <div className="mart-table-wrap">
                  <table className="mart-table">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Qty</th>
                        <th>Rate</th>
                        <th>Disc%</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {editLines.map((line) => (
                        <tr key={line.key}>
                          <td>
                            <div>{line.productName || line.productId.slice(0, 8)}</div>
                            <div className="mart-muted">{money(line.netAmount)}</div>
                          </td>
                          <td>
                            <input
                              type="number"
                              min={1}
                              value={line.quantity}
                              onChange={(e) => updateLine(line.key, { quantity: Number(e.target.value) })}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={line.unitPrice}
                              onChange={(e) => updateLine(line.key, { unitPrice: Number(e.target.value) })}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={line.discountPercent ?? 0}
                              onChange={(e) =>
                                updateLine(line.key, { discountPercent: Number(e.target.value) })
                              }
                            />
                          </td>
                          <td>
                            <button type="button" className="mart-btn mart-btn--ghost" onClick={() => removeLine(line.key)}>
                              Remove
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mart-muted">
                  Saving reverses previous stock/dues for this bill, applies the new lines, and writes an audit log.
                  Synced bills are re-queued for central amend.
                </p>
              </div>
            )}
          </aside>
        ) : null}
      </div>
    </div>
  );
}
