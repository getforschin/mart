import { BrowserWindow } from 'electron';
import * as net from 'net';
import type { LocalOrderInvoice, PosConfig } from '../../shared/types';
import {
  DEFAULT_LABEL_PRINT_SETTINGS,
  DEFAULT_RECEIPT_PRINT_SETTINGS,
  LABEL_TEMPLATE_CATALOG,
  RECEIPT_TEMPLATE_CATALOG,
  validateLabelPrintRequest,
  validateLabelPrintSettings,
  validateReceiptPrintSettings,
  type LabelItemPayload,
  type LabelJobResult,
  type LabelPreviewResult,
  type LabelPrintRequestItem,
  type LabelPrintSettings,
  type PrintJobResult,
  type ReceiptPreviewResult,
  type ReceiptPrintSettings,
  type SystemPrinterInfo,
} from '../../shared/print-types';
import { posDatabaseService } from '../database/pos-database.service';
import { logger } from '../diagnostics';
import { mmToPreviewPx, renderHtmlToPngDataUrl } from './html-preview-image';
import {
  buildLabelHtml,
  buildSingleLabelPreviewHtml,
  buildTsplLabel,
  buildTsplTestLabel,
} from './label-builder';
import {
  buildEscPosReceipt,
  buildEscPosTestPage,
  buildReceiptHtmlFromTemplate,
} from './receipt-builder';

const SETTINGS_KEY = 'receiptPrintSettings';
const LABEL_SETTINGS_KEY = 'labelPrintSettings';
/** ISO timestamp when format fields were last applied from central. */
const FORMAT_SYNCED_AT_KEY = 'receiptPrintFormatSyncedAt';

export interface CentralReceiptFormatPayload {
  paperWidthMm?: 58 | 80;
  templateId?: ReceiptPrintSettings['templateId'];
  shopProfile?: Partial<ReceiptPrintSettings['shopProfile']>;
  updatedAt?: string | null;
  updatedByUserId?: string | null;
}

export interface ReceiptFormatSyncMeta {
  syncedAt: string | null;
  updatedAt: string | null;
  updatedByUserId: string | null;
}

function defaultSettingsWithShopName(): ReceiptPrintSettings {
  return {
    ...DEFAULT_RECEIPT_PRINT_SETTINGS,
    shopProfile: {
      ...DEFAULT_RECEIPT_PRINT_SETTINGS.shopProfile,
      legalName: posDatabaseService.getConfig().shopName,
    },
  };
}

/** Lenient merge for reads — never wipe saved prefs because of a single invalid field. */
function mergeReceiptPrintSettings(parsed: Partial<ReceiptPrintSettings>): ReceiptPrintSettings {
  const base = defaultSettingsWithShopName();
  return {
    ...base,
    ...parsed,
    port: typeof parsed.port === 'number' ? parsed.port : base.port,
    paperWidthMm: parsed.paperWidthMm === 58 || parsed.paperWidthMm === 80 ? parsed.paperWidthMm : base.paperWidthMm,
    connection: parsed.connection === 'network' || parsed.connection === 'system' ? parsed.connection : base.connection,
    templateId:
      parsed.templateId === 'gst-classic' ||
      parsed.templateId === 'compact-58' ||
      parsed.templateId === 'upi-fast-pay'
        ? parsed.templateId
        : base.templateId,
    shopProfile: {
      ...base.shopProfile,
      ...(parsed.shopProfile ?? {}),
      addressLines: Array.isArray(parsed.shopProfile?.addressLines)
        ? parsed.shopProfile!.addressLines
        : base.shopProfile.addressLines,
      footerLines: Array.isArray(parsed.shopProfile?.footerLines)
        ? parsed.shopProfile!.footerLines
        : base.shopProfile.footerLines,
    },
  };
}

export function getReceiptPrintSettings(): ReceiptPrintSettings {
  const raw = posDatabaseService.getConfigValue(SETTINGS_KEY);
  if (!raw) return defaultSettingsWithShopName();
  try {
    const parsed = JSON.parse(raw) as Partial<ReceiptPrintSettings>;
    const validated = validateReceiptPrintSettings(parsed);
    if (validated.ok) return validated.value;
    return mergeReceiptPrintSettings(parsed);
  } catch {
    return defaultSettingsWithShopName();
  }
}

