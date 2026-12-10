import { describe, expect, it } from 'vitest';
import { matchesItemSearch, parseItemSearchQuery } from './item-search';

const parle = {
  name: 'Parle Monako',
  sku: 'PM-01',
  barcode: '8901030',
  prices: [10, 9.6],
};

const act2 = {
  name: 'Act 2 Classic Salted 40g',
  prices: [10, 9.6],
};

const star = {
  name: '5 Star, Softer Bar 25g',
  prices: [10, 9.8],
};

const rice = {
  name: '555 Angoori Rice 10kg',
  prices: [850, 710],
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

  it('keeps numbers that belong to the product name', () => {
    expect(matchesItemSearch('act 2', act2)).toBe(true);
    expect(matchesItemSearch('2 act', act2)).toBe(true);
    expect(matchesItemSearch('act 2 9.6', act2)).toBe(true);
    expect(matchesItemSearch('5 star', star)).toBe(true);
    expect(matchesItemSearch('5 star 10', star)).toBe(true);
    expect(matchesItemSearch('555 rice', rice)).toBe(true);
    expect(matchesItemSearch('rice 10', rice)).toBe(true); // 10 matches 10kg in name
    expect(matchesItemSearch('angoori 710', rice)).toBe(true); // sale rate filter
  });

  it('rejects wrong price or unrelated prefix', () => {
    expect(matchesItemSearch('parle 12', parle)).toBe(false);
    expect(matchesItemSearch('brit mon', parle)).toBe(false);
    expect(matchesItemSearch('act 2 12', act2)).toBe(false);
  });
});
