/**
 * Normalize Indian (or configured default) mobiles to digits-only E.164 without '+'.
 * Meta Cloud API expects country code + national number, e.g. 919876543210.
 */
export function normalizeWhatsAppMobile(
  raw: string | null | undefined,
  defaultCountryCode = process.env.WHATSAPP_DEFAULT_COUNTRY_CODE?.trim() || '91',
): string | null {
  if (!raw) return null;
  let digits = String(raw).replace(/\D/g, '');
  if (!digits) return null;

  // Strip leading 00 international prefix
  if (digits.startsWith('00')) digits = digits.slice(2);

  if (digits.length === 10 && defaultCountryCode) {
    digits = `${defaultCountryCode}${digits}`;
  }

  // Indian mobiles: 91 + 10 digits
  if (defaultCountryCode === '91' && digits.length === 12 && digits.startsWith('91')) {
    return digits;
  }

  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }

  return null;
}

export function isStopKeyword(text: string | null | undefined): boolean {
  if (!text) return false;
  const normalized = text.trim().toUpperCase().replace(/[.!]/g, '');
  return ['STOP', 'UNSUBSCRIBE', 'CANCEL', 'OPTOUT', 'OPT OUT', 'OPT-OUT'].includes(normalized);
}
