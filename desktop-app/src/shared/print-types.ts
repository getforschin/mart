/** Phase-1 thermal receipt print settings and template catalog. */

export type ReceiptPaperWidthMm = 58 | 80;

export type ReceiptPrintConnection = 'system' | 'network';

export type ReceiptTemplateId = 'gst-classic' | 'compact-58' | 'upi-fast-pay';

export type EscposProfileId = 'generic-escpos' | 'generic-escpos-58' | 'epson-tm-t20';

export interface ReceiptShopProfile {
  legalName: string;
  addressLines: string[];
  phone: string;
  gstin: string;
  fssai: string;
  upiId: string;
  footerLines: string[];
}

export interface ReceiptPrintSettings {
  connection: ReceiptPrintConnection;
  /** Windows/Linux system printer name when connection === 'system' */
  deviceName: string;
  /** Host for raw TCP when connection === 'network' */
  host: string;
  port: number;
  paperWidthMm: ReceiptPaperWidthMm;
  profile: EscposProfileId;
  templateId: ReceiptTemplateId;
  autoCut: boolean;
  openDrawerOnCash: boolean;
  silent: boolean;
  /** Prefer ESC/POS bytes when network; system still uses HTML with silent print */
  preferEscPos: boolean;
  shopProfile: ReceiptShopProfile;
}

export interface ReceiptTemplateMeta {
  id: ReceiptTemplateId;
  name: string;
  description: string;
  recommendedWidthMm: ReceiptPaperWidthMm[];
  requiresUpi: boolean;
}

export interface SystemPrinterInfo {
  name: string;
  displayName: string;
  description: string;
  isDefault: boolean;
  status: number;
}

export interface PrintJobResult {
  printed: boolean;
  method: 'escpos-network' | 'html-system' | 'preview-only';
  templateId: ReceiptTemplateId;
  message?: string;
}

export interface ReceiptPreviewResult {
  html: string;
  /** PNG data URL of the rendered slip for operator clarity. */
  imageDataUrl: string;
  templateId: ReceiptTemplateId;
  paperWidthMm: ReceiptPaperWidthMm;
}

export const RECEIPT_TEMPLATE_CATALOG: ReceiptTemplateMeta[] = [
  {
    id: 'gst-classic',
    name: 'GST Classic',
    description: 'Centered shop header, GSTIN, item table, totals — standard Indian retail bill.',
    recommendedWidthMm: [58, 80],
    requiresUpi: false,
  },
  {
    id: 'compact-58',
    name: 'Compact 58mm',
    description: 'Tight layout for Bluetooth / 58mm mobile thermal printers.',
    recommendedWidthMm: [58],
    requiresUpi: false,
  },
  {
    id: 'upi-fast-pay',
    name: 'UPI Fast Pay',
    description: 'Classic body plus dynamic UPI QR for instant payment collection.',
    recommendedWidthMm: [58, 80],
    requiresUpi: true,
  },
];

export const DEFAULT_RECEIPT_SHOP_PROFILE: ReceiptShopProfile = {
  legalName: '',
  addressLines: [],
  phone: '',
  gstin: '',
  fssai: '',
  upiId: '',
  footerLines: ['Thank you · Prices are final', 'Goods once sold will not be taken back'],
};

export const DEFAULT_RECEIPT_PRINT_SETTINGS: ReceiptPrintSettings = {
  connection: 'system',
  deviceName: '',
  host: '',
  port: 9100,
  paperWidthMm: 80,
  profile: 'generic-escpos',
  templateId: 'gst-classic',
  autoCut: true,
  openDrawerOnCash: true,
  silent: true,
  preferEscPos: true,
  shopProfile: DEFAULT_RECEIPT_SHOP_PROFILE,
};

