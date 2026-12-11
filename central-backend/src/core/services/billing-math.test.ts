import { describe, expect, it } from 'vitest';
import {
  allocateInvoiceDiscountToLine,
  computeInvoiceTotals,
  resolveReturnLinePricing,
  stockDeltaForSaleType,
} from './billing-math';

describe('central billing-math', () => {
  it('keeps tax off and applies cashier bill discount', () => {
    const totals = computeInvoiceTotals({
      items: [{ unitPrice: 499, quantity: 1, discountPercent: 0 }],
      billDiscountAmount: 49,
      roundOff: 0,
    });
    expect(totals.taxTotal).toBe(0);
    expect(totals.finalPayable).toBe(450);
  });

  it('maps return stock as positive delta', () => {
    expect(stockDeltaForSaleType('RETURN', 2)).toBe(2);
    expect(stockDeltaForSaleType('CREDIT_SALE', 2)).toBe(-2);
  });

  it('refunds paid sale rate instead of MRP for legacy header-discount bills', () => {
    const allocated = allocateInvoiceDiscountToLine({
      unitPrice: 400,
      quantity: 1,
      mrp: 400,
      discountPercent: 0,
      discountAmount: 0,
      netAmount: 400,
      invoiceGross: 400,
      invoiceDiscountTotal: 161,
    });
    expect(allocated.netAmount).toBe(239);
    const priced = resolveReturnLinePricing({
      mrp: 400,
      unitPrice: 400,
      quantitySold: 1,
      discountPercent: allocated.discountPercent,
      discountAmount: allocated.discountAmount,
      netAmount: allocated.netAmount,
    });
    expect(priced.discountPercent).toBeGreaterThan(40);
    expect(Math.round(400 * (1 - priced.discountPercent / 100))).toBe(239);
  });
});
