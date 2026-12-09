import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import type { MartCustomer } from '../types';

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
  const port = useDataPort();
  const [allRows, setAllRows] = useState<MartCustomer[]>([]);
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<CustomerFormState>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const formSectionRef = useRef<HTMLElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const editing = Boolean(form.id);

  const load = async (): Promise<void> => {
    setError(null);
    setLoading(true);
    try {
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

  const normalizedQuery = query.trim().toLowerCase();
  const rows = useMemo(() => {
    if (!normalizedQuery) return allRows;
    return allRows.filter((row) => {
      const hay = [
        row.name,
        row.mobile,
        row.membershipCard ?? '',
        row.email ?? '',
        row.address ?? '',
        row.city ?? '',
        row.state ?? '',
        row.pincode ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(normalizedQuery);
    });
  }, [allRows, normalizedQuery]);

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

  const openAdd = (): void => {
    setForm(EMPTY_FORM);
    setError(null);
    setShowForm(true);
  };

  const openEdit = (row: MartCustomer): void => {
    setForm(fromCustomer(row));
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
        <h2>Customers</h2>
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
          placeholder="Filter by name, mobile, card, or address…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search customers"
        />
        <span className="mart-muted">
          {loading ? (
            <MartLoader variant="inline" label="Loading directory…" />
          ) : normalizedQuery ? (
            `Showing ${rows.length.toLocaleString('en-IN')} of ${stats.total.toLocaleString('en-IN')}`
          ) : (
            `${stats.total.toLocaleString('en-IN')} customers`
          )}
        </span>
        <button type="button" className="mart-btn mart-btn--ghost" onClick={() => void load()} disabled={loading}>
          Refresh
        </button>
      </div>

      <div className="mart-table-wrap cust-table-wrap">
        <table className="mart-table cust-table">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Mobile</th>
              <th>Address</th>
              <th>Card</th>
              <th>Due</th>
              <th>Status</th>
              <th>Actions</th>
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
                  {normalizedQuery
                    ? 'No customers match this search'
                    : 'No customers in local directory yet — sync from cloud'}
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const addressLabel = formatAddress(row);
                return (
                  <tr key={row.id} className={form.id === row.id ? 'cust-row--editing' : undefined}>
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
                      <button
                        type="button"
                        className="mart-btn mart-btn--ghost cust-edit-btn"
                        onClick={() => openEdit(row)}
                      >
                        Edit
                      </button>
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
