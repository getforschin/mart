import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LABEL_PRINT_SETTINGS,
  validateLabelPrintRequest,
  validateLabelPrintSettings,
} from './print-types';

describe('label print settings validation', () => {
  it('accepts defaults', () => {
    expect(validateLabelPrintSettings(DEFAULT_LABEL_PRINT_SETTINGS).ok).toBe(true);
  });

  it('requires host for network labels', () => {
    const result = validateLabelPrintSettings({
      ...DEFAULT_LABEL_PRINT_SETTINGS,
      connection: 'network',
      host: '',
    });
    expect(result.ok).toBe(false);
  });

  it('rejects bad offsets', () => {
    const result = validateLabelPrintSettings({
      ...DEFAULT_LABEL_PRINT_SETTINGS,
      offsetXmm: 50,
    });
    expect(result.ok).toBe(false);
  });

  it('syncs size from template', () => {
    const result = validateLabelPrintSettings({
      ...DEFAULT_LABEL_PRINT_SETTINGS,
      templateId: 'label-mrp-50x25',
      widthMm: 1,
      heightMm: 1,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.widthMm).toBe(50);
      expect(result.value.heightMm).toBe(25);
    }
  });

  it('validates print request items', () => {
    expect(validateLabelPrintRequest([]).ok).toBe(false);
    expect(validateLabelPrintRequest([{ lotId: 'a', copies: 2 }]).ok).toBe(true);
    expect(validateLabelPrintRequest([{ lotId: 'a', copies: 0 }]).ok).toBe(false);
  });
});
