import { getDataSource } from '../database/data-source';
import { logInfo, logWarn } from '../logging/logger';
import { createAppError } from '../interceptors/error-handler.middleware';
import { Product } from '../../models';

export type BarcodeLookupSource = 'local' | 'openfoodfacts' | 'openproducts' | 'openbeauty' | null;

export interface BarcodeLookupResult {
  found: boolean;
  source: BarcodeLookupSource;
  barcode: string;
  productId?: string;
  name?: string;
  brand?: string;
  category?: string;
  sku?: string;
  imageUrl?: string;
  mrp?: number | null;
  saleRate?: number | null;
  purchaseRate?: number | null;
  hsnCode?: string | null;
  gstPercent?: number | null;
  unit?: string | null;
  message?: string;
}

interface OpenFoodFactsProduct {
  product_name?: string;
  product_name_en?: string;
  brands?: string;
  categories?: string;
  image_front_small_url?: string;
  image_url?: string;
  quantity?: string;
}

interface OpenFoodFactsResponse {
  status?: number;
  code?: string;
  product?: OpenFoodFactsProduct;
}

function normalizeBarcode(raw: string): string {
  return raw.trim().replace(/[\s-]/g, '');
}

function isLookupCandidate(barcode: string): boolean {
  return /^\d{8,14}$/.test(barcode);
}

export class BarcodeLookupService {
  async lookup(tenantId: string, scannedBarcode: string): Promise<BarcodeLookupResult> {
    const barcode = normalizeBarcode(scannedBarcode);
    if (!barcode) {
      throw createAppError('Barcode cannot be empty', 400, 'INVALID_BARCODE');
    }

    const local = await this.lookupLocal(tenantId, barcode);
    if (local) {
      logInfo('BarcodeLookupService.lookup', 'Resolved from local catalog', {
        tenantId,
        barcode,
        productId: local.productId,
      });
      return local;
    }

    if (!isLookupCandidate(barcode)) {
      return {
        found: false,
        source: null,
        barcode,
        message:
          'Not in catalog. Store/custom barcodes cannot be looked up online — enter name and MRP manually.',
      };
    }

    const remote = await this.lookupOpenFoodFacts(barcode);
    if (remote) {
      logInfo('BarcodeLookupService.lookup', 'Resolved from Open Food Facts', {
        tenantId,
        barcode,
        name: remote.name,
      });
      return remote;
    }

    return {
      found: false,
      source: null,
      barcode,
      message: 'No match in Mart catalog or public product databases. Enter details manually.',
    };
  }

  private async lookupLocal(tenantId: string, barcode: string): Promise<BarcodeLookupResult | null> {
    const repo = getDataSource().getRepository(Product);
    const product = await repo.findOne({
      where: { tenantId, baseBarcode: barcode },
    });
    if (!product) return null;

    return {
      found: true,
      source: 'local',
      barcode,
      productId: product.id,
      name: product.name,
      brand: product.brand ?? product.company ?? undefined,
      category: product.category ?? undefined,
      sku: product.sku,
      imageUrl: product.imageUrl ?? undefined,
      mrp: Number(product.mrp) || null,
      saleRate: Number(product.saleRate) || null,
      purchaseRate: Number(product.purchaseRate) || null,
      hsnCode: product.hsnCode,
      gstPercent: Number(product.gstPercent) || null,
      unit: product.unit,
      message: product.isActive
        ? 'Found in your Mart catalog.'
        : 'Found in catalog (inactive/discarded) — confirm before using.',
    };
  }

  private async lookupOpenFoodFacts(barcode: string): Promise<BarcodeLookupResult | null> {
    const catalogs: Array<{ source: Exclude<BarcodeLookupSource, 'local' | null>; url: string }> = [
      {
        source: 'openfoodfacts',
        url: `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json`,
      },
      {
        source: 'openfoodfacts',
        url: `https://in.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json`,
      },
      {
        source: 'openproducts',
        url: `https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json`,
      },
      {
        source: 'openbeauty',
        url: `https://world.openbeautyfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json`,
      },
    ];

    for (const entry of catalogs) {
      try {
        const response = await fetch(entry.url, {
          method: 'GET',
          headers: {
            'User-Agent': 'MartPOS/1.0 (barcode-lookup; retail inventory)',
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) continue;
        const data = (await response.json()) as OpenFoodFactsResponse;
        if (data.status !== 1 || !data.product) continue;

        const name =
          (data.product.product_name || data.product.product_name_en || '').trim() || undefined;
        if (!name) continue;

        const brand = (data.product.brands || '').split(',')[0]?.trim() || undefined;
        const category = (data.product.categories || '').split(',')[0]?.trim() || undefined;
        const imageUrl =
          data.product.image_front_small_url || data.product.image_url || undefined;

        return {
          found: true,
          source: entry.source,
          barcode,
          name,
          brand,
          category,
          sku: barcode,
          imageUrl,
          mrp: null,
          saleRate: null,
          purchaseRate: null,
          unit: data.product.quantity || null,
          message:
            'Filled from public product database. Confirm name and enter MRP / purchase rate before saving.',
        };
      } catch (err) {
        logWarn('BarcodeLookupService.lookupOpenFoodFacts', 'Remote lookup failed', {
          barcode,
          url: entry.url,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return null;
  }
}

export const barcodeLookupService = new BarcodeLookupService();
