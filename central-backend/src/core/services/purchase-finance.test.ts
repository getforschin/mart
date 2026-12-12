import { describe, expect, it } from 'vitest';
import {
  applySupplierPayment,
  checkSupplierPayment,
  computeProfitLoss,
  computePurchasePayment,
  periodKeyFromDate,
  shouldPostSchedule,
} from './purchase-finance';

describe('purchase-finance', () => {
  it('computes paid/due/payment status', () => {
    expect(computePurchasePayment(1000, 0)).toEqual({
      paidAmount: 0,
      dueAmount: 1000,
      paymentStatus: 'UNPAID',
    });
    expect(computePurchasePayment(1000, 400)).toEqual({
      paidAmount: 400,
      dueAmount: 600,
      paymentStatus: 'PARTIAL',
    });
    expect(computePurchasePayment(1000, 1000).paymentStatus).toBe('PAID');
    expect(computePurchasePayment(1000, 1500).paidAmount).toBe(1000);
  });

  it('applies multiple supplier payments until cleared', () => {
    let due = 1000;
    due = applySupplierPayment(due, 300).newDue;
    expect(due).toBe(700);
    due = applySupplierPayment(due, 700).newDue;
    expect(due).toBe(0);
    expect(applySupplierPayment(0, 50).applied).toBe(0);
  });

  it('posts recurring schedule once per period', () => {
    expect(
      shouldPostSchedule({
        dayOfMonth: 5,
        asOfDay: 5,
        periodKey: '2026-03',
        alreadyPostedPeriodKeys: [],
        isActive: true,
      }),
    ).toBe(true);
    expect(
      shouldPostSchedule({
        dayOfMonth: 5,
        asOfDay: 4,
        periodKey: '2026-03',
        alreadyPostedPeriodKeys: [],
        isActive: true,
      }),
    ).toBe(false);
    expect(
      shouldPostSchedule({
        dayOfMonth: 5,
        asOfDay: 10,
        periodKey: '2026-03',
        alreadyPostedPeriodKeys: ['2026-03'],
        isActive: true,
      }),
    ).toBe(false);
    expect(periodKeyFromDate('2026-03-15')).toBe('2026-03');
  });

  it('computes P&L result', () => {
    expect(
      computeProfitLoss({ netSales: 100000, purchaseSpend: 60000, expenses: 15000 }),
    ).toEqual({
      income: 100000,
      costs: 60000,
      expenses: 15000,
      result: 25000,
      costOfGoodsSold: 0,
      profitOnGoodsSold: 85000,
    });
  });

  it('refuses overpaying a supplier unless replaying offline sync', () => {
    expect(checkSupplierPayment(300, 400, true).ok).toBe(false);
    expect(checkSupplierPayment(300, 300, true).ok).toBe(true);
    expect(checkSupplierPayment(300, 400, false).ok).toBe(true);
    expect(checkSupplierPayment(0, 50, true).ok).toBe(false);
    expect(checkSupplierPayment(300, 0, true).ok).toBe(false);
  });

  it('separates cash result from profit on goods actually sold', () => {
    const r = computeProfitLoss({ netSales: 1000, purchaseSpend: 5000, expenses: 100, costOfGoodsSold: 600 });
    expect(r.result).toBe(-4100);
    expect(r.profitOnGoodsSold).toBe(300);
    expect(r.costOfGoodsSold).toBe(600);
  });
});
