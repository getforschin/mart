import { FormEvent, useEffect, useMemo, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import { formatDateDisplay } from '../dateFormat';
import type { MartExpense, MartExpenseSchedule } from '../types';

const CATEGORIES = ['RENT', 'SALARY', 'UTILITIES', 'TRANSPORT', 'MAINTENANCE', 'PACKAGING', 'MISC'];

type ViewMode = 'list' | 'add' | 'schedules';
type SortKey = 'date:desc' | 'date:asc' | 'amount:desc' | 'amount:asc';

function money(value: number): string {
  return `₹${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function ExpensesPage(): JSX.Element {
  const port = useDataPort();
  const [view, setView] = useState<ViewMode>('list');
  const [expenses, setExpenses] = useState<MartExpense[]>([]);
  const [schedules, setSchedules] = useState<MartExpenseSchedule[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sort, setSort] = useState<SortKey>('date:desc');

  const [purpose, setPurpose] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('MISC');
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentMode, setPaymentMode] = useState('CASH');
  const [payee, setPayee] = useState('');
  const [notes, setNotes] = useState('');

  const [schedPurpose, setSchedPurpose] = useState('');
  const [schedAmount, setSchedAmount] = useState('');
  const [schedDay, setSchedDay] = useState('1');
  const [schedCategory, setSchedCategory] = useState('RENT');

  const load = async (): Promise<void> => {
    if (!port.listExpenses) {
      setError('Expenses not available on this port');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const monthStart = new Date().toISOString().slice(0, 8) + '01';
      const today = new Date().toISOString().slice(0, 10);
      const [exp, sched] = await Promise.all([
        port.listExpenses(monthStart, today),
        port.listExpenseSchedules?.() ?? Promise.resolve([]),
      ]);
      setExpenses(exp);
      setSchedules(sched);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Load failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [port]);

  const monthTotal = useMemo(
    () => expenses.reduce((s, e) => s + Number(e.amount || 0), 0),
    [expenses],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = expenses.filter((e) => {
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (!q) return true;
      const hay = `${e.purpose} ${e.category} ${e.payee ?? ''} ${e.paymentMode ?? ''} ${e.notes ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
    const [field, dir] = sort.split(':') as ['date' | 'amount', 'asc' | 'desc'];
    const mul = dir === 'asc' ? 1 : -1;
    list = [...list].sort((a, b) => {
      if (field === 'amount') return (Number(a.amount) - Number(b.amount)) * mul;
      return String(a.expenseDate).localeCompare(String(b.expenseDate)) * mul;
    });
    return list;
  }, [expenses, query, categoryFilter, sort]);

  const saveExpense = async (e?: FormEvent): Promise<void> => {
    e?.preventDefault();
    if (!purpose.trim() || !(Number(amount) > 0)) {
      setError('Enter purpose and a valid amount');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await port.createExpense?.({
        purpose: purpose.trim(),
        amount: Number(amount) || 0,
        expenseDate,
        category,
        paymentMode,
        payee: payee || undefined,
        notes: notes || undefined,
      });
      setPurpose('');
      setAmount('');
      setPayee('');
      setNotes('');
      setInfo('Expense saved.');
      await load();
      setView('list');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const saveSchedule = async (e?: FormEvent): Promise<void> => {
    e?.preventDefault();
    if (!schedPurpose.trim() || !(Number(schedAmount) > 0)) {
      setError('Enter schedule purpose and amount');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await port.upsertExpenseSchedule?.({
        purpose: schedPurpose.trim(),
        amount: Number(schedAmount) || 0,
        dayOfMonth: Number(schedDay) || 1,
        category: schedCategory,
        paymentMode: 'BANK',
      });
      setSchedPurpose('');
      setSchedAmount('');
      setInfo('Schedule saved.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Schedule failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mart-page mod-page mart-page--fill">
      <div className="mod-head">
        <div className="mod-head__title">
          <h2>Expenses</h2>
          <span className="mod-pill">
            This month {money(monthTotal)} · {expenses.length} entries
          </span>
        </div>
        <div className="mod-modes" role="tablist" aria-label="Expenses views">
          <button
            type="button"
            role="tab"
            className={`mod-mode ${view === 'list' ? 'is-active' : ''}`}
            aria-selected={view === 'list'}
            onClick={() => setView('list')}
          >
            This month
            <em>{expenses.length}</em>
          </button>
          <button
            type="button"
            role="tab"
            className={`mod-mode ${view === 'add' ? 'is-active' : ''}`}
            aria-selected={view === 'add'}
            onClick={() => setView('add')}
          >
            Add
          </button>
          <button
            type="button"
            role="tab"
            className={`mod-mode ${view === 'schedules' ? 'is-active' : ''}`}
            aria-selected={view === 'schedules'}
            onClick={() => setView('schedules')}
          >
            Recurring
            <em>{schedules.length}</em>
          </button>
        </div>
      </div>

      {error ? <p className="mart-error">{error}</p> : null}
      {info ? <p className="mod-info">{info}</p> : null}

      {loading && expenses.length === 0 && schedules.length === 0 ? (
        <MartLoader label="Loading expenses…" />
      ) : null}

      {view === 'add' ? (
        <form className="mod-compose" onSubmit={(e) => void saveExpense(e)}>
          <section className="mod-card">
            <header className="mod-card__head">
              <h3>One-time expense</h3>
            </header>
            <div className="mod-grid mod-grid--4">
              <label className="mart-field mod-span-2">
                <span className="mart-field__label">Purpose</span>
                <input
                  className="mart-input"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="e.g. Electricity bill"
                  required
                />
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Amount</span>
                <input
                  className="mart-input"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  inputMode="decimal"
                  required
                />
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Date</span>
                <input
                  className="mart-input"
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                />
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Category</span>
                <select className="mart-select" value={category} onChange={(e) => setCategory(e.target.value)}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Mode</span>
                <select
                  className="mart-select"
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value)}
                >
                  <option value="CASH">CASH</option>
                  <option value="UPI">UPI</option>
                  <option value="BANK">BANK</option>
                  <option value="CHEQUE">CHEQUE</option>
                </select>
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Payee</span>
                <input
                  className="mart-input"
                  value={payee}
                  onChange={(e) => setPayee(e.target.value)}
                  placeholder="Optional"
                />
              </label>
              <label className="mart-field mod-span-2">
                <span className="mart-field__label">Notes</span>
                <input
                  className="mart-input"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional"
                />
              </label>
            </div>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              <button type="submit" className="mart-btn" disabled={saving}>
                {saving ? 'Saving…' : 'Save expense'}
              </button>
              <button type="button" className="mart-btn mart-btn--ghost" onClick={() => setView('list')}>
                Cancel
              </button>
            </div>
          </section>
        </form>
      ) : null}

      {view === 'schedules' ? (
        <div className="mod-compose">
          <section className="mod-card">
            <header className="mod-card__head">
              <h3>New recurring schedule</h3>
              <button
                type="button"
                className="mart-btn mart-btn--ghost mart-btn--sm"
                onClick={() =>
                  void port
                    .runExpenseSchedules?.()
                    .then(async () => {
                      setInfo('Due schedules posted.');
                      await load();
                    })
                    .catch((err: unknown) =>
                      setError(err instanceof Error ? err.message : 'Run failed'),
                    )
                }
              >
                Post due now
              </button>
            </header>
            <form className="mod-grid mod-grid--4" onSubmit={(e) => void saveSchedule(e)}>
              <label className="mart-field mod-span-2">
                <span className="mart-field__label">Purpose</span>
                <input
                  className="mart-input"
                  value={schedPurpose}
                  onChange={(e) => setSchedPurpose(e.target.value)}
                  placeholder="e.g. Shop rent"
                  required
                />
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Amount</span>
                <input
                  className="mart-input"
                  value={schedAmount}
                  onChange={(e) => setSchedAmount(e.target.value)}
                  inputMode="decimal"
                  required
                />
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Day of month</span>
                <input
                  className="mart-input"
                  value={schedDay}
                  onChange={(e) => setSchedDay(e.target.value)}
                  inputMode="numeric"
                  placeholder="1–28"
                />
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Category</span>
                <select
                  className="mart-select"
                  value={schedCategory}
                  onChange={(e) => setSchedCategory(e.target.value)}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <div className="mart-field mart-field--action">
                <span className="mart-field__label">&nbsp;</span>
                <button type="submit" className="mart-btn" disabled={saving}>
                  {saving ? 'Saving…' : 'Save schedule'}
                </button>
              </div>
            </form>
          </section>

          <div className="mart-table-wrap mod-table-wrap">
            <table className="mart-table">
              <thead>
                <tr>
                  <th>Purpose</th>
                  <th>Day</th>
                  <th>Amount</th>
                  <th>Category</th>
                  <th>Active</th>
                </tr>
              </thead>
              <tbody>
                {schedules.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="mart-muted">
                      No recurring schedules yet.
                    </td>
                  </tr>
                ) : (
                  schedules.map((s) => (
                    <tr key={s.id}>
                      <td data-label="Purpose" data-span="">
                        {s.purpose}
                      </td>
                      <td data-label="Day">{s.dayOfMonth}</td>
                      <td data-label="Amount">{money(Number(s.amount))}</td>
                      <td data-label="Category">{s.category}</td>
                      <td data-label="Active">{s.isActive ? 'Yes' : 'No'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {view === 'list' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', minHeight: 0, flex: 1 }}>
          <div className="mod-toolbar">
            <input
              className="mart-input mod-toolbar__search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search purpose, payee, notes…"
              aria-label="Search expenses"
            />
            <select
              className="mart-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter category"
            >
              <option value="all">All categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              className="mart-select"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
              aria-label="Sort expenses"
            >
              <option value="date:desc">Newest</option>
              <option value="date:asc">Oldest</option>
              <option value="amount:desc">Amount ↓</option>
              <option value="amount:asc">Amount ↑</option>
            </select>
            <button
              type="button"
              className="mart-btn mart-btn--ghost mart-btn--sm"
              onClick={() => void load()}
              disabled={loading}
            >
              {loading ? '…' : 'Refresh'}
            </button>
          </div>
          <p className="mod-toolbar__meta">
            Showing <strong>{filtered.length}</strong> of {expenses.length} · total{' '}
            <strong>{money(filtered.reduce((s, e) => s + Number(e.amount || 0), 0))}</strong>
          </p>
          <div className="mart-table-wrap mod-table-wrap">
            <table className="mart-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Purpose</th>
                  <th>Category</th>
                  <th>Amount</th>
                  <th>Mode</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="mart-muted">
                      No expenses this month match.
                    </td>
                  </tr>
                ) : (
                  filtered.map((e) => (
                    <tr key={e.id}>
                      <td data-label="Date">{formatDateDisplay(e.expenseDate)}</td>
                      <td data-label="Purpose" data-span="">
                        {e.purpose}
                        {e.isRecurringGenerated ? ' · auto' : ''}
                      </td>
                      <td data-label="Category">{e.category}</td>
                      <td data-label="Amount">{money(Number(e.amount))}</td>
                      <td data-label="Mode">{e.paymentMode ?? '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
