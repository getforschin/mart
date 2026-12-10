/** Tokenized customer search: word-prefix name shortcuts + mobile digits. */

function wordsOf(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .filter(Boolean);
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

export type CustomerSearchFields = {
  name: string;
  mobile?: string | null;
};

/**
 * Name: every query word is a prefix of some name word (order-independent).
 * Mobile: if query is mostly digits, match against mobile digits.
 */
export function matchesCustomerSearch(query: string, fields: CustomerSearchFields): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;

  const mobileDigits = digitsOnly(fields.mobile ?? '');
  const queryDigits = digitsOnly(trimmed);
  const mostlyDigits = queryDigits.length >= 2 && queryDigits.length >= trimmed.replace(/\s+/g, '').length * 0.6;

  if (mostlyDigits) {
    return mobileDigits.includes(queryDigits);
  }

  const tokens = trimmed
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return true;

  const nameWords = wordsOf(fields.name);
  if (nameWords.length === 0) {
    return fields.name.toLowerCase().includes(trimmed.toLowerCase());
  }

  return tokens.every((token) => {
    if (nameWords.some((w) => w.startsWith(token))) return true;
    if (fields.name.toLowerCase().includes(token)) return true;
    const tokenDigits = digitsOnly(token);
    if (tokenDigits.length > 0 && mobileDigits.includes(tokenDigits)) return true;
    return false;
  });
}

/** Prefer exact name/mobile, then prefix hits. */
export function rankCustomerMatch(query: string, fields: CustomerSearchFields): number {
  const q = query.trim().toLowerCase();
  const name = fields.name.trim().toLowerCase();
  const mobile = digitsOnly(fields.mobile ?? '');
  const qDigits = digitsOnly(q);
  if (name === q || (qDigits.length >= 10 && mobile === qDigits)) return 0;
  if (name.startsWith(q) || (qDigits.length >= 3 && mobile.startsWith(qDigits))) return 1;
  return 2;
}
