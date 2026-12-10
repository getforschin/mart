import { buildWebReceiptHtml } from './printReceipt';

describe('buildWebReceiptHtml', () => {
  it('includes invoice, customer, lines and net pay', () => {
    const html = buildWebReceiptHtml({
      shopName: 'Test Mart',
      invoiceNumber: 'INV-100',
      customerName: 'Aman',
      customerMobile: '9876543210',
      saleType: 'CASH_SALE',
      paymentChannel: 'CASH',
      items: [{ productName: 'Parle Monako', quantity: 2, netAmount: 50 }],
      totalMrp: 60,
      discountAmount: 10,
      netPay: 50,
      roundOff: 0,
    });

    expect(html).toContain('Test Mart');
    expect(html).toContain('INV-100');
    expect(html).toContain('Aman');
    expect(html).toContain('Parle Monako');
    expect(html).toContain('₹50.00');
    expect(html).toContain('window.print()');
    expect(buildWebReceiptHtml(
      {
        shopName: 'Test Mart',
        invoiceNumber: 'INV-100',
        items: [{ productName: 'Parle Monako', quantity: 2, netAmount: 50 }],
        netPay: 50,
      },
      { autoPrint: false },
    )).not.toContain('window.print()');
  });
});
