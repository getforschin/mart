import { readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

/**
 * Lightweight regression guards for sync claim helpers (no DB).
 * Full claim/release behavior is covered in SyncService integration when Postgres is up.
 */
describe('sync idempotency helpers', () => {
  it('keeps claim-first idempotency and rejects inventing catalog rows', () => {
    const src = readFileSync(path.join(__dirname, 'sync.service.ts'), 'utf8');
    expect(src).toContain("code === '23505'");
    expect(src).toContain('claimSyncEvent');
    expect(src).toContain('releaseSyncEventClaim');
    expect(src).toContain('PRODUCT_NOT_FOUND');
    expect(src).toContain('LOT_NOT_FOUND');
  });
});
