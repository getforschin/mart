import { getDataSource } from '../database/data-source';
import { createAppError } from '../interceptors/error-handler.middleware';
import {
  Tenant,
  UserRole,
  type TenantReceiptPrintSettings,
  type TenantReceiptShopProfile,
} from '../../models';

export type ReceiptPaperWidthMm = 58 | 80;
export type ReceiptTemplateId = 'gst-classic' | 'compact-58' | 'upi-fast-pay';

export interface ReceiptShopProfileDto {
  legalName: string;
  addressLines: string[];
  phone: string;
  gstin: string;
  fssai: string;
  upiId: string;
  footerLines: string[];
}

export interface ReceiptPrintSettingsDto {
  paperWidthMm: ReceiptPaperWidthMm;
  templateId: ReceiptTemplateId;
  shopProfile: ReceiptShopProfileDto;
  updatedAt: string | null;
  updatedByUserId: string | null;
}

export interface ReceiptTemplateMetaDto {
  id: ReceiptTemplateId;
  name: string;
  description: string;
  recommendedWidthMm: ReceiptPaperWidthMm[];
  requiresUpi: boolean;
}

const EDIT_ROLES = new Set<string>([UserRole.MART_ADMIN, UserRole.SUPERADMIN]);

const TEMPLATE_CATALOG: ReceiptTemplateMetaDto[] = [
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

const DEFAULT_SHOP_PROFILE: ReceiptShopProfileDto = {
  legalName: '',
  addressLines: [],
  phone: '',
  gstin: '',
  fssai: '',
  upiId: '',
  footerLines: ['Thank you · Prices are final', 'Goods once sold will not be taken back'],
};

const DEFAULT_SETTINGS: ReceiptPrintSettingsDto = {
  paperWidthMm: 80,
  templateId: 'gst-classic',
  shopProfile: { ...DEFAULT_SHOP_PROFILE, addressLines: [], footerLines: [...DEFAULT_SHOP_PROFILE.footerLines] },
  updatedAt: null,
  updatedByUserId: null,
};

function mergeShopProfile(meta?: TenantReceiptShopProfile | null): ReceiptShopProfileDto {
  return {
    legalName: meta?.legalName?.trim() || DEFAULT_SHOP_PROFILE.legalName,
    addressLines: Array.isArray(meta?.addressLines)
      ? meta!.addressLines.map((l) => String(l).trim()).filter(Boolean).slice(0, 4)
      : [...DEFAULT_SHOP_PROFILE.addressLines],
    phone: meta?.phone?.trim() || DEFAULT_SHOP_PROFILE.phone,
    gstin: (meta?.gstin?.trim() || DEFAULT_SHOP_PROFILE.gstin).toUpperCase(),
    fssai: meta?.fssai?.trim() || DEFAULT_SHOP_PROFILE.fssai,
    upiId: meta?.upiId?.trim() || DEFAULT_SHOP_PROFILE.upiId,
    footerLines: Array.isArray(meta?.footerLines)
      ? meta!.footerLines.map((l) => String(l).trim()).filter(Boolean).slice(0, 4)
      : [...DEFAULT_SHOP_PROFILE.footerLines],
  };
}

function mergeSettings(meta?: TenantReceiptPrintSettings | null): ReceiptPrintSettingsDto {
  const paperWidthMm =
    meta?.paperWidthMm === 58 || meta?.paperWidthMm === 80
      ? meta.paperWidthMm
      : DEFAULT_SETTINGS.paperWidthMm;
  const templateId =
    meta?.templateId === 'gst-classic' ||
    meta?.templateId === 'compact-58' ||
    meta?.templateId === 'upi-fast-pay'
      ? meta.templateId
      : DEFAULT_SETTINGS.templateId;

  return {
    paperWidthMm,
    templateId,
    shopProfile: mergeShopProfile(meta?.shopProfile),
    updatedAt: meta?.updatedAt?.trim() || null,
    updatedByUserId: meta?.updatedByUserId?.trim() || null,
  };
}

function validateSettings(
  input: Partial<ReceiptPrintSettingsDto> & {
    shopProfile?: Partial<ReceiptShopProfileDto>;
  },
): { ok: true; value: ReceiptPrintSettingsDto } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const current = mergeSettings(input as TenantReceiptPrintSettings);
  const shop = {
    ...current.shopProfile,
    ...(input.shopProfile ?? {}),
  };

  const paperWidthMm =
    input.paperWidthMm === 58 || input.paperWidthMm === 80
      ? input.paperWidthMm
      : current.paperWidthMm;
  if (paperWidthMm !== 58 && paperWidthMm !== 80) {
    errors.push('Paper width must be 58 or 80 mm');
  }

  const templateId =
    input.templateId === 'gst-classic' ||
    input.templateId === 'compact-58' ||
    input.templateId === 'upi-fast-pay'
      ? input.templateId
      : current.templateId;
  if (!TEMPLATE_CATALOG.some((t) => t.id === templateId)) {
    errors.push('Unknown receipt template');
  }

  const gstin = String(shop.gstin ?? '')
    .trim()
    .toUpperCase();
  if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
    errors.push('GSTIN format looks invalid (15 characters)');
  }

  const upi = String(shop.upiId ?? '').trim();
  if (upi && !/^[\w.\-]+@[\w.\-]+$/.test(upi)) {
    errors.push('UPI ID must look like name@bank');
  }
  if (templateId === 'upi-fast-pay' && !upi) {
    errors.push('UPI Fast Pay template requires a UPI ID in shop profile');
  }

  const phone = String(shop.phone ?? '').trim();
  if (phone && !/^[\d+\-\s()]{6,20}$/.test(phone)) {
    errors.push('Phone number looks invalid');
  }

  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    value: {
      paperWidthMm,
      templateId,
      shopProfile: {
        legalName: String(shop.legalName ?? '').trim(),
        addressLines: (Array.isArray(shop.addressLines) ? shop.addressLines : [])
          .map((line) => String(line).trim())
          .filter(Boolean)
          .slice(0, 4),
        phone,
        gstin,
        fssai: String(shop.fssai ?? '').trim(),
        upiId: upi,
        footerLines: (Array.isArray(shop.footerLines) ? shop.footerLines : [])
          .map((line) => String(line).trim())
          .filter(Boolean)
          .slice(0, 4),
      },
      updatedAt: current.updatedAt,
      updatedByUserId: current.updatedByUserId,
    },
  };
}

