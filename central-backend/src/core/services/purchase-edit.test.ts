import { describe, expect, it } from 'vitest';
import {
  adjustSupplierDue,
  allocateReturn,
  mergeLotDeltas,
  stockAfterDelta,
  supplierDueChanges,
  validatePurchaseLines,
} from './purchase-edit';

describe('validatePurchaseLines', () => {
  const ok = { productName: 'Scooter 1L', quantity: 10, purchaseRate: 219, mrp: 250, saleRate: 240 };

  it('accepts a normal line', () => {
    expect(validatePurchaseLines([ok])).toBeNull();
  });

  it('rejects empty purchases', () => {
    expect(validatePurchaseLines([])).toMatch(/at least one/);
    expect(validatePurchaseLines(undefined)).toMatch(/at least one/);
  });

  it('rejects zero, negative, fractional and NaN quantities', () => {
    expect(validatePurchaseLines([{ ...ok, quantity: 0 }])).toMatch(/greater than 0/);
    expect(validatePurchaseLines([{ ...ok, quantity: -3 }])).toMatch(/greater than 0/);
    expect(validatePurchaseLines([{ ...ok, quantity: 2.5 }])).toMatch(/whole number/);
    expect(validatePurchaseLines([{ ...ok, quantity: Number.NaN }])).toMatch(/greater than 0/);
  });

  it('rejects negative rates', () => {
    expect(validatePurchaseLines([{ ...ok, purchaseRate: -1 }])).toMatch(/purchase rate/);
    expect(validatePurchaseLines([{ ...ok, mrp: -1 }])).toMatch(/MRP/);
    expect(validatePurchaseLines([{ ...ok, saleRate: -1 }])).toMatch(/sale rate/);
  });
});

describe('mergeLotDeltas', () => {
  it('nets an unchanged line to zero', () => {
    const merged = mergeLotDeltas([
      { lotId: 'L1', facilityId: 'F1', productId: 'P1', delta: -10 },
      { lotId: 'L1', facilityId: 'F1', productId: 'P1', delta: 10 },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].delta).toBe(0);
  });

  it('keeps different lots and facilities apart', () => {
    const merged = mergeLotDeltas([
      { lotId: 'L1', facilityId: 'F1', productId: 'P1', delta: -10 },
      { lotId: 'L2', facilityId: 'F1', productId: 'P1', delta: 10 },
      { lotId: 'L1', facilityId: 'F2', productId: 'P1', delta: 4 },
    ]);
    expect(merged).toHaveLength(3);
  });

  it('computes a quantity change on the same lot', () => {
    const [row] = mergeLotDeltas([
      { lotId: 'L1', facilityId: 'F1', productId: 'P1', delta: -10 },
      { lotId: 'L1', facilityId: 'F1', productId: 'P1', delta: 14 },
    ]);
    expect(row.delta).toBe(4);
  });
});

describe('stockAfterDelta', () => {
  it('flags oversell when already-sold units are removed', () => {
    // bought 10, sold 7 -> 3 on hand; editing qty to 5 removes 5 -> -2 (must be refused)
    expect(stockAfterDelta(3, -5)).toBe(-2);
    // editing qty to 8 removes 2 -> 1 left (ok)
    expect(stockAfterDelta(3, -2)).toBe(1);
  });
});

describe('supplier due on edit', () => {
  it('adds only the difference for the same supplier', () => {
    expect(supplierDueChanges('S1', 500, 'S1', 800)).toEqual([{ supplierId: 'S1', change: 300 }]);
    expect(supplierDueChanges('S1', 500, 'S1', 500)).toEqual([]);
    expect(supplierDueChanges('S1', 500, 'S1', 0)).toEqual([{ supplierId: 'S1', change: -500 }]);
  });

  it('moves the due between suppliers', () => {
    expect(supplierDueChanges('S1', 500, 'S2', 700)).toEqual([
      { supplierId: 'S1', change: -500 },
      { supplierId: 'S2', change: 700 },
    ]);
  });

  it('never lets the outstanding balance go negative', () => {
    expect(adjustSupplierDue(300, -500)).toBe(0);
    expect(adjustSupplierDue(300, 200.456)).toBe(500.46);
  });
});

describe('allocateReturn', () => {
  it('drains lots in order', () => {
    const r = allocateReturn(
      [
        { lotId: 'a', onHand: 3 },
        { lotId: 'b', onHand: 10 },
      ],
      5,
    );
    expect(r.takes).toEqual([
      { lotId: 'a', take: 3 },
      { lotId: 'b', take: 2 },
    ]);
    expect(r.short).toBe(0);
  });
  it('reports the shortfall', () => {
    const r = allocateReturn([{ lotId: 'a', onHand: 2 }], 5);
    expect(r.takes).toEqual([{ lotId: 'a', take: 2 }]);
    expect(r.short).toBe(3);
  });
  it('ignores empty lots', () => {
    expect(allocateReturn([{ lotId: 'a', onHand: 0 }], 1)).toEqual({ takes: [], short: 1 });
  });
});
