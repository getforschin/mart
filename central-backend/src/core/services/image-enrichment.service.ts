import { getDataSource } from '../database/data-source';
import { createAppError } from '../interceptors/error-handler.middleware';
import { logInfo, logWarn } from '../logging/logger';
import { barcodeLookupService } from './barcode-lookup.service';
import {
  Product,
  StorefrontImageSource,
  StorefrontImageStatus,
  StorefrontProductMeta,
} from '../../models';

export type EnrichImagesResult = {
  scanned: number;
  resolved: number;
  empty: number;
  skipped: number;
  errors: Array<{ productId: string; message: string }>;
};

type ImageHit = {
  url: string;
  source: StorefrontImageSource;
};

const DEFAULT_BATCH = 40;
const MIN_DELAY_MS = 350;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isEanLike(barcode: string | null | undefined): boolean {
  if (!barcode) return false;
  return /^\d{8,14}$/.test(barcode.trim());
}

async function validateImageUrl(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'image/*,*/*;q=0.8', 'User-Agent': 'CNPMart-Storefront/1.0' },
      signal: AbortSignal.timeout(8000),
      redirect: 'follow',
    });
    if (!res.ok) return false;
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (ctype.startsWith('image/')) return true;
    // Some CDNs omit content-type on HEAD-like GETs; accept if body looks binary and URL ends image-like.
    if (!ctype || ctype.includes('octet-stream')) {
      return /\.(jpe?g|png|webp|gif)(\?|$)/i.test(url);
    }
    return false;
  } catch {
    return false;
  }
}

export class ImageEnrichmentService {
  private lastCallAt = 0;

