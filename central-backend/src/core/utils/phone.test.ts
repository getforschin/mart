import { describe, expect, it } from 'vitest';
import { isStopKeyword, normalizeWhatsAppMobile } from './phone';

describe('normalizeWhatsAppMobile', () => {
  it('adds India country code to 10-digit mobiles', () => {
    expect(normalizeWhatsAppMobile('9876543210', '91')).toBe('919876543210');
  });

  it('keeps already-prefixed numbers', () => {
    expect(normalizeWhatsAppMobile('919876543210', '91')).toBe('919876543210');
  });

  it('strips non-digits', () => {
    expect(normalizeWhatsAppMobile('+91 98765-43210', '91')).toBe('919876543210');
  });

  it('returns null for empty', () => {
    expect(normalizeWhatsAppMobile('')).toBeNull();
  });
});

describe('isStopKeyword', () => {
  it('recognizes STOP variants', () => {
    expect(isStopKeyword('STOP')).toBe(true);
    expect(isStopKeyword('stop.')).toBe(true);
    expect(isStopKeyword('UNSUBSCRIBE')).toBe(true);
    expect(isStopKeyword('hello')).toBe(false);
  });
});
