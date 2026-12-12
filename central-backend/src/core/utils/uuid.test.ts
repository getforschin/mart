import { describe, expect, it } from 'vitest';
import { isUuid, sanitizeLineIds, uuidOrNull } from './uuid';

const A = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const B = '3f2504e0-4f89-41d3-9a0c-0305e82c3302';

describe('uuid helpers', () => {
  it('detects uuids', () => {
    expect(isUuid(A)).toBe(true);
    expect(isUuid('1699999-abc123')).toBe(false);
    expect(isUuid('walkin-9876543210')).toBe(false);
    expect(isUuid(undefined)).toBe(false);
  });

  it('uuidOrNull drops temp ids', () => {
    expect(uuidOrNull(A)).toBe(A);
    expect(uuidOrNull('walkin-9876543210')).toBeNull();
  });

  it('sanitizeLineIds keeps unique uuids only', () => {
    const out = sanitizeLineIds([{ id: A }, { id: A }, { id: 'tmp-1' }, { id: B }, {}]);
    expect(out.map((l) => l.id)).toEqual([A, undefined, undefined, B, undefined]);
  });
});
