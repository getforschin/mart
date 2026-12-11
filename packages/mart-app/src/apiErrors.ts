/** Parse backend error payloads into short cashier-facing messages. */

export class MartApiError extends Error {
  readonly errorCode: string | undefined;
  readonly details: unknown;
  readonly status: number | undefined;

  constructor(message: string, options?: { errorCode?: string; details?: unknown; status?: number }) {
    super(message);
    this.name = 'MartApiError';
    this.errorCode = options?.errorCode;
    this.details = options?.details;
    this.status = options?.status;
  }
}

interface ApiErrorBody {
  success?: boolean;
  errorCode?: string;
  message?: string;
  details?: unknown;
}

export function parseApiErrorBody(raw: string): ApiErrorBody | null {
  const text = (raw || '').trim();
  if (!text) return null;
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      return JSON.parse(text) as ApiErrorBody;
    } catch {
      return null;
    }
  }
  return null;
}

export function humanizeApiErrorCode(
  errorCode: string | undefined,
  fallbackMessage?: string,
  details?: Record<string, unknown> | null,
): string {
  const code = (errorCode || '').toUpperCase();
  const barcode =
    details && typeof details.barcode === 'string' ? details.barcode : undefined;
  const productName =
    details && typeof details.productName === 'string' ? details.productName : undefined;
  const sku = details && typeof details.sku === 'string' ? details.sku : undefined;

  switch (code) {
    case 'PRODUCT_NOT_FOUND':
      return barcode
        ? `No product for barcode ${barcode}. Go to Purchases → New product → Lookup, then receive stock before billing.`
        : 'Product not in catalog. Add it under Purchases → New product (Lookup barcode), then receive stock.';
    case 'NO_LOT_INVENTORY':
      if (productName) {
        return `“${productName}”${sku ? ` (${sku})` : ''} has no stock at this store. Receive a purchase first, then bill.`;
      }
      return 'Product is in catalog but has no stock at this store. Receive a purchase (or adjust stock) first, then bill.';
    case 'LOT_NOT_FOUND':
      return 'That lot barcode was not found or has no stock here. Check Stock / Purchases.';
    case 'INVALID_BARCODE':
      return 'Barcode is empty or invalid. Scan again.';
    case 'UNAUTHORIZED':
    case 'AUTHENTICATION_REQUIRED':
      return 'Session expired. Signing you out…';
    case 'INSUFFICIENT_PERMISSIONS':
      return 'You do not have permission for this action.';
    case 'TENANT_CONTEXT_MISSING':
    case 'TENANT_NOT_FOUND':
    case 'TENANT_INACTIVE':
      return 'Store/tenant setup problem. Contact admin.';
    case 'RATE_LIMITED':
      return 'Too many requests. Wait a moment and try again.';
    case 'VALIDATION_ERROR':
      return fallbackMessage?.trim() || 'Please check the form values and try again.';
    case 'INTERNAL_SERVER_ERROR':
      return 'Server error. Try again. If it keeps failing, contact support.';
    default:
      break;
  }

  const msg = (fallbackMessage || '').trim();
  if (!msg) return 'Request failed. Try again.';
  // Avoid dumping raw JSON blobs into the UI.
  if (msg.startsWith('{') && msg.includes('errorCode')) {
    return 'Request failed. Try again.';
  }
  return msg.length > 180 ? `${msg.slice(0, 177)}…` : msg;
}

/** Turn fetch failure text (JSON or plain) into a MartApiError with a friendly message. */
export function toMartApiError(rawText: string, status?: number): MartApiError {
  const body = parseApiErrorBody(rawText);
  const details =
    body?.details && typeof body.details === 'object'
      ? (body.details as Record<string, unknown>)
      : null;
  const message = humanizeApiErrorCode(body?.errorCode, body?.message ?? rawText, details);
  return new MartApiError(message, {
    errorCode: body?.errorCode,
    details: body?.details,
    status,
  });
}

/** True when the API response means the auth session is gone / invalid. */
export function isSessionExpiredError(err: unknown, status?: number): boolean {
  if (status === 401) return true;
  if (err instanceof MartApiError) {
    if (err.status === 401) return true;
    const code = (err.errorCode || '').toUpperCase();
    return code === 'UNAUTHORIZED' || code === 'AUTHENTICATION_REQUIRED';
  }
  return false;
}

/** Safe message for any thrown value (API JSON, Error, string). */
export function humanizeThrownError(err: unknown, fallback = 'Something went wrong'): string {
  if (err instanceof MartApiError) return err.message;
  if (err instanceof Error) {
    const parsed = parseApiErrorBody(err.message);
    if (parsed?.errorCode || (parsed?.message && err.message.trim().startsWith('{'))) {
      const details =
        parsed.details && typeof parsed.details === 'object'
          ? (parsed.details as Record<string, unknown>)
          : null;
      return humanizeApiErrorCode(parsed.errorCode, parsed.message, details);
    }
    return err.message || fallback;
  }
  if (typeof err === 'string') {
    const parsed = parseApiErrorBody(err);
    if (parsed) {
      const details =
        parsed.details && typeof parsed.details === 'object'
          ? (parsed.details as Record<string, unknown>)
          : null;
      return humanizeApiErrorCode(parsed.errorCode, parsed.message, details);
    }
    return err || fallback;
  }
  return fallback;
}
