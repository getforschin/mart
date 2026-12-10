import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import { buildSampleReceiptHtml } from '../printReceipt';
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

  const previewHtml = useMemo(() => {
    const validated = validateReceiptFormatSettings(formToSettings(form));
    if (!validated.ok) {
      return `<!DOCTYPE html><html><body style="font-family:sans-serif;padding:12px;color:#b00">
        ${validated.errors.map((e) => `<div>${e}</div>`).join('')}
      </body></html>`;
    }
    return buildSampleReceiptHtml(validated.value);
  }, [form]);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]): void => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setInfo(null);
  };

  const onSave = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!port.updateReceiptPrintSettings || !canEdit) return;
    const validated = validateReceiptFormatSettings(formToSettings(form));
    if (!validated.ok) {
      setError(validated.errors[0] ?? 'Invalid settings');
      return;
    }
    setSaving(true);
    setError(null);
    setInfo(null);
    try {
      const saved = await port.updateReceiptPrintSettings({
        paperWidthMm: validated.value.paperWidthMm,
        templateId: validated.value.templateId,
        shopProfile: validated.value.shopProfile,
      });
      setForm(settingsToForm(saved));
      setSavedAt(saved.updatedAt ?? null);
      setInfo('Receipt print settings saved to central database');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const onPrintSample = (): void => {
    const validated = validateReceiptFormatSettings(formToSettings(form));
    if (!validated.ok) {
      setError(validated.errors[0] ?? 'Invalid settings');
      return;
    }
    const html = buildSampleReceiptHtml(validated.value);
    const w = window.open('', '_blank', 'noopener,noreferrer,width=420,height=720');
    if (!w) {
      setError('Pop-up blocked — allow pop-ups to print a sample');
      return;
    }
    w.document.open();
    w.document.write(html.replace('</body>', '<script>window.onload=function(){setTimeout(function(){window.print()},200)}</script></body>'));
    w.document.close();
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

  return (
    <div className="mart-page mart-page--fill receipt-print-page">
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
        <button type="button" className="mart-btn mart-btn--ghost" onClick={() => void load()}>
          Refresh
        </button>
      </div>

      <p className="lead">
        Configure the thermal receipt layout used by web billing and POS. Only store admin
        (MART_ADMIN) and super admin can save changes.
      </p>

      {error ? <p className="mart-error">{error}</p> : null}
      {info ? <p className="mart-muted">{info}</p> : null}
      {savedAt ? (
        <p className="mart-muted">Last saved: {new Date(savedAt).toLocaleString()}</p>
      ) : null}
      {!canEdit ? (
        <p className="mart-error">
          You can view settings but only store admin or super admin can change them.
        </p>
      ) : null}

      <div className="receipt-print-layout">
        <form className="mart-form mart-form--wide receipt-print-form" onSubmit={(e) => void onSave(e)}>
          <fieldset disabled={!canEdit || loading || saving}>
            <legend>Layout</legend>
            <label>
              Paper width
              <select
                value={form.paperWidthMm}
                onChange={(e) => setField('paperWidthMm', e.target.value as '58' | '80')}
              >
                <option value="80">80 mm</option>
                <option value="58">58 mm</option>
              </select>
            </label>
            <label>
              Template
              <select
                value={form.templateId}
                onChange={(e) => setField('templateId', e.target.value as ReceiptTemplateId)}
              >
                {RECEIPT_TEMPLATE_CATALOG.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            {selectedTemplate ? (
              <p className="mart-muted receipt-print-hint">{selectedTemplate.description}</p>
            ) : null}
          </fieldset>

          <fieldset disabled={!canEdit || loading || saving}>
            <legend>Shop header on receipt</legend>
            <label>
              Legal / shop name
              <input
                value={form.legalName}
                onChange={(e) => setField('legalName', e.target.value)}
                placeholder="As printed on the bill"
              />
            </label>
            <label>
              Address (one line per row, max 4)
              <textarea
                rows={3}
                value={form.addressText}
                onChange={(e) => setField('addressText', e.target.value)}
              />
            </label>
            <label>
              Phone
              <input value={form.phone} onChange={(e) => setField('phone', e.target.value)} />
            </label>
            <label>
              GSTIN
              <input
                value={form.gstin}
                onChange={(e) => setField('gstin', e.target.value.toUpperCase().slice(0, 15))}
                maxLength={15}
              />
            </label>
            <label>
              FSSAI
              <input value={form.fssai} onChange={(e) => setField('fssai', e.target.value)} />
            </label>
            <label>
              UPI ID {form.templateId === 'upi-fast-pay' ? '(required)' : '(optional)'}
              <input
                value={form.upiId}
                onChange={(e) => setField('upiId', e.target.value)}
                placeholder="shop@upi"
              />
            </label>
            <label>
              Footer lines (one per row, max 4)
              <textarea
                rows={3}
                value={form.footerText}
                onChange={(e) => setField('footerText', e.target.value)}
              />
            </label>
          </fieldset>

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
          </div>
        </form>

        <div className="receipt-print-preview">
          <div className="receipt-print-preview__head">
            <strong>Live preview</strong>
            <span className="mart-muted">
              {form.templateId} · {form.paperWidthMm}mm
            </span>
          </div>
          <iframe
            title="Receipt preview"
            className="receipt-print-preview__frame"
            srcDoc={previewHtml}
          />
        </div>
      </div>
    </div>
  );
}
