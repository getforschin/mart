import { describe, expect, it } from 'vitest';
import { DEFAULT_LABEL_PRINT_SETTINGS } from '../../shared/print-types';
import { buildLabelHtml, buildTsplLabel, buildTsplTestLabel } from './label-builder';

const sample = {
  productName: 'Paracetamol 500mg',
  productSku: 'PARA500',
  barcode: '8901001100015',
  mrp: 30,
  saleRate: 28,
  batchNumber: 'B22',
  expiryDate: '2027-06-30',
  shopName: 'CNP Mart',
};

describe('label-builder', () => {
  it('builds TSPL with SIZE, BARCODE, PRINT', () => {
    const tspl = buildTsplLabel(sample, DEFAULT_LABEL_PRINT_SETTINGS, 3);
    expect(tspl).toContain('SIZE 40 mm, 30 mm');
    expect(tspl).toContain('BARCODE');
    expect(tspl).toContain('8901001100015');
    expect(tspl).toContain('PRINT 3,1');
  });

  it('includes expiry for pharma template without batch', () => {
    const tspl = buildTsplLabel(
      sample,
      { ...DEFAULT_LABEL_PRINT_SETTINGS, templateId: 'label-pharma-40x30' },
      1,
    );
    expect(tspl).not.toContain('Bat:');
    expect(tspl).toContain('Exp:30 JUN 27');
  });

  it('builds HTML preview with SVG barcode', () => {
    const html = buildLabelHtml(
      [{ item: sample, copies: 2 }],
      { ...DEFAULT_LABEL_PRINT_SETTINGS, templateId: 'label-price-40x30' },
    );
    expect(html).toContain('Paracetamol');
    expect(html).toContain('<svg');
    expect(html.match(/class="label"/g)?.length).toBe(2);
  });

  it('builds test label TSPL', () => {
    const tspl = buildTsplTestLabel(DEFAULT_LABEL_PRINT_SETTINGS, 'CNP Mart');
    expect(tspl).toContain('TEST LABEL');
    expect(tspl).toContain('PRINT 1,1');
  });
});
