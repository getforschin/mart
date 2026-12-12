import { formatDateTimeDisplay } from '../../shared/dateFormat';
import type { LocalOrderInvoice, PosConfig } from '../../shared/types';
import type {
  ReceiptPrintSettings,
  ReceiptTemplateId,
} from '../../shared/print-types';
import { InvoiceStatus, PaymentChannel } from '../../shared/types';
import { EscPosEncoder } from './escpos-encoder';
import { qrPayloadToSvg } from './qr-svg';

export const RECEIPT_FOOTER_TEXT = 'Thankyou!! Visit Again...';

/**
 * Bill number for the printed slip: the date is already printed, so drop the
 * date part of "DDMMYYYY-0001" (and "INV-YYYYMMDD-HHmmss-SSS"). Stored numbers are unchanged.
 */
export function shortInvoiceNumber(value: string): string {
  const v = value.trim();
  const daily = /^\d{8}-(\d+)$/.exec(v);
  if (daily) return daily[1]!;
  const stamped = /^INV-\d{8}-(\d{6}-\d{3})$/.exec(v);
  if (stamped) return stamped[1]!;
  return v;
}

export interface ReceiptRenderContext {
  invoice: LocalOrderInvoice;
  config: PosConfig;
  settings: ReceiptPrintSettings;
}

export interface UpiPayInfo {
  payload: string;
  upiId: string;
  payeeName: string;
  amount: string;
  invoiceNumber: string;
}

function money(value: number): string {
  return `₹${value.toFixed(2)}`;
}

function shopTitle(ctx: ReceiptRenderContext): string {
  return ctx.settings.shopProfile.legalName.trim() || ctx.config.shopName || 'Mart POS';
}

function formatWhen(iso: string): string {
  return formatDateTimeDisplay(iso);
}

/** UPI intent with payee name, VPA, amount, and invoice note. */
export function buildUpiPayInfo(ctx: ReceiptRenderContext): UpiPayInfo | null {
  const upiId = ctx.settings.shopProfile.upiId.trim();
  if (!upiId) return null;
  const payeeName = shopTitle(ctx).slice(0, 40);
  const amount = ctx.invoice.finalPayable.toFixed(2);
  const invoiceNumber = ctx.invoice.invoiceNumber.slice(0, 40);
  const payload =
    `upi://pay?pa=${encodeURIComponent(upiId)}` +
    `&pn=${encodeURIComponent(payeeName)}` +
    `&am=${encodeURIComponent(amount)}` +
    `&cu=INR` +
    `&tn=${encodeURIComponent(invoiceNumber)}`;
  return { payload, upiId, payeeName, amount, invoiceNumber };
}

function writeHeader(encoder: EscPosEncoder, ctx: ReceiptRenderContext, compact: boolean): void {
  const profile = ctx.settings.shopProfile;
  encoder.align('center').bold(true);
  if (!compact) encoder.size(2, 2);
  encoder.textLine(shopTitle(ctx));
  encoder.size(1, 1).bold(false);

  if (profile.addressLines.length) {
    for (const line of profile.addressLines) encoder.textLine(line);
  } else {
    encoder.textLine(ctx.config.facilityName);
  }
  if (profile.phone) encoder.textLine(`Ph: ${profile.phone}`);
  if (profile.gstin) encoder.textLine(`GSTIN: ${profile.gstin}`);
  if (profile.fssai) encoder.textLine(`FSSAI: ${profile.fssai}`);
  encoder.align('left');
}

function writeMeta(encoder: EscPosEncoder, ctx: ReceiptRenderContext): void {
  const inv = ctx.invoice;
  encoder.textLine(`Bill: ${shortInvoiceNumber(inv.invoiceNumber)}`);
  encoder.textLine(`Date: ${formatWhen(inv.createdAt)}`);
  encoder.textLine(`Customer: ${inv.customerPayload?.name || 'Walk-in'}`);
  if (inv.customerMobile) encoder.textLine(`Mobile: ${inv.customerMobile}`);
  encoder.line('-');
}

