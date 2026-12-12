import { formatDateTimeDisplay } from '../../shared/dateFormat';
import type { LocalOrderInvoice, PosConfig } from '../../shared/types';
import type {
  ReceiptPrintSettings,
  ReceiptTemplateId,
} from '../../shared/print-types';
import { InvoiceStatus, PaymentChannel } from '../../shared/types';
import { EscPosEncoder } from './escpos-encoder';
import { qrPayloadToSvg } from './qr-svg';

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
  return `Rs ${value.toFixed(2)}`;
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
  encoder.line('-');
  encoder.align('left');
}

function writeMeta(encoder: EscPosEncoder, ctx: ReceiptRenderContext, compact: boolean): void {
  const inv = ctx.invoice;
  encoder.textLine(`Bill: ${inv.invoiceNumber}`);
  encoder.textLine(`Date: ${formatWhen(inv.createdAt)}`);
  if (!compact) {
    encoder.textLine(`Cashier: ${inv.cashierName || '—'}`);
    encoder.textLine(`Customer: ${inv.customerPayload?.name || 'Walk-in'}`);
    encoder.textLine(`Type: ${inv.saleType} / ${inv.paymentChannel}`);
  } else {
    encoder.textLine(`${inv.saleType} · ${inv.customerPayload?.name || 'Walk-in'}`);
  }
  encoder.line('-');
  encoder.itemRow('Item', 'Qty', 'Amt');
  encoder.line('-');
}

function writeItems(encoder: EscPosEncoder, ctx: ReceiptRenderContext, compact: boolean): void {
  for (const item of ctx.invoice.items) {
    encoder.itemRow(item.productName, String(item.quantity), money(item.netAmount));
    if (!compact) {
      const detail = [item.batchNumber || item.barcode, item.unitPrice ? `@ ${money(item.unitPrice)}` : '']
        .filter(Boolean)
        .join(' · ');
      if (detail) {
        encoder.align('left').textLine(`  ${detail}`);
      }
      if (item.discountAmount > 0) {
        encoder.textLine(`  Disc ${item.discountPercent}% -${money(item.discountAmount)}`);
      }
    }
  }
  encoder.line('-');
}

function writeTotals(encoder: EscPosEncoder, ctx: ReceiptRenderContext): void {
  const inv = ctx.invoice;
  encoder.columnsLeftRight('Subtotal', money(inv.subtotal));
  if (inv.discountTotal > 0) {
    encoder.columnsLeftRight('Discount', `-${money(inv.discountTotal)}`);
  }
  if (Math.abs(inv.roundOff) > 0.001) {
    encoder.columnsLeftRight('Round off', money(inv.roundOff));
  }
  encoder.bold(true).columnsLeftRight('TOTAL', money(inv.finalPayable)).bold(false);

  if (inv.paymentChannel === PaymentChannel.CASH && inv.amountTendered > 0) {
    encoder.columnsLeftRight('Tendered', money(inv.amountTendered));
    encoder.columnsLeftRight('Change', money(inv.changeDue));
  }
}

function writeUpiQrBlock(encoder: EscPosEncoder, ctx: ReceiptRenderContext): void {
  const info = buildUpiPayInfo(ctx);
  if (!info) return;

  encoder.feed(1).align('center').line('=');
  encoder.bold(true).textLine(`Pay ${info.payeeName}`).bold(false);
  encoder.textLine('Scan UPI QR');
  encoder.qrcode(info.payload, ctx.settings.paperWidthMm === 58 ? 4 : 5);
  encoder.feed(1);
  encoder.bold(true).textLine(`Amount  ${money(Number(info.amount))}`).bold(false);
  encoder.textLine(`UPI  ${info.upiId}`);
  encoder.textLine(`Bill  ${info.invoiceNumber}`);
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
  const footers =
    ctx.settings.shopProfile.footerLines.length > 0
      ? ctx.settings.shopProfile.footerLines
      : ['Thank you'];
  for (const line of footers) encoder.textLine(line);
  encoder.align('left');
}