  /**
   * Tiered waterfall for products with showOnEcommerce=true and missing images.
   * 1) Barcode / Open Food Facts (BarcodeLookupService)
   * 2) Configurable image search (Serper / Brave) when API key present
   * 3) Persist EMPTY so UI uses typographic card
   */
  async enrichMissingImages(
    tenantId: string,
    opts?: { limit?: number; productIds?: string[]; force?: boolean },
  ): Promise<EnrichImagesResult> {
    const limit = Math.min(Math.max(opts?.limit ?? DEFAULT_BATCH, 1), 200);
    const ds = getDataSource();
    const productRepo = ds.getRepository(Product);
    const metaRepo = ds.getRepository(StorefrontProductMeta);

    const qb = productRepo
      .createQueryBuilder('p')
      .leftJoin(StorefrontProductMeta, 'meta', 'meta.productId = p.id')
      .where('p.tenantId = :tenantId', { tenantId })
      .andWhere('p.showOnEcommerce = true')
      .andWhere('p.isActive = true')
      .andWhere('p.discardedAt IS NULL')
      .orderBy('p.updatedAt', 'ASC')
      .take(limit);

    if (opts?.productIds?.length) {
      qb.andWhere('p.id IN (:...ids)', { ids: opts.productIds });
    }

    if (!opts?.force) {
      // Missing product image AND (no meta | PENDING | broken RESOLVED). Skip EMPTY unless force.
      qb.andWhere(`NULLIF(TRIM(COALESCE(p."imageUrl", '')), '') IS NULL`);
      qb.andWhere(
        `(
          meta.id IS NULL
          OR meta."imageStatus" = 'PENDING'
          OR (meta."imageStatus" = 'RESOLVED' AND NULLIF(TRIM(COALESCE(meta."imageUrl", '')), '') IS NULL)
        )`,
      );
    }

    const products = await qb.getMany();
    const result: EnrichImagesResult = {
      scanned: products.length,
      resolved: 0,
      empty: 0,
      skipped: 0,
      errors: [],
    };

    for (const product of products) {
      try {
        await this.throttle();
        const existingMeta = await metaRepo.findOne({ where: { productId: product.id, tenantId } });
        if (
          !opts?.force &&
          (existingMeta?.imageStatus === StorefrontImageStatus.RESOLVED ||
            (product.imageUrl && product.imageUrl.trim()))
        ) {
          // Sync meta if product already has image
          if (product.imageUrl?.trim() && existingMeta?.imageStatus !== StorefrontImageStatus.RESOLVED) {
            await this.persistHit(tenantId, product, {
              url: product.imageUrl.trim(),
              source: StorefrontImageSource.PRODUCT,
            });
            result.resolved += 1;
          } else {
            result.skipped += 1;
          }
          continue;
        }

        const hit = await this.resolveImage(tenantId, product);
        if (hit) {
          await this.persistHit(tenantId, product, hit);
          result.resolved += 1;
          logInfo('ImageEnrichmentService.enrich', 'Resolved image', {
            tenantId,
            productId: product.id,
            source: hit.source,
          });
        } else {
          await this.persistEmpty(tenantId, product);
          result.empty += 1;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        result.errors.push({ productId: product.id, message });
        logWarn('ImageEnrichmentService.enrich', 'Product enrichment failed', {
          tenantId,
          productId: product.id,
          error: message,
        });
      }
    }

    return result;
  }

  private async resolveImage(tenantId: string, product: Product): Promise<ImageHit | null> {
    // Tier 1 — barcode / Open Food Facts
    if (isEanLike(product.baseBarcode)) {
      try {
        const lookup = await barcodeLookupService.lookup(tenantId, product.baseBarcode);
        if (lookup.found && lookup.imageUrl) {
          const ok = await validateImageUrl(lookup.imageUrl);
          if (ok) {
            const source =
              lookup.source === 'openfoodfacts' ||
              lookup.source === 'openproducts' ||
              lookup.source === 'openbeauty'
                ? StorefrontImageSource.OPEN_FOOD_FACTS
                : lookup.source === 'local'
                  ? StorefrontImageSource.PRODUCT
                  : StorefrontImageSource.OPEN_FOOD_FACTS;
            return { url: lookup.imageUrl, source };
          }
        }
      } catch (err) {
        logWarn('ImageEnrichmentService.tier1', 'Barcode lookup failed', {
          productId: product.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }

      const upc = await this.lookupUpcItemDb(product.baseBarcode);
      if (upc) return upc;
    }

    // Tier 2 — web image search
    const web = await this.lookupWebImage(product);
    if (web) return web;

    return null;
  }

  private async lookupUpcItemDb(barcode: string): Promise<ImageHit | null> {
    const key = process.env.UPCITEMDB_API_KEY?.trim();
    // Trial endpoint works without key for low volume; prefer key when set.
    const url = key
      ? `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(barcode)}`
      : `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(barcode)}`;
    try {
      await this.throttle();
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'CNPMart-Storefront/1.0',
          ...(key ? { user_key: key } : {}),
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        items?: Array<{ images?: string[] }>;
      };
      const image = data.items?.[0]?.images?.[0];
      if (!image) return null;
      if (!(await validateImageUrl(image))) return null;
      return { url: image, source: StorefrontImageSource.UPCITEMDB };
    } catch (err) {
      logWarn('ImageEnrichmentService.upcitemdb', 'Lookup failed', {
        barcode,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }

  private async lookupWebImage(product: Product): Promise<ImageHit | null> {
    const query = [product.brand || product.company, product.name, product.size, 'packshot', 'india']
      .filter(Boolean)
      .join(' ')
      .trim();
    if (!query) return null;

    const serperKey = process.env.SERPER_API_KEY?.trim();
    const braveKey = process.env.BRAVE_SEARCH_API_KEY?.trim();

    if (serperKey) {
      try {
        await this.throttle();
        const res = await fetch('https://google.serper.dev/images', {
          method: 'POST',
          headers: {
            'X-API-KEY': serperKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ q: query, num: 5 }),
          signal: AbortSignal.timeout(10000),
        });
        if (res.ok) {
          const data = (await res.json()) as { images?: Array<{ imageUrl?: string; link?: string }> };
          for (const img of data.images ?? []) {
            const candidate = img.imageUrl || img.link;
            if (!candidate) continue;
            if (await validateImageUrl(candidate)) {
              return { url: candidate, source: StorefrontImageSource.WEB_SEARCH };
            }
          }
        }
      } catch (err) {
        logWarn('ImageEnrichmentService.serper', 'Search failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    if (braveKey) {
      try {
        await this.throttle();
        const url = `https://api.search.brave.com/res/v1/images/search?q=${encodeURIComponent(query)}&count=5`;
        const res = await fetch(url, {
          headers: {
            Accept: 'application/json',
            'X-Subscription-Token': braveKey,
            'User-Agent': 'CNPMart-Storefront/1.0',
          },
          signal: AbortSignal.timeout(10000),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            results?: Array<{ properties?: { url?: string }; url?: string; thumbnail?: { src?: string } }>;
          };
          for (const row of data.results ?? []) {
            const candidate = row.properties?.url || row.url || row.thumbnail?.src;
            if (!candidate) continue;
            if (await validateImageUrl(candidate)) {
              return { url: candidate, source: StorefrontImageSource.WEB_SEARCH };
            }
          }
        }
      } catch (err) {
        logWarn('ImageEnrichmentService.brave', 'Search failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return null;
  }

  private async persistHit(tenantId: string, product: Product, hit: ImageHit): Promise<void> {
    const ds = getDataSource();
    await ds.transaction(async (manager) => {
      const productRow = await manager.findOne(Product, {
        where: { id: product.id, tenantId },
      });
      if (!productRow) throw createAppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
      productRow.imageUrl = hit.url;
      await manager.save(productRow);

      let meta = await manager.findOne(StorefrontProductMeta, {
        where: { productId: product.id, tenantId },
      });
      if (!meta) {
        meta = manager.create(StorefrontProductMeta, {
          tenantId,
          productId: product.id,
          isVisible: true,
          searchAliases: [],
        });
      }
      meta.imageUrl = hit.url;
      meta.imageSource = hit.source;
      meta.imageStatus = StorefrontImageStatus.RESOLVED;
      meta.enrichedAt = new Date();
      if (!meta.categorySlug && productRow.category) {
        meta.categorySlug = productRow.category.toLowerCase().replace(/\s+/g, '-');
      }
      await manager.save(meta);
    });
  }

  private async persistEmpty(tenantId: string, product: Product): Promise<void> {
    const ds = getDataSource();
    const metaRepo = ds.getRepository(StorefrontProductMeta);
    let meta = await metaRepo.findOne({ where: { productId: product.id, tenantId } });
    if (!meta) {
      meta = metaRepo.create({
        tenantId,
        productId: product.id,
        isVisible: true,
        searchAliases: [],
      });
    }
    meta.imageUrl = null;
    meta.imageSource = null;
    meta.imageStatus = StorefrontImageStatus.EMPTY;
    meta.enrichedAt = new Date();
    if (!meta.categorySlug && product.category) {
      meta.categorySlug = product.category.toLowerCase().replace(/\s+/g, '-');
    }
    await metaRepo.save(meta);
  }

  private async throttle(): Promise<void> {
    const now = Date.now();
    const wait = MIN_DELAY_MS - (now - this.lastCallAt);
    if (wait > 0) await sleep(wait);
    this.lastCallAt = Date.now();
  }
}

export const imageEnrichmentService = new ImageEnrichmentService();
