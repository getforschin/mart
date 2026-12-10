import { describe, expect, it } from 'vitest';
import { matchesCustomerSearch, rankCustomerMatch } from './customerSearch';

describe('matchesCustomerSearch', () => {
  it('matches word-prefix and reverse order', () => {
    const fields = { name: 'Rahul Sharma', mobile: '9876543210' };
    expect(matchesCustomerSearch('rah sha', fields)).toBe(true);
    expect(matchesCustomerSearch('sha rah', fields)).toBe(true);
    expect(matchesCustomerSearch('rahul', fields)).toBe(true);
  });

  it('matches mobile digits', () => {
    const fields = { name: 'Rahul Sharma', mobile: '9876543210' };
    expect(matchesCustomerSearch('98765', fields)).toBe(true);
    expect(matchesCustomerSearch('11111', fields)).toBe(false);
  });

  it('ranks exact above partial', () => {
    const fields = { name: 'Rahul Sharma', mobile: '9876543210' };
    expect(rankCustomerMatch('Rahul Sharma', fields)).toBeLessThan(
      rankCustomerMatch('rah', fields),
    );
  });
});
