import {
  barcodeToSvg,
  suggestSymbology,
  type BarcodeSymbology,
} from '../../shared/barcode-utils';
import { formatDateDisplay } from '../../shared/dateFormat';
import type {
  LabelItemPayload,
  LabelPrintSettings,
  LabelTemplateId,
  LabelTemplateMeta,
} from '../../shared/print-types';
import { LABEL_TEMPLATE_CATALOG } from '../../shared/print-types';

function escapeTspl(value: string): string {
  return value.replace(/"/g, "'").replace(/[\r\n]+/g, ' ').trim();
}

function truncate(value: string, max: number): string {
  const v = value.trim();
  if (v.length <= max) return v;
  return `${v.slice(0, Math.max(1, max - 1))}…`;
}

function money(value: number): string {
  return `Rs ${value.toFixed(2)}`;
}

function formatExpiry(iso: string | undefined): string {
  if (!iso) return '';
  return formatDateDisplay(iso, '');
}

function mmToDots(mm: number, dpi = 203): number {
  return Math.round((mm / 25.4) * dpi);
}

function templateMeta(id: LabelTemplateId): LabelTemplateMeta {
  return LABEL_TEMPLATE_CATALOG.find((t) => t.id === id) ?? LABEL_TEMPLATE_CATALOG[0];
}

function tsplBarcodeType(symbology: BarcodeSymbology): string {
  return symbology === 'EAN13' ? 'EAN13' : '128';
}

/**
 * Build TSPL for TSC / Xprinter / Rongta label printers.
 * Coordinates in dots at 203 dpi; offsets applied from settings.
 */
export function buildTsplLabel(
  item: LabelItemPayload,
  settings: LabelPrintSettings,
  copies: number,
): string {
  const meta = templateMeta(settings.templateId);
  const width = settings.widthMm || meta.widthMm;
  const height = settings.heightMm || meta.heightMm;
  const gap = settings.gapMm;
  const ox = mmToDots(settings.offsetXmm);
  const oy = mmToDots(settings.offsetYmm);
  const code = item.barcode.trim();
  const symbology = suggestSymbology(code);
  const fields = new Set(meta.fields);

  const lines: string[] = [
    `SIZE ${width} mm, ${height} mm`,
    `GAP ${gap} mm, 0 mm`,
    'DIRECTION 1',
    'REFERENCE 0,0',
    'CLS',
  ];

  let y = 16 + oy;
  const x = 16 + ox;

  if (fields.has('shop') && settings.showShopName && item.shopName) {
    lines.push(`TEXT ${x},${y},"0",0,1,1,"${escapeTspl(truncate(item.shopName, 24))}"`);
    y += 22;
  }

  if (fields.has('name')) {
    const nameMax = width >= 50 ? 28 : 22;
    lines.push(`TEXT ${x},${y},"0",0,1,1,"${escapeTspl(truncate(item.productName, nameMax))}"`);
    y += 22;
  }

  if (fields.has('batch') && item.batchNumber) {
    lines.push(`TEXT ${x},${y},"0",0,1,1,"${escapeTspl(`Bat:${truncate(item.batchNumber, 14)}`)}"`);
    y += 20;
  }

  if (fields.has('expiry') && item.expiryDate) {
    lines.push(`TEXT ${x},${y},"0",0,1,1,"${escapeTspl(`Exp:${formatExpiry(item.expiryDate)}`)}"`);
    y += 20;
  }

  const priceBits: string[] = [];
  if (fields.has('mrp')) priceBits.push(`MRP ${money(item.mrp)}`);
  if (fields.has('sale')) priceBits.push(`Sale ${money(item.saleRate)}`);
  if (priceBits.length) {
    lines.push(`TEXT ${x},${y},"0",0,1,1,"${escapeTspl(priceBits.join('  '))}"`);
    y += 22;
  }

  if (fields.has('barcode') && code) {
    const barH = height >= 35 ? 70 : height >= 28 ? 56 : 48;
    const narrow = 2;
    const wide = 4;
    lines.push(
      `BARCODE ${x},${y},"${tsplBarcodeType(symbology)}",${barH},1,0,${narrow},${wide},"${escapeTspl(code)}"`,
    );
    y += barH + 8;
    lines.push(`TEXT ${x},${y},"0",0,1,1,"${escapeTspl(code)}"`);
  }

  lines.push(`PRINT ${Math.max(1, copies)},1`);
  return `${lines.join('\r\n')}\r\n`;
}

export function buildTsplTestLabel(settings: LabelPrintSettings, shopName: string): string {
  return buildTsplLabel(
    {
      productName: 'TEST LABEL',
      productSku: 'TEST',
      barcode: '8901001100015',
      mrp: 99,
      saleRate: 89,
      batchNumber: 'B1',
      expiryDate: '2027-12-31',
      shopName,
    },
    settings,
    1,
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildLabelHtml(
  items: Array<{ item: LabelItemPayload; copies: number }>,
  settings: LabelPrintSettings,
): string {
  const meta = templateMeta(settings.templateId);
  const width = settings.widthMm || meta.widthMm;
  const height = settings.heightMm || meta.heightMm;
  const fields = new Set(meta.fields);
  const ox = settings.offsetXmm;
  const oy = settings.offsetYmm;

  const cards: string[] = [];
  for (const entry of items) {
    for (let i = 0; i < entry.copies; i += 1) {
      const it = entry.item;
      const svg = barcodeToSvg(it.barcode, {
        width: Math.round(width * 3.2),
        height: 42,
        includeText: true,
      });
      const shop =
        fields.has('shop') && settings.showShopName && it.shopName
          ? `<div class="shop">${escapeHtml(truncate(it.shopName, 28))}</div>`
          : '';
      const name = fields.has('name')
        ? `<div class="name">${escapeHtml(truncate(it.productName, 36))}</div>`
        : '';
      const batch =
        fields.has('batch') && it.batchNumber
          ? `<div class="meta">Bat: ${escapeHtml(it.batchNumber)}</div>`
          : '';
      const exp =
        fields.has('expiry') && it.expiryDate
          ? `<div class="meta">Exp: ${escapeHtml(formatExpiry(it.expiryDate))}</div>`
          : '';
      const prices: string[] = [];
      if (fields.has('mrp')) prices.push(`MRP ₹${it.mrp.toFixed(2)}`);
      if (fields.has('sale')) prices.push(`Sale ₹${it.saleRate.toFixed(2)}`);
      const price = prices.length ? `<div class="price">${escapeHtml(prices.join(' · '))}</div>` : '';
      const barcode = fields.has('barcode') ? `<div class="bc">${svg}</div>` : '';

      cards.push(`<div class="label">${shop}${name}${batch}${exp}${price}${barcode}</div>`);
    }
  }

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Labels</title>
<style>
  @page { size: ${width}mm ${height}mm; margin: 0; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: Arial, Helvetica, sans-serif;
    color: #000;
    font-weight: 600;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .label {
    width: ${width}mm;
    height: ${height}mm;
    padding: ${2 + oy}mm ${2 + ox}mm;
    overflow: hidden;
    page-break-after: always;
    border: 0;
  }
  /* Pure black only — gray text prints too light on thermal labels */
  .shop { font-size: 9px; color: #000; font-weight: 600; }
  .name { font-size: 11px; font-weight: 700; line-height: 1.15; margin-top: 1px; color: #000; }
  .meta { font-size: 9px; color: #000; font-weight: 600; }
  .price { font-size: 10px; font-weight: 700; margin-top: 2px; color: #000; }
  .bc { margin-top: 2px; }
  .bc svg { width: 100%; height: auto; max-height: 14mm; display: block; }
</style>
</head>
<body>
${cards.join('\n')}
</body>
</html>`;
}

export function buildSingleLabelPreviewHtml(
  item: LabelItemPayload,
  settings: LabelPrintSettings,
): { html: string; svgBarcode: string } {
  const svgBarcode = barcodeToSvg(item.barcode, { width: 180, height: 56, includeText: true });
  const html = buildLabelHtml([{ item, copies: 1 }], settings);
  return { html, svgBarcode };
}