class ReceiptPrintService {
  listTemplates(): ReceiptTemplateMetaDto[] {
    return TEMPLATE_CATALOG;
  }

  async getSettings(tenantId: string): Promise<ReceiptPrintSettingsDto> {
    const tenant = await getDataSource().getRepository(Tenant).findOne({ where: { id: tenantId } });
    if (!tenant) {
      throw createAppError('Tenant not found', 404, 'TENANT_NOT_FOUND');
    }
    return mergeSettings(tenant.metadata?.receiptPrint);
  }

  async updateSettings(
    tenantId: string,
    actor: { userId: string; role: string },
    payload: {
      paperWidthMm?: ReceiptPaperWidthMm;
      templateId?: ReceiptTemplateId;
      shopProfile?: Partial<ReceiptShopProfileDto>;
    },
  ): Promise<ReceiptPrintSettingsDto> {
    if (!EDIT_ROLES.has(actor.role)) {
      throw createAppError(
        `Role ${actor.role} cannot update receipt print settings`,
        403,
        'INSUFFICIENT_PERMISSIONS',
      );
    }

    const repo = getDataSource().getRepository(Tenant);
    const tenant = await repo.findOne({ where: { id: tenantId } });
    if (!tenant) {
      throw createAppError('Tenant not found', 404, 'TENANT_NOT_FOUND');
    }

    const current = mergeSettings(tenant.metadata?.receiptPrint);
    const validated = validateSettings({
      paperWidthMm: payload.paperWidthMm ?? current.paperWidthMm,
      templateId: payload.templateId ?? current.templateId,
      shopProfile: {
        ...current.shopProfile,
        ...(payload.shopProfile ?? {}),
      },
    });
    if (!validated.ok) {
      throw createAppError(validated.errors.join('; '), 400, 'VALIDATION_ERROR', {
        errors: validated.errors,
      });
    }

    const next: TenantReceiptPrintSettings = {
      paperWidthMm: validated.value.paperWidthMm,
      templateId: validated.value.templateId,
      shopProfile: validated.value.shopProfile,
      updatedAt: new Date().toISOString(),
      updatedByUserId: actor.userId,
    };

    tenant.metadata = {
      ...tenant.metadata,
      receiptPrint: next,
    };
    await repo.save(tenant);
    return mergeSettings(next);
  }
}

export const receiptPrintService = new ReceiptPrintService();