export function saveReceiptPrintSettings(
  input: Partial<ReceiptPrintSettings>,
): ReceiptPrintSettings {
  const validated = validateReceiptPrintSettings({
    ...getReceiptPrintSettings(),
    ...input,
    shopProfile: {
      ...getReceiptPrintSettings().shopProfile,
      ...(input.shopProfile ?? {}),
    },
  });
  if (!validated.ok) {
    throw new Error(validated.errors.join('; '));
  }
  posDatabaseService.setConfigValue(SETTINGS_KEY, JSON.stringify(validated.value));
  return validated.value;
}

/**
 * Apply shop-facing format from central DB. Preserves local device connection fields.
 */
export function applyCentralReceiptFormatSettings(
  input: CentralReceiptFormatPayload,
): ReceiptPrintSettings {
  const current = getReceiptPrintSettings();
  const next = saveReceiptPrintSettings({
    connection: current.connection,
    deviceName: current.deviceName,
    host: current.host,
    port: current.port,
    profile: current.profile,
    autoCut: current.autoCut,
    openDrawerOnCash: current.openDrawerOnCash,
    silent: current.silent,
    preferEscPos: current.preferEscPos,
    paperWidthMm: input.paperWidthMm ?? current.paperWidthMm,
    templateId: input.templateId ?? current.templateId,
    shopProfile: {
      ...current.shopProfile,
      ...(input.shopProfile ?? {}),
      addressLines: Array.isArray(input.shopProfile?.addressLines)
        ? input.shopProfile!.addressLines
        : current.shopProfile.addressLines,
      footerLines: Array.isArray(input.shopProfile?.footerLines)
        ? input.shopProfile!.footerLines
        : current.shopProfile.footerLines,
    },
  });
  const syncedAt = input.updatedAt?.trim() || new Date().toISOString();
  posDatabaseService.setConfigValue(FORMAT_SYNCED_AT_KEY, syncedAt);
  if (input.updatedByUserId) {
    posDatabaseService.setConfigValue('receiptPrintFormatUpdatedBy', input.updatedByUserId);
  }
  return next;
}

/** Persist only this terminal's printer connection — never overwrite central format fields. */
export function saveReceiptConnectionSettings(
  input: Partial<ReceiptPrintSettings>,
): ReceiptPrintSettings {
  const current = getReceiptPrintSettings();
  return saveReceiptPrintSettings({
    paperWidthMm: current.paperWidthMm,
    templateId: current.templateId,
    shopProfile: current.shopProfile,
    connection: input.connection ?? current.connection,
    deviceName: input.deviceName ?? current.deviceName,
    host: input.host ?? current.host,
    port: input.port ?? current.port,
    profile: input.profile ?? current.profile,
    autoCut: input.autoCut ?? current.autoCut,
    openDrawerOnCash: input.openDrawerOnCash ?? current.openDrawerOnCash,
    silent: input.silent ?? current.silent,
    preferEscPos: input.preferEscPos ?? current.preferEscPos,
  });
}

export function getReceiptFormatSyncMeta(): ReceiptFormatSyncMeta {
  return {
    syncedAt: posDatabaseService.getConfigValue(FORMAT_SYNCED_AT_KEY),
    updatedAt: posDatabaseService.getConfigValue(FORMAT_SYNCED_AT_KEY),
    updatedByUserId: posDatabaseService.getConfigValue('receiptPrintFormatUpdatedBy'),
  };
}

export function listReceiptTemplates() {
  return RECEIPT_TEMPLATE_CATALOG;
}

export async function listSystemPrinters(): Promise<SystemPrinterInfo[]> {
  const win = BrowserWindow.getAllWindows()[0] ?? null;
  if (!win) return [];
  const printers = await win.webContents.getPrintersAsync();
  return printers.map((p) => ({
    name: p.name,
    displayName: p.displayName || p.name,
    description: p.description || '',
    isDefault: Boolean(p.isDefault),
    status: p.status ?? 0,
  }));
}

async function sendRawOverNetwork(
  host: string,
  port: number,
  data: Buffer,
  timeoutMs = 8000,
): Promise<void> {
  logger.verbose('print', 'Network raw send start', { host, port, bytes: data.length, timeoutMs });
  try {
    await new Promise<void>((resolve, reject) => {
      const socket = net.connect({ host, port }, () => {
        socket.write(data, (writeErr) => {
          if (writeErr) {
            socket.destroy();
            reject(writeErr);
            return;
          }
          socket.end();
        });
      });
      socket.setTimeout(timeoutMs);
      socket.on('timeout', () => {
        socket.destroy();
        reject(new Error(`Printer timeout (${host}:${port})`));
      });
      socket.on('error', (err) => reject(err));
      socket.on('close', () => resolve());
    });
    logger.info('print', 'Network raw send ok', { host, port, bytes: data.length });
  } catch (error) {
    logger.exception('print', 'Network raw send failed', error, { host, port, bytes: data.length });
    throw error;
  }
}

