/** Map technical sync errors to short operator-facing text. */

export function humanizeSyncError(raw: string): string {
  const text = (raw || '').trim();
  if (!text) return 'Sync problem — try Sync Now';

  const lower = text.toLowerCase();

  if (
    lower.includes('unauthorized') ||
    lower.includes('authentication required') ||
    lower.includes('401') ||
    lower.includes('invalid credentials')
  ) {
    return 'Cloud login failed. Ask manager to check POS password / device key.';
  }

  if (lower.includes('timed out') || lower.includes('timeout')) {
    return 'Server is slow. Your bills are safe on this PC — try Sync Now later.';
  }

  if (lower.includes('api unreachable') || lower.includes('health check failed')) {
    return 'Cannot reach the API. Check your connection or API URL.';
  }

  if (
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('failed to fetch')
  ) {
    return 'No internet right now. Keep billing — sync will retry automatically.';
  }

  if (lower.includes('unknown product') || lower.includes('unknown lot')) {
    return 'A bill has a product the cloud does not recognize yet. Sync will keep retrying automatically.';
  }

  if (lower.includes('pull failed') || lower.includes('sync pull')) {
    return 'Could not download updates from cloud. Sync retries automatically — or tap Sync Now.';
  }

  if (lower.includes('push failed') || lower.includes('sync push')) {
    return 'Could not upload local bills to cloud. Sync retries automatically. Bills stay on this PC.';
  }

  if (lower.includes('500') || lower.includes('internal_server')) {
    return 'Cloud server error. Billing still works offline — sync will retry automatically.';
  }

  // Keep message short for the cashier bar
  const firstLine = text.split('\n')[0] ?? text;
  return firstLine.length > 120 ? `${firstLine.slice(0, 117)}…` : firstLine;
}

export function humanizeSyncErrors(errors: string[] | undefined | null): string[] {
  if (!errors?.length) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const err of errors) {
    const msg = humanizeSyncError(err);
    if (seen.has(msg)) continue;
    seen.add(msg);
    out.push(msg);
  }
  return out;
}
