import type { MartSaleRow } from './types';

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
    if (row.saleType === 'RETURN') {
      return {
        ...row,
        linkedReturnTotal: 0,
        netPayable: Number(row.finalPayable || 0),
      };
    }
    const linked = returnTotals.get(row.id) ?? Number(row.linkedReturnTotal || 0);
    const finalPayable = Number(row.finalPayable || 0);
    return {
      ...row,
      linkedReturnTotal: linked,
      netPayable: Math.max(0, Math.round((finalPayable - linked) * 100) / 100),
    };
  });
}