/** @deprecated alias — receipt path */
const sendEscPosOverNetwork = sendRawOverNetwork;

export function getLabelPrintSettings(): LabelPrintSettings {
  const raw = posDatabaseService.getConfigValue(LABEL_SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_LABEL_PRINT_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<LabelPrintSettings>;
    const validated = validateLabelPrintSettings(parsed);
    if (validated.ok) return validated.value;
    return {
      ...DEFAULT_LABEL_PRINT_SETTINGS,
      ...parsed,
      templateId: LABEL_TEMPLATE_CATALOG.some((t) => t.id === parsed.templateId)
        ? (parsed.templateId as LabelPrintSettings['templateId'])
        : DEFAULT_LABEL_PRINT_SETTINGS.templateId,
    };
  } catch {
    return { ...DEFAULT_LABEL_PRINT_SETTINGS };
  }
}

export function saveLabelPrintSettings(input: Partial<LabelPrintSettings>): LabelPrintSettings {
  const validated = validateLabelPrintSettings({
    ...getLabelPrintSettings(),
    ...input,
  });
  if (!validated.ok) throw new Error(validated.errors.join('; '));
  posDatabaseService.setConfigValue(LABEL_SETTINGS_KEY, JSON.stringify(validated.value));
  return validated.value;
}

export function listLabelTemplates() {
  return LABEL_TEMPLATE_CATALOG;
}

function lotToLabelItem(
  lot: NonNullable<ReturnType<typeof posDatabaseService.getLotById>>,
  settings: LabelPrintSettings,
  barcodeOverride?: string,
): LabelItemPayload {
  const config = posDatabaseService.getConfig();
  const receipt = getReceiptPrintSettings();
  const barcode =
    barcodeOverride?.trim() ||
    (settings.barcodeSource === 'lot' ? lot.lotBarcode || lot.baseBarcode : lot.baseBarcode || lot.lotBarcode);
  if (!barcode) {
    throw new Error(`Lot ${lot.productName} has no barcode — generate one first`);
  }
  return {
    productName: lot.productName,
    productSku: lot.productSku,
    barcode,
    mrp: lot.mrp,
    saleRate: lot.saleRate || lot.mrp,
    batchNumber: lot.batchNumber,
    expiryDate: lot.expiryDate,
    shopName: receipt.shopProfile.legalName || config.shopName,
  };
}

export async function previewLabel(lotId: string): Promise<LabelPreviewResult> {
  const settings = getLabelPrintSettings();
  const lot = posDatabaseService.getLotById(lotId);
  if (!lot) throw new Error('Lot not found');
  const item = lotToLabelItem(lot, settings);
  const { html, svgBarcode } = buildSingleLabelPreviewHtml(item, settings);
  const imageDataUrl = await renderHtmlToPngDataUrl(html, {
    widthPx: mmToPreviewPx(settings.widthMm),
    maxHeightPx: mmToPreviewPx(settings.heightMm) + 40,
    scaleFactor: 2,
  });
  return {
    html,
    imageDataUrl,
    svgBarcode,
    templateId: settings.templateId,
    widthMm: settings.widthMm,
    heightMm: settings.heightMm,
  };
}

export async function previewLabelSample(
  settingsOverride?: Partial<LabelPrintSettings>,
): Promise<LabelPreviewResult> {
  const settings = validateLabelPrintSettings({
    ...getLabelPrintSettings(),
    ...(settingsOverride ?? {}),
  });
  if (!settings.ok) throw new Error(settings.errors.join('; '));
  const config = posDatabaseService.getConfig();
  const receipt = getReceiptPrintSettings();
  const item: LabelItemPayload = {
    productName: 'Sample Product 500g',
    productSku: 'SAMPLE',
    barcode: '8901001100015',
    mrp: 149,
    saleRate: 129,
    batchNumber: 'B12',
    expiryDate: '2027-12-31',
    shopName: receipt.shopProfile.legalName || config.shopName,
  };
  const { html, svgBarcode } = buildSingleLabelPreviewHtml(item, settings.value);
  const imageDataUrl = await renderHtmlToPngDataUrl(html, {
    widthPx: mmToPreviewPx(settings.value.widthMm),
    maxHeightPx: mmToPreviewPx(settings.value.heightMm) + 40,
    scaleFactor: 2,
  });
  return {
    html,
    imageDataUrl,
    svgBarcode,
    templateId: settings.value.templateId,
    widthMm: settings.value.widthMm,
    heightMm: settings.value.heightMm,
  };
}

