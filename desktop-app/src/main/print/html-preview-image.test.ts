import { describe, expect, it } from 'vitest';
import { mmToPreviewPx } from './html-preview-image';

describe('html-preview-image helpers', () => {
  it('maps mm to readable preview pixels', () => {
    expect(mmToPreviewPx(40)).toBeGreaterThan(100);
    expect(mmToPreviewPx(80)).toBeGreaterThan(mmToPreviewPx(58));
  });
});
