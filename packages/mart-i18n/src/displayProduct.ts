import type { MartLocale } from './localeStorage';

/** Fields used to pick a localized product label. */
export interface LocalizableProductName {
  name?: string | null;
  productName?: string | null;
  nameHi?: string | null;
  productNameHi?: string | null;
}

export interface LocalizableCatalogFields extends LocalizableProductName {
  description?: string | null;
  descriptionHi?: string | null;
  category?: string | null;
  categoryHi?: string | null;
  brand?: string | null;
  brandHi?: string | null;
  subCategory?: string | null;
  subCategoryHi?: string | null;
  company?: string | null;
  companyHi?: string | null;
  unit?: string | null;
  unitHi?: string | null;
  size?: string | null;
  sizeHi?: string | null;
  color?: string | null;
  colorHi?: string | null;
}

function pick(en: string | null | undefined, hi: string | null | undefined, locale: MartLocale): string {
  const english = (en ?? '').trim();
  const hindi = (hi ?? '').trim();
  if (locale === 'hi' && hindi) return hindi;
  return english || hindi;
}

export function displayProductName(
  product: LocalizableProductName,
  locale: MartLocale = 'en',
): string {
  return pick(
    product.name ?? product.productName,
    product.nameHi ?? product.productNameHi,
    locale,
  );
}

export function displayCatalogField(
  en: string | null | undefined,
  hi: string | null | undefined,
  locale: MartLocale = 'en',
): string {
  return pick(en, hi, locale);
}

/** Text haystack includes both EN and HI so either language finds the row. */
export function catalogSearchBlob(row: LocalizableCatalogFields): string {
  return [
    row.name,
    row.productName,
    row.nameHi,
    row.productNameHi,
    row.description,
    row.descriptionHi,
    row.category,
    row.categoryHi,
    row.brand,
    row.brandHi,
    row.subCategory,
    row.subCategoryHi,
    row.company,
    row.companyHi,
    row.unit,
    row.unitHi,
    row.size,
    row.sizeHi,
    row.color,
    row.colorHi,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}
