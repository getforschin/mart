import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { formatDateTimeDisplay } from '@mart/app';
import {
  DEFAULT_LABEL_PRINT_SETTINGS,
  DEFAULT_RECEIPT_PRINT_SETTINGS,
  validateLabelPrintSettings,
  validateReceiptPrintSettings,
  type LabelPrintSettings,
  type LabelTemplateMeta,
  type ReceiptPrintSettings,
  type ReceiptTemplateMeta,
  type SystemPrinterInfo,
} from '../../shared/print-types';
import { UserRole, type InventoryRow } from '../../shared/types';
import { PrintPreviewPane } from '../components/PrintPreviewPane';

type FieldErrors = Record<string, string>;
type TabId = 'receipts' | 'labels' | 'print';

function canEditCentralFormat(role: string | null | undefined): boolean {
  return role === UserRole.MART_ADMIN || role === UserRole.SUPERADMIN;
}

interface PreviewState {
  imageDataUrl: string;
  title: string;
  subtitle: string;
  paperHint: string;
}

function requirePrintPreviewBridge(): NonNullable<Window['posApi']> {
  const api = window.posApi;
  if (!api) {
    throw new Error('POS bridge unavailable — restart the POS app.');
  }
  if (
    typeof api.previewReceiptSample !== 'function' ||
    typeof api.previewLabelSample !== 'function'
  ) {
    throw new Error(
      'Print preview APIs are missing in this session. Fully restart POS (stop npm run pos:dev, start again). Vite HMR does not reload the Electron preload.',
    );
  }
  return api;
}

function receiptToForm(settings: ReceiptPrintSettings) {
  return {
    connection: settings.connection,
    deviceName: settings.deviceName,
    host: settings.host,
    port: String(settings.port),
    paperWidthMm: String(settings.paperWidthMm) as '58' | '80',
    profile: settings.profile,
    templateId: settings.templateId,
    autoCut: settings.autoCut,
    openDrawerOnCash: settings.openDrawerOnCash,
    silent: settings.silent,
    preferEscPos: settings.preferEscPos,
    legalName: settings.shopProfile.legalName,
    addressText: settings.shopProfile.addressLines.join('\n'),
    phone: settings.shopProfile.phone,
    gstin: settings.shopProfile.gstin,
    fssai: settings.shopProfile.fssai,
    upiId: settings.shopProfile.upiId,
    footerText: settings.shopProfile.footerLines.join('\n'),
  };
}

type ReceiptForm = ReturnType<typeof receiptToForm>;

