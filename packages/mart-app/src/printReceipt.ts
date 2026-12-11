/** Browser receipt print for admin/web billing (thermal-friendly templates). */

import { formatDateTimeDisplay } from './dateFormat';
import {
  DEFAULT_RECEIPT_FORMAT_SETTINGS,
  type ReceiptFormatSettings,
} from './receiptFormatTypes';
import { qrPayloadToSvg } from './qrSvg';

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
  const invoice = escapeHtml(input.invoiceNumber?.trim() || '—');
  const when = escapeHtml(formatWhen(input.createdAt));
  const customerName = input.customerName?.trim() || 'Walk-in';
  const customer = escapeHtml(
    [customerName, input.customerMobile?.trim()].filter(Boolean).join(' · '),
  );
  const saleType = escapeHtml((input.saleType || 'CASH_SALE').replace(/_/g, ' '));
  const pay = escapeHtml(input.paymentChannel || 'CASH');
  const cashier = escapeHtml(input.cashierName?.trim() || '—');

  const addressHtml = (
    profile.addressLines.length
      ? profile.addressLines
      : input.shopName?.trim()
        ? [input.shopName.trim()]
        : []
  )
    .map((line) => `<div class="meta center">${escapeHtml(line)}</div>`)
    .join('');

  const rows = input.items
    .map((item) => {
      const name = escapeHtml(item.productName || 'Item');
      const qty = Number(item.quantity) || 0;
      const net = Number(item.netAmount) || 0;
      const discAmt = Number(item.discountAmount) || 0;
      const discPct = Number(item.discountPercent) || 0;
      const disc =
        !compact && discAmt > 0
          ? `<div class="muted">Disc ${discPct}% −₹${discAmt.toFixed(2)}</div>`
          : '';
      const detail = compact
        ? ''
        : item.batchNumber || item.barcode
          ? `<div class="muted">${escapeHtml(item.batchNumber || item.barcode || '')}</div>`
          : '';
      return `<tr>
        <td>${name}${detail}${disc}</td>
        <td class="num">${qty}</td>
        <td class="num">₹${net.toFixed(2)}</td>
      </tr>`;
    })
    .join('');

  const discount = Number(input.discountAmount) || 0;
  const roundOff = Number(input.roundOff) || 0;
  const netPay = Number(input.netPay) || 0;
  const totalMrp = Number(input.totalMrp);
  const subtotal =
    Number.isFinite(Number(input.subtotal)) && Number(input.subtotal) > 0
      ? Number(input.subtotal)
      : Math.max(0, netPay - roundOff + discount);
  const autoPrint = options?.autoPrint !== false;

  const footer = (
    profile.footerLines.length
      ? profile.footerLines
      : ['Thank you · Prices are final']
  )
    .map((line) => `<div class="center meta">${escapeHtml(line)}</div>`)
    .join('');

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
    upiPayload != null ? qrPayloadToSvg(upiPayload, width === 58 ? 132 : 168) : '';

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
          <div class="center muted">Bill ${invoice}</div>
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
      <div class="center"><span class="badge">${escapeHtml(templateId)} · ${width}mm</span></div>
      <h1>${title}</h1>
      ${addressHtml}
      ${profile.phone ? `<div class="center meta">Ph: ${escapeHtml(profile.phone)}</div>` : ''}
      ${profile.gstin ? `<div class="center meta">GSTIN: ${escapeHtml(profile.gstin)}</div>` : ''}
      ${profile.fssai ? `<div class="center meta">FSSAI: ${escapeHtml(profile.fssai)}</div>` : ''}
      <div class="center meta">${invoice} · ${when}</div>
      ${
        compact
          ? `<div class="meta">${saleType} · ${escapeHtml(customerName)}</div>`
          : `<div class="meta">Cashier: ${cashier}</div>
             <div class="meta">Customer: ${customer}</div>
             <div class="meta">Type: ${saleType} · ${pay}</div>`
      }
      <table>
        <thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Amt</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="totals">
        ${
          Number.isFinite(totalMrp) && totalMrp > 0
            ? `<div><span>MRP total</span><span>₹${totalMrp.toFixed(2)}</span></div>`
            : ''
        }
        <div><span>Subtotal</span><span>₹${subtotal.toFixed(2)}</span></div>
        ${discount > 0 ? `<div><span>Discount</span><span>−₹${discount.toFixed(2)}</span></div>` : ''}
        ${Math.abs(roundOff) >= 0.005 ? `<div><span>Round off</span><span>₹${roundOff.toFixed(2)}</span></div>` : ''}
        <div class="pay"><span>Payable</span><span>₹${netPay.toFixed(2)}</span></div>
      </div>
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
        { productName: 'Sample Item A', quantity: 2, netAmount: 80, mrp: 100, discountAmount: 20 },
        { productName: 'Sample Item B', quantity: 1, netAmount: 45, mrp: 45 },
      ],
      totalMrp: 145,
      subtotal: 125,
      discountAmount: 20,
      roundOff: 0,
      netPay: 125,
    },
    { autoPrint: false, format },
  );
}
