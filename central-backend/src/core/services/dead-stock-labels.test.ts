import { describe, expect, it } from 'vitest';

/** Mirrors erp.service listDeadStock labelling rules for mart discard hygiene. */
function labelDeadStock(input: {
  isActive: boolean;
  discardedAt: string | null;
  quantityOnHand: number;
  idleDays: number;
  threshold: number;
}): 'DISCARDED' | 'DISCARD_CANDIDATE' | 'DEAD_WITH_STOCK' | 'ACTIVE' {
  if (!input.isActive || input.discardedAt) return 'DISCARDED';
  if (input.quantityOnHand <= 0 && input.idleDays >= input.threshold) return 'DISCARD_CANDIDATE';
  if (input.quantityOnHand > 0 && input.idleDays >= input.threshold) return 'DEAD_WITH_STOCK';
  return 'ACTIVE';
}

function isLowStockAlert(input: {
  isActive: boolean;
  quantityOnHand: number;
  minStock: number;
  soldInLast90Days: boolean;
}): boolean {
  if (!input.isActive) return false;
  if (input.quantityOnHand <= 0) return input.soldInLast90Days;
  if (input.minStock > 0) return input.quantityOnHand <= input.minStock;
  return input.quantityOnHand <= 5;
}

describe('dead stock labels', () => {
  it('marks zero-qty idle products as discard candidates', () => {
    expect(
      labelDeadStock({
        isActive: true,
        discardedAt: null,
        quantityOnHand: 0,
        idleDays: 120,
        threshold: 90,
      }),
    ).toBe('DISCARD_CANDIDATE');
  });

  it('keeps idle products with stock in dead-with-stock bucket', () => {
    expect(
      labelDeadStock({
        isActive: true,
        discardedAt: null,
        quantityOnHand: 4,
        idleDays: 180,
        threshold: 90,
      }),
    ).toBe('DEAD_WITH_STOCK');
  });

  it('excludes discarded and dead zero-qty from low stock', () => {
    expect(
      isLowStockAlert({
        isActive: false,
        quantityOnHand: 0,
        minStock: 5,
        soldInLast90Days: false,
      }),
    ).toBe(false);
    expect(
      isLowStockAlert({
        isActive: true,
        quantityOnHand: 0,
        minStock: 5,
        soldInLast90Days: false,
      }),
    ).toBe(false);
    expect(
      isLowStockAlert({
        isActive: true,
        quantityOnHand: 0,
        minStock: 5,
        soldInLast90Days: true,
      }),
    ).toBe(true);
  });
});
