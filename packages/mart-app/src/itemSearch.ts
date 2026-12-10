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

function textTokenMatchesField(token: string, fields: ItemSearchFields): boolean {
  const nameWords = wordsOf(fields.name);
  if (nameWords.some((w) => w.startsWith(token))) return true;

  const extras = [fields.sku, fields.barcode, fields.company, fields.location]
    .filter(Boolean)
    .map((v) => String(v).toLowerCase());
  if (extras.some((v) => v.includes(token))) return true;

  // Whole-name substring fallback (legacy single-token contains).
  if (fields.name.toLowerCase().includes(token)) return true;
  return false;
}

export function matchesItemSearch(query: string, fields: ItemSearchFields): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;

  const { text, numbers } = parseItemSearchQuery(trimmed);
  if (text.length === 0 && numbers.length === 0) return true;

  const nameOk = text.every((t) => textTokenMatchesField(t, fields));
  const priceOk = numbers.every((n) => priceMatches(fields.prices, n));
  return nameOk && priceOk;
}
