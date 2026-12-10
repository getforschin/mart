/** Shared thermal receipt format settings (central DB / web / POS). */

export type ReceiptPaperWidthMm = 58 | 80;

export type ReceiptTemplateId = 'gst-classic' | 'compact-58' | 'upi-fast-pay';

export interface ReceiptShopProfile {
  legalName: string;
  addressLines: string[];
  phone: string;
  gstin: string;
  fssai: string;
  upiId: string;
  footerLines: string[];
}

/** Shop-facing format only — device connection stays on POS. */
export interface ReceiptFormatSettings {
  paperWidthMm: ReceiptPaperWidthMm;
  templateId: ReceiptTemplateId;
  shopProfile: ReceiptShopProfile;
  updatedAt?: string | null;
  updatedByUserId?: string | null;
}

export interface ReceiptTemplateMeta {
  id: ReceiptTemplateId;
  name: string;
  description: string;
  recommendedWidthMm: ReceiptPaperWidthMm[];
  requiresUpi: boolean;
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

export const DEFAULT_RECEIPT_FORMAT_SETTINGS: ReceiptFormatSettings = {
  paperWidthMm: 80,
  templateId: 'gst-classic',
  shopProfile: {
    ...DEFAULT_RECEIPT_SHOP_PROFILE,
    addressLines: [],
    footerLines: [...DEFAULT_RECEIPT_SHOP_PROFILE.footerLines],
  },
};

export function canEditReceiptPrintSettings(role: string | null | undefined): boolean {
  return role === 'MART_ADMIN' || role === 'SUPERADMIN';
}

export function validateReceiptFormatSettings(
  input: Partial<ReceiptFormatSettings> & { shopProfile?: Partial<ReceiptShopProfile> },
): { ok: true; value: ReceiptFormatSettings } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const base: ReceiptFormatSettings = {
    ...DEFAULT_RECEIPT_FORMAT_SETTINGS,
    ...input,
    shopProfile: {
      ...DEFAULT_RECEIPT_SHOP_PROFILE,
      ...(input.shopProfile ?? {}),
    },
  };

  if (base.paperWidthMm !== 58 && base.paperWidthMm !== 80) {
    errors.push('Paper width must be 58 or 80 mm');
  }

  if (!RECEIPT_TEMPLATE_CATALOG.some((t) => t.id === base.templateId)) {
    errors.push('Unknown receipt template');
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

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, value: base };
}
