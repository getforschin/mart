import type { PrintReceiptInput } from './printReceipt';
import type { MartSaleRow } from './types';

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Rebuilds a printable receipt from a saved sale (used for reprinting past invoices). */
export function buildReceiptInputFromSale(sale: MartSaleRow, shopName?: string): PrintReceiptInput {
  const lines = sale.items ?? [];
  const totalMrp = round2(
    lines.reduce((sum, line) => sum + (Number(line.mrp) || Number(line.unitPrice) || 0) * (Number(line.quantity) || 0), 0),
  );
  const totalSale = round2(lines.reduce((sum, line) => sum + (Number(line.netAmount) || 0), 0));
  return {
    shopName,
    invoiceNumber: sale.invoiceNumber ?? sale.id.slice(0, 8),
    createdAt: sale.createdAt,
    customerName: sale.customerName ?? 'Customer',
    customerMobile: sale.customerMobile,
    cashierName: sale.cashierName,
    saleType: sale.saleType,
    paymentChannel: sale.paymentChannel,
    items: lines.map((line) => ({
      productName: line.productName || line.productId.slice(0, 8),
      quantity: line.quantity,
      netAmount: line.netAmount,
      mrp: line.mrp,
      discountAmount: line.discountAmount,
      discountPercent: line.discountPercent,
      barcode: line.barcode,
      batchNumber: line.batchNumber,
    })),
    totalMrp,
    subtotal: totalSale,
    discountAmount: round2(Math.max(0, totalMrp - totalSale)),
    netPay: Number(sale.finalPayable) || 0,
    roundOff: sale.roundOff,
    amountTendered: sale.amountTendered,
    changeDue: sale.changeDue,
  };
}
