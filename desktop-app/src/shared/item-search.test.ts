import { describe, expect, it } from 'vitest';
import { matchesItemSearch, parseItemSearchQuery } from './item-search';

const parle = {
  name: 'Parle Monako',
  sku: 'PM-01',
  barcode: '8901030',
  prices: [10, 9.6],
};

describe('parseItemSearchQuery', () => {
  it('splits text and numbers', () => {
    expect(parseItemSearchQuery('parle 10')).toEqual({ text: ['parle'], numbers: [10] });
    expect(parseItemSearchQuery('parle 9.6')).toEqual({ text: ['parle'], numbers: [9.6] });
  });
});

describe('matchesItemSearch', () => {
  it('matches word-prefix shortcuts', () => {
    expect(matchesItemSearch('par mon', parle)).toBe(true);
    expect(matchesItemSearch('parle monako', parle)).toBe(true);
  });

  it('matches reverse word order', () => {
    expect(matchesItemSearch('mon par', parle)).toBe(true);
  });

  it('matches name with mrp or rate', () => {
    expect(matchesItemSearch('parle 10', parle)).toBe(true);
    expect(matchesItemSearch('parle 9.6', parle)).toBe(true);
    expect(matchesItemSearch('par 10', parle)).toBe(true);
  });

  it('rejects wrong price or unrelated prefix', () => {
    expect(matchesItemSearch('parle 12', parle)).toBe(false);
    expect(matchesItemSearch('brit mon', parle)).toBe(false);
  });
});
