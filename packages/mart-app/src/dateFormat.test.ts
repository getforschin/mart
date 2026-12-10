import { describe, expect, it } from 'vitest';
import { formatDateDisplay, formatDateTimeDisplay } from './dateFormat';

describe('dateFormat', () => {
  it('formats date-only as 10 DEC 26', () => {
    expect(formatDateDisplay('2026-12-10')).toBe('10 DEC 26');
  });

  it('formats Date objects', () => {
    expect(formatDateDisplay(new Date(2026, 11, 10))).toBe('10 DEC 26');
  });

  it('formats datetime with time', () => {
    expect(formatDateTimeDisplay(new Date(2026, 11, 10, 14, 30))).toBe('10 DEC 26 14:30');
  });

  it('returns empty placeholder for invalid values', () => {
    expect(formatDateDisplay(null)).toBe('—');
    expect(formatDateDisplay('not-a-date')).toBe('—');
  });
});