export function validateReceiptPrintSettings(
  input: Partial<ReceiptPrintSettings> & { shopProfile?: Partial<ReceiptShopProfile> },
): { ok: true; value: ReceiptPrintSettings } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const base = {
    ...DEFAULT_RECEIPT_PRINT_SETTINGS,
    ...input,
    shopProfile: {
      ...DEFAULT_RECEIPT_SHOP_PROFILE,
      ...(input.shopProfile ?? {}),
    },
  };

  if (base.connection !== 'system' && base.connection !== 'network') {
    errors.push('Connection must be system or network');
  }

  if (base.paperWidthMm !== 58 && base.paperWidthMm !== 80) {
    errors.push('Paper width must be 58 or 80 mm');
  }

  if (!RECEIPT_TEMPLATE_CATALOG.some((t) => t.id === base.templateId)) {
    errors.push('Unknown receipt template');
  }

  if (base.port < 1 || base.port > 65535 || !Number.isInteger(base.port)) {
    errors.push('Port must be an integer between 1 and 65535');
  }

  if (base.connection === 'network') {
    const host = base.host.trim();
    if (!host) {
      errors.push('Network host is required for network printing');
    } else if (!/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(host) && !/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      errors.push('Enter a valid printer host or IP address');
    }
  }

  if (base.connection === 'system' && base.deviceName.trim().length === 0) {
    // Allowed: empty means show system dialog / default printer
  }

  const gstin = base.shopProfile.gstin.trim().toUpperCase();
  if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
    errors.push('GSTIN format looks invalid (15 characters)');
  }

  const upi = base.shopProfile.upiId.trim();
  if (upi && !/^[\w.\-]+@[\w.\-]+$/.test(upi)) {
    errors.push('UPI ID must look like name@bank');
  }

  if (base.templateId === 'upi-fast-pay' && !upi) {
    errors.push('UPI Fast Pay template requires a UPI ID in shop profile');
  }

  const phone = base.shopProfile.phone.trim();
  if (phone && !/^[\d+\-\s()]{6,20}$/.test(phone)) {
    errors.push('Phone number looks invalid');
  }

  base.shopProfile.gstin = gstin;
  base.shopProfile.upiId = upi;
  base.shopProfile.phone = phone;
  base.shopProfile.legalName = base.shopProfile.legalName.trim();
  base.shopProfile.fssai = base.shopProfile.fssai.trim();
  base.shopProfile.addressLines = (base.shopProfile.addressLines ?? [])
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 4);
  base.shopProfile.footerLines = (base.shopProfile.footerLines ?? [])
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 4);

  base.host = base.host.trim();
  base.deviceName = base.deviceName.trim();

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, value: base as ReceiptPrintSettings };
}

/* ─── Phase 2: barcode label printing ─── */

export type LabelPrintConnection = 'system' | 'network';

export type LabelProtocol = 'TSPL' | 'HTML';

export type LabelTemplateId =
  | 'label-price-40x30'
  | 'label-mrp-50x25'
  | 'label-pharma-40x30'
  | 'label-shelf-60x40'
  | 'label-compact-38x25';

export type LabelBarcodeSource = 'base' | 'lot';

export interface LabelPrintSettings {
  connection: LabelPrintConnection;
  protocol: LabelProtocol;
  deviceName: string;
  host: string;
  port: number;
  templateId: LabelTemplateId;
  widthMm: number;
  heightMm: number;
  gapMm: number;
  offsetXmm: number;
  offsetYmm: number;
  copiesDefault: number;
  silent: boolean;
  preferTspl: boolean;
  barcodeSource: LabelBarcodeSource;
  showShopName: boolean;
  internalBarcodePrefix: string;
}

export interface LabelTemplateMeta {
  id: LabelTemplateId;
  name: string;
  description: string;
  widthMm: number;
  heightMm: number;
  fields: Array<'name' | 'mrp' | 'sale' | 'batch' | 'expiry' | 'barcode' | 'shop'>;
}

export interface LabelItemPayload {
  productName: string;
  productSku: string;
  barcode: string;
  mrp: number;
  saleRate: number;
  batchNumber?: string;
  expiryDate?: string;
  shopName?: string;
}

export interface LabelPrintRequestItem {
  lotId: string;
  copies?: number;
  /** Override barcode (e.g. freshly generated). */
  barcode?: string;
}

export interface LabelJobResult {
  printed: boolean;
  method: 'tspl-network' | 'html-system' | 'preview-only';
  templateId: LabelTemplateId;
  copies: number;
  message?: string;
}

export interface LabelPreviewResult {
  html: string;
  /** PNG data URL of the rendered sticker. */
  imageDataUrl: string;
  templateId: LabelTemplateId;
  widthMm: number;
  heightMm: number;
  svgBarcode: string;
}

