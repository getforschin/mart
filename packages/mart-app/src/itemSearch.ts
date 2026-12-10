/** Tokenized item search: word-prefix shortcuts, order-independent, optional MRP/rate. */

const NUMBER_RE = /^\d+(?:\.\d+)?$/;
const PRICE_EPS = 0.001;

export type ItemSearchFields = {
  name: string;
  sku?: string;
  barcode?: string;
  company?: string;
  location?: string;
  /** Candidate MRP / sale rates for numeric tokens (any lot). */
  prices?: number[];
};

export type ParsedItemSearchQuery = {
  text: string[];
  numbers: number[];
};

export function parseItemSearchQuery(query: string): ParsedItemSearchQuery {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const text: string[] = [];
  const numbers: number[] = [];
  for (const token of tokens) {
    if (NUMBER_RE.test(token)) {
      numbers.push(Number(token));
    } else {
      text.push(token);
    }
  }
  return { text, numbers };
}

function wordsOf(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .filter(Boolean);
}

function priceMatches(prices: number[] | undefined, n: number): boolean {
  if (!prices || prices.length === 0) return false;
  return prices.some((p) => Number.isFinite(p) && Math.abs(p - n) < PRICE_EPS);
}

function numberLooksLikeNameToken(token: string, nameWords: string[]): boolean {
  // "2" in "Act 2", "5" in "5 Star", "5" in "5kg", "25" in "25g"
  return nameWords.some((w) => w === token || w.startsWith(token));
}

function textTokenMatchesField(token: string, fields: ItemSearchFields, nameWords: string[]): boolean {
  if (nameWords.some((w) => w.startsWith(token))) return true;

  const extras = [fields.sku, fields.barcode, fields.company, fields.location]
    .filter(Boolean)
    .map((v) => String(v).toLowerCase());
  if (extras.some((v) => v.includes(token))) return true;

  if (fields.name.toLowerCase().includes(token)) return true;
  return false;
}

/**
 * Numbers that also appear in the product name (Act 2, 5 Star, 10kg) stay as
 * name tokens. Only leftover numbers are treated as MRP/sale-rate filters.
 */
export function matchesItemSearch(query: string, fields: ItemSearchFields): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;

  const tokens = trimmed
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return true;

  const nameWords = wordsOf(fields.name);
  const textTokens: string[] = [];
  const priceTokens: number[] = [];

  for (const token of tokens) {
    if (NUMBER_RE.test(token) && !numberLooksLikeNameToken(token, nameWords)) {
      priceTokens.push(Number(token));
    } else {
      textTokens.push(token);
    }
  }

  const nameOk = textTokens.every((t) => textTokenMatchesField(t, fields, nameWords));
  const priceOk = priceTokens.every((n) => priceMatches(fields.prices, n));
  return nameOk && priceOk;
}
