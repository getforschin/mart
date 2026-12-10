import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { useDataPort } from '../context';
import { humanizeThrownError } from '../apiErrors';
import type {
  MartSupportStats,
  MartSupportTicket,
  MartSupportTicketDetail,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../types';

const CATEGORIES: SupportTicketCategory[] = [
  'SUGGESTION',
  'BUG',
  'FEATURE',
  'COMPLAINT',
  'OTHER',
];

const PRIORITIES: SupportTicketPriority[] = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];

const STATUS_FILTERS: Array<{ id: SupportTicketStatus | 'ALL'; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'OPEN', label: 'Open' },
  { id: 'IN_PROGRESS', label: 'In progress' },
  { id: 'WAITING_ON_CLIENT', label: 'Waiting' },
  { id: 'RESOLVED', label: 'Resolved' },
  { id: 'CLOSED', label: 'Closed' },
];

function canHandle(role?: string): boolean {
  return role === 'MART_ADMIN' || role === 'SUPERADMIN';
}

function canSubmit(role?: string): boolean {
  return role === 'STORE_MANAGER' || role === 'MART_ADMIN' || role === 'SUPERADMIN';
}

function isPlatform(role?: string): boolean {
  return role === 'SUPERADMIN';
}

function formatAge(iso: string | null | undefined): string {
  if (!iso) return '—';
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 0) return 'just now';
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `${days}d`;
  return new Date(iso).toLocaleDateString();
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusClass(status: SupportTicketStatus): string {
  switch (status) {
    case 'OPEN':
      return 'support-pill support-pill--open';
    case 'IN_PROGRESS':
      return 'support-pill support-pill--progress';
    case 'WAITING_ON_CLIENT':
      return 'support-pill support-pill--waiting';
    case 'RESOLVED':
      return 'support-pill support-pill--resolved';
    case 'CLOSED':
      return 'support-pill support-pill--closed';
    default:
      return 'support-pill';
  }
}

function categoryLabel(category: SupportTicketCategory): string {
  switch (category) {
    case 'SUGGESTION':
      return 'Suggestion';
    case 'BUG':
      return 'Bug';
    case 'FEATURE':
      return 'Feature';
    case 'COMPLAINT':
      return 'Complaint';
    default:
      return 'Other';
  }
}

