import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RECEIPT_PRINT_SETTINGS,
  validateReceiptPrintSettings,
} from './print-types';

describe('validateReceiptPrintSettings', () => {
  it('accepts defaults', () => {
    const result = validateReceiptPrintSettings(DEFAULT_RECEIPT_PRINT_SETTINGS);
    expect(result.ok).toBe(true);
  });

  it('requires host for network mode', () => {
    const result = validateReceiptPrintSettings({
      ...DEFAULT_RECEIPT_PRINT_SETTINGS,
      connection: 'network',
      host: '',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => /host/i.test(e))).toBe(true);
    }
  });

  it('accepts network IP and port 9100', () => {
    const result = validateReceiptPrintSettings({
      ...DEFAULT_RECEIPT_PRINT_SETTINGS,
      connection: 'network',
      host: '192.168.1.50',
      port: 9100,
    });
    expect(result.ok).toBe(true);
  });

  it('rejects invalid GSTIN', () => {
    const result = validateReceiptPrintSettings({
      ...DEFAULT_RECEIPT_PRINT_SETTINGS,
      shopProfile: {
        ...DEFAULT_RECEIPT_PRINT_SETTINGS.shopProfile,
        gstin: 'INVALID',
      },
    });
    expect(result.ok).toBe(false);
  });

  it('accepts valid GSTIN', () => {
    const result = validateReceiptPrintSettings({
      ...DEFAULT_RECEIPT_PRINT_SETTINGS,
      shopProfile: {
        ...DEFAULT_RECEIPT_PRINT_SETTINGS.shopProfile,
        gstin: '22AAAAA0000A1Z5',
      },
    });
    expect(result.ok).toBe(true);
  });

  it('requires UPI for upi-fast-pay template', () => {
    const result = validateReceiptPrintSettings({
      ...DEFAULT_RECEIPT_PRINT_SETTINGS,
      templateId: 'upi-fast-pay',
      shopProfile: {
        ...DEFAULT_RECEIPT_PRINT_SETTINGS.shopProfile,
        upiId: '',
      },
    });
    expect(result.ok).toBe(false);
  });

  it('accepts upi-fast-pay with UPI id', () => {
    const result = validateReceiptPrintSettings({
      ...DEFAULT_RECEIPT_PRINT_SETTINGS,
      templateId: 'upi-fast-pay',
      shopProfile: {
        ...DEFAULT_RECEIPT_PRINT_SETTINGS.shopProfile,
        upiId: 'shop@upi',
      },
    });
    expect(result.ok).toBe(true);
  });

  it('rejects bad UPI format', () => {
    const result = validateReceiptPrintSettings({
      ...DEFAULT_RECEIPT_PRINT_SETTINGS,
      shopProfile: {
        ...DEFAULT_RECEIPT_PRINT_SETTINGS.shopProfile,
        upiId: 'not-an-upi',
      },
    });
    expect(result.ok).toBe(false);
  });
});