export function buildEscPosReceipt(ctx: ReceiptRenderContext): Buffer {
  const templateId = resolveTemplate(ctx.settings.templateId, ctx.settings.paperWidthMm);
  const compact =
    templateId === 'compact-58' ||
    (ctx.settings.paperWidthMm === 58 && templateId !== 'upi-fast-pay');
  const encoder = new EscPosEncoder(ctx.settings.paperWidthMm);

  writeHeader(encoder, ctx, templateId === 'compact-58');
  writeMeta(encoder, ctx, templateId === 'compact-58' || compact);
  writeItems(encoder, ctx, templateId === 'compact-58');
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
      ? qrPayloadToSvg(upiInfo.payload, width === 58 ? 132 : 168)
      : '';

  const addressHtml = (profile.addressLines.length ? profile.addressLines : [ctx.config.facilityName])
    .map((line) => `<div class="meta center">${escapeHtml(line)}</div>`)
    .join('');

  const lines = inv.items
    .map((item) => {
      const disc =
        !compact && item.discountAmount > 0
          ? `<div class="muted">Disc ${item.discountPercent}% −₹${item.discountAmount.toFixed(2)}</div>`
          : '';
      const detail = compact
        ? ''
        : `<div class="muted">${escapeHtml(item.batchNumber || item.barcode)}</div>`;
      return `<tr>
        <td>${escapeHtml(item.productName)}${detail}${disc}</td>
        <td class="num">${item.quantity}</td>
        <td class="num">₹${item.netAmount.toFixed(2)}</td>
      </tr>`;
    })
    .join('');

  const footer = (profile.footerLines.length
    ? profile.footerLines
    : ['Thank you · Prices are final']
  )
    .map((line) => `<div class="center meta">${escapeHtml(line)}</div>`)
    .join('');

  const upiBlock =
    showUpi && upiInfo
      ? `<div class="upi">
          <div class="upi-rule"></div>
          <div class="upi-brand">${escapeHtml(upiInfo.payeeName)}</div>
          <div class="center upi-title">Scan to pay with UPI</div>
          <div class="qr-wrap">${qrSvg}</div>
          <div class="upi-amount">₹${escapeHtml(upiInfo.amount)}</div>
          <div class="center meta">UPI: ${escapeHtml(upiInfo.upiId)}</div>
          <div class="center muted">Bill ${escapeHtml(upiInfo.invoiceNumber)}</div>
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
  th { border-bottom: 1px dashed #000; text-align: left; font-size: ${compact ? 10 : 11}px; font-weight: 700; }
  .num { text-align: right; white-space: nowrap; }
  .totals { margin-top: 6px; border-top: 1px dashed #000; padding-top: 6px; }
  .totals div { display: flex; justify-content: space-between; margin: 2px 0; gap: 8px; color: #000; }
  .totals .pay { font-size: ${compact ? 13 : 14}px; font-weight: 700; margin-top: 6px; }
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
      <div class="center"><span class="badge">${escapeHtml(templateId)} · ${width}mm</span></div>
      <h1>${escapeHtml(title)}</h1>
      ${addressHtml}
      ${profile.phone ? `<div class="center meta">Ph: ${escapeHtml(profile.phone)}</div>` : ''}
      ${profile.gstin ? `<div class="center meta">GSTIN: ${escapeHtml(profile.gstin)}</div>` : ''}
      ${profile.fssai ? `<div class="center meta">FSSAI: ${escapeHtml(profile.fssai)}</div>` : ''}
      <div class="center meta">${escapeHtml(inv.invoiceNumber)} · ${escapeHtml(formatWhen(inv.createdAt))}</div>
      ${
        compact
          ? ''
          : `<div class="meta">Cashier: ${escapeHtml(inv.cashierName || '—')}</div>
             <div class="meta">Customer: ${escapeHtml(inv.customerPayload?.name || 'Walk-in')}</div>
             <div class="meta">Type: ${escapeHtml(inv.saleType)} · ${escapeHtml(inv.paymentChannel)}</div>`
      }
      <table>
        <thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Amt</th></tr></thead>
        <tbody>${lines}</tbody>
      </table>
      <div class="totals">
        <div><span>Subtotal</span><span>₹${inv.subtotal.toFixed(2)}</span></div>
        <div><span>Discount</span><span>−₹${inv.discountTotal.toFixed(2)}</span></div>
        <div><span>Round off</span><span>₹${inv.roundOff.toFixed(2)}</span></div>
        <div class="pay"><span>Payable</span><span>₹${inv.finalPayable.toFixed(2)}</span></div>
        ${
          inv.paymentChannel === PaymentChannel.CASH && inv.amountTendered > 0
            ? `<div><span>Tendered</span><span>₹${inv.amountTendered.toFixed(2)}</span></div>
               <div><span>Change</span><span>₹${inv.changeDue.toFixed(2)}</span></div>`
            : ''
        }
      </div>
      ${upiBlock}
      <div style="margin-top:10px">${footer}</div>
    </div>
  </div>
</body>
</html>`;
}
