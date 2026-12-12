import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RECEIPT_PRINT_SETTINGS,
  type ReceiptPrintSettings,
} from '../../shared/print-types';
import {
  InvoiceStatus,
  OrderOriginSource,
  PaymentChannel,
  SaleType,
  type LocalOrderInvoice,
  type PosConfig,
} from '../../shared/types';
import { buildEscPosReceipt, buildReceiptHtmlFromTemplate } from './receipt-builder';

const config: PosConfig = {
  tenantId: 't1',
  facilityId: 'f1',
  facilityName: 'Main Store',
  cashierId: 'c1',
  deviceId: 'd1',
  apiBaseUrl: 'http://localhost',
  taxRate: 0,
  shopName: 'CNP Mart',
};

function sampleInvoice(): LocalOrderInvoice {
  return {
    id: 'inv-1',
    invoiceNumber: '12122026-0007',
    tenantId: 't1',
    facilityId: 'f1',
    cashierId: 'c1',
    cashierName: 'Ada',
    saleType: SaleType.CASH_SALE,
    status: InvoiceStatus.COMPLETED,
    customerPayload: { name: 'Walk-in' },
    customerMobile: '',
    subtotal: 100,
    taxableValue: 100,
    taxTotal: 0,
    discountTotal: 0,
    redeemAmount: 0,
    grossSale: 100,
    roundOff: 0,
    finalPayable: 100,
    paymentChannel: PaymentChannel.CASH,
    originSource: OrderOriginSource.OFFLINE_POS,
    couponCode: null,
    billDiscountPercent: 0,
    amountTendered: 100,
    changeDue: 0,
    returnOfInvoiceId: null,
    isSynced: 0,
    amendVersion: 0,
    syncClientEventId: null,
    createdAt: '2026-05-01T10:00:00.000Z',
    items: [
      {
        lineId: 'l1',
        productId: 'p1',
        lotId: 'lot1',
        barcode: '8901000000001',
        productName: 'Milk 1L',
        productSku: 'MILK',
        company: '',
        size: '',
        color: '',
        hsnCode: '',
        batchNumber: 'B9',
        serialNumber: '',
        priceType: 'MRP',
        boxQty: 0,
        packetQty: 0,
        pieceQty: 1,
        quantity: 1,
        purchaseRate: 80,
        mrp: 100,
        unitPrice: 100,
        discountPercent: 0,
        discountAmount: 0,
        calculatedTax: 0,
        netAmount: 100,
        expiryDate: '',
      },
    ],
  };
}

function settings(partial: Partial<ReceiptPrintSettings> = {}): ReceiptPrintSettings {
  return {
    ...DEFAULT_RECEIPT_PRINT_SETTINGS,
    ...partial,
    shopProfile: {
      ...DEFAULT_RECEIPT_PRINT_SETTINGS.shopProfile,
      legalName: 'CNP Mart',
      gstin: '22AAAAA0000A1Z5',
      upiId: 'shop@upi',
      ...(partial.shopProfile ?? {}),
    },
  };
}

