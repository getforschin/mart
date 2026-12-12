/** Browser receipt print for admin/web billing (thermal-friendly templates). */

import { formatDateTimeDisplay } from './dateFormat';
import {
  DEFAULT_RECEIPT_FORMAT_SETTINGS,
  type ReceiptFormatSettings,
} from './receiptFormatTypes';
import { qrPayloadToSvg } from './qrSvg';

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

export const RECEIPT_FOOTER_TEXT = 'Thankyou!! Visit Again...';

export interface PrintReceiptLine {
  productName: string;
  quantity: number;
  netAmount: number;
  mrp?: number;
  discountAmount?: number;
  barcode?: string;
  batchNumber?: string;
  discountPercent?: number;
}

export interface PrintReceiptInput {
  shopName?: string;
  invoiceNumber?: string;
  createdAt?: string;
  customerName?: string;
  customerMobile?: string;
  cashierName?: string;
  saleType?: string;
  paymentChannel?: string;
  items: PrintReceiptLine[];
  totalMrp?: number;
  subtotal?: number;
  discountAmount?: number;
  netPay: number;
  roundOff?: number;
  amountTendered?: number;
  changeDue?: number;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatWhen(iso?: string): string {
  return formatDateTimeDisplay(iso ?? new Date());
}

function buildUpiPayload(input: {
  upiId: string;
  payeeName: string;
  amount: number;
  invoiceNumber: string;
}): string {
  return (
    `upi://pay?pa=${encodeURIComponent(input.upiId)}` +
    `&pn=${encodeURIComponent(input.payeeName.slice(0, 40))}` +
    `&am=${encodeURIComponent(input.amount.toFixed(2))}` +
    `&cu=INR` +
    `&tn=${encodeURIComponent(input.invoiceNumber.slice(0, 40))}`
  );
}

export function buildWebReceiptHtml(
  input: PrintReceiptInput,
  options?: { autoPrint?: boolean; format?: ReceiptFormatSettings | null },
): string {
  const format = options?.format ?? DEFAULT_RECEIPT_FORMAT_SETTINGS;
  const width = format.paperWidthMm === 58 ? 58 : 80;
  const contentWidth = width === 58 ? 50 : 70;
  const templateId = format.templateId;
  const compact = templateId === 'compact-58';
  const showUpi = templateId === 'upi-fast-pay';
  const profile = format.shopProfile;

  const title = escapeHtml(
    profile.legalName.trim() || input.shopName?.trim() || 'CNP Mart',
  );
  const invoice = escapeHtml(shortInvoiceNumber(input.invoiceNumber?.trim() || '—'));
  const when = escapeHtml(formatWhen(input.createdAt));
  const customerName = input.customerName?.trim() || 'Walk-in';
  const customer = escapeHtml(
    [customerName, input.customerMobile?.trim()].filter(Boolean).join(' · '),
  );

  const addressHtml = (
    profile.addressLines.length
      ? profile.addressLines
      : input.shopName?.trim()
        ? [input.shopName.trim()]
        : []
  )
    .map((line) => `<div class="meta center">${escapeHtml(line)}</div>`)
    .join('');

  const billRows = input.items.map((item) => {
    const qty = Number(item.quantity) || 0;
    const net = Number(item.netAmount) || 0;
    const rate = qty > 0 ? net / qty : 0;
    const mrp = Number(item.mrp) > 0 ? Number(item.mrp) : rate;
    return {
      name: item.productName || 'Item',
      qty: String(qty),
      mrp: mrp.toFixed(2),
      rate: rate.toFixed(2),
      total: net.toFixed(2),
    };
  });
  const rows = renderBillRowsHtml(billRows, shouldStackBillRows(billRows, width), escapeHtml);
  const netQty = input.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

  const saved =
    Math.round(
      input.items.reduce((sum, item) => {
        const qty = Number(item.quantity) || 0;
        const rate = qty > 0 ? (Number(item.netAmount) || 0) / qty : 0;
        const mrp = Number(item.mrp) || 0;
        return mrp > rate ? sum + (mrp - rate) * qty : sum;
      }, 0) * 100,
    ) / 100;

  const roundOff = Number(input.roundOff) || 0;
  const netPay = Number(input.netPay) || 0;
  const autoPrint = options?.autoPrint !== false;

  const footer = `<div class="center meta">${escapeHtml(RECEIPT_FOOTER_TEXT)}</div>`;

  const upiId = profile.upiId.trim();
  const payeeName = profile.legalName.trim() || input.shopName?.trim() || 'Mart';
  const upiPayload =
    showUpi && upiId
      ? buildUpiPayload({
          upiId,
          payeeName,
          amount: netPay,
          invoiceNumber: input.invoiceNumber?.trim() || 'BILL',
        })
      : null;
  const qrSvg =
    upiPayload != null ? qrPayloadToSvg(upiPayload, width === 58 ? 90 : 110) : '';

  const upiBlock =
    showUpi && upiId
      ? `<div class="upi">
          <div class="upi-rule"></div>
          <div class="upi-brand">${escapeHtml(payeeName)}</div>
          <div class="center upi-title">Scan to pay with UPI</div>
          ${
            qrSvg
              ? `<div class="qr-wrap">${qrSvg}</div>`
              : `<div class="center qr-missing">QR unavailable — pay to ${escapeHtml(upiId)}</div>`
          }
          <div class="upi-amount">₹${netPay.toFixed(2)}</div>
          <div class="center meta">UPI: ${escapeHtml(upiId)}</div>
          <div class="upi-rule"></div>
        </div>`
      : '';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Receipt ${invoice}</title>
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
  .saved { margin-top: 8px; font-size: ${compact ? 12 : 13}px; font-weight: 700; color: #000; text-align: center; }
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
  .qr-missing {
    margin: 6px auto;
    padding: 8px;
    border: 1px dashed #000;
    font-size: 10px;
    color: #000;
    font-weight: 600;
    max-width: 42mm;
  }
</style>
</head>
<body>
  <div class="ticket">
    <div class="ticket-inner">
      <h1>${title}</h1>
      ${addressHtml}
      ${profile.phone ? `<div class="center meta">Ph: ${escapeHtml(profile.phone)}</div>` : ''}
      ${profile.gstin ? `<div class="center meta">GSTIN: ${escapeHtml(profile.gstin)}</div>` : ''}
      ${profile.fssai ? `<div class="center meta">FSSAI: ${escapeHtml(profile.fssai)}</div>` : ''}
      <div class="meta">Bill: ${invoice}</div>
      <div class="meta">Date: ${when}</div>
      <div class="meta">Customer: ${customer}</div>
      <table class="bill-table">
        <thead><tr><th class="name">Item</th><th class="num">Qty</th><th class="num">MRP</th><th class="num">Rate</th><th class="num">Total</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="totals">
        <div><span>Net Qty</span><span>${netQty}</span></div>
        ${Math.abs(roundOff) >= 0.005 ? `<div><span>Round off</span><span>₹${roundOff.toFixed(2)}</span></div>` : ''}
        <div class="pay"><span>Total</span><span>₹${netPay.toFixed(2)}</span></div>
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
  ${
    autoPrint
      ? `<script>
    window.onload = function () {
      setTimeout(function () {
        window.focus();
        window.print();
      }, 120);
    };
  </script>`
      : ''
  }
</body>
</html>`;
}

const PRINT_FRAME_ID = 'mart-web-receipt-print-frame';

/**
 * Prints via a hidden iframe (no pop-up). Works after async save.
 * Returns false only if the browser cannot create/print the frame.
 */
export function printWebReceipt(
  input: PrintReceiptInput,
  format?: ReceiptFormatSettings | null,
): boolean {
  if (typeof document === 'undefined') return false;

  const html = buildWebReceiptHtml(input, { autoPrint: false, format: format ?? null });

  let frame = document.getElementById(PRINT_FRAME_ID) as HTMLIFrameElement | null;
  if (!frame) {
    frame = document.createElement('iframe');
    frame.id = PRINT_FRAME_ID;
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('title', 'Receipt print');
    frame.style.position = 'fixed';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    frame.style.opacity = '0';
    frame.style.pointerEvents = 'none';
    document.body.appendChild(frame);
  }

  const target = frame.contentWindow;
  const doc = frame.contentDocument || target?.document;
  if (!target || !doc) return false;

  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = (): void => {
    try {
      target.focus();
      target.print();
    } catch {
      // ignore — some browsers throw if print is cancelled
    }
  };

  window.setTimeout(triggerPrint, 150);
  return true;
}

/** Sample bill HTML for the Printers settings preview pane. */
export function buildSampleReceiptHtml(format: ReceiptFormatSettings): string {
  return buildWebReceiptHtml(
    {
      shopName: format.shopProfile.legalName || 'Sample Mart',
      invoiceNumber: 'SAMPLE-001',
      createdAt: new Date().toISOString(),
      customerName: 'Walk-in',
      cashierName: 'Admin',
      saleType: 'CASH_SALE',
      paymentChannel: 'UPI',
      items: [
        { productName: 'Sample Item A', quantity: 2, netAmount: 80, mrp: 100 },
        { productName: 'Sample Item B', quantity: 1, netAmount: 45, mrp: 45 },
      ],
      totalMrp: 145,
      subtotal: 125,
      roundOff: 0,
      netPay: 125,
    },
    { autoPrint: false, format },
  );
}
