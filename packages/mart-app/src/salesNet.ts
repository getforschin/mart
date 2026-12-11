import type { MartSaleLine, MartSaleRow } from './types';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Legacy createSale stored MRP on lines and put the sale discount only on
 * invoice.discountTotal. Rebuild paid line nets so views/returns show ₹239
 * instead of MRP ₹400.
 */
export function enrichSaleLinesWithPaidAmounts<T extends MartSaleRow>(sale: T): T {
  const items = sale.items ?? [];
  if (items.length === 0) return sale;

  const invoiceGross = items.reduce(
    (sum, line) => sum + Number(line.unitPrice || 0) * Number(line.quantity || 0),
    0,
  );
  const invoiceDiscount = Number(sale.discountTotal) || 0;
  if (!(invoiceDiscount > 0) || !(invoiceGross > 0)) return sale;

  const needsAllocation = items.some((line) => {
    const qty = Number(line.quantity) || 0;
    const gross = round2(Number(line.unitPrice || 0) * qty);
    const net = Number(line.netAmount) || 0;
    const discPct = Number(line.discountPercent) || 0;
    const discAmt = Number(line.discountAmount) || 0;
    return discPct <= 0 && discAmt <= 0 && !(net > 0 && net < gross - 0.009);
  });
  if (!needsAllocation) return sale;

  const nextItems: MartSaleLine[] = items.map((line) => {
    const qty = Number(line.quantity) || 0;
    const unitPrice = Number(line.unitPrice) || 0;
    const gross = round2(unitPrice * qty);
    const discPct = Number(line.discountPercent) || 0;
    const discAmt = Number(line.discountAmount) || 0;
    const net = Number(line.netAmount) || 0;
    const hasLineDiscount =
      discPct > 0 || discAmt > 0 || (net > 0 && net < gross - 0.009);
    if (hasLineDiscount || !(gross > 0)) return line;

    const discountAmount = round2(invoiceDiscount * (gross / invoiceGross));
    const netAmount = round2(Math.max(0, gross - discountAmount));
    const mrp = Number(line.mrp) > 0 ? Number(line.mrp) : unitPrice;
    const paidUnit = qty > 0 ? netAmount / qty : 0;
    const discountPercent =
      mrp > 0 && paidUnit > 0 && paidUnit < mrp
        ? round2(Math.max(0, Math.min(100, ((mrp - paidUnit) / mrp) * 100)))
        : 0;

    return {
      ...line,
      discountPercent,
      discountAmount,
      netAmount,
    };
  });

  return { ...sale, items: nextItems };
}

/** Paid unit rate for sale detail / receipt rows. */
export function saleLinePaidRate(line: Pick<MartSaleLine, 'quantity' | 'unitPrice' | 'netAmount'>): number {
  const qty = Number(line.quantity) || 0;
  const net = Number(line.netAmount);
  if (qty > 0 && Number.isFinite(net) && net >= 0) return round2(net / qty);
  return Number(line.unitPrice) || 0;
}

/** Attach linkedReturnTotal / netPayable from RETURN invoices in the same set. */
export function enrichSalesWithNet<T extends MartSaleRow>(rows: T[]): T[] {
  const returnTotals = new Map<string, number>();
  for (const row of rows) {
    if (row.saleType === 'RETURN' && row.returnOfInvoiceId) {
      const prev = returnTotals.get(row.returnOfInvoiceId) ?? 0;
      returnTotals.set(row.returnOfInvoiceId, prev + Number(row.finalPayable || 0));
    }
  }
  return rows.map((row) => {
    const withPaidLines = enrichSaleLinesWithPaidAmounts(row);
    if (withPaidLines.saleType === 'RETURN') {
      return {
        ...withPaidLines,
        linkedReturnTotal: 0,
        netPayable: Number(withPaidLines.finalPayable || 0),
      };
    }
    const linked = returnTotals.get(withPaidLines.id) ?? Number(withPaidLines.linkedReturnTotal || 0);
    const finalPayable = Number(withPaidLines.finalPayable || 0);
    return {
      ...withPaidLines,
      linkedReturnTotal: linked,
      netPayable: Math.max(0, Math.round((finalPayable - linked) * 100) / 100),
    };
  });
}
