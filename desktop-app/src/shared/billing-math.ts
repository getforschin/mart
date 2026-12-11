/** Pure billing math — tax-off policy (taxTotal always 0). Safe for unit tests. */

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface BillingLineInput {
  unitPrice: number;
  quantity: number;
  discountPercent?: number;
  discountAmount?: number;
}

export interface BillingTotalsInput {
  items: BillingLineInput[];
  billDiscountPercent?: number;
  billDiscountAmount?: number;
  roundOff?: number;
}

export interface BillingTotals {
  subtotal: number;
  lineDiscountTotal: number;
  billDiscount: number;
  discountTotal: number;
  taxTotal: number;
  taxableValue: number;
  grossSale: number;
  roundOff: number;
  finalPayable: number;
}

/** Prefill Disc % from catalog MRP vs sale price gap. */
export function discountPercentFromMrpSale(mrp: number, saleRate: number): number {
  const base = Number(mrp) || 0;
  if (base <= 0) return 0;
  const sale = Number(saleRate) || 0;
  if (sale <= 0 || sale >= base) return 0;
  return round2(Math.max(0, Math.min(100, ((base - sale) / base) * 100)));
}

export interface ReturnLinePricingInput {
  mrp: number;
  unitPrice: number;
  quantitySold: number;
  discountPercent?: number;
  discountAmount?: number;
  netAmount?: number;
}

/**
 * Build return cart pricing from a sold line.
 * Prefer stored paid amount (net / line discount) over raw MRP.
 */
export function resolveReturnLinePricing(input: ReturnLinePricingInput): {
  mrp: number;
  unitPrice: number;
  discountPercent: number;
} {
  const mrp = Number(input.mrp) > 0 ? Number(input.mrp) : Number(input.unitPrice) || 0;
  const qty = Math.max(1, Number(input.quantitySold) || 1);
  const explicitPercent = Number(input.discountPercent) || 0;
  if (explicitPercent > 0) {
    return { mrp, unitPrice: mrp, discountPercent: round2(explicitPercent) };
  }

  const discountAmount = Number(input.discountAmount) || 0;
  if (discountAmount > 0) {
    const paidUnit = round2(Math.max(0, mrp * qty - discountAmount) / qty);
    return {
      mrp,
      unitPrice: mrp,
      discountPercent: discountPercentFromMrpSale(mrp, paidUnit),
    };
  }

  const netAmount = Number(input.netAmount);
  if (Number.isFinite(netAmount) && netAmount > 0) {
    const paidUnit = round2(netAmount / qty);
    const inferred = discountPercentFromMrpSale(mrp, paidUnit);
    if (inferred > 0) {
      return { mrp, unitPrice: mrp, discountPercent: inferred };
    }
  }

  const fromUnit = discountPercentFromMrpSale(mrp, Number(input.unitPrice) || 0);
  return { mrp, unitPrice: mrp, discountPercent: fromUnit };
}

/**
 * For legacy invoices that stored MRP lines + header discountTotal only,
 * allocate invoice discount by line gross so returns refund the paid price.
 */