export const LABEL_TEMPLATE_CATALOG: LabelTemplateMeta[] = [
  {
    id: 'label-price-40x30',
    name: 'Price 40×30',
    description: 'Name, sale price, barcode — default shelf sticker.',
    widthMm: 40,
    heightMm: 30,
    fields: ['name', 'sale', 'barcode', 'shop'],
  },
  {
    id: 'label-mrp-50x25',
    name: 'MRP 50×25',
    description: 'Wider strip with MRP + sale and barcode.',
    widthMm: 50,
    heightMm: 25,
    fields: ['name', 'mrp', 'sale', 'barcode'],
  },
  {
    id: 'label-pharma-40x30',
    name: 'Pharma 40×30',
    description: 'Name, batch, expiry, MRP, barcode for medicines/FMCG lots.',
    widthMm: 40,
    heightMm: 30,
    fields: ['name', 'batch', 'expiry', 'mrp', 'barcode'],
  },
  {
    id: 'label-shelf-60x40',
    name: 'Shelf 60×40',
    description: 'Larger shelf-edge label with shop name and price.',
    widthMm: 60,
    heightMm: 40,
    fields: ['shop', 'name', 'sale', 'mrp', 'barcode'],
  },
  {
    id: 'label-compact-38x25',
    name: 'Compact 38×25',
    description: 'Short name + SKU-style CODE128 for jewelry/small SKUs.',
    widthMm: 38,
    heightMm: 25,
    fields: ['name', 'sale', 'barcode'],
  },
];

export const DEFAULT_LABEL_PRINT_SETTINGS: LabelPrintSettings = {
  connection: 'system',
  protocol: 'HTML',
  deviceName: '',
  host: '',
  port: 9100,
  templateId: 'label-price-40x30',
  widthMm: 40,
  heightMm: 30,
  gapMm: 2,
  offsetXmm: 0,
  offsetYmm: 0,
  copiesDefault: 1,
  silent: true,
  preferTspl: true,
  barcodeSource: 'base',
  showShopName: true,
  internalBarcodePrefix: '00001',
};

export function labelSizeForTemplate(templateId: LabelTemplateId): { widthMm: number; heightMm: number } {
  const meta = LABEL_TEMPLATE_CATALOG.find((t) => t.id === templateId);
  return {
    widthMm: meta?.widthMm ?? 40,
    heightMm: meta?.heightMm ?? 30,
  };
}

export function validateLabelPrintSettings(
  input: Partial<LabelPrintSettings>,
): { ok: true; value: LabelPrintSettings } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const base: LabelPrintSettings = {
    ...DEFAULT_LABEL_PRINT_SETTINGS,
    ...input,
  };

  if (base.connection !== 'system' && base.connection !== 'network') {
    errors.push('Label connection must be system or network');
  }
  if (base.protocol !== 'TSPL' && base.protocol !== 'HTML') {
    errors.push('Label protocol must be TSPL or HTML');
  }
  if (!LABEL_TEMPLATE_CATALOG.some((t) => t.id === base.templateId)) {
    errors.push('Unknown label template');
  }
  if (base.port < 1 || base.port > 65535 || !Number.isInteger(base.port)) {
    errors.push('Label printer port must be 1–65535');
  }
  if (base.connection === 'network') {
    const host = base.host.trim();
    if (!host) errors.push('Label printer host is required for network printing');
    else if (!/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(host) && !/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      errors.push('Enter a valid label printer host or IP');
    }
  }
  if (base.gapMm < 0 || base.gapMm > 20) errors.push('Gap must be 0–20 mm');
  if (base.offsetXmm < -20 || base.offsetXmm > 20) errors.push('Offset X must be between -20 and 20 mm');
  if (base.offsetYmm < -20 || base.offsetYmm > 20) errors.push('Offset Y must be between -20 and 20 mm');
  if (!Number.isInteger(base.copiesDefault) || base.copiesDefault < 1 || base.copiesDefault > 999) {
    errors.push('Default copies must be 1–999');
  }
  const prefix = String(base.internalBarcodePrefix ?? '').replace(/\D/g, '').padStart(5, '0').slice(-5);
  if (!/^\d{5}$/.test(prefix)) {
    errors.push('Internal barcode prefix must be up to 5 digits');
  }
  base.internalBarcodePrefix = prefix;
  base.host = base.host.trim();
  base.deviceName = base.deviceName.trim();

  const size = labelSizeForTemplate(base.templateId);
  base.widthMm = size.widthMm;
  base.heightMm = size.heightMm;

  if (errors.length) return { ok: false, errors };
  return { ok: true, value: base };
}

export function validateLabelPrintRequest(
  items: LabelPrintRequestItem[],
): { ok: true } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!Array.isArray(items) || items.length === 0) {
    errors.push('Select at least one product/lot to print');
  } else {
    for (const item of items) {
      if (!item.lotId?.trim()) errors.push('Each label item needs a lotId');
      const copies = item.copies ?? 1;
      if (!Number.isInteger(copies) || copies < 1 || copies > 999) {
        errors.push('Copies must be an integer from 1 to 999');
        break;
      }
    }
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true };
}
