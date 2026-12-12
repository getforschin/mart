// Reference ledger: an independent re-statement of the shop's bookkeeping rules.
// It is written from the requirements (see requirements/*.yaml), NOT from app code.
// Every step the runner performs is also applied here; the app must agree with it.

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** A "lot" is identified by its purchase cost and printed MRP (requirement STK-006). */
export const lotKey = (rate, mrp) => `${round2(rate)}|${round2(mrp)}`;

export class Ledger {
  constructor() {
    this.lots = new Map(); // item -> Map(lotKey -> { qty, cost, mrp })
    this.supplierDue = new Map(); // supplier -> due
    this.purchaseSpend = 0;
    this.netSales = 0;
    this.cogs = 0; // cost of goods actually sold (net of returns)
    this.expenses = 0;
    this.writtenOffCost = 0;
    this.elsewhere = new Map(); // item -> Map(lotKey -> qty) at the second facility
    this.customerDue = new Map(); // customer -> due
    this.discountsGiven = 0; // bill discounts on sales (not returns)
  }

  totalSupplierDue() {
    let t = 0;
    for (const v of this.supplierDue.values()) t += v;
    return round2(t);
  }

  totalCustomerDue() {
    let t = 0;
    for (const v of this.customerDue.values()) t += v;
    return round2(t);
  }

  /** Cost value of all stock held, at every facility. */
  stockValueAtCost() {
    let v = 0;
    for (const lots of this.lots.values()) for (const l of lots.values()) v += l.qty * l.cost;
    for (const [item, byKey] of this.elsewhere) {
      for (const [k, q] of byKey) v += q * this.lots.get(item).get(k).cost;
    }
    return round2(v);
  }

  customer(name) {
    return round2(this.customerDue.get(name) ?? 0);
  }

  elsewhereQty(item) {
    let q = 0;
    for (const v of (this.elsewhere.get(item) ?? new Map()).values()) q += v;
    return q;
  }

  elsewhereLots(item) {
    return Object.fromEntries(this.elsewhere.get(item) ?? []);
  }

  /** Move stock between two facilities. Total across facilities never changes. */
  transfer({ item, qty, lotKey: key }) {
    const lot = this._lots(item).get(key);
    if (!lot || lot.qty < qty) throw new Error('Ledger: transfer exceeds lot stock');
    lot.qty -= qty;
    if (!this.elsewhere.has(item)) this.elsewhere.set(item, new Map());
    const m = this.elsewhere.get(item);
    m.set(key, (m.get(key) ?? 0) + qty);
  }

  /** Counted quantity replaces the book quantity. */
  correct({ item, newQty, lotKey: key }) {
    this._lots(item).get(key).qty = newQty;
  }

  _lots(item) {
    if (!this.lots.has(item)) this.lots.set(item, new Map());
    return this.lots.get(item);
  }

  stockQty(item) {
    let q = 0;
    for (const l of this._lots(item).values()) q += l.qty;
    return q;
  }

  lotQtys(item) {
    const out = {};
    for (const [k, l] of this._lots(item)) out[k] = l.qty;
    return out;
  }

  due(supplier) {
    return round2(this.supplierDue.get(supplier) ?? 0);
  }

  /** Purchase: stock up, supplier owes (total - paid). Paid can never exceed total. */
  purchase({ supplier, item, qty, rate, mrp, paid = 0 }) {
    const total = round2(qty * rate);
    const paidApplied = round2(Math.min(Math.max(paid, 0), total));
    const dueAdded = round2(total - paidApplied);
    const k = lotKey(rate, mrp);
    const lots = this._lots(item);
    const lot = lots.get(k) ?? { qty: 0, cost: rate, mrp };
    lot.qty += qty;
    lots.set(k, lot);
    this.supplierDue.set(supplier, round2(this.due(supplier) + dueAdded));
    this.purchaseSpend = round2(this.purchaseSpend + total);
    return {
      grandTotal: total,
      paidAmount: paidApplied,
      dueAmount: dueAdded,
      paymentStatus: paidApplied >= total ? 'PAID' : paidApplied > 0 ? 'PARTIAL' : 'UNPAID',
      lotKey: k,
    };
  }

  /** Which lot a sale draws from. If several lots hold stock the scenario must say which. */
  resolveLot(item, qty, explicitKey) {
    const lots = this._lots(item);
    if (explicitKey) {
      if (!lots.has(explicitKey)) throw new Error(`Ledger: ${item} has no lot ${explicitKey}`);
      return explicitKey;
    }
    const withStock = [...lots.entries()].filter(([, l]) => l.qty > 0);
    if (withStock.length === 1) return withStock[0][0];
    const enough = withStock.filter(([, l]) => l.qty >= qty);
    if (enough.length === 1) return enough[0][0];
    throw new Error(
      `Ledger: ${item} has ${withStock.length} lots in stock; scenario must give lot "<rate>|<mrp>" explicitly`,
    );
  }

  canSell(item, qty, key) {
    return (this._lots(item).get(key)?.qty ?? 0) >= qty;
  }

  sale({ item, qty, price, lotKey: key, discount = 0, customer = null, credit = false }) {
    const lot = this._lots(item).get(key);
    if (!lot || lot.qty < qty) throw new Error('Ledger: sale exceeds lot stock (use expect_error for this)');
    lot.qty -= qty;
    const total = round2(Math.max(0, qty * price - discount));
    this.discountsGiven = round2(this.discountsGiven + Math.min(discount, qty * price));
    if (credit && customer) this.customerDue.set(customer, round2(this.customer(customer) + total));
    this.netSales = round2(this.netSales + total);
    this.cogs = round2(this.cogs + qty * lot.cost);
    return { finalPayable: total };
  }

  saleReturn({ item, qty, price, lotKey: key, customer = null }) {
    const lot = this._lots(item).get(key);
    lot.qty += qty;
    const total = round2(qty * price);
    // Refund on a customer's account reduces what they owe, but never below zero (CUS-002).
    if (customer) this.customerDue.set(customer, round2(Math.max(0, this.customer(customer) - total)));
    this.netSales = round2(this.netSales - total);
    this.cogs = round2(this.cogs - qty * lot.cost);
    return { finalPayable: total };
  }

  /** Pays a supplier. Returns how much was applied (0 when nothing owed). */
  paySupplier({ supplier, amount }) {
    const applied = round2(Math.min(amount, this.due(supplier)));
    this.supplierDue.set(supplier, round2(this.due(supplier) - applied));
    return applied;
  }

  addExpense(amount) {
    this.expenses = round2(this.expenses + amount);
  }

  dump({ item, qty, lotKey: key }) {
    const lot = this._lots(item).get(key);
    lot.qty -= qty;
    this.writtenOffCost = round2(this.writtenOffCost + qty * lot.cost);
  }

  /** What the P&L report must show (requirement PNL-001). */
  pnl() {
    const income = this.netSales;
    const costs = this.purchaseSpend;
    return { income, costs, expenses: this.expenses, result: round2(income - costs - this.expenses) };
  }

  /** Profit on goods actually sold (requirement PNL-010, owner decision pending). */
  profitOnSales() {
    return round2(this.netSales - this.cogs - this.expenses);
  }
}