export function allocateInvoiceDiscountToLine(args: {
  unitPrice: number;
  quantity: number;
  mrp?: number;
  discountPercent?: number;
  discountAmount?: number;
  netAmount?: number;
  invoiceGross: number;
  invoiceDiscountTotal: number;
}): { discountPercent: number; discountAmount: number; netAmount: number } {
  const qty = Math.max(0, Number(args.quantity) || 0);
  const unitPrice = Number(args.unitPrice) || 0;
  const lineGross = round2(unitPrice * qty);
  const mrp = Number(args.mrp) > 0 ? Number(args.mrp) : unitPrice;
  const explicitPercent = Number(args.discountPercent) || 0;
  const explicitAmount = Number(args.discountAmount) || 0;
  const storedNet = Number(args.netAmount);

  const hasLineDiscount =
    explicitPercent > 0 ||
    explicitAmount > 0 ||
    (Number.isFinite(storedNet) && storedNet > 0 && storedNet < lineGross - 0.009);

  if (hasLineDiscount) {
    const discountAmount =
      explicitAmount > 0
        ? round2(explicitAmount)
        : explicitPercent > 0
          ? lineDiscountAmount(unitPrice, qty, explicitPercent)
          : round2(Math.max(0, lineGross - storedNet));
    const netAmount =
      Number.isFinite(storedNet) && storedNet > 0
        ? round2(storedNet)
        : round2(Math.max(0, lineGross - discountAmount));
    const discountPercent =
      explicitPercent > 0
        ? round2(explicitPercent)
        : discountPercentFromMrpSale(mrp, qty > 0 ? netAmount / qty : 0);
    return { discountPercent, discountAmount, netAmount };
  }

  const invoiceGross = Number(args.invoiceGross) || 0;
  const invoiceDiscount = Number(args.invoiceDiscountTotal) || 0;
  if (invoiceDiscount > 0 && invoiceGross > 0 && lineGross > 0) {
    const discountAmount = round2(invoiceDiscount * (lineGross / invoiceGross));
    const netAmount = round2(Math.max(0, lineGross - discountAmount));
    return {
      discountPercent: discountPercentFromMrpSale(mrp, qty > 0 ? netAmount / qty : 0),
      discountAmount,
      netAmount,
    };
  }

  return {
    discountPercent: 0,
    discountAmount: 0,
    netAmount: Number.isFinite(storedNet) && storedNet > 0 ? round2(storedNet) : lineGross,
  };
}

export function lineDiscountAmount(unitPrice: number, quantity: number, discountPercent: number): number {
  const lineSale = round2(unitPrice * quantity);
  return round2((lineSale * Math.max(0, Math.min(100, discountPercent || 0))) / 100);
}

export function recalcLineNet(unitPrice: number, quantity: number, discountPercent: number): {
  discountAmount: number;
  netAmount: number;
  calculatedTax: number;
} {
  const qty = Math.max(1, Math.floor(quantity) || 1);
  const lineSale = round2(unitPrice * qty);
  const discountAmount = lineDiscountAmount(unitPrice, qty, discountPercent);
  return {
    discountAmount,
    netAmount: round2(lineSale - discountAmount),
    calculatedTax: 0,
  };
}

export function computeInvoiceTotals(input: BillingTotalsInput): BillingTotals {
  const subtotal = round2(
    input.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
  );
  const lineDiscountTotal = round2(
    input.items.reduce((sum, item) => {
      if (item.discountAmount != null && item.discountAmount > 0) {
        return sum + item.discountAmount;
      }
      return sum + lineDiscountAmount(item.unitPrice, item.quantity, item.discountPercent ?? 0);
    }, 0),
  );
  const billDiscount =
    (input.billDiscountAmount ?? 0) > 0
      ? round2(input.billDiscountAmount ?? 0)
      : round2((subtotal * (input.billDiscountPercent ?? 0)) / 100);
  const discountTotal = round2(lineDiscountTotal + billDiscount);
  const taxTotal = 0;
  const taxableValue = round2(Math.max(subtotal - discountTotal, 0));
  const grossSale = taxableValue;
  const roundOff = round2(input.roundOff ?? 0);
  const finalPayable = round2(Math.max(grossSale + roundOff, 0));
  return {
    subtotal,
    lineDiscountTotal,
    billDiscount,
    discountTotal,
    taxTotal,
    taxableValue,
    grossSale,
    roundOff,
    finalPayable,
  };
}

export function computeChangeDue(finalPayable: number, amountTendered: number | null | undefined): number {
  if (amountTendered == null || amountTendered <= 0) return 0;
  return round2(Math.max(amountTendered - finalPayable, 0));
}

export function stockDeltaForSaleType(saleType: string, quantity: number): number {
  // RETURN restocks (+); sales decrement (−)
  if (saleType === 'RETURN') return Math.abs(quantity);
  return -Math.abs(quantity);
}
