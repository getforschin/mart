import { describe, expect, it } from 'vitest';
import {
  enrichSaleLinesWithPaidAmounts,
  enrichSalesWithNet,
  saleLinePaidRate,
} from './salesNet';
import type { MartSaleRow } from './types';

function sale(partial: Partial<MartSaleRow> & Pick<MartSaleRow, 'id' | 'finalPayable'>): MartSaleRow {
  return {
    paymentChannel: 'CASH',
    createdAt: '2026-12-11T09:15:50.000Z',
    ...partial,
  };
}

describe('salesNet paid line enrichment', () => {
  it('allocates header discount onto MRP lines for view/refund', () => {
    const row = enrichSaleLinesWithPaidAmounts(
      sale({
        id: 'inv-1',
        finalPayable: 239,
        discountTotal: 161,
        items: [
          {
            lineId: 'l1',
            productId: 'p1',
            lotId: 'lot1',
            productName: 'Shagun Cashew 250g',
            quantity: 1,
            unitPrice: 400,
            mrp: 400,
            discountPercent: 0,
            discountAmount: 0,
            netAmount: 400,
          },
        ],
      }),
    );
    expect(row.items?.[0]?.netAmount).toBe(239);
    expect(saleLinePaidRate(row.items![0]!)).toBe(239);
  });

  it('runs through enrichSalesWithNet used by getSale', () => {
    const [enriched] = enrichSalesWithNet([
      sale({
        id: 'inv-1',
        finalPayable: 239,
        discountTotal: 161,
        saleType: 'CASH_SALE',
        items: [
          {
            lineId: 'l1',
            productId: 'p1',
            lotId: 'lot1',
            productName: 'Cashew',
            quantity: 1,
            unitPrice: 400,
            netAmount: 400,
          },
        ],
      }),
    ]);
    expect(enriched.items?.[0]?.netAmount).toBe(239);
    expect(enriched.netPayable).toBe(239);
  });
});
