import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import { formatDateTimeDisplay } from '../dateFormat';
import { buildSampleReceiptHtml, printWebReceipt } from '../printReceipt';
import {
  DEFAULT_RECEIPT_FORMAT_SETTINGS,
  RECEIPT_TEMPLATE_CATALOG,
  canEditReceiptPrintSettings,
  validateReceiptFormatSettings,
  type ReceiptFormatSettings,
  type ReceiptPaperWidthMm,
  type ReceiptTemplateId,
} from '../receiptFormatTypes';

type FormState = {
  paperWidthMm: '58' | '80';
  templateId: ReceiptTemplateId;
  legalName: string;
  addressText: string;
  phone: string;
  gstin: string;
  fssai: string;
  upiId: string;
  footerText: string;
};

function settingsToForm(settings: ReceiptFormatSettings): FormState {
  return {
    paperWidthMm: String(settings.paperWidthMm) as '58' | '80',
    templateId: settings.templateId,
    legalName: settings.shopProfile.legalName,
    addressText: settings.shopProfile.addressLines.join('\n'),
    phone: settings.shopProfile.phone,
    gstin: settings.shopProfile.gstin,
    fssai: settings.shopProfile.fssai,
    upiId: settings.shopProfile.upiId,
    footerText: settings.shopProfile.footerLines.join('\n'),
  };
}

function formToSettings(form: FormState): Partial<ReceiptFormatSettings> {
  return {
    paperWidthMm: Number(form.paperWidthMm) as ReceiptPaperWidthMm,
    templateId: form.templateId,
    shopProfile: {
      legalName: form.legalName,
      addressLines: form.addressText.split('\n'),
      phone: form.phone,
      gstin: form.gstin,
      fssai: form.fssai,
      upiId: form.upiId,
      footerLines: form.footerText.split('\n'),
    },
  };
}

