import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '@mart/i18n';
import { useBillingAmend } from '../billingAmendContext';
import { MartLoader } from '../components/MartLoader';
import { SortableTh, compareSortable, nextSortState, type SortDir } from '../components/SortableTh';
import { useDataPort } from '../context';
import { formatDateTimeDisplay } from '../dateFormat';
import { saleLinePaidRate } from '../salesNet';
import type { MartCustomer, MartSaleRow } from '../types';

type CustSortKey = 'name' | 'mobile' | 'address' | 'card' | 'due' | 'status';

interface ColumnFilters {
  name: string;
  mobile: string;
  address: string;
  card: string;
  due: string;
  status: string;
}

const EMPTY_COLUMN_FILTERS: ColumnFilters = {
  name: '',
  mobile: '',
  address: '',
  card: '',
  due: '',
  status: '',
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

function normalizeCustomerMobile(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

function canManageSales(role?: string): boolean {
  return role === 'STORE_MANAGER' || role === 'MART_ADMIN' || role === 'SUPERADMIN';
}

function canReturnSale(sale: MartSaleRow | null): boolean {
  return Boolean(sale && sale.status === 'COMPLETED' && sale.saleType !== 'RETURN');
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

function formatAddress(row: MartCustomer): string {
  return [row.address, row.city, row.state, row.pincode].filter(Boolean).join(', ');
}

interface CustomerFormState {
  id?: string;
  name: string;
  mobile: string;
  email: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  whatsappOptIn: boolean;
}

const EMPTY_FORM: CustomerFormState = {
  name: '',
  mobile: '',
  email: '',
  address: '',
  city: '',
  state: '',
  pincode: '',
  whatsappOptIn: false,
};

function fromCustomer(row: MartCustomer): CustomerFormState {
  return {
    id: row.id,
    name: row.name,
    mobile: row.mobile,
    email: row.email ?? '',
    address: row.address ?? '',
    city: row.city ?? '',
    state: row.state ?? '',
    pincode: row.pincode ?? '',
    whatsappOptIn: Boolean(row.whatsappOptIn),
  };
}

export function CustomersPage(): JSX.Element {
  const { t } = useTranslation();
  const port = useDataPort();
  const { startAmend, startReturn } = useBillingAmend();
  const [allRows, setAllRows] = useState<MartCustomer[]>([]);
  const [query, setQuery] = useState('');
  const [columnFilters, setColumnFilters] = useState<ColumnFilters>(EMPTY_COLUMN_FILTERS);
  const [sortKey, setSortKey] = useState<CustSortKey>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [form, setForm] = useState<CustomerFormState>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [role, setRole] = useState<string | undefined>();
  const formSectionRef = useRef<HTMLElement | null>(null);
  const historySectionRef = useRef<HTMLElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const [historyCustomer, setHistoryCustomer] = useState<MartCustomer | null>(null);
  const [historyFrom, setHistoryFrom] = useState(() => shiftDate(todayLocal(), -89));
  const [historyTo, setHistoryTo] = useState(todayLocal());
  const [historyRows, setHistoryRows] = useState<MartSaleRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [invoiceDetail, setInvoiceDetail] = useState<MartSaleRow | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const editing = Boolean(form.id);
  const manager = canManageSales(role);

  const load = async (): Promise<void> => {
    setError(null);
    setLoading(true);
    try {
      const session = await port.getSessionInfo();
      setRole(session?.role);
      setAllRows(await port.listCustomers(''));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load customers');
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
    if (!historyCustomer) return;
    historySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [historyCustomer?.id]);

  const normalizedQuery = query.trim().toLowerCase();
  const activeColumnFilters = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(columnFilters).map(([key, value]) => [key, value.trim().toLowerCase()]),
      ) as Record<keyof ColumnFilters, string>,
    [columnFilters],
  );
  const hasColumnFilters = Object.values(columnFilters).some((v) => v.trim());

  const rows = useMemo(() => {
    const filtered = allRows.filter((row) => {
      const addressLabel = formatAddress(row);
      const statusLabel = row.isSynced === 0 ? 'pending sync' : 'synced';
      const fields = {
        name: `${row.name} ${row.email ?? ''}`,
        mobile: row.mobile,
        address: addressLabel,
        card: row.membershipCard ?? '',
        due: String(Number(row.previousDue || 0)),
        status: `${statusLabel}${row.whatsappOptIn ? ' wa' : ''}`,
      };
      if (normalizedQuery) {
        const hay = [
          row.name,
          row.mobile,
          row.membershipCard ?? '',
          row.email ?? '',
          addressLabel,
          fields.status,
          fields.due,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      for (const key of Object.keys(activeColumnFilters) as Array<keyof ColumnFilters>) {
        const needle = activeColumnFilters[key];
        if (!needle) continue;
        if (!fields[key].toLowerCase().includes(needle)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortKey === 'due') {
        return compareSortable(Number(a.previousDue || 0), Number(b.previousDue || 0), sortDir);
      }
      if (sortKey === 'address') {
        return compareSortable(formatAddress(a), formatAddress(b), sortDir);
      }
      if (sortKey === 'card') {
        return compareSortable(a.membershipCard ?? '', b.membershipCard ?? '', sortDir);
      }
      if (sortKey === 'status') {
        return compareSortable(a.isSynced === 0 ? 0 : 1, b.isSynced === 0 ? 0 : 1, sortDir);
      }
      if (sortKey === 'mobile') {
        return compareSortable(a.mobile, b.mobile, sortDir);
      }
      return compareSortable(a.name, b.name, sortDir);
    });
  }, [allRows, normalizedQuery, activeColumnFilters, sortKey, sortDir]);

  const toggleSort = (key: string): void => {
    const next = nextSortState(sortKey, sortDir, key as CustSortKey, key === 'due' ? 'desc' : 'asc');
    setSortKey(next.key);
    setSortDir(next.dir);
  };

  const setColumnFilter = <K extends keyof ColumnFilters>(key: K, value: string): void => {
    setColumnFilters((prev) => ({ ...prev, [key]: value }));
  };

  const stats = useMemo(() => {
    const withDue = allRows.filter((r) => Number(r.previousDue) > 0);
    const pending = allRows.filter((r) => r.isSynced === 0);
    const dueTotal = withDue.reduce((sum, r) => sum + Number(r.previousDue || 0), 0);
    return {
      total: allRows.length,
      withDue: withDue.length,
      dueTotal,
      pending: pending.length,
    };
  }, [allRows]);

  const setField = <K extends keyof CustomerFormState>(key: K, value: CustomerFormState[K]): void => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const closeForm = (): void => {
    setShowForm(false);
    setForm(EMPTY_FORM);
  };

  const closeHistory = (): void => {
    setHistoryCustomer(null);
    setHistoryRows([]);
    setHistoryError(null);
    setSelectedInvoiceId(null);
    setInvoiceDetail(null);
  };

  const openAdd = (): void => {
    closeHistory();
    setForm(EMPTY_FORM);
    setError(null);
    setShowForm(true);
  };

  const openEdit = (row: MartCustomer): void => {
    closeHistory();
    setForm(fromCustomer(row));
    setError(null);
    setShowForm(true);
  };

  const openHistory = (row: MartCustomer): void => {
    closeForm();
    setHistoryCustomer(row);
    setHistoryFrom(shiftDate(todayLocal(), -89));
    setHistoryTo(todayLocal());
    setSelectedInvoiceId(null);
    setInvoiceDetail(null);
    setHistoryError(null);
  };

  const loadHistory = async (customer: MartCustomer, fromDate: string, toDate: string): Promise<void> => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const mobile = normalizeCustomerMobile(customer.mobile);
      const list = await port.listSales({
        limit: 5000,
        from: `${fromDate}T00:00:00.000`,
        to: `${toDate}T23:59:59.999`,
        customerId: customer.id,
        customerMobile: mobile || undefined,
        sortBy: 'createdAt',
        sortDir: 'desc',
      });
      setHistoryRows(list);
    } catch (err) {
      setHistoryRows([]);
      setHistoryError(err instanceof Error ? err.message : 'Failed to load invoices');
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (!historyCustomer) return;
    void loadHistory(historyCustomer, historyFrom, historyTo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [port, historyCustomer?.id, historyFrom, historyTo]);

  const historyStats = useMemo(() => {
    const count = historyRows.length;
    const totalNet = historyRows.reduce(
      (sum, row) => sum + Number(row.netPayable ?? row.finalPayable ?? 0),
      0,
    );
    return { count, totalNet };
  }, [historyRows]);

  const openInvoiceDetail = async (invoiceId: string): Promise<void> => {
    setSelectedInvoiceId(invoiceId);
    setDetailLoading(true);
    try {
      if (!port.getSale) {
        setInvoiceDetail(null);
        setHistoryError('Invoice detail is not available');
        return;
      }
      const detail = await port.getSale(invoiceId);
      setInvoiceDetail(detail);
    } catch (err) {
      setInvoiceDetail(null);
      setHistoryError(err instanceof Error ? err.message : 'Failed to load invoice detail');
    } finally {
      setDetailLoading(false);
    }
  };

  const amendInvoice = (): void => {
    if (!invoiceDetail || invoiceDetail.status !== 'COMPLETED') return;
    startAmend({
      invoiceId: invoiceDetail.id,
      invoiceNumber: invoiceDetail.invoiceNumber ?? null,
    });
  };

  const returnInvoice = (): void => {
    if (!canReturnSale(invoiceDetail) || !invoiceDetail) return;
    startReturn({
      invoiceId: invoiceDetail.id,
      invoiceNumber: invoiceDetail.invoiceNumber ?? null,
    });
  };

  const save = async (event?: FormEvent): Promise<void> => {
    event?.preventDefault();
    const cleanName = form.name.trim();
    const cleanMobile = form.mobile.replace(/\D/g, '');
    if (!cleanName || cleanMobile.length < 10) {
      setError('Enter customer name and a valid 10-digit mobile');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await port.saveCustomer({
        id: form.id,
        name: cleanName,
        mobile: cleanMobile,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        city: form.city.trim() || null,
        state: form.state.trim() || null,
        pincode: form.pincode.trim() || null,
        whatsappOptIn: form.whatsappOptIn,
      });
      closeForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mart-page cust-page mart-page--fill">
      <div className="mart-page-head cust-hero">
        <h2>{t('customers.title')}</h2>
        <span className="sales-pill">
          {loading ? (
            <MartLoader variant="inline" label="Loading…" />
          ) : (
            `${stats.total} · due ${money(stats.dueTotal)}${stats.pending ? ` · ${stats.pending} pending` : ''}`
          )}
        </span>
        <button
          type="button"
          className="mart-btn mart-btn--sm"
          onClick={() => (showForm && !editing ? closeForm() : openAdd())}
        >
          {showForm && !editing ? 'Close' : 'Add'}
        </button>
      </div>

      {error ? <p className="mart-error">{error}</p> : null}

      {showForm ? (
        <section ref={formSectionRef} className="cust-add" aria-label={editing ? 'Edit customer' : 'Add customer'}>
          <div className="cust-add__head">
            <h3>{editing ? 'Edit customer' : 'New customer'}</h3>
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
                placeholder="Customer name"
                value={form.name}
                onChange={(e) => setField('name', e.target.value)}
                autoComplete="name"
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
                required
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
            <label className="mart-field cust-add__span-2">
              <span>Address</span>
              <input
                className="mart-input"
                placeholder="Street / locality"
                value={form.address}
                onChange={(e) => setField('address', e.target.value)}
                autoComplete="street-address"
              />
            </label>
            <label className="mart-field">
              <span>City</span>
              <input
                className="mart-input"
                placeholder="City"
                value={form.city}
                onChange={(e) => setField('city', e.target.value)}
                autoComplete="address-level2"
              />
            </label>
            <label className="mart-field">
              <span>State</span>
              <input
                className="mart-input"
                placeholder="State"
                value={form.state}
                onChange={(e) => setField('state', e.target.value)}
                autoComplete="address-level1"
              />
            </label>
            <label className="mart-field">
              <span>Pincode</span>
              <input
                className="mart-input"
                placeholder="Pincode"
                inputMode="numeric"
                value={form.pincode}
                onChange={(e) => setField('pincode', e.target.value.replace(/\D/g, '').slice(0, 10))}
                autoComplete="postal-code"
              />
            </label>
            <label className="mart-field cust-add__span-2">
              <span>
                <input
                  type="checkbox"
                  checked={form.whatsappOptIn}
                  onChange={(e) => setField('whatsappOptIn', e.target.checked)}
                />{' '}
                WhatsApp bills &amp; offers (opt-in)
              </span>
            </label>
            <div className="mart-field mart-field--action cust-add__actions">
              <button type="submit" className="mart-btn" disabled={saving}>
                {saving ? 'Saving…' : editing ? 'Update customer' : 'Save customer'}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <div className="cust-toolbar">
        <input
          className="mart-input cust-search"
          placeholder="Search any column — name, mobile, card, address, due…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search customers"
        />
        <span className="mart-muted">
          {loading ? (
            <MartLoader variant="inline" label="Loading directory…" />
          ) : normalizedQuery || hasColumnFilters ? (
            `Showing ${rows.length.toLocaleString('en-IN')} of ${stats.total.toLocaleString('en-IN')}`
          ) : (
            `${stats.total.toLocaleString('en-IN')} customers`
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
        <table className="mart-table cust-table">
          <thead>
            <tr>
              <SortableTh label="Customer" sortKey="name" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
              <SortableTh label="Mobile" sortKey="mobile" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
              <SortableTh label="Address" sortKey="address" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
              <SortableTh label="Card" sortKey="card" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
              <SortableTh label="Due" sortKey="due" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
              <SortableTh label="Status" sortKey="status" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
              <th>Actions</th>
            </tr>
            <tr className="mart-col-filters">
              <th>
                <input
                  className="mart-input mart-col-filter"
                  placeholder="Filter name"
                  value={columnFilters.name}
                  onChange={(e) => setColumnFilter('name', e.target.value)}
                  aria-label="Filter by name"
                />
              </th>
              <th>
                <input
                  className="mart-input mart-col-filter"
                  placeholder="Filter mobile"
                  value={columnFilters.mobile}
                  onChange={(e) => setColumnFilter('mobile', e.target.value)}
                  aria-label="Filter by mobile"
                />
              </th>
              <th>
                <input
                  className="mart-input mart-col-filter"
                  placeholder="Filter address"
                  value={columnFilters.address}
                  onChange={(e) => setColumnFilter('address', e.target.value)}
                  aria-label="Filter by address"
                />
              </th>
              <th>
                <input
                  className="mart-input mart-col-filter"
                  placeholder="Filter card"
                  value={columnFilters.card}
                  onChange={(e) => setColumnFilter('card', e.target.value)}
                  aria-label="Filter by card"
                />
              </th>
              <th>
                <input
                  className="mart-input mart-col-filter"
                  placeholder="Filter due"
                  value={columnFilters.due}
                  onChange={(e) => setColumnFilter('due', e.target.value)}
                  aria-label="Filter by due"
                />
              </th>
              <th>
                <input
                  className="mart-input mart-col-filter"
                  placeholder="synced / pending"
                  value={columnFilters.status}
                  onChange={(e) => setColumnFilter('status', e.target.value)}
                  aria-label="Filter by status"
                />
              </th>
              <th aria-hidden />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7}>
                  <MartLoader variant="inline" label="Loading customers…" />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7}>
                  {normalizedQuery || hasColumnFilters
                    ? 'No customers match this search'
                    : 'No customers in local directory yet — sync from cloud'}
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const addressLabel = formatAddress(row);
                return (
                  <tr
                    key={row.id}
                    className={
                      form.id === row.id || historyCustomer?.id === row.id
                        ? 'cust-row--editing'
                        : undefined
                    }
                  >
                    <td data-label="Customer">
                      <div className="cust-person">
                        <span className="cust-avatar" aria-hidden>
                          {initials(row.name)}
                        </span>
                        <div>
                          <div className="cust-person__name">{row.name}</div>
                          {row.email ? <div className="mart-muted">{row.email}</div> : null}
                          {addressLabel ? (
                            <div className="cust-address cust-address--stacked">{addressLabel}</div>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td data-label="Mobile" className="cust-mono">
                      {row.mobile}
                    </td>
                    <td data-label="Address" className="cust-address">
                      {addressLabel || '—'}
                    </td>
                    <td data-label="Card" className="mart-muted">
                      {row.membershipCard ?? '—'}
                    </td>
                    <td data-label="Due" className={Number(row.previousDue) > 0 ? 'cust-due' : undefined}>
                      {money(Number(row.previousDue || 0))}
                    </td>
                    <td data-label="Status">
                      {row.isSynced === 0 ? (
                        <span className="mart-badge mart-badge--warn">Pending sync</span>
                      ) : (
                        <span className="mart-badge">Synced</span>
                      )}
                      {row.whatsappOptIn ? (
                        <span className="mart-badge" title="WhatsApp opted in">
                          WA
                        </span>
                      ) : null}
                    </td>
                    <td data-label="Actions">
                      <div className="cust-row-actions">
                        <button
                          type="button"
                          className="mart-btn mart-btn--ghost cust-edit-btn"
                          onClick={() => openHistory(row)}
                        >
                          Invoices
                        </button>
                        <button
                          type="button"
                          className="mart-btn mart-btn--ghost cust-edit-btn"
                          onClick={() => openEdit(row)}
                        >
                          Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {historyCustomer ? (
        <section
          ref={historySectionRef}
          className="cust-history"
          aria-label="Customer invoice history"
        >
          <div className="cust-history__head">
            <div>
              <h3>Invoices · {historyCustomer.name}</h3>
              <p className="mart-muted">
                {historyCustomer.mobile}
                {historyLoading
                  ? ' · Loading…'
                  : ` · ${historyStats.count.toLocaleString('en-IN')} bills · ${money(historyStats.totalNet)}`}
              </p>
            </div>
            <button type="button" className="mart-btn mart-btn--ghost mart-btn--sm" onClick={closeHistory}>
              Close
            </button>
          </div>

          <div className="cust-history__range">
            <label className="mart-field">
              <span>From</span>
              <input
                type="date"
                className="mart-input"
                value={historyFrom}
                max={historyTo}
                onChange={(e) => setHistoryFrom(e.target.value)}
              />
            </label>
            <label className="mart-field">
              <span>To</span>
              <input
                type="date"
                className="mart-input"
                value={historyTo}
                min={historyFrom}
                onChange={(e) => setHistoryTo(e.target.value)}
              />
            </label>
            <div className="cust-history__presets" role="group" aria-label="Quick ranges">
              <button
                type="button"
                className="mart-btn mart-btn--ghost mart-btn--sm"
                onClick={() => {
                  const now = todayLocal();
                  setHistoryFrom(shiftDate(now, -29));
                  setHistoryTo(now);
                }}
              >
                30 days
              </button>
              <button
                type="button"
                className="mart-btn mart-btn--ghost mart-btn--sm"
                onClick={() => {
                  const now = todayLocal();
                  setHistoryFrom(shiftDate(now, -89));
                  setHistoryTo(now);
                }}
              >
                90 days
              </button>
              <button
                type="button"
                className="mart-btn mart-btn--ghost mart-btn--sm"
                onClick={() => {
                  const now = todayLocal();
                  setHistoryFrom(shiftDate(now, -364));
                  setHistoryTo(now);
                }}
              >
                1 year
              </button>
            </div>
          </div>

          {historyError ? <p className="mart-error">{historyError}</p> : null}

          <div className={`cust-history__layout ${selectedInvoiceId ? 'cust-history__layout--split' : ''}`}>
            <div className="mart-table-wrap cust-history__table-wrap">
              <table className="mart-table cust-history__table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>When</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {historyLoading && historyRows.length === 0 ? (
                    <tr>
                      <td colSpan={5}>
                        <MartLoader variant="inline" label="Loading invoices…" />
                      </td>
                    </tr>
                  ) : null}
                  {!historyLoading || historyRows.length > 0
                    ? historyRows.map((sale) => (
                        <tr
                          key={sale.id}
                          className={selectedInvoiceId === sale.id ? 'cust-history-row--active' : undefined}
                          onClick={() => void openInvoiceDetail(sale.id)}
                        >
                          <td>{sale.invoiceNumber ?? sale.id.slice(0, 8)}</td>
                          <td>{formatDateTimeDisplay(sale.createdAt)}</td>
                          <td>{sale.saleType?.replace('_', ' ') ?? '—'}</td>
                          <td>{sale.status ?? '—'}</td>
                          <td>
                            {money(sale.netPayable ?? sale.finalPayable)}
                            {sale.linkedReturnTotal && sale.linkedReturnTotal > 0 ? (
                              <div className="mart-muted" style={{ fontSize: '0.85em' }}>
                                gross {money(sale.finalPayable)} − ret {money(sale.linkedReturnTotal)}
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      ))
                    : null}
                  {!historyLoading && historyRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="mart-muted">
                        No invoices for this customer in the selected range.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>

            {selectedInvoiceId ? (
              <aside className="sales-detail cust-history__detail">
                {detailLoading && !invoiceDetail ? (
                  <MartLoader variant="inline" label="Loading invoice…" />
                ) : invoiceDetail ? (
                  <>
                    <div className="sales-detail__head">
                      <div>
                        <h3>{invoiceDetail.invoiceNumber ?? invoiceDetail.id.slice(0, 8)}</h3>
                        <p className="mart-muted">
                          Net {money(invoiceDetail.netPayable ?? invoiceDetail.finalPayable)}
                          {invoiceDetail.linkedReturnTotal && invoiceDetail.linkedReturnTotal > 0
                            ? ` (gross ${money(invoiceDetail.finalPayable)} − returns ${money(invoiceDetail.linkedReturnTotal)})`
                            : ` · ${money(invoiceDetail.finalPayable)}`}
                          {' · '}
                          {invoiceDetail.paymentChannel}
                          {' · '}
                          {formatDateTimeDisplay(invoiceDetail.createdAt)}
                        </p>
                        <p className="mart-muted">
                          {invoiceDetail.customerName ?? historyCustomer.name}
                          {invoiceDetail.customerMobile ? ` · ${invoiceDetail.customerMobile}` : ''}
                          {invoiceDetail.saleType ? ` · ${invoiceDetail.saleType.replace('_', ' ')}` : ''}
                          {invoiceDetail.status ? ` · ${invoiceDetail.status}` : ''}
                        </p>
                      </div>
                      <div className="sales-detail__actions">
                        {manager && invoiceDetail.status === 'COMPLETED' ? (
                          <button type="button" className="mart-btn mart-btn--sm" onClick={amendInvoice}>
                            Amend in Billing
                          </button>
                        ) : null}
                        {canReturnSale(invoiceDetail) ? (
                          <button type="button" className="mart-btn mart-btn--sm" onClick={returnInvoice}>
                            Return in Billing
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="mart-btn mart-btn--ghost mart-btn--sm"
                          onClick={() => {
                            setSelectedInvoiceId(null);
                            setInvoiceDetail(null);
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
                          {(invoiceDetail.items ?? []).map((line) => {
                            return (
                              <tr key={line.lineId}>
                                <td>
                                  <div>{line.productName || line.productId.slice(0, 8)}</div>
                                  {line.barcode ? <div className="mart-muted">{line.barcode}</div> : null}
                                </td>
                                <td>{line.quantity}</td>
                                <td>{money(saleLinePaidRate(line))}</td>
                                <td>{money(line.netAmount)}</td>
                              </tr>
                            );
                          })}
                          {(invoiceDetail.items ?? []).length === 0 ? (
                            <tr>
                              <td colSpan={4} className="mart-muted">
                                No line items on this invoice.
                              </td>
                            </tr>
                          ) : null}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <p className="mart-muted">Could not load invoice detail.</p>
                )}
              </aside>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
