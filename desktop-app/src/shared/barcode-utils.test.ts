import { describe, expect, it } from 'vitest';
import {
  barcodeToSvg,
  buildEan13,
  ean13CheckDigit,
  generateInternalEan13,
  isValidEan13,
  suggestSymbology,
} from './barcode-utils';

describe('barcode-utils', () => {
  it('computes known EAN-13 check digit', () => {
    // 5901234123457 is a common example: body 590123412345 → check 7
    expect(ean13CheckDigit('590123412345')).toBe(7);
    expect(buildEan13('590123412345')).toBe('5901234123457');
    expect(isValidEan13('5901234123457')).toBe(true);
    expect(isValidEan13('5901234123450')).toBe(false);
  });

  it('generates internal store EAN-13 with leading 2', () => {
    const code = generateInternalEan13('00001', 42);
    expect(code).toHaveLength(13);
    expect(code.startsWith('200001')).toBe(true);
    expect(isValidEan13(code)).toBe(true);
    expect(suggestSymbology(code)).toBe('EAN13');
  });

  it('suggests CODE128 for non-EAN values', () => {
    expect(suggestSymbology('LOT-ABC-1')).toBe('CODE128');
    expect(suggestSymbology('SKU-100')).toBe('CODE128');
  });

  it('renders SVG for EAN-13 and CODE128', () => {
    const eanSvg = barcodeToSvg('5901234123457');
    expect(eanSvg).toContain('<svg');
    expect(eanSvg).toContain('5901234123457');
    const c128 = barcodeToSvg('LOT-TEST-1');
    expect(c128).toContain('<svg');
    expect(c128).toContain('LOT-TEST-1');
  });
});