function plain(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

/** Total saved versus MRP across all lines. */
export interface BillHtmlRow {
  name: string;
  qty: string;
  mrp: string;
  rate: string;
  total: string;
}

/** Stack name above the numbers on narrow paper or when any figure is too wide to sit beside it. */
export function shouldStackBillRows(rows: BillHtmlRow[], paperWidthMm: number): boolean {
  if (paperWidthMm <= 58) return true;
  return rows.some((r) => Math.max(r.mrp.length, r.rate.length, r.total.length) > 8);
}

export function renderBillRowsHtml(
  rows: BillHtmlRow[],
  stack: boolean,
  esc: (value: string) => string,
): string {
  return rows
    .map((r) =>
      stack
        ? `<tr><td class="stack-name" colspan="5">${esc(r.name)}</td></tr>
      <tr class="stack-nums"><td></td><td class="num">${esc(r.qty)}</td><td class="num">${r.mrp}</td><td class="num">${r.rate}</td><td class="num">${r.total}</td></tr>`
        : `<tr><td class="name">${esc(r.name)}</td><td class="num">${esc(r.qty)}</td><td class="num">${r.mrp}</td><td class="num">${r.rate}</td><td class="num">${r.total}</td></tr>`,
    )
    .join('');
}

export function totalSavings(items: LocalOrderInvoice['items']): number {
  const saved = items.reduce((sum, item) => {
    const rate = item.quantity > 0 ? item.netAmount / item.quantity : item.unitPrice;
    return item.mrp > rate ? sum + (item.mrp - rate) * item.quantity : sum;
  }, 0);
  return Math.round(saved * 100) / 100;
}

function lineRate(item: { quantity: number; netAmount: number; unitPrice: number }): number {
  return item.quantity > 0 ? item.netAmount / item.quantity : item.unitPrice;
}

function writeItems(encoder: EscPosEncoder, ctx: ReceiptRenderContext): void {
  encoder.billTable(
    ctx.invoice.items.map((item) => {
      const rate = lineRate(item);
      return {
        name: item.productName,
        qty: String(item.quantity),
        mrp: plain(item.mrp > 0 ? item.mrp : rate),
        rate: plain(rate),
        total: plain(item.netAmount),
      };
    }),
    { name: 'Item', qty: 'Qty', mrp: 'MRP', rate: 'Rate', total: 'Total' },
  );
  encoder.line('-');
}

function writeTotals(encoder: EscPosEncoder, ctx: ReceiptRenderContext): void {
  const inv = ctx.invoice;
  const netQty = inv.items.reduce((sum, item) => sum + item.quantity, 0);
  encoder.columnsLeftRight('Net Qty', String(netQty));
  if (Math.abs(inv.roundOff) > 0.001) {
    encoder.columnsLeftRight('Round off', money(inv.roundOff));
  }
  encoder.bold(true).columnsLeftRight('Total', money(inv.finalPayable)).bold(false);

  if (inv.paymentChannel === PaymentChannel.CASH && inv.amountTendered > 0) {
    encoder.columnsLeftRight('Tendered', money(inv.amountTendered));
    encoder.columnsLeftRight('Change', money(inv.changeDue));
  }

  const saved = totalSavings(inv.items);
  if (saved > 0) {
    encoder.feed(1).align('center').bold(true);
    encoder.textLine(`You have saved ${money(saved)}`);
    encoder.bold(false).align('left');
  }
}

function writeUpiQrBlock(encoder: EscPosEncoder, ctx: ReceiptRenderContext): void {
  const info = buildUpiPayInfo(ctx);
  if (!info) return;

  encoder.feed(1).align('center').line('=');
  encoder.bold(true).textLine(`Pay ${info.payeeName}`).bold(false);
  encoder.textLine('Scan UPI QR');
  encoder.qrcode(info.payload, 3);
  encoder.feed(1);
  encoder.bold(true).textLine(`Amount  ${money(Number(info.amount))}`).bold(false);
  encoder.textLine(`UPI  ${info.upiId}`);
  encoder.line('=');
}

function writeFooter(
  encoder: EscPosEncoder,
  ctx: ReceiptRenderContext,
  options: { upiQr: boolean },
): void {
  if (options.upiQr) {
    writeUpiQrBlock(encoder, ctx);
  }

  encoder.feed(1).align('center');
  encoder.textLine(RECEIPT_FOOTER_TEXT);
  encoder.align('left');
}

export function buildEscPosReceipt(ctx: ReceiptRenderContext): Buffer {
  const templateId = resolveTemplate(ctx.settings.templateId, ctx.settings.paperWidthMm);
  const encoder = new EscPosEncoder(ctx.settings.paperWidthMm);

  writeHeader(encoder, ctx, templateId === 'compact-58');
  writeMeta(encoder, ctx);
  writeItems(encoder, ctx);
  writeTotals(encoder, ctx);
  writeFooter(encoder, ctx, { upiQr: templateId === 'upi-fast-pay' });

  if (
    ctx.settings.openDrawerOnCash &&
    ctx.invoice.paymentChannel === PaymentChannel.CASH &&
    ctx.invoice.status === InvoiceStatus.COMPLETED
  ) {
    encoder.openDrawer();
  }
  if (ctx.settings.autoCut) {
    encoder.cut();
  } else {
    encoder.feed(3);
  }

  return encoder.build();
}

export function buildEscPosTestPage(settings: ReceiptPrintSettings, shopName: string): Buffer {
  const encoder = new EscPosEncoder(settings.paperWidthMm);
  encoder
    .align('center')
    .bold(true)
    .size(2, 2)
    .textLine(shopName || 'Mart POS')
    .size(1, 1)
    .bold(false)
    .textLine('Printer test page')
    .line('=')
    .align('left')
    .textLine(`Template: ${settings.templateId}`)
    .textLine(`Paper: ${settings.paperWidthMm}mm`)
    .textLine(`Connection: ${settings.connection}`)
    .textLine(`Time: ${formatDateTimeDisplay(new Date())}`)
    .line('-')
    .align('center')
    .textLine('If you can read this, ESC/POS works.')
    .align('left');
  if (settings.autoCut) encoder.cut();
  else encoder.feed(4);
  return encoder.build();
}

function resolveTemplate(
  templateId: ReceiptTemplateId,
  _paperWidthMm: 58 | 80,
): ReceiptTemplateId {
  return templateId;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildReceiptHtmlFromTemplate(ctx: ReceiptRenderContext): string {
  const templateId = ctx.settings.templateId;
  const width = ctx.settings.paperWidthMm;
  const contentWidth = width === 58 ? 50 : 70;
  const inv = ctx.invoice;
  const profile = ctx.settings.shopProfile;
  const title = shopTitle(ctx);
  const compact = templateId === 'compact-58';
  const showUpi = templateId === 'upi-fast-pay';
  const upiInfo = showUpi ? buildUpiPayInfo(ctx) : null;
  const qrSvg =
    upiInfo != null
      ? qrPayloadToSvg(upiInfo.payload, width === 58 ? 90 : 110)
      : '';

  const addressHtml = (profile.addressLines.length ? profile.addressLines : [ctx.config.facilityName])
    .map((line) => `<div class="meta center">${escapeHtml(line)}</div>`)
    .join('');

  const billRows = inv.items.map((item) => {
    const rate = item.quantity > 0 ? item.netAmount / item.quantity : item.unitPrice;
    const mrp = item.mrp > 0 ? item.mrp : rate;
    return {
      name: item.productName,
      qty: String(item.quantity),
      mrp: mrp.toFixed(2),
      rate: rate.toFixed(2),
      total: item.netAmount.toFixed(2),
    };
  });
  const lines = renderBillRowsHtml(billRows, shouldStackBillRows(billRows, width), escapeHtml);
  const netQty = inv.items.reduce((sum, item) => sum + item.quantity, 0);
  const saved = totalSavings(inv.items);

  const footer = `<div class="center meta">${escapeHtml(RECEIPT_FOOTER_TEXT)}</div>`;

  const upiBlock =
    showUpi && upiInfo
      ? `<div class="upi">
          <div class="upi-rule"></div>
          <div class="upi-brand">${escapeHtml(upiInfo.payeeName)}</div>
          <div class="center upi-title">Scan to pay with UPI</div>
          <div class="qr-wrap">${qrSvg}</div>
          <div class="upi-amount">₹${escapeHtml(upiInfo.amount)}</div>
          <div class="center meta">UPI: ${escapeHtml(upiInfo.upiId)}</div>
          <div class="upi-rule"></div>
        </div>`
      : '';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Receipt ${escapeHtml(inv.invoiceNumber)}</title>
<style>
  @page { size: ${width}mm auto; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body {
    font-family: "Courier New", Courier, monospace;
    font-size: ${compact ? 11 : 12}px;
    font-weight: 600;
    color: #000;
    width: ${width}mm;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .ticket {
    width: ${width}mm;
    min-height: 40mm;
    padding: 3.5mm 4.5mm;
    border-left: 2px solid #000;
    border-right: 2px solid #000;
    background: #fff;
  }
  .ticket-inner {
    width: 100%;
    max-width: ${contentWidth}mm;
    margin: 0 auto;
  }
  h1 { font-size: ${compact ? 14 : 16}px; font-weight: 700; margin: 0 0 4px; text-align: center; color: #000; }
  /* Pure black only — gray (#444/#666) dithers faint on thermal printers */
  .meta, .muted { color: #000; font-size: ${compact ? 10 : 11}px; font-weight: 600; }
  .center { text-align: center; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { padding: 2px 0; vertical-align: top; color: #000; }
  .bill-table { table-layout: auto; }
  .bill-table td.name { overflow-wrap: anywhere; word-break: break-word; width: 100%; }
  .bill-table .num { padding-left: ${width === 58 ? 3 : 8}px; font-size: ${width === 58 || compact ? 9.5 : 11}px; }
  .bill-table td.stack-name { padding-bottom: 0; overflow-wrap: anywhere; }
  .bill-table tr.stack-nums td { padding-top: 0; }
  th { border-bottom: 1px dashed #000; text-align: left; font-size: ${compact ? 10 : 11}px; font-weight: 700; }
  .num { text-align: right; white-space: nowrap; }
  .totals { margin-top: 6px; border-top: 1px dashed #000; padding-top: 6px; }
  .totals div { display: flex; justify-content: space-between; margin: 2px 0; gap: 8px; color: #000; }
  .totals .pay { font-size: ${compact ? 13 : 14}px; font-weight: 700; margin-top: 6px; }
  .saved { margin-top: 8px; font-size: ${compact ? 12 : 13}px; font-weight: 700; color: #000; }
  .upi { margin-top: 8px; text-align: center; }
  .upi-rule { border-top: 1px dashed #000; margin: 6px 0; }
  .upi-brand {
    font-size: ${compact ? 12 : 14}px;
    font-weight: 700;
    letter-spacing: 0.02em;
    margin-bottom: 2px;
    color: #000;
  }
  .upi-title { font-size: ${compact ? 11 : 11}px; margin-bottom: 4px; color: #000; font-weight: 600; }
  .qr-wrap {
    display: flex;
    justify-content: center;
    margin: 4px auto 6px;
  }
  .qr-wrap svg { display: block; }
  .upi-amount {
    font-size: ${compact ? 14 : 16}px;
    font-weight: 700;
    margin: 2px 0 4px;
    color: #000;
  }
  .badge {
    display: inline-block;
    font-size: 10px;
    border: 1px solid #000;
    padding: 1px 4px;
    margin-bottom: 4px;
    color: #000;
    font-weight: 600;
  }
</style>
</head>
<body>
  <div class="ticket">
    <div class="ticket-inner">
      <h1>${escapeHtml(title)}</h1>
      ${addressHtml}
      ${profile.phone ? `<div class="center meta">Ph: ${escapeHtml(profile.phone)}</div>` : ''}
      ${profile.gstin ? `<div class="center meta">GSTIN: ${escapeHtml(profile.gstin)}</div>` : ''}
      ${profile.fssai ? `<div class="center meta">FSSAI: ${escapeHtml(profile.fssai)}</div>` : ''}
      <div class="meta">Bill: ${escapeHtml(shortInvoiceNumber(inv.invoiceNumber))}</div>
      <div class="meta">Date: ${escapeHtml(formatWhen(inv.createdAt))}</div>
      <div class="meta">Customer: ${escapeHtml(inv.customerPayload?.name || 'Walk-in')}${inv.customerMobile ? ` · ${escapeHtml(inv.customerMobile)}` : ''}</div>
      <table class="bill-table">
        <thead><tr><th class="name">Item</th><th class="num">Qty</th><th class="num">MRP</th><th class="num">Rate</th><th class="num">Total</th></tr></thead>
        <tbody>${lines}</tbody>
      </table>
      <div class="totals">
        <div><span>Net Qty</span><span>${netQty}</span></div>
        ${
          Math.abs(inv.roundOff) > 0.001
            ? `<div><span>Round off</span><span>₹${inv.roundOff.toFixed(2)}</span></div>`
            : ''
        }
        <div class="pay"><span>Total</span><span>₹${inv.finalPayable.toFixed(2)}</span></div>
        ${
          inv.paymentChannel === PaymentChannel.CASH && inv.amountTendered > 0
            ? `<div><span>Tendered</span><span>₹${inv.amountTendered.toFixed(2)}</span></div>
               <div><span>Change</span><span>₹${inv.changeDue.toFixed(2)}</span></div>`
            : ''
        }
      </div>
      ${
        saved > 0
          ? `<div class="center saved">You have saved ₹${saved.toFixed(2)}</div>`
          : ''
      }
      ${upiBlock}
      <div style="margin-top:10px">${footer}</div>
    </div>
  </div>
</body>
</html>`;
}