export async function printLabels(items: LabelPrintRequestItem[]): Promise<LabelJobResult> {
  const requestCheck = validateLabelPrintRequest(items);
  if (!requestCheck.ok) throw new Error(requestCheck.errors.join('; '));

  const settings = getLabelPrintSettings();
  const resolved: Array<{ item: LabelItemPayload; copies: number }> = [];
  let totalCopies = 0;

  for (const row of items) {
    const lot = posDatabaseService.getLotById(row.lotId);
    if (!lot) throw new Error(`Lot not found: ${row.lotId}`);
    const copies = row.copies ?? settings.copiesDefault ?? 1;
    resolved.push({
      item: lotToLabelItem(lot, settings, row.barcode),
      copies,
    });
    totalCopies += copies;
  }

  logger.info('print', 'printLabels start', {
    itemCount: items.length,
    totalCopies,
    connection: settings.connection,
    host: settings.host,
    port: settings.port,
    templateId: settings.templateId,
    deviceName: settings.deviceName,
  });

  const useTspl =
    settings.connection === 'network' &&
    settings.preferTspl &&
    (settings.protocol === 'TSPL' || settings.preferTspl);

  if (useTspl && settings.host) {
    try {
      const chunks: Buffer[] = [];
      for (const entry of resolved) {
        chunks.push(Buffer.from(buildTsplLabel(entry.item, settings, entry.copies), 'utf8'));
      }
      await sendRawOverNetwork(settings.host, settings.port, Buffer.concat(chunks));
      const result: LabelJobResult = {
        printed: true,
        method: 'tspl-network',
        templateId: settings.templateId,
        copies: totalCopies,
        message: `Sent ${totalCopies} label(s) to ${settings.host}:${settings.port}`,
      };
      logger.info('print', 'printLabels ok', result as unknown as Record<string, unknown>);
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'TSPL print failed';
      logger.warn('print', 'TSPL label print failed — falling back to system', { message });
      const html = buildLabelHtml(resolved, settings);
      const printed = await printReceiptHtml(html, {
        deviceName: settings.deviceName,
        silent: settings.silent,
      });
      const result: LabelJobResult = {
        printed,
        method: 'html-system',
        templateId: settings.templateId,
        copies: totalCopies,
        message: `TSPL failed (${message}); used system print fallback`,
      };
      logger.info('print', 'printLabels fallback result', result as unknown as Record<string, unknown>);
      return result;
    }
  }

  const html = buildLabelHtml(resolved, settings);
  const printed = await printReceiptHtml(html, {
    deviceName: settings.deviceName,
    silent: settings.silent,
  });
  const result: LabelJobResult = {
    printed,
    method: 'html-system',
    templateId: settings.templateId,
    copies: totalCopies,
    message: printed
      ? `Printed ${totalCopies} label(s) via system printer`
      : 'Label print cancelled or failed',
  };
  if (!printed) logger.error('print', 'printLabels system print failed', result as unknown as Record<string, unknown>);
  else logger.info('print', 'printLabels ok', result as unknown as Record<string, unknown>);
  return result;
}

