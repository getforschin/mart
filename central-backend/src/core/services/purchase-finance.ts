/** Pure purchase / supplier / expense finance helpers for unit tests. */

export type PurchasePaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID';

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computePurchasePayment(
  grandTotal: number,
  paidAmountInput: number,
): { paidAmount: number; dueAmount: number; paymentStatus: PurchasePaymentStatus } {
  const grand = round2(Math.max(0, grandTotal));
  const paidAmount = round2(Math.min(Math.max(0, paidAmountInput), grand));
  const dueAmount = round2(grand - paidAmount);
  let paymentStatus: PurchasePaymentStatus = 'UNPAID';
  if (dueAmount <= 0) paymentStatus = 'PAID';
  else if (paidAmount > 0) paymentStatus = 'PARTIAL';
  return { paidAmount, dueAmount, paymentStatus };
}

export function applySupplierPayment(
  outstandingDue: number,
  paymentAmount: number,
): { newDue: number; applied: number } {
  const due = round2(Math.max(0, outstandingDue));
  const applied = round2(Math.min(Math.max(0, paymentAmount), due));
  return { newDue: round2(due - applied), applied };
}

export function periodKeyFromDate(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function shouldPostSchedule(input: {
  dayOfMonth: number;
  asOfDay: number;
  periodKey: string;
  alreadyPostedPeriodKeys: string[];
  isActive: boolean;
  startMonth?: string | null;
  endMonth?: string | null;
}): boolean {
  if (!input.isActive) return false;
  if (input.dayOfMonth < 1 || input.dayOfMonth > 28) return false;
  if (input.asOfDay < input.dayOfMonth) return false;
  if (input.startMonth && input.periodKey < input.startMonth) return false;
  if (input.endMonth && input.periodKey > input.endMonth) return false;
  return !input.alreadyPostedPeriodKeys.includes(input.periodKey);
}

export function computeProfitLoss(input: {
  netSales: number;
  purchaseSpend: number;
  expenses: number;
  /** Cost (at purchase price) of the goods actually sold, net of returns. */
  costOfGoodsSold?: number;
}): {
  income: number;
  costs: number;
  expenses: number;
  result: number;
  costOfGoodsSold: number;
  profitOnGoodsSold: number;
} {
  const income = round2(input.netSales);
  const costs = round2(input.purchaseSpend);
  const expenses = round2(input.expenses);
  const costOfGoodsSold = round2(input.costOfGoodsSold ?? 0);
  return {
    income,
    costs,
    expenses,
    // Cash view: everything spent on buying stock counts, even stock still on the shelf.
    result: round2(income - costs - expenses),
    costOfGoodsSold,
    // Trading view: only the cost of what was actually sold counts.
    profitOnGoodsSold: round2(income - costOfGoodsSold - expenses),
  };
}

/**
 * Validates a payment to a supplier. Paying more than is owed is refused (it would silently
 * lose money on a typo) unless `strict` is false (offline sync replay: cap instead of stalling the device).
 */
export function checkSupplierPayment(
  outstandingDue: number,
  paymentAmount: number,
  strict: boolean,
): { ok: true } | { ok: false; message: string } {
  const due = round2(Math.max(0, outstandingDue));
  const amount = round2(paymentAmount);
  if (!(amount > 0)) return { ok: false, message: 'Payment amount must be greater than zero' };
  if (due <= 0) return { ok: false, message: 'Nothing to pay: this supplier has no amount due' };
  if (strict && amount > due) {
    return { ok: false, message: `Payment ${amount.toFixed(2)} is more than the amount due ${due.toFixed(2)}` };
  }
  return { ok: true };
}
