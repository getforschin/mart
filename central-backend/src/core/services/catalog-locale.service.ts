import { getDataSource } from '../database/data-source';
import { createAppError } from '../interceptors/error-handler.middleware';
import { logInfo, logError } from '../logging/logger';
import { Product } from '../../models';

export interface CatalogTranslateResult {
  processed: number;
  updated: number;
  skipped: number;
  errors: Array<{ productId: string; message: string }>;
}

type HiFields = {
  nameHi: string | null;
  descriptionHi: string | null;
  categoryHi: string | null;
  brandHi: string | null;
  subCategoryHi: string | null;
  companyHi: string | null;
  unitHi: string | null;
  sizeHi: string | null;
  colorHi: string | null;
};

function geminiModel(): string {
  return (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim();
}

function geminiApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw createAppError(
      'GEMINI_API_KEY is not set — add it to central-backend/.env',
      503,
      'GEMINI_NOT_CONFIGURED',
    );
  }
  return key;
}

function extractJsonObject(text: string): HiFields {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fence ? fence[1].trim() : trimmed;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error('Gemini response did not contain a JSON object');
  }
  const parsed = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  const str = (k: string): string | null => {
    const v = parsed[k];
    if (typeof v !== 'string') return null;
    const t = v.trim();
    return t.length ? t : null;
  };
  return {
    nameHi: str('nameHi'),
    descriptionHi: str('descriptionHi'),
    categoryHi: str('categoryHi'),
    brandHi: str('brandHi'),
    subCategoryHi: str('subCategoryHi'),
    companyHi: str('companyHi'),
    unitHi: str('unitHi'),
    sizeHi: str('sizeHi'),
    colorHi: str('colorHi'),
  };
}

async function translateOneProduct(product: Product): Promise<HiFields> {
  const apiKey = geminiApiKey();
  const model = geminiModel();
  const payload = {
    name: product.name,
    description: product.description,
    category: product.category,
    brand: product.brand,
    subCategory: product.subCategory,
    company: product.company,
    unit: product.unit,
    size: product.size,
    color: product.color,
  };

  const prompt = `You translate retail catalog fields from English to Hindi (Devanagari).
Rules:
- Return ONLY a JSON object with keys: nameHi, descriptionHi, categoryHi, brandHi, subCategoryHi, companyHi, unitHi, sizeHi, colorHi.
- Keep brand names / trademarks readable (e.g. Amul can stay Amul or अमूल).
- Do not invent SKUs, barcodes, or prices.
- If a source field is null/empty, set the Hi field to null.
- Do not translate pure codes or unit abbreviations that are already universal (PCS, KG, ml) unless a clear Hindi equivalent is natural.

Source:
${JSON.stringify(payload, null, 2)}`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  let response: Response | null = null;
  let lastBody = '';
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (response.ok) break;
    lastBody = await response.text();
    // Transient overload — brief backoff then retry.
    if (response.status === 503 && attempt < 3) {
      await new Promise((r) => setTimeout(r, attempt * 1500));
      continue;
    }
    throw new Error(`Gemini HTTP ${response.status}: ${lastBody.slice(0, 400)}`);
  }
  if (!response?.ok) {
    throw new Error(`Gemini HTTP ${response?.status ?? 0}: ${lastBody.slice(0, 400)}`);
  }

  const json = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!text.trim()) {
    throw new Error('Empty Gemini response');
  }
  return extractJsonObject(text);
}

class CatalogLocaleService {
  async translateTenantCatalog(
    tenantId: string,
    opts?: { force?: boolean; limit?: number },
  ): Promise<CatalogTranslateResult> {
    const force = Boolean(opts?.force);
    const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 200);
    const repo = getDataSource().getRepository(Product);

    const qb = repo
      .createQueryBuilder('p')
      .where('p.tenantId = :tenantId', { tenantId })
      .andWhere('p.isActive = true')
      .andWhere('p.discardedAt IS NULL')
      .orderBy('p.updatedAt', 'DESC')
      .take(limit);

    if (!force) {
      qb.andWhere('(p.nameHi IS NULL OR p.nameHi = :empty)', { empty: '' });
    }

    const products = await qb.getMany();
    const result: CatalogTranslateResult = {
      processed: 0,
      updated: 0,
      skipped: 0,
      errors: [],
    };

    for (const product of products) {
      result.processed += 1;
      if (!force && product.nameHi?.trim()) {
        result.skipped += 1;
        continue;
      }
      try {
        const hi = await translateOneProduct(product);
        Object.assign(product, {
          nameHi: hi.nameHi ?? product.nameHi,
          descriptionHi: hi.descriptionHi ?? product.descriptionHi,
          categoryHi: hi.categoryHi ?? product.categoryHi,
          brandHi: hi.brandHi ?? product.brandHi,
          subCategoryHi: hi.subCategoryHi ?? product.subCategoryHi,
          companyHi: hi.companyHi ?? product.companyHi,
          unitHi: hi.unitHi ?? product.unitHi,
          sizeHi: hi.sizeHi ?? product.sizeHi,
          colorHi: hi.colorHi ?? product.colorHi,
          localeTranslatedAt: new Date(),
        });
        await repo.save(product);
        result.updated += 1;
        logInfo('CatalogLocaleService', 'Translated product', {
          productId: product.id,
          name: product.name,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        result.errors.push({ productId: product.id, message });
        logError('CatalogLocaleService.translate', error, { productId: product.id });
      }
    }

    return result;
  }

  /** Count products still missing Hindi name (for ops UI). */
  async missingHiCount(tenantId: string): Promise<number> {
    return getDataSource()
      .getRepository(Product)
      .createQueryBuilder('p')
      .where('p.tenantId = :tenantId', { tenantId })
      .andWhere('p.isActive = true')
      .andWhere('p.discardedAt IS NULL')
      .andWhere('(p.nameHi IS NULL OR p.nameHi = :empty)', { empty: '' })
      .getCount();
  }
}

export const catalogLocaleService = new CatalogLocaleService();