export async function printTestLabel(): Promise<LabelJobResult> {
  const settings = getLabelPrintSettings();
  const config = posDatabaseService.getConfig();
  const shopName = getReceiptPrintSettings().shopProfile.legalName || config.shopName;

  if (settings.connection === 'network' && settings.preferTspl && settings.host) {
    try {
      const tspl = buildTsplTestLabel(settings, shopName);
      await sendRawOverNetwork(settings.host, settings.port, Buffer.from(tspl, 'utf8'));
      return {
        printed: true,
        method: 'tspl-network',
        templateId: settings.templateId,
        copies: 1,
        message: `Test label sent to ${settings.host}:${settings.port}`,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Test label failed';
      throw new Error(`Test label failed: ${message}`);
    }
  }

  const sample: LabelItemPayload = {
    productName: 'TEST LABEL',
    productSku: 'TEST',
    barcode: '8901001100015',
    mrp: 99,
    saleRate: 89,
    batchNumber: 'B1',
    expiryDate: '2027-12-31',
    shopName,
  };
  const html = buildLabelHtml([{ item: sample, copies: 1 }], settings);
  const printed = await printReceiptHtml(html, {
    deviceName: settings.deviceName,
    silent: settings.silent,
  });
  return {
    printed,
    method: 'html-system',
    templateId: settings.templateId,
    copies: 1,
    message: printed ? 'Test label sent to system printer' : 'Test label cancelled or failed',
  };
}

export function generateProductBarcode(input: {
  productId?: string;
  lotId?: string;
  assign?: boolean;
}): { barcode: string; productId: string | null; assignedLots: number } {
  const settings = getLabelPrintSettings();
  return posDatabaseService.allocateProductBarcode({
    productId: input.productId,
    lotId: input.lotId,
    prefix5: settings.internalBarcodePrefix,
    assign: input.assign,
  });
}

export async function printReceiptHtml(
  html: string,
  options: { deviceName?: string; silent?: boolean },
): Promise<boolean> {
  const win = new BrowserWindow({
    show: false,
    width: 360,
    height: 720,
    webPreferences: { sandbox: true },
  });

  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    const printed = await new Promise<boolean>((resolve) => {
      win.webContents.print(
        {
          silent: Boolean(options.silent && options.deviceName),
          printBackground: true,
          deviceName: options.deviceName || '',
        },
        (success) => resolve(success),
      );
    });
    return printed;
  } finally {
    if (!win.isDestroyed()) win.close();
  }
}

function buildContext(invoice: LocalOrderInvoice): {
  invoice: LocalOrderInvoice;
  config: PosConfig;
  settings: ReceiptPrintSettings;
} {
  return {
    invoice,
    config: posDatabaseService.getConfig(),
    settings: getReceiptPrintSettings(),
  };
}

export async function previewReceipt(invoiceId: string): Promise<ReceiptPreviewResult> {
  const invoice = posDatabaseService.getInvoice(invoiceId);
  const ctx = buildContext(invoice);
  const html = buildReceiptHtmlFromTemplate(ctx);
  const imageDataUrl = await renderHtmlToPngDataUrl(html, {
    widthPx: mmToPreviewPx(ctx.settings.paperWidthMm),
    maxHeightPx: 1800,
    scaleFactor: 2,
  });
  return {
    html,
    imageDataUrl,
    templateId: ctx.settings.templateId,
    paperWidthMm: ctx.settings.paperWidthMm,
  };
}

export async function previewReceiptSample(
  settingsOverride?: Partial<ReceiptPrintSettings>,
): Promise<ReceiptPreviewResult> {
  const merged = validateReceiptPrintSettings({
    ...getReceiptPrintSettings(),
    ...(settingsOverride ?? {}),
    shopProfile: {
      ...getReceiptPrintSettings().shopProfile,
      ...(settingsOverride?.shopProfile ?? {}),
    },
  });
  if (!merged.ok) throw new Error(merged.errors.join('; '));
  const config = posDatabaseService.getConfig();
  const invoice = buildSampleInvoice(config);
  const html = buildReceiptHtmlFromTemplate({
    invoice,
    config,
    settings: merged.value,
  });
  const imageDataUrl = await renderHtmlToPngDataUrl(html, {
    widthPx: mmToPreviewPx(merged.value.paperWidthMm),
    maxHeightPx: 1800,
    scaleFactor: 2,
  });
  return {
    html,
    imageDataUrl,
    templateId: merged.value.templateId,
    paperWidthMm: merged.value.paperWidthMm,
  };
}

