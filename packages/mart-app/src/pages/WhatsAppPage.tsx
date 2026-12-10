import { FormEvent, useCallback, useEffect, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import { formatDateTimeDisplay } from '../dateFormat';
import type {
  MartWhatsAppBroadcast,
  MartWhatsAppMessage,
  MartWhatsAppSettings,
} from '../types';

type Tab = 'settings' | 'send' | 'broadcast' | 'log';

export function WhatsAppPage(): JSX.Element {
  const port = useDataPort();
  const [tab, setTab] = useState<Tab>('settings');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [settings, setSettings] = useState<MartWhatsAppSettings | null>(null);
  const [enableWhatsApp, setEnableWhatsApp] = useState(false);
  const [invoiceEnabled, setInvoiceEnabled] = useState(false);
  const [invoiceTemplateName, setInvoiceTemplateName] = useState('invoice_receipt');
  const [marketingTemplateName, setMarketingTemplateName] = useState('festival_offer');
  const [shopDisplayName, setShopDisplayName] = useState('');
  const [requireOptInForInvoice, setRequireOptInForInvoice] = useState(false);

  const [sendMobile, setSendMobile] = useState('');
  const [sendTemplate, setSendTemplate] = useState('');
  const [sendMessage, setSendMessage] = useState('');
  const [sendParams, setSendParams] = useState('');

  const [broadcastTemplate, setBroadcastTemplate] = useState('');
  const [broadcastParams, setBroadcastParams] = useState('');
  const [broadcastNotes, setBroadcastNotes] = useState('');
  const [broadcasts, setBroadcasts] = useState<MartWhatsAppBroadcast[]>([]);

  const [messages, setMessages] = useState<MartWhatsAppMessage[]>([]);

  const online = port.mode === 'online' && Boolean(port.getWhatsAppSettings);

  const load = useCallback(async (): Promise<void> => {
    if (!online || !port.getWhatsAppSettings) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [wa, msg, bc] = await Promise.all([
        port.getWhatsAppSettings(),
        port.listWhatsAppMessages?.(100) ?? Promise.resolve([]),
        port.listWhatsAppBroadcasts?.() ?? Promise.resolve([]),
      ]);
      setSettings(wa);
      setEnableWhatsApp(wa.featureEnabled);
      setInvoiceEnabled(wa.settings.invoiceEnabled);
      setInvoiceTemplateName(wa.settings.invoiceTemplateName);
      setMarketingTemplateName(wa.settings.marketingTemplateName);
      setShopDisplayName(wa.settings.shopDisplayName);
      setRequireOptInForInvoice(wa.settings.requireOptInForInvoice);
      setSendTemplate(wa.settings.invoiceTemplateName);
      setBroadcastTemplate(wa.settings.marketingTemplateName);
      setMessages(msg);
      setBroadcasts(bc);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load WhatsApp');
    } finally {
      setLoading(false);
    }
  }, [online, port]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveSettings = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!port.updateWhatsAppSettings) return;
    setSaving(true);
    setError(null);
    setInfo(null);
    try {
      const next = await port.updateWhatsAppSettings({
        enableWhatsApp,
        invoiceEnabled,
        invoiceTemplateName: invoiceTemplateName.trim(),
        marketingTemplateName: marketingTemplateName.trim(),
        shopDisplayName: shopDisplayName.trim(),
        requireOptInForInvoice,
      });
      setSettings(next);
      setInfo('WhatsApp settings saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const sendOne = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!port.sendWhatsApp) return;
    setSaving(true);
    setError(null);
    setInfo(null);
    try {
      const params = sendParams
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      await port.sendWhatsApp({
        mobile: sendMobile.trim(),
        templateName: sendTemplate.trim() || undefined,
        message: sendMessage.trim() || undefined,
        templateParams: params.length ? params : undefined,
      });
      setInfo('Message queued');
      setSendMessage('');
      await load();
      setTab('log');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Send failed');
    } finally {
      setSaving(false);
    }
  };

  const startBroadcast = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!port.createWhatsAppBroadcast) return;
    const count = settings?.optedInCount ?? 0;
    if (
      !window.confirm(
        `Send marketing template to ${count.toLocaleString('en-IN')} opted-in customers?`,
      )
    ) {
      return;
    }
    setSaving(true);
    setError(null);
    setInfo(null);
    try {
      const params = broadcastParams
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      await port.createWhatsAppBroadcast({
        templateName: broadcastTemplate.trim() || undefined,
        templateParams: params.length ? params : undefined,
        notes: broadcastNotes.trim() || undefined,
      });
      setInfo('Broadcast queued');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Broadcast failed');
    } finally {
      setSaving(false);
    }
  };

  const cancelBroadcast = async (id: string): Promise<void> => {
    if (!port.cancelWhatsAppBroadcast) return;
    setSaving(true);
    setError(null);
    try {
      await port.cancelWhatsAppBroadcast(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancel failed');
    } finally {
      setSaving(false);
    }
  };

  if (!online) {
    return (
      <div className="mart-page">
        <div className="mart-page-head">
          <h2>WhatsApp</h2>
        </div>
        <p className="lead">
          WhatsApp settings, direct send, and festive broadcasts are available in the online Admin
          app. Follow <code>docs/WHATSAPP_SETUP.md</code> for Meta Business setup first.
        </p>
      </div>
    );
  }

  return (
    <div className="mart-page mart-page--fill">
      <div className="mart-page-head">
        <h2>WhatsApp</h2>
        <span className="sales-pill">
          {loading ? (
            <MartLoader variant="inline" label="Loading…" />
          ) : settings?.configured ? (
            `API ready · ${settings.optedInCount} opted-in`
          ) : (
            'API not configured'
          )}
        </span>
        <button type="button" className="mart-btn mart-btn--ghost" onClick={() => void load()}>
          Refresh
        </button>
      </div>

      {!settings?.configured ? (
        <p className="mart-error">
          Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID on the server. See
          docs/WHATSAPP_SETUP.md.
        </p>
      ) : null}

      {error ? <p className="mart-error">{error}</p> : null}
      {info ? <p className="mart-muted">{info}</p> : null}

      <div className="cust-toolbar" role="tablist" aria-label="WhatsApp sections">
        {(
          [
            ['settings', 'Settings'],
            ['send', 'Send one'],
            ['broadcast', 'Broadcast'],
            ['log', 'Message log'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`mart-btn mart-btn--sm${tab === id ? '' : ' mart-btn--ghost'}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'settings' ? (
        <form className="mart-form" onSubmit={(e) => void saveSettings(e)}>
          <label className="mart-field">
            <span>
              <input
                type="checkbox"
                checked={enableWhatsApp}
                onChange={(e) => setEnableWhatsApp(e.target.checked)}
              />{' '}
              Enable WhatsApp for this shop
            </span>
          </label>
          <label className="mart-field">
            <span>
              <input
                type="checkbox"
                checked={invoiceEnabled}
                onChange={(e) => setInvoiceEnabled(e.target.checked)}
              />{' '}
              Auto-send invoice Utility template after sale
            </span>
          </label>
          <label className="mart-field">
            <span>
              <input
                type="checkbox"
                checked={requireOptInForInvoice}
                onChange={(e) => setRequireOptInForInvoice(e.target.checked)}
              />{' '}
              Require WhatsApp opt-in for invoice messages
            </span>
          </label>
          <label className="mart-field">
            <span>Shop display name (template variable)</span>
            <input
              className="mart-input"
              value={shopDisplayName}
              onChange={(e) => setShopDisplayName(e.target.value)}
              placeholder="Your mart name"
            />
          </label>
          <label className="mart-field">
            <span>Invoice template name (Utility, approved in Meta)</span>
            <input
              className="mart-input"
              value={invoiceTemplateName}
              onChange={(e) => setInvoiceTemplateName(e.target.value)}
              required
            />
          </label>
          <label className="mart-field">
            <span>Marketing template name (festive / offers)</span>
            <input
              className="mart-input"
              value={marketingTemplateName}
              onChange={(e) => setMarketingTemplateName(e.target.value)}
              required
            />
          </label>
          <button type="submit" className="mart-btn" disabled={saving}>
            {saving ? 'Saving…' : 'Save settings'}
          </button>
        </form>
      ) : null}

      {tab === 'send' ? (
        <form className="mart-form" onSubmit={(e) => void sendOne(e)}>
          <label className="mart-field">
            <span>Customer mobile</span>
            <input
              className="mart-input"
              value={sendMobile}
              onChange={(e) => setSendMobile(e.target.value.replace(/\D/g, '').slice(0, 15))}
              placeholder="10-digit or 91…"
              required
            />
          </label>
          <label className="mart-field">
            <span>Template name (required outside 24h window)</span>
            <input
              className="mart-input"
              value={sendTemplate}
              onChange={(e) => setSendTemplate(e.target.value)}
              placeholder="invoice_receipt"
            />
          </label>
          <label className="mart-field">
            <span>Template params (comma-separated → {'{{1}}, {{2}}, …'})</span>
            <input
              className="mart-input"
              value={sendParams}
              onChange={(e) => setSendParams(e.target.value)}
              placeholder="Name, Shop, INV-1, 499.00"
            />
          </label>
          <label className="mart-field">
            <span>Or free-form text (only if customer messaged you recently)</span>
            <textarea
              className="mart-input"
              rows={3}
              value={sendMessage}
              onChange={(e) => setSendMessage(e.target.value)}
            />
          </label>
          <button type="submit" className="mart-btn" disabled={saving}>
            {saving ? 'Queueing…' : 'Queue message'}
          </button>
        </form>
      ) : null}

      {tab === 'broadcast' ? (
        <div className="mart-stack">
          <form className="mart-form" onSubmit={(e) => void startBroadcast(e)}>
            <p className="lead">
              Sends only to customers with WhatsApp opt-in ({settings?.optedInCount ?? 0}). Customer
              name is always {'{{1}}'}; add extra params below for {'{{2}}+'} .
            </p>
            <label className="mart-field">
              <span>Marketing template name</span>
              <input
                className="mart-input"
                value={broadcastTemplate}
                onChange={(e) => setBroadcastTemplate(e.target.value)}
                required
              />
            </label>
            <label className="mart-field">
              <span>Extra params after name (comma-separated)</span>
              <input
                className="mart-input"
                value={broadcastParams}
                onChange={(e) => setBroadcastParams(e.target.value)}
                placeholder="Shop name, Diwali, 10% off"
              />
            </label>
            <label className="mart-field">
              <span>Internal notes</span>
              <input
                className="mart-input"
                value={broadcastNotes}
                onChange={(e) => setBroadcastNotes(e.target.value)}
              />
            </label>
            <button type="submit" className="mart-btn" disabled={saving || !settings?.featureEnabled}>
              {saving ? 'Starting…' : 'Start broadcast'}
            </button>
          </form>

          <div className="mart-table-wrap">
            <table className="mart-table">
              <thead>
                <tr>
                  <th>Template</th>
                  <th>Status</th>
                  <th>Progress</th>
                  <th>Created</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {broadcasts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="mart-muted">
                      No broadcasts yet
                    </td>
                  </tr>
                ) : (
                  broadcasts.map((b) => (
                    <tr key={b.id}>
                      <td>{b.templateName}</td>
                      <td>{b.status}</td>
                      <td>
                        {b.sentCount}/{b.totalRecipients}
                        {b.failedCount ? ` · ${b.failedCount} failed` : ''}
                      </td>
                      <td>{formatDateTimeDisplay(b.createdAt)}</td>
                      <td>
                        {b.status === 'QUEUED' || b.status === 'RUNNING' || b.status === 'PENDING' ? (
                          <button
                            type="button"
                            className="mart-btn mart-btn--ghost mart-btn--sm"
                            onClick={() => void cancelBroadcast(b.id)}
                          >
                            Cancel
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === 'log' ? (
        <div className="mart-table-wrap">
          <table className="mart-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Mobile</th>
                <th>Purpose</th>
                <th>Status</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {messages.length === 0 ? (
                <tr>
                  <td colSpan={5} className="mart-muted">
                    No WhatsApp messages yet
                  </td>
                </tr>
              ) : (
                messages.map((m) => (
                  <tr key={m.id}>
                    <td>{formatDateTimeDisplay(m.createdAt)}</td>
                    <td>{m.mobile}</td>
                    <td>{m.purpose}</td>
                    <td>{m.status}</td>
                    <td>
                      {m.templateName ? `tmpl:${m.templateName}` : m.message}
                      {m.errorMessage ? ` — ${m.errorMessage}` : ''}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