function statusLabel(status: SupportTicketStatus): string {
  return status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

function roleBadge(role: string, viewerRole?: string): string {
  if (role === 'SUPERADMIN') return 'Platform';
  if (role === 'MART_ADMIN' || role === 'STORE_MANAGER') {
    if (viewerRole === 'SUPERADMIN') return 'Store';
    return role === 'MART_ADMIN' ? 'Admin' : 'Manager';
  }
  return role;
}

export function SupportPage(): JSX.Element {
  const port = useDataPort();
  const [role, setRole] = useState<string | undefined>();
  const [tickets, setTickets] = useState<MartSupportTicket[]>([]);
  const [stats, setStats] = useState<MartSupportStats | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<MartSupportTicketDetail | null>(null);
  const [statusFilter, setStatusFilter] = useState<SupportTicketStatus | 'ALL'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<SupportTicketCategory | ''>('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [closeNote, setCloseNote] = useState('');
  const [closing, setClosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mobileShowThread, setMobileShowThread] = useState(false);

  const [newCategory, setNewCategory] = useState<SupportTicketCategory>('SUGGESTION');
  const [newPriority, setNewPriority] = useState<SupportTicketPriority>('NORMAL');
  const [newSubject, setNewSubject] = useState('');
  const [newBody, setNewBody] = useState('');

  const handler = canHandle(role);
  const platform = isPlatform(role);
  const submitter = canSubmit(role);

  const loadList = useCallback(async (): Promise<void> => {
    if (!port.listSupportTickets || !port.getSupportStats) {
      setError('Support is only available in the online admin portal.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const session = await port.getSessionInfo();
      setRole(session?.role);
      const allTenants = session?.role === 'SUPERADMIN';
      const [list, nextStats] = await Promise.all([
        port.listSupportTickets({
          status: statusFilter === 'ALL' ? undefined : statusFilter,
          category: categoryFilter || undefined,
          query: search.trim() || undefined,
          allTenants,
        }),
        port.getSupportStats(allTenants),
      ]);
      setTickets(list);
      setStats(nextStats);
      if (selectedId && !list.some((t) => t.id === selectedId)) {
        setSelectedId(null);
        setDetail(null);
        setMobileShowThread(false);
      }
    } catch (err) {
      setError(humanizeThrownError(err));
    } finally {
      setLoading(false);
    }
  }, [port, statusFilter, categoryFilter, search, selectedId]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!selectedId || !port.getSupportTicket) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    void port
      .getSupportTicket(selectedId)
      .then((row) => {
        if (!cancelled) setDetail(row);
      })
      .catch((err) => {
        if (!cancelled) setError(humanizeThrownError(err));
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, port]);

  const subtitle = useMemo(() => {
    if (platform) return 'Platform inbox — tickets from every store';
    if (role === 'STORE_MANAGER') return 'Your suggestions and issues';
    return 'Suggestions and issues for your store';
  }, [platform, role]);

  const selectTicket = (id: string): void => {
    setSelectedId(id);
    setComposing(false);
    setClosing(false);
    setReplyBody('');
    setCloseNote('');
    setMobileShowThread(true);
  };

  const onCreate = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!port.createSupportTicket) return;
    setBusy(true);
    setError(null);
    try {
      const created = await port.createSupportTicket({
        category: newCategory,
        priority: newPriority,
        subject: newSubject.trim(),
        body: newBody.trim(),
      });
      setNewSubject('');
      setNewBody('');
      setNewCategory('SUGGESTION');
      setNewPriority('NORMAL');
      setComposing(false);
      await loadList();
      selectTicket(created.id);
      setDetail(created);
    } catch (err) {
      setError(humanizeThrownError(err));
    } finally {
      setBusy(false);
    }
  };

  const onReply = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!selectedId || !port.replySupportTicket || !replyBody.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await port.replySupportTicket(selectedId, replyBody.trim());
      setReplyBody('');
      setDetail(updated);
      await loadList();
    } catch (err) {
      setError(humanizeThrownError(err));
    } finally {
      setBusy(false);
    }
  };

  const onStatus = async (status: SupportTicketStatus, note?: string): Promise<void> => {
    if (!selectedId || !port.updateSupportTicketStatus) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await port.updateSupportTicketStatus(selectedId, status, note);
      setDetail(updated);
      setClosing(false);
      setCloseNote('');
      await loadList();
    } catch (err) {
      setError(humanizeThrownError(err));
    } finally {
      setBusy(false);
    }
  };

  const showReplyBox = Boolean(
    detail &&
      detail.status !== 'CLOSED' &&
      (handler || role === 'STORE_MANAGER' || role === 'MART_ADMIN' || role === 'SUPERADMIN'),
  );

  return (
    <div className="mart-page mart-page--fill support-page">
      <div className="mart-page-head support-head">
        <div>
          <h2>Support</h2>
          <p className="lead">{subtitle}</p>
        </div>
        <div className="support-head__actions">
          <button
            type="button"
            className="mart-btn mart-btn--ghost"
            disabled={loading}
            onClick={() => void loadList()}
          >
            {loading ? '…' : 'Refresh'}
          </button>
          {submitter ? (
            <button
              type="button"
              className="mart-btn"
              onClick={() => {
                setComposing(true);
                setSelectedId(null);
                setDetail(null);
                setMobileShowThread(true);
              }}
            >
              New ticket
            </button>
          ) : null}
        </div>
      </div>

      {stats ? (
        <div className="support-stats" aria-label="Ticket counts">
          <span>
            Open <strong>{stats.open}</strong>
          </span>
          <span>
            Waiting <strong>{stats.waitingOnClient}</strong>
          </span>
          <span>
            Closed <strong>{stats.closed}</strong>
          </span>
        </div>
      ) : null}

      <div className="support-toolbar" role="group" aria-label="Filters">
        <div className="support-filters" role="tablist" aria-label="Status">
          {STATUS_FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={statusFilter === item.id}
              className={`support-filter${statusFilter === item.id ? ' is-active' : ''}`}
              onClick={() => setStatusFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <select
          className="support-select"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter((e.target.value || '') as SupportTicketCategory | '')}
          aria-label="Category"
        >
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {categoryLabel(c)}
            </option>
          ))}
        </select>
        <input
          className="support-search"
          type="search"
          placeholder="Search subject or id"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search tickets"
        />
      </div>

      {error ? <p className="support-error">{error}</p> : null}

      <div className={`support-layout${mobileShowThread ? ' support-layout--thread' : ''}`}>
        <aside className="support-list" aria-label="Tickets">
          {loading ? (
            <p className="support-empty">Loading…</p>
          ) : tickets.length === 0 ? (
            <p className="support-empty">No tickets match these filters.</p>
          ) : (
            <ul>
              {tickets.map((ticket) => (
                <li key={ticket.id}>
                  <button
                    type="button"
                    className={`support-row${selectedId === ticket.id ? ' is-selected' : ''}`}
                    onClick={() => selectTicket(ticket.id)}
                  >
                    <div className="support-row__top">
                      <span className="support-row__subject">{ticket.subject}</span>
                      <span className="support-row__age">
                        {formatAge(ticket.lastActivityAt ?? ticket.createdAt)}
                      </span>
                    </div>
                    <div className="support-row__meta">
                      {platform && ticket.tenantName ? (
                        <span className="support-row__tenant">{ticket.tenantName}</span>
                      ) : null}
                      <span className="support-pill support-pill--cat">
                        {categoryLabel(ticket.category)}
                      </span>
                      <span className={statusClass(ticket.status)}>{statusLabel(ticket.status)}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="support-thread" aria-label="Conversation">
          <button
            type="button"
            className="support-back"
            onClick={() => setMobileShowThread(false)}
          >
            ← Inbox
          </button>

          {composing ? (
            <form className="support-compose mart-form" onSubmit={onCreate}>
              <h3>New ticket</h3>
              <label>
                Category
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as SupportTicketCategory)}
                  required
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {categoryLabel(c)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Priority
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as SupportTicketPriority)}
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p.charAt(0) + p.slice(1).toLowerCase()}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Subject
                <input
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  maxLength={200}
                  required
                  placeholder="Short summary"
                />
              </label>
              <label>
                Description
                <textarea
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  rows={6}
                  required
                  placeholder="What should we know?"
                />
              </label>
              <div className="support-actions">
                <button type="submit" className="mart-btn" disabled={busy}>
                  {busy ? 'Sending…' : 'Submit'}
                </button>
                <button
                  type="button"
                  className="mart-btn mart-btn--ghost"
                  onClick={() => {
                    setComposing(false);
                    setMobileShowThread(false);
                  }}
                  disabled={busy}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : !selectedId ? (
            <div className="support-empty-pane">
              <p>Select a ticket to read the thread, or create a new one.</p>
            </div>
          ) : detailLoading && !detail ? (
            <p className="support-empty">Loading thread…</p>
          ) : detail ? (
            <>
              <header className="support-thread__head">
                <h3>{detail.subject}</h3>
                <div className="support-row__meta">
                  {platform && detail.tenantName ? (
                    <span className="support-row__tenant">{detail.tenantName}</span>
                  ) : null}
                  <span className="support-pill support-pill--cat">
                    {categoryLabel(detail.category)}
                  </span>
                  <span className={statusClass(detail.status)}>{statusLabel(detail.status)}</span>
                  <span className="support-muted">
                    by {detail.createdByName} · {formatWhen(detail.createdAt)}
                  </span>
                </div>
                {detail.closeNote ? (
                  <p className="support-close-note">Close note: {detail.closeNote}</p>
                ) : null}
              </header>

              <div className="support-messages">
                {detail.messages.map((msg) => (
                  <article key={msg.id} className="support-message">
                    <div className="support-message__meta">
                      <strong>{msg.authorName}</strong>
                      <span className="support-pill support-pill--role">
                        {roleBadge(msg.authorRole, role)}
                      </span>
                      <time dateTime={msg.createdAt}>{formatWhen(msg.createdAt)}</time>
                    </div>
                    <p>{msg.body}</p>
                  </article>
                ))}
              </div>

              {handler ? (
                <div className="support-staff-actions" role="group" aria-label="Status actions">
                  <button
                    type="button"
                    className="mart-btn mart-btn--ghost mart-btn--sm"
                    disabled={busy || detail.status === 'IN_PROGRESS'}
                    onClick={() => void onStatus('IN_PROGRESS')}
                  >
                    In progress
                  </button>
                  <button
                    type="button"
                    className="mart-btn mart-btn--ghost mart-btn--sm"
                    disabled={busy || detail.status === 'WAITING_ON_CLIENT'}
                    onClick={() => void onStatus('WAITING_ON_CLIENT')}
                  >
                    Waiting on client
                  </button>
                  <button
                    type="button"
                    className="mart-btn mart-btn--ghost mart-btn--sm"
                    disabled={busy || detail.status === 'RESOLVED'}
                    onClick={() => void onStatus('RESOLVED')}
                  >
                    Resolve
                  </button>
                  {detail.status === 'CLOSED' || detail.status === 'RESOLVED' ? (
                    <button
                      type="button"
                      className="mart-btn mart-btn--ghost mart-btn--sm"
                      disabled={busy}
                      onClick={() => void onStatus('OPEN')}
                    >
                      Reopen
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="mart-btn mart-btn--danger mart-btn--sm"
                      disabled={busy}
                      onClick={() => setClosing((v) => !v)}
                    >
                      Close
                    </button>
                  )}
                </div>
              ) : null}

              {closing ? (
                <form
                  className="support-close-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void onStatus('CLOSED', closeNote.trim());
                  }}
                >
                  <label>
                    Close note
                    <textarea
                      value={closeNote}
                      onChange={(e) => setCloseNote(e.target.value)}
                      rows={3}
                      required
                      placeholder="Short resolution summary"
                    />
                  </label>
                  <div className="support-actions">
                    <button type="submit" className="mart-btn mart-btn--danger" disabled={busy}>
                      Confirm close
                    </button>
                    <button
                      type="button"
                      className="mart-btn mart-btn--ghost"
                      onClick={() => setClosing(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : null}

              {showReplyBox ? (
                <form className="support-reply" onSubmit={onReply}>
                  <label>
                    {handler ? 'Reply' : 'Add follow-up'}
                    <textarea
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      rows={3}
                      required
                      placeholder={handler ? 'Write a reply…' : 'Add more detail…'}
                    />
                  </label>
                  <button type="submit" className="mart-btn" disabled={busy || !replyBody.trim()}>
                    {busy ? 'Sending…' : 'Send'}
                  </button>
                </form>
              ) : null}
            </>
          ) : (
            <p className="support-empty">Ticket not found.</p>
          )}
        </section>
      </div>
    </div>
  );
}