function receiptFormToPartial(form: ReceiptForm): Partial<ReceiptPrintSettings> {
  return {
    connection: form.connection,
    deviceName: form.deviceName,
    host: form.host,
    port: Number(form.port),
    paperWidthMm: Number(form.paperWidthMm) as 58 | 80,
    profile: form.profile,
    templateId: form.templateId,
    autoCut: form.autoCut,
    openDrawerOnCash: form.openDrawerOnCash,
    silent: form.silent,
    preferEscPos: form.preferEscPos,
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

function labelToForm(settings: LabelPrintSettings) {
  return {
    connection: settings.connection,
    protocol: settings.protocol,
    deviceName: settings.deviceName,
    host: settings.host,
    port: String(settings.port),
    templateId: settings.templateId,
    gapMm: String(settings.gapMm),
    offsetXmm: String(settings.offsetXmm),
    offsetYmm: String(settings.offsetYmm),
    copiesDefault: String(settings.copiesDefault),
    silent: settings.silent,
    preferTspl: settings.preferTspl,
    barcodeSource: settings.barcodeSource,
    showShopName: settings.showShopName,
    internalBarcodePrefix: settings.internalBarcodePrefix,
  };
}

type LabelForm = ReturnType<typeof labelToForm>;

function labelFormToPartial(form: LabelForm): Partial<LabelPrintSettings> {
  return {
    connection: form.connection,
    protocol: form.protocol,
    deviceName: form.deviceName,
    host: form.host,
    port: Number(form.port),
    templateId: form.templateId,
    gapMm: Number(form.gapMm),
    offsetXmm: Number(form.offsetXmm),
    offsetYmm: Number(form.offsetYmm),
    copiesDefault: Number(form.copiesDefault),
    silent: form.silent,
    preferTspl: form.preferTspl,
    barcodeSource: form.barcodeSource,
    showShopName: form.showShopName,
    internalBarcodePrefix: form.internalBarcodePrefix,
  };
}

function validateReceiptConnectionForm(form: ReceiptForm): {
  errors: FieldErrors;
  messages: string[];
} {
  const errors: FieldErrors = {};
  if (!form.port.trim() || Number.isNaN(Number(form.port))) errors.port = 'Enter a valid port';
  if (form.connection === 'network' && !form.host.trim()) errors.host = 'Host / IP required';
  const result = validateReceiptPrintSettings(receiptFormToPartial(form));
  const connectionMessages = result.ok
    ? []
    : result.errors.filter(
        (e) =>
          e.toLowerCase().includes('host') ||
          e.toLowerCase().includes('port') ||
          e.toLowerCase().includes('connection'),
      );
  return { errors, messages: connectionMessages };
}

function validateReceiptFormatForm(form: ReceiptForm): { errors: FieldErrors; messages: string[] } {
  const errors: FieldErrors = {};
  if (form.templateId === 'upi-fast-pay' && !form.upiId.trim()) {
    errors.upiId = 'UPI ID required for UPI Fast Pay';
  }
  if (form.gstin.trim()) {
    const gstin = form.gstin.trim().toUpperCase();
    if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
      errors.gstin = 'GSTIN must be 15 characters';
    }
  }
  if (form.upiId.trim() && !/^[\w.\-]+@[\w.\-]+$/.test(form.upiId.trim())) {
    errors.upiId = 'Use format name@bank';
  }
  const result = validateReceiptPrintSettings(receiptFormToPartial(form));
  return { errors, messages: result.ok ? [] : result.errors };
}

function validateLabelForm(form: LabelForm): { errors: FieldErrors; messages: string[] } {
  const errors: FieldErrors = {};
  if (!form.port.trim() || Number.isNaN(Number(form.port))) errors.port = 'Enter a valid port';
  if (form.connection === 'network' && !form.host.trim()) errors.host = 'Host / IP required';
  const ox = Number(form.offsetXmm);
  const oy = Number(form.offsetYmm);
  if (Number.isNaN(ox) || ox < -20 || ox > 20) errors.offsetXmm = 'Offset X must be -20 to 20';
  if (Number.isNaN(oy) || oy < -20 || oy > 20) errors.offsetYmm = 'Offset Y must be -20 to 20';
  const copies = Number(form.copiesDefault);
  if (!Number.isInteger(copies) || copies < 1 || copies > 999) {
    errors.copiesDefault = 'Copies must be 1–999';
  }
  const result = validateLabelPrintSettings(labelFormToPartial(form));
  return { errors, messages: result.ok ? [] : result.errors };
}

export function PrinterSettingsPage(): JSX.Element {
  const [tab, setTab] = useState<TabId>('receipts');
  const [receiptForm, setReceiptForm] = useState<ReceiptForm>(() =>
    receiptToForm(DEFAULT_RECEIPT_PRINT_SETTINGS),
  );
  const [labelForm, setLabelForm] = useState<LabelForm>(() => labelToForm(DEFAULT_LABEL_PRINT_SETTINGS));
  const [receiptTemplates, setReceiptTemplates] = useState<ReceiptTemplateMeta[]>([]);
  const [labelTemplates, setLabelTemplates] = useState<LabelTemplateMeta[]>([]);
  const [printers, setPrinters] = useState<SystemPrinterInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportMsg, setSupportMsg] = useState<string | null>(null);
  const [sessionRole, setSessionRole] = useState<string | null>(null);
  const [formatSyncedAt, setFormatSyncedAt] = useState<string | null>(null);
  const [refreshingFormat, setRefreshingFormat] = useState(false);

  // Print labels queue
  const [stockQuery, setStockQuery] = useState('');
  const [stockRows, setStockRows] = useState<InventoryRow[]>([]);
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [stockLoading, setStockLoading] = useState(false);

  const canEditFormat = canEditCentralFormat(sessionRole);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [receiptSettings, labelSettings, rTemplates, lTemplates, printerList, syncMeta, session] =
        await Promise.all([
          window.posApi!.getReceiptPrintSettings(),
          window.posApi!.getLabelPrintSettings(),
          window.posApi!.listReceiptTemplates(),
          window.posApi!.listLabelTemplates(),
          window.posApi!.listSystemPrinters(),
          window.posApi!.getReceiptFormatSyncMeta(),
          window.posApi!.getSession(),
        ]);
      setReceiptForm(receiptToForm(receiptSettings));
      setLabelForm(labelToForm(labelSettings));
      setReceiptTemplates(rTemplates);
      setLabelTemplates(lTemplates);
      setPrinters(printerList);
      setFormatSyncedAt(syncMeta.syncedAt ?? null);
      setSessionRole(session?.user.role ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load printer settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const loadStock = useCallback(async (q: string) => {
    setStockLoading(true);
    try {
      const rows = await window.posApi!.listInventory(q, { inStockOnly: false, sortBy: 'name' });
      setStockRows(rows.slice(0, 200));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load stock');
    } finally {
      setStockLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab !== 'print') return;
    const timer = window.setTimeout(() => void loadStock(stockQuery), 250);
    return () => window.clearTimeout(timer);
  }, [tab, stockQuery, loadStock]);

  const refreshReceiptSamplePreview = useCallback(async (): Promise<void> => {
    if (receiptForm.templateId === 'upi-fast-pay' && !receiptForm.upiId.trim()) {
      setPreview(null);
      return;
    }
    setPreviewLoading(true);
    try {
      const api = requirePrintPreviewBridge();
      const result = await api.previewReceiptSample(receiptFormToPartial(receiptForm));
      setPreview({
        imageDataUrl: result.imageDataUrl,
        title: 'Receipt print preview',
        subtitle: `${result.templateId} · ${result.paperWidthMm}mm sample`,
        paperHint: 'This image matches what the thermal printer will produce (sample bill).',
      });
      setError(null);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Could not render receipt preview');
    } finally {
      setPreviewLoading(false);
    }
  }, [receiptForm]);

  const refreshLabelSamplePreview = useCallback(async (): Promise<void> => {
    const { errors } = validateLabelForm(labelForm);
    if (errors.offsetXmm || errors.offsetYmm || errors.copiesDefault) {
      setPreview(null);
      return;
    }
    setPreviewLoading(true);
    try {
      const api = requirePrintPreviewBridge();
      const result = await api.previewLabelSample(labelFormToPartial(labelForm));
      setPreview({
        imageDataUrl: result.imageDataUrl,
        title: 'Label print preview',
        subtitle: `${result.templateId} · ${result.widthMm}×${result.heightMm}mm sample`,
        paperHint: 'Sticker image preview — scan-ready barcode as on the label printer.',
      });
      setError(null);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Could not render label preview');
    } finally {
      setPreviewLoading(false);
    }
  }, [labelForm]);

  useEffect(() => {
    if (loading) return;
    if (tab === 'receipts') {
      const timer = window.setTimeout(() => void refreshReceiptSamplePreview(), 400);
      return () => window.clearTimeout(timer);
    }
    if (tab === 'labels') {
      const timer = window.setTimeout(() => void refreshLabelSamplePreview(), 400);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [tab, loading, refreshReceiptSamplePreview, refreshLabelSamplePreview]);

  const selectedTemplate = useMemo(
    () => receiptTemplates.find((t) => t.id === receiptForm.templateId) ?? null,
    [receiptTemplates, receiptForm.templateId],
  );

  const setReceiptField = <K extends keyof ReceiptForm>(key: K, value: ReceiptForm[K]): void => {
    setReceiptForm((prev) => ({ ...prev, [key]: value }));
    setStatus(null);
  };

  const setLabelField = <K extends keyof LabelForm>(key: K, value: LabelForm[K]): void => {
    setLabelForm((prev) => ({ ...prev, [key]: value }));
    setStatus(null);
  };

  const handleSaveReceipt = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const connectionCheck = validateReceiptConnectionForm(receiptForm);
    const formatCheck = canEditFormat
      ? validateReceiptFormatForm(receiptForm)
      : { errors: {}, messages: [] as string[] };
    const errors = { ...connectionCheck.errors, ...formatCheck.errors };
    setFieldErrors(errors);
    if (
      connectionCheck.messages.length ||
      formatCheck.messages.length ||
      Object.keys(errors).length
    ) {
      setError(
        connectionCheck.messages[0] ??
          formatCheck.messages[0] ??
          Object.values(errors)[0],
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const partial = receiptFormToPartial(receiptForm);
      let saved = await window.posApi!.saveReceiptConnectionSettings(partial);

      if (canEditFormat) {
        const pushed = await window.posApi!.pushReceiptFormatToCentral(partial);
        saved = pushed.settings;
        setFormatSyncedAt(pushed.syncMeta.syncedAt);
        setStatus('Connection saved locally · receipt format saved to central');
      } else {
        setStatus('This terminal’s printer connection saved (format stays from central)');
      }
      setReceiptForm(receiptToForm(saved));
      setFieldErrors({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleRefreshFormat = async (): Promise<void> => {
    setRefreshingFormat(true);
    setError(null);
    try {
      const result = await window.posApi!.refreshReceiptFormatFromCentral();
      setReceiptForm(receiptToForm(result.settings));
      setFormatSyncedAt(result.syncMeta.syncedAt);
      setStatus('Receipt format refreshed from central');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not refresh from central');
    } finally {
      setRefreshingFormat(false);
    }
  };

  const handleSaveLabels = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const { errors, messages } = validateLabelForm(labelForm);
    setFieldErrors(errors);
    if (messages.length || Object.keys(errors).length) {
      setError(messages[0] ?? Object.values(errors)[0]);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await window.posApi!.saveLabelPrintSettings(labelFormToPartial(labelForm));
      setLabelForm(labelToForm(saved));
      setStatus('Label printer settings saved');
      setFieldErrors({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleTestReceipt = async (): Promise<void> => {
    const connectionCheck = validateReceiptConnectionForm(receiptForm);
    const formatCheck = validateReceiptFormatForm(receiptForm);
    const errors = { ...connectionCheck.errors, ...formatCheck.errors };
    setFieldErrors(errors);
    if (Object.keys(errors).length || formatCheck.messages.length) {
      setError(Object.values(errors)[0] ?? formatCheck.messages[0]);
      return;
    }
    setTesting(true);
    setError(null);
    try {
      const partial = receiptFormToPartial(receiptForm);
      await window.posApi!.saveReceiptConnectionSettings(partial);
      const result = await window.posApi!.printTestReceipt();
      setStatus(result.message ?? (result.printed ? 'Test receipt sent' : 'Test print incomplete'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test print failed');
    } finally {
      setTesting(false);
    }
  };

  const handleTestLabel = async (): Promise<void> => {
    const { errors, messages } = validateLabelForm(labelForm);
    setFieldErrors(errors);
    if (messages.length || Object.keys(errors).length) {
      setError(messages[0] ?? Object.values(errors)[0]);
      return;
    }
    setTesting(true);
    setError(null);
    try {
      await window.posApi!.saveLabelPrintSettings(labelFormToPartial(labelForm));
      const result = await window.posApi!.printTestLabel();
      setStatus(result.message ?? (result.printed ? 'Test label sent' : 'Test label incomplete'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test label failed');
    } finally {
      setTesting(false);
    }
  };

  const handlePreviewReceipt = async (): Promise<void> => {
    setPreviewLoading(true);
    setError(null);
    try {
      await window.posApi!.saveReceiptConnectionSettings(receiptFormToPartial(receiptForm));
      const invoices = await window.posApi!.listInvoices(1);
      if (!invoices.length) {
        await refreshReceiptSamplePreview();
        setStatus('No invoices yet — showing sample receipt image');
        return;
      }
      const result = await window.posApi!.previewReceipt(invoices[0].id);
      setPreview({
        imageDataUrl: result.imageDataUrl,
        title: 'Receipt print preview',
        subtitle: `${result.templateId} · ${result.paperWidthMm}mm · ${invoices[0].invoiceNumber}`,
        paperHint: 'Live image of the last bill as it will print.',
      });
      setStatus(`Receipt image preview · ${result.templateId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setPreviewLoading(false);
    }
  };

  const toggleSelect = (lotId: string, defaultCopies: number): void => {
    setSelected((prev) => {
      const next = { ...prev };
      if (next[lotId] != null) delete next[lotId];
      else next[lotId] = defaultCopies;
      return next;
    });
  };

  const selectedCount = Object.keys(selected).length;

  const handlePrintSelected = async (): Promise<void> => {
    if (!selectedCount) {
      setError('Select at least one product lot');
      return;
    }
    setTesting(true);
    setError(null);
    try {
      await window.posApi!.saveLabelPrintSettings(labelFormToPartial(labelForm));
      const items = Object.entries(selected).map(([lotId, copies]) => ({ lotId, copies }));
      const result = await window.posApi!.printLabels(items);
      setStatus(result.message ?? `Printed ${result.copies} label(s)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Label print failed');
    } finally {
      setTesting(false);
    }
  };

  const handleGenerateBarcode = async (row: InventoryRow): Promise<void> => {
    setError(null);
    try {
      const result = await window.posApi!.generateProductBarcode({
        productId: row.productId,
        lotId: row.id,
        assign: true,
      });
      setStatus(`Generated ${result.barcode} · assigned to ${result.assignedLots} lot(s)`);
      await loadStock(stockQuery);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Barcode generate failed');
    }
  };

  const handlePreviewLabel = async (lotId: string): Promise<void> => {
    setPreviewLoading(true);
    setError(null);
    try {
      await window.posApi!.saveLabelPrintSettings(labelFormToPartial(labelForm));
      const result = await window.posApi!.previewLabel(lotId);
      setPreview({
        imageDataUrl: result.imageDataUrl,
        title: 'Label print preview',
        subtitle: `${result.templateId} · ${result.widthMm}×${result.heightMm}mm`,
        paperHint: 'Exact sticker image for this product lot.',
      });
      setStatus(`Label image preview · ${result.templateId}`);
      setTab('print');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Label preview failed');
    } finally {
      setPreviewLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="mart-page">
        <h2>Printers</h2>
        <p className="lead">Loading print settings…</p>
      </div>
    );
  }

  return (
    <div className="mart-page printers-page">
      <div className="module-header">
        <div>
          <h2>Printers</h2>
          <p className="muted">Thermal receipts · barcode labels · TSPL / ESC/POS</p>
        </div>
      </div>

      <div className="printers-tabs" role="tablist">
        {(
          [
            ['receipts', 'Receipts'],
            ['labels', 'Label settings'],
            ['print', 'Print labels'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            className={`printers-tab ${tab === id ? 'is-active' : ''}`}
            aria-selected={tab === id}
            onClick={() => {
              setTab(id);
              setError(null);
              setStatus(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {error ? (
        <p className="mart-error" role="alert">
          {error}
        </p>
      ) : null}
      {status ? (
        <p className="printers-status" role="status">
          {status}
        </p>
      ) : null}

      {tab === 'receipts' ? (
        <div className="printers-split">
        <form className="printers-layout" onSubmit={(e) => void handleSaveReceipt(e)} noValidate>
          <p className="printers-central-banner" role="note">
            Template, paper width, and shop header come from the <strong>central database</strong>
            {formatSyncedAt
              ? ` · last synced ${formatDateTimeDisplay(formatSyncedAt)}`
              : ' · not synced yet — use Refresh or wait for Sync'}
            . Edit them in Mart Admin (or here if you are store/super admin). This terminal only
            owns printer connection (IP / system printer / cut / drawer).
          </p>

          <section className="printers-card">
            <h3>This terminal — printer connection</h3>
            <label className="printers-field">
              <span>Mode</span>
              <select
                value={receiptForm.connection}
                onChange={(e) =>
                  setReceiptField('connection', e.target.value as ReceiptForm['connection'])
                }
              >
                <option value="system">System printer</option>
                <option value="network">Network ESC/POS (TCP 9100)</option>
              </select>
            </label>
            {receiptForm.connection === 'system' ? (
              <label className="printers-field">
                <span>System printer</span>
                <select
                  value={receiptForm.deviceName}
                  onChange={(e) => setReceiptField('deviceName', e.target.value)}
                >
                  <option value="">Default / ask each time</option>
                  {printers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.displayName}
                      {p.isDefault ? ' (default)' : ''}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <>
                <label
                  className={`printers-field ${fieldErrors.host ? 'is-invalid' : ''}`}
                >
                  <span>Printer IP / host</span>
                  <input
                    value={receiptForm.host}
                    onChange={(e) => setReceiptField('host', e.target.value)}
                    placeholder="192.168.1.50"
                  />
                  {fieldErrors.host ? <small className="field-error">{fieldErrors.host}</small> : null}
                </label>
                <label className={`printers-field ${fieldErrors.port ? 'is-invalid' : ''}`}>
                  <span>Port</span>
                  <input
                    value={receiptForm.port}
                    onChange={(e) => setReceiptField('port', e.target.value)}
                    inputMode="numeric"
                  />
                </label>
              </>
            )}
            <div className="printers-checks">
              <label>
                <input
                  type="checkbox"
                  checked={receiptForm.silent}
                  onChange={(e) => setReceiptField('silent', e.target.checked)}
                />
                Silent print
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={receiptForm.autoCut}
                  onChange={(e) => setReceiptField('autoCut', e.target.checked)}
                />
                Auto-cut
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={receiptForm.openDrawerOnCash}
                  onChange={(e) => setReceiptField('openDrawerOnCash', e.target.checked)}
                />
                Open cash drawer on cash sales
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={receiptForm.preferEscPos}
                  onChange={(e) => setReceiptField('preferEscPos', e.target.checked)}
                />
                Prefer ESC/POS on network
              </label>
            </div>
          </section>

          <section className={`printers-card${canEditFormat ? '' : ' printers-card--readonly'}`}>
            <div className="printers-card-head">
              <h3>Central — receipt format</h3>
              <button
                type="button"
                className="mart-btn mart-btn--ghost mart-btn--sm"
                disabled={refreshingFormat || loading}
                onClick={() => void handleRefreshFormat()}
              >
                {refreshingFormat ? 'Refreshing…' : 'Refresh from central'}
              </button>
            </div>
            {!canEditFormat ? (
              <p className="muted">
                View only on this login. Store admin or super admin can change format in Admin or
                here.
              </p>
            ) : null}
            <label className="printers-field">
              <span>Paper width</span>
              <select
                value={receiptForm.paperWidthMm}
                disabled={!canEditFormat}
                onChange={(e) => setReceiptField('paperWidthMm', e.target.value as '58' | '80')}
              >
                <option value="80">80 mm</option>
                <option value="58">58 mm</option>
              </select>
            </label>
            <div className="printers-templates" role="radiogroup" aria-disabled={!canEditFormat}>
              {receiptTemplates.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  disabled={!canEditFormat}
                  className={`printers-template ${receiptForm.templateId === template.id ? 'is-active' : ''}`}
                  onClick={() => setReceiptField('templateId', template.id)}
                >
                  <strong>{template.name}</strong>
                  <span>{template.description}</span>
                </button>
              ))}
            </div>
            {selectedTemplate?.requiresUpi ? (
              <p className="muted">Requires UPI ID in shop profile.</p>
            ) : null}
          </section>

          <section className={`printers-card${canEditFormat ? '' : ' printers-card--readonly'}`}>
            <h3>Central — shop profile on receipt</h3>
            <fieldset disabled={!canEditFormat} className="printers-fieldset-reset">
            <label className="printers-field">
              <span>Legal / shop name</span>
              <input
                value={receiptForm.legalName}
                onChange={(e) => setReceiptField('legalName', e.target.value)}
              />
            </label>
            <label className="printers-field">
              <span>Address</span>
              <textarea
                rows={3}
                value={receiptForm.addressText}
                onChange={(e) => setReceiptField('addressText', e.target.value)}
              />
            </label>
            <div className="printers-grid">
              <label className="printers-field">
                <span>Phone</span>
                <input
                  value={receiptForm.phone}
                  onChange={(e) => setReceiptField('phone', e.target.value)}
                />
              </label>
              <label className={`printers-field ${fieldErrors.gstin ? 'is-invalid' : ''}`}>
                <span>GSTIN</span>
                <input
                  value={receiptForm.gstin}
                  onChange={(e) => setReceiptField('gstin', e.target.value.toUpperCase())}
                  maxLength={15}
                />
              </label>
              <label className="printers-field">
                <span>FSSAI</span>
                <input
                  value={receiptForm.fssai}
                  onChange={(e) => setReceiptField('fssai', e.target.value)}
                />
              </label>
              <label className={`printers-field ${fieldErrors.upiId ? 'is-invalid' : ''}`}>
                <span>UPI ID</span>
                <input
                  value={receiptForm.upiId}
                  onChange={(e) => setReceiptField('upiId', e.target.value)}
                  placeholder="shop@upi"
                />
              </label>
            </div>
            <label className="printers-field">
              <span>Footer lines</span>
              <textarea
                rows={3}
                value={receiptForm.footerText}
                onChange={(e) => setReceiptField('footerText', e.target.value)}
              />
            </label>
            </fieldset>
          </section>

          <div className="printers-actions">
            <button type="submit" className="mart-btn" disabled={saving}>
              {saving
                ? 'Saving…'
                : canEditFormat
                  ? 'Save connection + push format to central'
                  : 'Save this terminal’s connection'}
            </button>
            <button
              type="button"
              className="mart-btn mart-btn--ghost"
              disabled={testing}
              onClick={() => void handleTestReceipt()}
            >
              Test receipt
            </button>
            <button
              type="button"
              className="mart-btn mart-btn--ghost"
              onClick={() => void handlePreviewReceipt()}
            >
              Preview last bill image
            </button>
          </div>
        </form>
        <PrintPreviewPane
          title={preview?.title ?? 'Receipt print preview'}
          subtitle={preview?.subtitle}
          imageDataUrl={preview?.imageDataUrl ?? null}
          loading={previewLoading}
          paperHint={preview?.paperHint}
          emptyHint="Pick a receipt template — a sample print image appears here."
          onRefresh={() => void refreshReceiptSamplePreview()}
        />
        </div>
      ) : null}

      {tab === 'labels' ? (
        <div className="printers-split">
        <form className="printers-layout" onSubmit={(e) => void handleSaveLabels(e)} noValidate>
          <section className="printers-card">
            <h3>Label printer</h3>
            <label className="printers-field">
              <span>Mode</span>
              <select
                value={labelForm.connection}
                onChange={(e) => setLabelField('connection', e.target.value as LabelForm['connection'])}
              >
                <option value="system">System printer (HTML stickers)</option>
                <option value="network">Network TSPL (TCP 9100)</option>
              </select>
            </label>
            {labelForm.connection === 'system' ? (
              <label className="printers-field">
                <span>System printer</span>
                <select
                  value={labelForm.deviceName}
                  onChange={(e) => setLabelField('deviceName', e.target.value)}
                >
                  <option value="">Default / ask each time</option>
                  {printers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <>
                <label className={`printers-field ${fieldErrors.host ? 'is-invalid' : ''}`}>
                  <span>Label printer IP</span>
                  <input
                    value={labelForm.host}
                    onChange={(e) => setLabelField('host', e.target.value)}
                    placeholder="192.168.1.60"
                  />
                </label>
                <label className="printers-field">
                  <span>Port</span>
                  <input
                    value={labelForm.port}
                    onChange={(e) => setLabelField('port', e.target.value)}
                    inputMode="numeric"
                  />
                </label>
              </>
            )}
            <label className="printers-field">
              <span>Protocol</span>
              <select
                value={labelForm.protocol}
                onChange={(e) => setLabelField('protocol', e.target.value as LabelForm['protocol'])}
              >
                <option value="TSPL">TSPL (TSC / Xprinter / Rongta)</option>
                <option value="HTML">HTML / system driver</option>
              </select>
            </label>
            <div className="printers-grid">
              <label className={`printers-field ${fieldErrors.offsetXmm ? 'is-invalid' : ''}`}>
                <span>Offset X (mm)</span>
                <input
                  value={labelForm.offsetXmm}
                  onChange={(e) => setLabelField('offsetXmm', e.target.value)}
                />
              </label>
              <label className={`printers-field ${fieldErrors.offsetYmm ? 'is-invalid' : ''}`}>
                <span>Offset Y (mm)</span>
                <input
                  value={labelForm.offsetYmm}
                  onChange={(e) => setLabelField('offsetYmm', e.target.value)}
                />
              </label>
              <label className="printers-field">
                <span>Gap (mm)</span>
                <input value={labelForm.gapMm} onChange={(e) => setLabelField('gapMm', e.target.value)} />
              </label>
              <label className={`printers-field ${fieldErrors.copiesDefault ? 'is-invalid' : ''}`}>
                <span>Default copies</span>
                <input
                  value={labelForm.copiesDefault}
                  onChange={(e) => setLabelField('copiesDefault', e.target.value)}
                />
              </label>
            </div>
            <div className="printers-checks">
              <label>
                <input
                  type="checkbox"
                  checked={labelForm.silent}
                  onChange={(e) => setLabelField('silent', e.target.checked)}
                />
                Silent print
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={labelForm.preferTspl}
                  onChange={(e) => setLabelField('preferTspl', e.target.checked)}
                />
                Prefer TSPL on network
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={labelForm.showShopName}
                  onChange={(e) => setLabelField('showShopName', e.target.checked)}
                />
                Show shop name when template supports it
              </label>
            </div>
            <label className="printers-field">
              <span>Barcode source</span>
              <select
                value={labelForm.barcodeSource}
                onChange={(e) =>
                  setLabelField('barcodeSource', e.target.value as LabelForm['barcodeSource'])
                }
              >
                <option value="base">Product base barcode</option>
                <option value="lot">Lot barcode (LOT-*)</option>
              </select>
            </label>
            <label className="printers-field">
              <span>Internal EAN prefix (5 digits)</span>
              <input
                value={labelForm.internalBarcodePrefix}
                onChange={(e) => setLabelField('internalBarcodePrefix', e.target.value)}
                maxLength={5}
              />
              <small>Used when generating store barcodes (2 + prefix + sequence)</small>
            </label>
          </section>

          <section className="printers-card">
            <h3>Label templates</h3>
            <div className="printers-templates">
              {labelTemplates.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  className={`printers-template ${labelForm.templateId === template.id ? 'is-active' : ''}`}
                  onClick={() => setLabelField('templateId', template.id)}
                >
                  <strong>{template.name}</strong>
                  <span>{template.description}</span>
                  <em>
                    {template.widthMm}×{template.heightMm} mm
                  </em>
                </button>
              ))}
            </div>
          </section>

          <div className="printers-actions">
            <button type="submit" className="mart-btn" disabled={saving}>
              {saving ? 'Saving…' : 'Save label settings'}
            </button>
            <button
              type="button"
              className="mart-btn mart-btn--ghost"
              disabled={testing}
              onClick={() => void handleTestLabel()}
            >
              Test label
            </button>
            <button
              type="button"
              className="mart-btn mart-btn--ghost"
              disabled={previewLoading}
              onClick={() => void refreshLabelSamplePreview()}
            >
              Refresh preview image
            </button>
          </div>
        </form>
        <PrintPreviewPane
          title={preview?.title ?? 'Label print preview'}
          subtitle={preview?.subtitle}
          imageDataUrl={preview?.imageDataUrl ?? null}
          loading={previewLoading}
          paperHint={preview?.paperHint}
          emptyHint="Pick a label template — a sample sticker image appears here."
          onRefresh={() => void refreshLabelSamplePreview()}
        />
        </div>
      ) : null}

      {tab === 'print' ? (
        <div className="printers-split">
        <div className="printers-print">
          <div className="mart-toolbar">
            <input
              className="mart-input"
              value={stockQuery}
              onChange={(e) => setStockQuery(e.target.value)}
              placeholder="Search name, SKU, barcode…"
            />
            <button type="button" className="mart-btn mart-btn--ghost" onClick={() => void loadStock(stockQuery)}>
              Search
            </button>
            <button
              type="button"
              className="mart-btn"
              disabled={!selectedCount || testing}
              onClick={() => void handlePrintSelected()}
            >
              Print {selectedCount || ''} selected
            </button>
          </div>
          {stockLoading ? <p className="muted">Loading stock…</p> : null}
          <div className="mart-table-wrap">
            <table className="mart-table">
              <thead>
                <tr>
                  <th />
                  <th>Product</th>
                  <th>Barcode</th>
                  <th>Batch</th>
                  <th>MRP</th>
                  <th>Sale</th>
                  <th>Qty</th>
                  <th>Copies</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {stockRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="empty-row">
                      No lots found
                    </td>
                  </tr>
                ) : (
                  stockRows.map((row) => {
                    const checked = selected[row.id] != null;
                    return (
                      <tr key={row.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              toggleSelect(row.id, Number(labelForm.copiesDefault) || 1)
                            }
                          />
                        </td>
                        <td>{row.productName}</td>
                        <td>{row.baseBarcode || row.lotBarcode || '—'}</td>
                        <td>{row.batchNumber || '—'}</td>
                        <td>₹{row.mrp.toFixed(2)}</td>
                        <td>₹{(row.saleRate || row.mrp).toFixed(2)}</td>
                        <td>{row.quantityOnHand}</td>
                        <td>
                          <input
                            className="mart-input printers-copies"
                            type="number"
                            min={1}
                            max={999}
                            disabled={!checked}
                            value={checked ? selected[row.id] : Number(labelForm.copiesDefault) || 1}
                            onChange={(e) => {
                              const n = Math.max(1, Math.min(999, Number(e.target.value) || 1));
                              setSelected((prev) => ({ ...prev, [row.id]: n }));
                            }}
                          />
                        </td>
                        <td className="printers-row-actions">
                          <button
                            type="button"
                            className="mart-btn mart-btn--ghost"
                            onClick={() => void handlePreviewLabel(row.id)}
                          >
                            Preview
                          </button>
                          <button
                            type="button"
                            className="mart-btn mart-btn--ghost"
                            onClick={() => void handleGenerateBarcode(row)}
                          >
                            {row.baseBarcode ? 'Regen' : 'Generate'}
                          </button>
                          <button
                            type="button"
                            className="mart-btn mart-btn--ghost"
                            onClick={() => {
                              setSelected({ [row.id]: Number(labelForm.copiesDefault) || 1 });
                              void (async () => {
                                try {
                                  await window.posApi!.saveLabelPrintSettings(
                                    labelFormToPartial(labelForm),
                                  );
                                  const result = await window.posApi!.printLabels([
                                    {
                                      lotId: row.id,
                                      copies: Number(labelForm.copiesDefault) || 1,
                                    },
                                  ]);
                                  setStatus(result.message ?? 'Printed');
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : 'Print failed');
                                }
                              })();
                            }}
                          >
                            Print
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
        <PrintPreviewPane
          title={preview?.title ?? 'Label print preview'}
          subtitle={preview?.subtitle}
          imageDataUrl={preview?.imageDataUrl ?? null}
          loading={previewLoading}
          paperHint={preview?.paperHint ?? 'Click Preview on a row to see that sticker as an image.'}
          emptyHint="Preview a product row to see the exact label image before printing."
          onRefresh={() => void refreshLabelSamplePreview()}
          onClose={preview ? () => setPreview(null) : undefined}
        />
        </div>
      ) : null}

      <section className="printers-card" style={{ marginTop: '1.5rem' }}>
        <h3>Support diagnostics</h3>
        <p className="muted">
          If print/sync fails on this PC, export logs and send the folder to support. Includes rotating
          verbose logs, error-only log, and system-info.json (OS, RAM, printers, sync state).
        </p>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
          <button
            type="button"
            className="btn btn--primary"
            disabled={supportBusy}
            onClick={() => {
              setSupportBusy(true);
              setSupportMsg(null);
              void window.posApi!
                .exportDiagnosticsBundle()
                .then((r) => setSupportMsg(r.message))
                .catch((e: unknown) => setSupportMsg(e instanceof Error ? e.message : 'Export failed'))
                .finally(() => setSupportBusy(false));
            }}
          >
            {supportBusy ? 'Exporting…' : 'Export support logs'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              void window.posApi?.openLogsFolder().then((r) => setSupportMsg(r.message));
            }}
          >
            Open logs folder
          </button>
        </div>
        {supportMsg ? <p className="printers-status">{supportMsg}</p> : null}
      </section>
    </div>
  );
}
