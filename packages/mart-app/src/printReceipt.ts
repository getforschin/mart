/** Browser receipt print for admin/web billing (thermal-friendly 80mm layout). */

export interface PrintReceiptLine {
  productName: string;
  quantity: number;
  netAmount: number;
  mrp?: number;
  discountAmount?: number;
}

export interface PrintReceiptInput {
  shopName?: string;
  invoiceNumber?: string;
  createdAt?: string;
  customerName?: string;
  customerMobile?: string;
  saleType?: string;
  paymentChannel?: string;
  items: PrintReceiptLine[];
  totalMrp?: number;
  discountAmount?: number;
  netPay: number;
  roundOff?: number;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildWebReceiptHtml(input: PrintReceiptInput, options?: { autoPrint?: boolean }): string {
  const shop = escapeHtml(input.shopName?.trim() || 'CNP Mart');
  const invoice = escapeHtml(input.invoiceNumber?.trim() || '—');
  const when = escapeHtml(
    input.createdAt
      ? new Date(input.createdAt).toLocaleString()
      : new Date().toLocaleString(),
  );
  const customer = escapeHtml(
    [input.customerName?.trim() || 'Walk-in', input.customerMobile?.trim()]
      .filter(Boolean)
      .join(' · '),
  );
  const saleType = escapeHtml((input.saleType || 'CASH_SALE').replace(/_/g, ' '));
  const pay = escapeHtml(input.paymentChannel || 'CASH');

  const rows = input.items
    .map((item) => {
      const name = escapeHtml(item.productName || 'Item');
      const qty = Number(item.quantity) || 0;
      const net = Number(item.netAmount) || 0;
      return `<tr>
        <td>${name}</td>
        <td class="num">${qty}</td>
        <td class="num">₹${net.toFixed(2)}</td>
      </tr>`;
    })
    .join('');

  const discount = Number(input.discountAmount) || 0;
  const roundOff = Number(input.roundOff) || 0;
  const netPay = Number(input.netPay) || 0;
  const totalMrp = Number(input.totalMrp);
  const autoPrint = options?.autoPrint !== false;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Receipt ${invoice}</title>
<style>
  @page { size: 80mm auto; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body {
    font-family: "Courier New", Courier, monospace;
    font-size: 12px;
    color: #111;
    width: 80mm;
  }
  .ticket { width: 80mm; padding: 4mm 5mm 6mm; }
  .center { text-align: center; }
  .shop { font-size: 15px; font-weight: 700; margin-bottom: 2px; }
  .meta { color: #333; margin: 1px 0; }
  .rule { border-top: 1px dashed #999; margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 2px 0; vertical-align: top; }
  th { text-align: left; border-bottom: 1px solid #bbb; font-size: 11px; }
  .num { text-align: right; white-space: nowrap; }
  .totals { margin-top: 4px; }
  .totals div { display: flex; justify-content: space-between; gap: 8px; }
  .totals .net { font-weight: 700; font-size: 13px; margin-top: 4px; }
  .thanks { margin-top: 8px; }
</style>
</head>
<body>
  <div class="ticket">
    <div class="center shop">${shop}</div>
    <div class="center meta">Tax invoice / bill</div>
    <div class="rule"></div>
    <div class="meta">Bill: ${invoice}</div>
    <div class="meta">${when}</div>
    <div class="meta">Customer: ${customer}</div>
    <div class="meta">${saleType} · ${pay}</div>
    <div class="rule"></div>
    <table>
      <thead>
        <tr><th>Item</th><th class="num">Qty</th><th class="num">Amt</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="rule"></div>
    <div class="totals">
      ${Number.isFinite(totalMrp) && totalMrp > 0 ? `<div><span>MRP total</span><span>₹${totalMrp.toFixed(2)}</span></div>` : ''}
      ${discount > 0 ? `<div><span>Discount</span><span>−₹${discount.toFixed(2)}</span></div>` : ''}
      ${Math.abs(roundOff) >= 0.005 ? `<div><span>Round off</span><span>₹${roundOff.toFixed(2)}</span></div>` : ''}
      <div class="net"><span>Net pay</span><span>₹${netPay.toFixed(2)}</span></div>
    </div>
    <div class="rule"></div>
    <div class="center thanks meta">Thank you · Prices are final</div>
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
export function printWebReceipt(input: PrintReceiptInput): boolean {
  if (typeof document === 'undefined') return false;

  const html = buildWebReceiptHtml(input, { autoPrint: false });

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

  // Give the iframe a tick to finish layout, then print.
  window.setTimeout(triggerPrint, 150);
  return true;
}
