import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import { formatDateDisplay } from '../dateFormat';
import type { MartSupplier } from '../types';

type SortKey = 'name' | 'mobile' | 'email' | 'gstin' | 'outstandingDue';
type SortDir = 'asc' | 'desc';

interface ColumnFilters {
  name: string;
  mobile: string;
  email: string;
  gstin: string;
  outstandingDue: string;
}

interface SupplierFormState {
  id?: string;
  name: string;
  mobile: string;
  email: string;
  gstin: string;
}

const EMPTY_FORM: SupplierFormState = {
  name: '',
  mobile: '',
  email: '',
  gstin: '',
};

const EMPTY_COLUMN_FILTERS: ColumnFilters = {
  name: '',
  mobile: '',
  email: '',
  gstin: '',
  outstandingDue: '',
};

function money(value: number): string {
  return `₹${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

function fromSupplier(row: MartSupplier): SupplierFormState {
  return {
    id: row.id,
    name: row.name,
    mobile: row.mobile ?? '',
    email: row.email ?? '',
    gstin: row.gstin ?? '',
  };
}

function compareValues(a: string | number, b: string | number, dir: SortDir): number {
  const mul = dir === 'asc' ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return (a - b) * mul;
  return String(a).localeCompare(String(b), undefined, { sensitivity: 'base', numeric: true }) * mul;
}

export function SuppliersPage(): JSX.Element {
  const port = useDataPort();
  const [allRows, setAllRows] = useState<MartSupplier[]>([]);
  const [query, setQuery] = useState('');
  const [columnFilters, setColumnFilters] = useState<ColumnFilters>(EMPTY_COLUMN_FILTERS);
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [form, setForm] = useState<SupplierFormState>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showPay, setShowPay] = useState(false);
  const [paySupplierId, setPaySupplierId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState('CASH');
  const [paying, setPaying] = useState(false);
  const [ledger, setLedger] = useState<Record<string, unknown> | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const formSectionRef = useRef<HTMLElement | null>(null);
  const paySectionRef = useRef<HTMLElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const editing = Boolean(form.id);
  const canPay = Boolean(port.paySupplier);
  const selectedPaySupplier = useMemo(
    () => allRows.find((row) => row.id === paySupplierId) ?? null,
    [allRows, paySupplierId],
  );
  const selectedPayDue = Number(selectedPaySupplier?.outstandingDue ?? 0);
  const paySupplierOptions = useMemo(() => {
    return [...allRows].sort((a, b) => {
      const dueDiff = Number(b.outstandingDue ?? 0) - Number(a.outstandingDue ?? 0);
      if (dueDiff !== 0) return dueDiff;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
  }, [allRows]);

  const load = async (): Promise<void> => {
    setError(null);
    setLoading(true);
    try {
      setAllRows(await port.listSuppliers());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load suppliers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [port]);

  useEffect(() => {
    if (!showForm) return;
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    window.setTimeout(() => nameInputRef.current?.focus(), 50);
  }, [showForm, form.id]);

  useEffect(() => {
    if (!showPay) return;
    paySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [showPay, paySupplierId, ledger]);

  const normalizedQuery = query.trim().toLowerCase();
  const activeColumnFilters = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(columnFilters).map(([key, value]) => [key, value.trim().toLowerCase()]),
      ) as Record<keyof ColumnFilters, string>,
    [columnFilters],
  );

  const rows = useMemo(() => {
    const filtered = allRows.filter((row) => {
      const outstanding = Number(row.outstandingDue ?? 0);
      const fields = {
        name: row.name,
        mobile: row.mobile ?? '',
        email: row.email ?? '',
        gstin: row.gstin ?? '',
        outstandingDue: String(outstanding),
      };

      if (normalizedQuery) {
        const hay = Object.values(fields).join(' ').toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }

      for (const key of Object.keys(activeColumnFilters) as Array<keyof ColumnFilters>) {
        const needle = activeColumnFilters[key];
        if (!needle) continue;
        if (!fields[key].toLowerCase().includes(needle)) return false;
      }

      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sortKey === 'outstandingDue') {
        return compareValues(Number(a.outstandingDue ?? 0), Number(b.outstandingDue ?? 0), sortDir);
      }
      const left = (a[sortKey] ?? '') as string;
      const right = (b[sortKey] ?? '') as string;
      return compareValues(left, right, sortDir);
    });

    return sorted;
  }, [allRows, normalizedQuery, activeColumnFilters, sortKey, sortDir]);

  const stats = useMemo(() => {
    const withDue = allRows.filter((r) => Number(r.outstandingDue ?? 0) > 0);
    const dueTotal = withDue.reduce((sum, r) => sum + Number(r.outstandingDue ?? 0), 0);
    return {
      total: allRows.length,
      withDue: withDue.length,
      dueTotal,
    };
  }, [allRows]);

  const setField = <K extends keyof SupplierFormState>(key: K, value: SupplierFormState[K]): void => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const setColumnFilter = <K extends keyof ColumnFilters>(key: K, value: string): void => {
    setColumnFilters((prev) => ({ ...prev, [key]: value }));
  };

  const toggleSort = (key: SortKey): void => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setSortKey(key);
    setSortDir(key === 'outstandingDue' ? 'desc' : 'asc');
  };

  const sortIndicator = (key: SortKey): string => {
    if (sortKey !== key) return '';
    return sortDir === 'asc' ? ' ↑' : ' ↓';
  };

  const openAdd = (): void => {
    setForm(EMPTY_FORM);
    setError(null);
    setShowForm(true);
  };

  const openEdit = (row: MartSupplier): void => {
    setForm(fromSupplier(row));
    setError(null);
    setShowForm(true);
  };

  const closeForm = (): void => {
    setShowForm(false);
    setForm(EMPTY_FORM);
  };

  const save = async (event?: FormEvent): Promise<void> => {
    event?.preventDefault();
    const cleanName = form.name.trim();
    const cleanMobile = form.mobile.replace(/\D/g, '');
    if (!cleanName) {
      setError('Enter supplier name');
      return;
    }
    if (cleanMobile && cleanMobile.length < 10) {
      setError('Mobile must be 10 digits when provided');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await port.saveSupplier({
        id: form.id,
        name: cleanName,
        mobile: cleanMobile || undefined,
        email: form.email.trim() || undefined,
        gstin: form.gstin.trim() || undefined,
      });
      closeForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const pay = async (): Promise<void> => {
    if (!port.paySupplier || !paySupplierId) {
      setError('Select a supplier to pay');
      return;
    }
    const amount = Number(payAmount);
    if (!(amount > 0)) {
      setError('Enter a valid payment amount');
      return;
    }
    setPaying(true);
    setError(null);
    try {
      await port.paySupplier({
        supplierId: paySupplierId,
        amount,
        paymentMode: payMode,
        entryDate: new Date().toISOString().slice(0, 10),
        remark: 'Partial settlement',
      });
      setPayAmount('');
      await load();
      if (port.getSupplierLedger) {
        setLedger(await port.getSupplierLedger(paySupplierId));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed');
    } finally {
      setPaying(false);
    }
  };

  const loadLedger = async (supplierId: string): Promise<void> => {
    if (!port.getSupplierLedger) return;
    setLedgerLoading(true);
    setError(null);
    try {
      setPaySupplierId(supplierId);
      setLedger(await port.getSupplierLedger(supplierId));
      setShowPay(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ledger failed');
    } finally {
      setLedgerLoading(false);
    }
  };

  const selectPaySupplier = (supplierId: string): void => {
    setPaySupplierId(supplierId);
    const row = allRows.find((s) => s.id === supplierId);
    const due = Number(row?.outstandingDue ?? 0);
    setPayAmount(due > 0 ? String(due) : '');
  };

  const openPayFor = (row: MartSupplier): void => {
    selectPaySupplier(row.id);
    setShowPay(true);
    setError(null);
  };

  const hasColumnFilters = Object.values(columnFilters).some((v) => v.trim());
  const ledgerEntries = Array.isArray(ledger?.entries) ? (ledger.entries as Array<Record<string, unknown>>) : [];
  const ledgerPurchases = Array.isArray(ledger?.purchases)
    ? (ledger.purchases as Array<Record<string, unknown>>)
    : [];

  return (
    <div className="mart-page cust-page mart-page--fill">
      <div className="mart-page-head cust-hero">
        <h2>Suppliers</h2>
        <span className="sales-pill">
          {loading ? (
            <MartLoader variant="inline" label="Loading…" />
          ) : (
            `${stats.total} · due ${money(stats.dueTotal)}${stats.withDue ? ` · ${stats.withDue} with due` : ''}`
          )}
        </span>
        <div className="supp-hero-actions">
          {canPay ? (
            <button
              type="button"
              className="mart-btn mart-btn--ghost mart-btn--sm"
              onClick={() => setShowPay((prev) => !prev)}
            >
              {showPay ? 'Hide pay' : 'Pay due'}
            </button>
          ) : null}
          <button
            type="button"
            className="mart-btn mart-btn--sm"
            onClick={() => (showForm && !editing ? closeForm() : openAdd())}
          >
            {showForm && !editing ? 'Close' : 'Add'}
          </button>
        </div>
      </div>

      {error ? <p className="mart-error">{error}</p> : null}

      {showForm ? (
        <section ref={formSectionRef} className="cust-add" aria-label={editing ? 'Edit supplier' : 'Add supplier'}>
          <div className="cust-add__head">
            <h3>{editing ? 'Edit supplier' : 'New supplier'}</h3>
            <button type="button" className="mart-btn mart-btn--ghost" onClick={closeForm}>
              Cancel
            </button>
          </div>
          <form className="mart-form cust-add__form" onSubmit={(e) => void save(e)}>
            <label className="mart-field">
              <span>Name</span>
              <input
                ref={nameInputRef}
                className="mart-input"
                placeholder="Supplier name"
                value={form.name}
                onChange={(e) => setField('name', e.target.value)}
                autoComplete="organization"
                required
              />
            </label>
            <label className="mart-field">
              <span>Mobile</span>
              <input
                className="mart-input"
                placeholder="10-digit mobile"
                inputMode="numeric"
                value={form.mobile}
                onChange={(e) => setField('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))}
                autoComplete="tel"
              />
            </label>
            <label className="mart-field">
              <span>Email</span>
              <input
                className="mart-input"
                placeholder="Optional"
                type="email"
                value={form.email}
                onChange={(e) => setField('email', e.target.value)}
                autoComplete="email"
              />
            </label>
            <label className="mart-field">
              <span>GSTIN</span>
              <input
                className="mart-input"
                placeholder="Optional GSTIN"
                value={form.gstin}
                onChange={(e) => setField('gstin', e.target.value.toUpperCase().slice(0, 15))}
              />
            </label>
            <div className="mart-field mart-field--action cust-add__actions">
              <button type="submit" className="mart-btn" disabled={saving}>
                {saving ? 'Saving…' : editing ? 'Update supplier' : 'Save supplier'}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {canPay && showPay ? (
        <section ref={paySectionRef} className="cust-add supp-pay" aria-label="Pay supplier due">
          <div className="cust-add__head">
            <h3>Pay due</h3>
            <button type="button" className="mart-btn mart-btn--ghost" onClick={() => setShowPay(false)}>
              Close
            </button>
          </div>
          <div className="mart-form supp-pay-form">
            <label className="mart-field supp-pay-supplier">
              <span>Supplier</span>
              <select
                className="mart-select"
                value={paySupplierId}
                onChange={(e) => selectPaySupplier(e.target.value)}
              >
                <option value="">Select supplier</option>
                {paySupplierOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {money(Number(s.outstandingDue ?? 0))}
                  </option>
                ))}
              </select>
            </label>
            {paySupplierId ? (
              <p className={`supp-pay-duehint ${selectedPayDue > 0 ? 'cust-due' : 'mart-muted'}`}>
                Outstanding due: {money(selectedPayDue)}
                {selectedPayDue <= 0 ? ' — nothing pending for this supplier' : null}
              </p>
            ) : null}
            <label className="mart-field">
              <span>Amount</span>
              <input
                className="mart-input"
                placeholder="Amount"
                inputMode="decimal"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
              />
            </label>
            <label className="mart-field">
              <span>Mode</span>
              <select className="mart-select" value={payMode} onChange={(e) => setPayMode(e.target.value)}>
                <option value="CASH">CASH</option>
                <option value="UPI">UPI</option>
                <option value="BANK">BANK</option>
                <option value="CHEQUE">CHEQUE</option>
              </select>
            </label>
            <div className="mart-field mart-field--action supp-pay-actions">
              <button type="button" className="mart-btn" disabled={paying || !paySupplierId} onClick={() => void pay()}>
                {paying ? 'Paying…' : 'Pay'}
              </button>
              {port.getSupplierLedger && paySupplierId ? (
                <button
                  type="button"
                  className="mart-btn mart-btn--ghost"
                  disabled={ledgerLoading}
                  onClick={() => void loadLedger(paySupplierId)}
                >
                  {ledgerLoading ? 'Loading…' : 'Ledger'}
                </button>
              ) : null}
            </div>
          </div>
          {ledger ? (
            <div className="supp-ledger">
              <div className="supp-ledger__head">
                <strong>Ledger</strong>
                <span className="mart-muted">Outstanding {money(Number(ledger.outstandingDue ?? 0))}</span>
                <button type="button" className="mart-btn mart-btn--ghost mart-btn--sm" onClick={() => setLedger(null)}>
                  Clear
                </button>
              </div>
              {ledgerPurchases.length > 0 ? (
                <div className="supp-ledger__block">
                  <h4>Purchases</h4>
                  <ul>
                    {ledgerPurchases.slice(0, 8).map((p, idx) => (
                      <li key={String(p.id ?? idx)}>
                        {formatDateDisplay(p.invoiceDate as string | number | Date | null | undefined)} ·{' '}
                        {String(p.invoiceNumber ?? 'No bill')} ·{' '}
                        {money(Number(p.grandTotal ?? p.totalAmount ?? 0))}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {ledgerEntries.length > 0 ? (
                <div className="supp-ledger__block">
                  <h4>Payments / entries</h4>
                  <ul>
                    {ledgerEntries.slice(0, 8).map((e, idx) => (
                      <li key={String(e.id ?? idx)}>
                        {formatDateDisplay(e.entryDate as string | number | Date | null | undefined)} ·{' '}
                        {String(e.entryType ?? 'ENTRY')} · {money(Number(e.amount ?? 0))}
                        {e.paymentMode ? ` · ${String(e.paymentMode)}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="mart-muted">No ledger entries yet.</p>
              )}
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="cust-toolbar">
        <input
          className="mart-input cust-search"
          placeholder="Search any column — name, mobile, email, GSTIN, due…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search suppliers"
        />
        <span className="mart-muted">
          {loading ? (
            <MartLoader variant="inline" label="Loading directory…" />
          ) : normalizedQuery || hasColumnFilters ? (
            `Showing ${rows.length.toLocaleString('en-IN')} of ${stats.total.toLocaleString('en-IN')}`
          ) : (
            `${stats.total.toLocaleString('en-IN')} suppliers`
          )}
        </span>
        {(normalizedQuery || hasColumnFilters) && (
          <button
            type="button"
            className="mart-btn mart-btn--ghost"
            onClick={() => {
              setQuery('');
              setColumnFilters(EMPTY_COLUMN_FILTERS);
            }}
          >
            Clear filters
          </button>
        )}
        <button type="button" className="mart-btn mart-btn--ghost" onClick={() => void load()} disabled={loading}>
          Refresh
        </button>
      </div>

      <div className="mart-table-wrap cust-table-wrap">
        <table className="mart-table cust-table supp-table">
          <thead>
            <tr>
              <th>
                <button type="button" className="supp-sort" onClick={() => toggleSort('name')}>
                  Supplier{sortIndicator('name')}
                </button>
              </th>
              <th>
                <button type="button" className="supp-sort" onClick={() => toggleSort('mobile')}>
                  Mobile{sortIndicator('mobile')}
                </button>
              </th>
              <th>
                <button type="button" className="supp-sort" onClick={() => toggleSort('email')}>
                  Email{sortIndicator('email')}
                </button>
              </th>
              <th>
                <button type="button" className="supp-sort" onClick={() => toggleSort('gstin')}>
                  GSTIN{sortIndicator('gstin')}
                </button>
              </th>
              <th>
                <button type="button" className="supp-sort" onClick={() => toggleSort('outstandingDue')}>
                  Outstanding{sortIndicator('outstandingDue')}
                </button>
              </th>
              <th>Actions</th>
            </tr>
            <tr className="supp-col-filters">
              <th>
                <input
                  className="mart-input supp-col-filter"
                  placeholder="Filter name"
                  value={columnFilters.name}
                  onChange={(e) => setColumnFilter('name', e.target.value)}
                  aria-label="Filter by name"
                />
              </th>
              <th>
                <input
                  className="mart-input supp-col-filter"
                  placeholder="Filter mobile"
                  value={columnFilters.mobile}
                  onChange={(e) => setColumnFilter('mobile', e.target.value)}
                  aria-label="Filter by mobile"
                />
              </th>
              <th>
                <input
                  className="mart-input supp-col-filter"
                  placeholder="Filter email"
                  value={columnFilters.email}
                  onChange={(e) => setColumnFilter('email', e.target.value)}
                  aria-label="Filter by email"
                />
              </th>
              <th>
                <input
                  className="mart-input supp-col-filter"
                  placeholder="Filter GSTIN"
                  value={columnFilters.gstin}
                  onChange={(e) => setColumnFilter('gstin', e.target.value)}
                  aria-label="Filter by GSTIN"
                />
              </th>
              <th>
                <input
                  className="mart-input supp-col-filter"
                  placeholder="Filter due"
                  value={columnFilters.outstandingDue}
                  onChange={(e) => setColumnFilter('outstandingDue', e.target.value)}
                  aria-label="Filter by outstanding"
                />
              </th>
              <th aria-hidden />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6}>
                  <MartLoader variant="inline" label="Loading suppliers…" />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6}>
                  {normalizedQuery || hasColumnFilters
                    ? 'No suppliers match this search'
                    : 'No suppliers yet — add one to use in purchases'}
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const due = Number(row.outstandingDue ?? 0);
                return (
                  <tr key={row.id} className={form.id === row.id ? 'cust-row--editing' : undefined}>
                    <td data-label="Supplier">
                      <div className="cust-person">
                        <span className="cust-avatar" aria-hidden>
                          {initials(row.name)}
                        </span>
                        <div>
                          <div className="cust-person__name">{row.name}</div>
                          {row.email ? <div className="mart-muted">{row.email}</div> : null}
                        </div>
                      </div>
                    </td>
                    <td data-label="Mobile" className="cust-mono">
                      {row.mobile || '—'}
                    </td>
                    <td data-label="Email" className="mart-muted">
                      {row.email || '—'}
                    </td>
                    <td data-label="GSTIN" className="cust-mono">
                      {row.gstin || '—'}
                    </td>
                    <td data-label="Outstanding" className={due > 0 ? 'cust-due' : undefined}>
                      {money(due)}
                    </td>
                    <td data-label="Actions">
                      <div className="supp-row-actions">
                        <button
                          type="button"
                          className="mart-btn mart-btn--ghost cust-edit-btn"
                          onClick={() => openEdit(row)}
                        >
                          Edit
                        </button>
                        {canPay ? (
                          <button
                            type="button"
                            className="mart-btn mart-btn--ghost cust-edit-btn"
                            onClick={() => openPayFor(row)}
                          >
                            Pay
                          </button>
                        ) : null}
                        {port.getSupplierLedger ? (
                          <button
                            type="button"
                            className="mart-btn mart-btn--ghost cust-edit-btn"
                            onClick={() => void loadLedger(row.id)}
                          >
                            Ledger
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
