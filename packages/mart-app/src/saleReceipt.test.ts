import { describe, expect, it } from 'vitest';
import { buildReceiptInputFromSale } from './saleReceipt';
import type { MartSaleRow } from './types';

describe('buildReceiptInputFromSale', () => {
  it('maps a saved sale to receipt input with MRP and discount totals', () => {
    const sale: MartSaleRow = {
      id: 'abcdef12-0000-0000-0000-000000000000',
      invoiceNumber: '2026-2027/17756',
      finalPayable: 148,
      paymentChannel: 'CASH',
      createdAt: '2026-12-12T14:00:39.000Z',
      customerName: 'Rohit Tiwari ji',
      roundOff: 0,
      items: [
        {
          lineId: 'l1',
          productId: 'p1',
          lotId: 'lot1',
          productName: 'Biscuit',
          quantity: 2,
          unitPrice: 40,
          mrp: 50,
          discountAmount: 20,
          netAmount: 80,
        },
        { lineId: 'l2', productId: 'p2', lotId: 'lot2', productName: 'Soap', quantity: 1, unitPrice: 68, netAmount: 68 },
      ],
    };
    const input = buildReceiptInputFromSale(sale, 'CNP Mart');
    expect(input.invoiceNumber).toBe('2026-2027/17756');
    expect(input.totalMrp).toBe(168);
    expect(input.subtotal).toBe(148);
    expect(input.discountAmount).toBe(20);
    expect(input.netPay).toBe(148);
    expect(input.items).toHaveLength(2);
  });
});