export function PrinterSettingsPage(): JSX.Element {
  const port = useDataPort();
  const [sessionRole, setSessionRole] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(() => settingsToForm(DEFAULT_RECEIPT_FORMAT_SETTINGS));
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const online = port.mode === 'online' && Boolean(port.getReceiptPrintSettings);
  const canEdit = canEditReceiptPrintSettings(sessionRole);

  const load = useCallback(async (): Promise<void> => {
    if (!online || !port.getReceiptPrintSettings) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [settings, session] = await Promise.all([
        port.getReceiptPrintSettings(),
        port.getSessionInfo(),
      ]);
      setSessionRole(session?.role);
      setForm(settingsToForm(settings));
      setSavedAt(settings.updatedAt ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load receipt settings');
    } finally {
      setLoading(false);
    }
  }, [online, port]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedTemplate = useMemo(
    () => RECEIPT_TEMPLATE_CATALOG.find((t) => t.id === form.templateId) ?? null,
    [form.templateId],
  );

  const validatedFormat = useMemo(() => validateReceiptFormatSettings(formToSettings(form)), [form]);

  const previewHtml = useMemo(() => {
    if (!validatedFormat.ok) {
      return `<!DOCTYPE html><html><body style="font-family:Georgia,serif;padding:16px;color:#9a3412;background:#fff7ed">
        <strong>Fix these before preview</strong>
        ${validatedFormat.errors.map((e) => `<div style="margin-top:6px">${e}</div>`).join('')}
      </body></html>`;
    }
    return buildSampleReceiptHtml(validatedFormat.value);
  }, [validatedFormat]);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]): void => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setInfo(null);
  };

  const onSave = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!canEdit) {
      setError(`Cannot save with role ${sessionRole || 'unknown'} — need MART_ADMIN or SUPERADMIN`);
      return;
    }
    if (!port.updateReceiptPrintSettings) {
      setError('Save API is not available in this session — reload Admin');
      return;
    }
    if (!validatedFormat.ok) {
      setError(validatedFormat.errors[0] ?? 'Invalid settings');
      return;
    }
    setSaving(true);
    setError(null);
    setInfo(null);
    try {
      const saved = await port.updateReceiptPrintSettings({
        paperWidthMm: validatedFormat.value.paperWidthMm,
        templateId: validatedFormat.value.templateId,
        shopProfile: validatedFormat.value.shopProfile,
      });
      setForm(settingsToForm(saved));
      setSavedAt(saved.updatedAt ?? null);
      setInfo('Saved to central database — POS will use this after Sync / Refresh from central');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const onPrintSample = (): void => {
    if (!validatedFormat.ok) {
      setError(validatedFormat.errors[0] ?? 'Invalid settings');
      return;
    }
    const ok = printWebReceipt(
      {
        shopName: validatedFormat.value.shopProfile.legalName || 'Sample Mart',
        invoiceNumber: 'SAMPLE-001',
        createdAt: new Date().toISOString(),
        customerName: 'Walk-in',
        cashierName: 'Admin',
        saleType: 'CASH_SALE',
        paymentChannel: 'UPI',
        items: [
          { productName: 'Sample Item A', quantity: 2, netAmount: 80, mrp: 100, discountAmount: 20 },
          { productName: 'Sample Item B', quantity: 1, netAmount: 45, mrp: 45 },
        ],
        totalMrp: 145,
        subtotal: 125,
        discountAmount: 20,
        roundOff: 0,
        netPay: 125,
      },
      validatedFormat.value,
    );
    if (!ok) setError('Could not open the print dialog');
  };

  if (!online) {
    return (
      <div className="mart-page">
        <div className="mart-page-head">
          <h2>Printers</h2>
        </div>
        <p className="lead">
          Receipt format settings are stored in the central database and edited from the online Admin
          app. Device printer connection (IP / ESC/POS) remains on the POS terminal.
        </p>
      </div>
    );
  }

  const previewKey = `${form.templateId}-${form.paperWidthMm}-${form.legalName}-${form.upiId}-${form.gstin}-${form.addressText}-${form.footerText}-${form.phone}-${form.fssai}`;

  return (
    <div className="mart-page receipt-print-page">
      <div className="mart-page-head">
        <h2>Printers</h2>
        <span className="sales-pill">
          {loading ? (
            <MartLoader variant="inline" label="Loading…" />
          ) : canEdit ? (
            'Store admin · editable'
          ) : (
            'View only'
          )}
        </span>
        <button type="button" className="mart-btn mart-btn--ghost" onClick={() => void load()} disabled={loading}>
          {loading ? '…' : 'Refresh'}
        </button>
      </div>

      {error ? <p className="mart-error">{error}</p> : null}
      {info ? <p className="printers-status">{info}</p> : null}
      {savedAt ? (
        <p className="mart-muted">Last saved: {formatDateTimeDisplay(savedAt)}</p>
      ) : null}
      {!canEdit ? (
        <p className="mart-error">
          Logged in as {sessionRole || 'unknown role'} — only MART_ADMIN / SUPERADMIN can save.
        </p>
      ) : null}

      <form className="receipt-print-shell" onSubmit={(e) => void onSave(e)}>
        <div className="receipt-print-layout">
          <div className="receipt-print-form">
            <section className={`receipt-print-card${canEdit ? '' : ' is-readonly'}`}>
              <h3>Receipt layout</h3>
              <label className="receipt-print-field">
                <span>Paper width</span>
                <select
                  value={form.paperWidthMm}
                  disabled={!canEdit || loading || saving}
                  onChange={(e) => setField('paperWidthMm', e.target.value as '58' | '80')}
                >
                  <option value="80">80 mm</option>
                  <option value="58">58 mm</option>
                </select>
              </label>

              <div className="receipt-print-templates" role="radiogroup" aria-label="Receipt template">
                {RECEIPT_TEMPLATE_CATALOG.map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    disabled={!canEdit || loading || saving}
                    className={`receipt-print-template${form.templateId === template.id ? ' is-active' : ''}`}
                    onClick={() => setField('templateId', template.id)}
                  >
                    <strong>{template.name}</strong>
                    <span>{template.description}</span>
                  </button>
                ))}
              </div>
              {selectedTemplate?.requiresUpi ? (
                <p className="mart-muted receipt-print-hint">Requires a UPI ID in the shop profile.</p>
              ) : null}
            </section>

            <section className={`receipt-print-card${canEdit ? '' : ' is-readonly'}`}>
              <h3>Shop profile on receipt</h3>
              <fieldset disabled={!canEdit || loading || saving} className="receipt-print-fieldset">
                <label className="receipt-print-field">
                  <span>Legal / shop name</span>
                  <input
                    value={form.legalName}
                    onChange={(e) => setField('legalName', e.target.value)}
                    placeholder="As printed on the bill"
                  />
                </label>
                <label className="receipt-print-field">
                  <span>Address (one line per row, max 4)</span>
                  <textarea
                    rows={3}
                    value={form.addressText}
                    onChange={(e) => setField('addressText', e.target.value)}
                  />
                </label>
                <div className="receipt-print-grid">
                  <label className="receipt-print-field">
                    <span>Phone</span>
                    <input value={form.phone} onChange={(e) => setField('phone', e.target.value)} />
                  </label>
                  <label className="receipt-print-field">
                    <span>GSTIN</span>
                    <input
                      value={form.gstin}
                      onChange={(e) => setField('gstin', e.target.value.toUpperCase().slice(0, 15))}
                      maxLength={15}
                    />
                  </label>
                  <label className="receipt-print-field">
                    <span>FSSAI</span>
                    <input value={form.fssai} onChange={(e) => setField('fssai', e.target.value)} />
                  </label>
                  <label className="receipt-print-field">
                    <span>UPI ID {form.templateId === 'upi-fast-pay' ? '(required)' : ''}</span>
                    <input
                      value={form.upiId}
                      onChange={(e) => setField('upiId', e.target.value)}
                      placeholder="shop@upi"
                    />
                  </label>
                </div>
                <label className="receipt-print-field">
                  <span>Footer lines (one per row, max 4)</span>
                  <textarea
                    rows={3}
                    value={form.footerText}
                    onChange={(e) => setField('footerText', e.target.value)}
                  />
                </label>
              </fieldset>
            </section>
          </div>

          <aside className="receipt-print-preview" aria-label="Receipt print preview">
            <div className="receipt-print-preview__head">
              <div>
                <strong>Live print preview</strong>
                <span className="mart-muted">
                  {form.templateId} · {form.paperWidthMm}mm — updates as you edit
                </span>
              </div>
            </div>
            <div className="receipt-print-preview__stage">
              <div
                className="receipt-print-preview__paper"
                style={{ width: `${Number(form.paperWidthMm) === 58 ? 210 : 280}px` }}
              >
                <iframe key={previewKey} title="Receipt preview" srcDoc={previewHtml} />
              </div>
            </div>
          </aside>
        </div>

        <div className="receipt-print-actions">
          <button type="submit" className="mart-btn" disabled={!canEdit || saving || loading}>
            {saving ? 'Saving…' : 'Save to central'}
          </button>
          <button
            type="button"
            className="mart-btn mart-btn--ghost"
            onClick={onPrintSample}
            disabled={loading}
          >
            Print sample
          </button>
          {!canEdit ? (
            <span className="mart-muted">Sign in as store admin to enable Save.</span>
          ) : null}
        </div>
      </form>
    </div>
  );
}