export async function printInvoiceReceipt(invoiceId: string): Promise<PrintJobResult> {
  const invoice = posDatabaseService.getInvoice(invoiceId);
  const ctx = buildContext(invoice);
  const html = buildReceiptHtmlFromTemplate(ctx);
  logger.info('print', 'printInvoiceReceipt start', {
    invoiceId,
    invoiceNumber: invoice.invoiceNumber,
    connection: ctx.settings.connection,
    host: ctx.settings.host,
    port: ctx.settings.port,
    deviceName: ctx.settings.deviceName,
    templateId: ctx.settings.templateId,
    preferEscPos: ctx.settings.preferEscPos,
  });

  if (ctx.settings.connection === 'network' && ctx.settings.preferEscPos) {
    try {
      const bytes = buildEscPosReceipt(ctx);
      await sendEscPosOverNetwork(ctx.settings.host, ctx.settings.port, bytes);
      const result: PrintJobResult = {
        printed: true,
        method: 'escpos-network',
        templateId: ctx.settings.templateId,
        message: `Sent to ${ctx.settings.host}:${ctx.settings.port}`,
      };
      logger.info('print', 'printInvoiceReceipt ok', result as unknown as Record<string, unknown>);
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Network print failed';
      logger.warn('print', 'ESC/POS network failed — falling back to system', {
        invoiceId,
        message,
      });
      // Fall back to HTML system print so sale UX is never blocked cold.
      const printed = await printReceiptHtml(html, {
        deviceName: ctx.settings.deviceName,
        silent: ctx.settings.silent,
      });
      const result: PrintJobResult = {
        printed,
        method: 'html-system',
        templateId: ctx.settings.templateId,
        message: `Network ESC/POS failed (${message}); used system print fallback`,
      };
      logger.info('print', 'printInvoiceReceipt fallback result', result as unknown as Record<string, unknown>);
      return result;
    }
  }

  const printed = await printReceiptHtml(html, {
    deviceName: ctx.settings.deviceName,
    silent: ctx.settings.silent,
  });
  const result: PrintJobResult = {
    printed,
    method: 'html-system',
    templateId: ctx.settings.templateId,
    message: printed ? 'Printed via system printer' : 'Print cancelled or failed',
  };
  if (!printed) logger.error('print', 'printInvoiceReceipt system print failed', { invoiceId, ...result });
  else logger.info('print', 'printInvoiceReceipt ok', result as unknown as Record<string, unknown>);
  return result;
}

export async function printTestReceipt(): Promise<PrintJobResult> {
  const settings = getReceiptPrintSettings();
  const config = posDatabaseService.getConfig();

  if (settings.connection === 'network' && settings.preferEscPos) {
    try {
      const bytes = buildEscPosTestPage(settings, config.shopName);
      await sendEscPosOverNetwork(settings.host, settings.port, bytes);
      return {
        printed: true,
        method: 'escpos-network',
        templateId: settings.templateId,
        message: `Test page sent to ${settings.host}:${settings.port}`,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Network print failed';
      throw new Error(`Test print failed: ${message}`);
    }
  }

  const sampleInvoice = buildSampleInvoice(config);
  const html = buildReceiptHtmlFromTemplate({
    invoice: sampleInvoice,
    config,
    settings,
  });
  const printed = await printReceiptHtml(html, {
    deviceName: settings.deviceName,
    silent: settings.silent,
  });
  return {
    printed,
    method: 'html-system',
    templateId: settings.templateId,
    message: printed ? 'Test receipt sent to system printer' : 'Test print cancelled or failed',
  };
}

function buildSampleInvoice(config: PosConfig): LocalOrderInvoice {
  const now = new Date().toISOString();
  return {
    id: 'test-invoice',
    invoiceNumber: 'TEST-0001',
    tenantId: config.tenantId,
    facilityId: config.facilityId,
    cashierId: config.cashierId,
    cashierName: 'Test Cashier',
    saleType: 'CASH_SALE' as LocalOrderInvoice['saleType'],
    status: 'COMPLETED' as LocalOrderInvoice['status'],
    customerPayload: { name: 'Walk-in' },
    customerMobile: '',
    subtotal: 199,
    taxableValue: 199,
    taxTotal: 0,
    discountTotal: 0,
    redeemAmount: 0,
    grossSale: 199,
    roundOff: 0,
    finalPayable: 199,
    paymentChannel: 'CASH' as LocalOrderInvoice['paymentChannel'],
    originSource: 'OFFLINE_POS' as LocalOrderInvoice['originSource'],
    couponCode: null,
    billDiscountPercent: 0,
    amountTendered: 200,
    changeDue: 1,
    returnOfInvoiceId: null,
    isSynced: 1,
    amendVersion: 0,
    syncClientEventId: null,
    createdAt: now,
    items: [
      {
        lineId: '1',
        productId: 'p1',
        lotId: 'l1',
        barcode: '8901000000001',
        productName: 'Sample Item',
        productSku: 'SKU-1',
        company: '',
        size: '',
        color: '',
        hsnCode: '',
        batchNumber: 'B1',
        serialNumber: '',
        priceType: 'MRP',
        boxQty: 0,
        packetQty: 0,
        pieceQty: 1,
        quantity: 1,
        purchaseRate: 100,
        mrp: 199,
        unitPrice: 199,
        discountPercent: 0,
        discountAmount: 0,
        calculatedTax: 0,
        netAmount: 199,
        expiryDate: '',
      },
    ],
  };
}