describe('receipt-builder', () => {
  it('builds ESC/POS for gst-classic with cut + drawer on cash', () => {
    const buf = buildEscPosReceipt({
      invoice: sampleInvoice(),
      config,
      settings: settings({ templateId: 'gst-classic', autoCut: true, openDrawerOnCash: true }),
    });
    expect(buf.length).toBeGreaterThan(50);
    expect(buf.includes(Buffer.from('CNP Mart', 'ascii'))).toBe(true);
    expect(buf.includes(Buffer.from('0007', 'ascii'))).toBe(true);
    expect(buf.includes(Buffer.from('Milk 1L', 'ascii'))).toBe(true);
    expect(buf.includes(Buffer.from('MRP', 'ascii'))).toBe(true);
    expect(buf.includes(Buffer.from('Rate', 'ascii'))).toBe(true);
    expect(buf.includes(Buffer.from('Thankyou!! Visit Again...', 'ascii'))).toBe(true);
    expect(buf.includes(Buffer.from('8901000000001', 'ascii'))).toBe(false);
    expect(buf.includes(Buffer.from('Discount', 'ascii'))).toBe(false);
    expect(buf.includes(Buffer.from('Rs ', 'ascii'))).toBe(false);
    expect(buf.includes(Buffer.from([0x1b, 0x26, 0x03, 0x7e, 0x7e, 0x0c]))).toBe(true);
    expect(buf.includes(Buffer.from([0x1d, 0x56, 0x00]))).toBe(true);
    expect(buf.includes(Buffer.from([0x1b, 0x70, 0x00, 0x19, 0xfa]))).toBe(true);
  });

  it('builds compact-58 without oversized header', () => {
    const buf = buildEscPosReceipt({
      invoice: sampleInvoice(),
      config,
      settings: settings({ templateId: 'compact-58', paperWidthMm: 58, openDrawerOnCash: false }),
    });
    expect(buf.includes(Buffer.from('0007', 'ascii'))).toBe(true);
  });

  it('prints You have saved when MRP is above the sale rate', () => {
    const invoice = sampleInvoice();
    invoice.items[0]!.mrp = 125;
    const ctx = { invoice, config, settings: settings({ templateId: 'gst-classic' }) };
    const buf = buildEscPosReceipt(ctx);
    expect(buf.includes(Buffer.from('You have saved \x7e25.00', 'latin1'))).toBe(true);
    expect(buildReceiptHtmlFromTemplate(ctx)).toContain('You have saved ₹25.00');
  });

  it('keeps number columns separated for wide values and long names (80mm and 58mm)', () => {
    for (const paperWidthMm of [80, 58] as const) {
      const invoice = sampleInvoice();
      invoice.items = [
        {
          ...invoice.items[0]!,
          productName: 'Dabur Honey 1kg With Indiangate Rice',
          quantity: 2,
          mrp: 495,
          netAmount: 973.96,
        },
        { ...invoice.items[0]!, productName: 'Big Pack', quantity: 3, mrp: 12345.5, netAmount: 36000 },
      ];
      const ctx = { invoice, config, settings: settings({ paperWidthMm }) };
      const text = buildEscPosReceipt(ctx).toString('latin1');
      expect(text).not.toContain('495486.98');
      expect(text).toMatch(/495 +486\.98 +973\.96/);
      expect(text).toMatch(/12345\.50 +12000 +36000/);
      const html = buildReceiptHtmlFromTemplate(ctx);
      if (paperWidthMm === 58) expect(html).toContain('stack-nums');
      else expect(html).toContain('<td class="name">Dabur Honey');
    }
  });

  it('embeds UPI QR with shop, amount and UPI id for upi-fast-pay', () => {
    const buf = buildEscPosReceipt({
      invoice: sampleInvoice(),
      config,
      settings: settings({ templateId: 'upi-fast-pay' }),
    });
    expect(buf.includes(Buffer.from('upi://pay?pa=', 'utf8'))).toBe(true);
    expect(buf.includes(Buffer.from('am=100.00', 'utf8'))).toBe(true);
    expect(buf.includes(Buffer.from('Pay CNP Mart', 'ascii'))).toBe(true);
    expect(buf.includes(Buffer.from('shop@upi', 'ascii'))).toBe(true);
    expect(buf.includes(Buffer.from('Bill  INV-100', 'ascii'))).toBe(false);
    expect(buf.includes(Buffer.from([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x03]))).toBe(true);
    expect(buf.includes(Buffer.from([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30]))).toBe(
      true,
    );
  });

  it('builds HTML preview for each template with ticket side borders', () => {
    for (const templateId of ['gst-classic', 'compact-58', 'upi-fast-pay'] as const) {
      const html = buildReceiptHtmlFromTemplate({
        invoice: sampleInvoice(),
        config,
        settings: settings({ templateId }),
      });
      expect(html).toContain('0007');
      expect(html).toContain('Milk 1L');
      expect(html).not.toContain('Disc');
      expect(html).toContain('Thankyou!! Visit Again...');
      expect(html).toContain('border-left: 2px solid #000');
      expect(html).toContain('border-right: 2px solid #000');
      expect(html).toContain('color: #000');
      if (templateId === 'upi-fast-pay') {
        expect(html).toContain('CNP Mart');
        expect(html).toContain('shop@upi');
        expect(html).toContain('₹100.00');
        expect(html).toContain('<svg');
        expect(html).toContain('Scan to pay with UPI');
      }
    }
  });
});
