import { describe, expect, it } from 'vitest';
import { buildWebReceiptHtml, shortInvoiceNumber } from './printReceipt';
import {
  DEFAULT_RECEIPT_FORMAT_SETTINGS,
  validateReceiptFormatSettings,
} from './receiptFormatTypes';

describe('buildWebReceiptHtml', () => {
  it('includes invoice, customer, lines and net pay', () => {
    const html = buildWebReceiptHtml({
      shopName: 'Test Mart',
      invoiceNumber: 'INV-100',
      customerName: 'Aman',
      customerMobile: '9876543210',
      saleType: 'CASH_SALE',
      paymentChannel: 'CASH',
      items: [{ productName: 'Parle Monako', quantity: 2, netAmount: 50, mrp: 30 }],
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
    expect(html).toContain('<th class="num">MRP</th>');
    expect(html).toContain('<th class="num">Rate</th>');
    expect(html).toContain('<th class="num">Total</th>');
    expect(html).toContain('Thankyou!! Visit Again...');
    expect(html).toContain('You have saved ₹10.00');
    expect(html).not.toContain('Discount');
    expect(html).not.toContain('Cashier:');
    expect(html).toContain('window.print()');
    expect(
      buildWebReceiptHtml(
        {
          shopName: 'Test Mart',
          invoiceNumber: 'INV-100',
          items: [{ productName: 'Parle Monako', quantity: 2, netAmount: 50 }],
          netPay: 50,
        },
        { autoPrint: false },
      ),
    ).not.toContain('window.print()');
  });

  it('applies compact template and 58mm width from format settings', () => {
    const format = validateReceiptFormatSettings({
      ...DEFAULT_RECEIPT_FORMAT_SETTINGS,
      paperWidthMm: 58,
      templateId: 'compact-58',
      shopProfile: {
        ...DEFAULT_RECEIPT_FORMAT_SETTINGS.shopProfile,
        legalName: 'Compact Shop',
        gstin: '05AAAAA0000A1Z5',
      },
    });
    expect(format.ok).toBe(true);
    if (!format.ok) return;

    const html = buildWebReceiptHtml(
      {
        invoiceNumber: 'C-1',
        items: [{ productName: 'Item', quantity: 1, netAmount: 10 }],
        netPay: 10,
      },
      { autoPrint: false, format: format.value },
    );

    expect(html).toContain('Compact Shop');
    expect(html).not.toContain('compact-58 · 58mm');
    expect(html).toContain('size: 58mm auto');
    expect(html).toContain('GSTIN: 05AAAAA0000A1Z5');
    expect(html).not.toContain('Cashier:');
  });

  it('renders UPI block with SVG QR when template is upi-fast-pay', () => {
    const format = validateReceiptFormatSettings({
      templateId: 'upi-fast-pay',
      shopProfile: {
        ...DEFAULT_RECEIPT_FORMAT_SETTINGS.shopProfile,
        legalName: 'UPI Mart',
        upiId: 'shop@upi',
      },
    });
    expect(format.ok).toBe(true);
    if (!format.ok) return;

    const html = buildWebReceiptHtml(
      {
        invoiceNumber: 'U-9',
        items: [{ productName: 'Tea', quantity: 1, netAmount: 20 }],
        netPay: 20,
      },
      { autoPrint: false, format: format.value },
    );

    expect(html).toContain('Scan to pay with UPI');
    expect(html).toContain('UPI: shop@upi');
    expect(html).toContain('<svg');
    expect(html).not.toContain('Bill U-9');
    expect(html).not.toContain('QR unavailable');
    expect(html).toContain('border-left: 2px solid #000');
  });
});

describe('validateReceiptFormatSettings', () => {
  it('requires UPI for upi-fast-pay', () => {
    const result = validateReceiptFormatSettings({
      templateId: 'upi-fast-pay',
      shopProfile: { upiId: '' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((e) => e.includes('UPI'))).toBe(true);
  });
});

describe('bill item columns', () => {
  const items = [
    { productName: 'Dabur Honey 1kg With Indiangate Rice', quantity: 2, netAmount: 973.96, mrp: 495 },
  ];

  it('stacks name above numbers on 58mm', () => {
    const format = validateReceiptFormatSettings({ ...DEFAULT_RECEIPT_FORMAT_SETTINGS, paperWidthMm: 58 });
    if (!format.ok) throw new Error('bad format');
    const html = buildWebReceiptHtml(
      { invoiceNumber: 'X', items, netPay: 973.96 },
      { autoPrint: false, format: format.value },
    );
    expect(html).toContain('stack-nums');
    expect(html).toContain('.bill-table .num { padding-left');
  });

  it('keeps name and numbers on one row on 80mm with normal values', () => {
    const html = buildWebReceiptHtml({ invoiceNumber: 'X', items, netPay: 973.96 }, { autoPrint: false });
    expect(html).not.toContain('<tr class="stack-nums">');
    expect(html).toContain('<td class="name">Dabur Honey');
  });
});

describe('shortInvoiceNumber', () => {
  it('drops the date part already printed on the slip', () => {
    expect(shortInvoiceNumber('12122026-0007')).toBe('0007');
    expect(shortInvoiceNumber('INV-20261212-134501-123')).toBe('134501-123');
    expect(shortInvoiceNumber('INV-100')).toBe('INV-100');
  });
});
