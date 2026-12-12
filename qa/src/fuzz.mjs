// Random shop-day generator. Builds valid sequences of purchases, sales, returns, payments,
// expenses and write-offs from a seed, so any failure can be replayed with the same seed.
// The reference ledger is both the planner (keeps quantities valid) and the oracle.

import { Ledger, lotKey } from './ledger.mjs';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateScenario(seed, index, nSteps = 14) {
  const rnd = mulberry32(seed * 1000 + index);
  const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

  const mrp = 100;
  const items = ['X', 'Y'];
  const suppliers = ['A', 'B'];
  const plan = new Ledger();
  const steps = [];
  const sales = []; // { ref, item, key, price, left }
  let saleNo = 0;

  const lotsWithStock = (item) => Object.entries(plan.lotQtys(item)).filter(([, q]) => q > 0);

  for (let i = 0; i < nSteps; i += 1) {
    const roll = rnd();
    if (roll < 0.34 || i < 2) {
      const item = pick(items);
      const rate = pick([40, 45, 50]);
      const qty = int(1, 20);
      const total = qty * rate;
      const paid = pick([0, 0, Math.floor(total / 2), total, total + 10]);
      const supplier = pick(suppliers);
      plan.purchase({ supplier, item, qty, rate, mrp, paid });
      steps.push({ purchase: { supplier, item, qty, rate, paid } });
    } else if (roll < 0.62) {
      const item = pick(items);
      const lots = lotsWithStock(item);
      if (!lots.length) continue;
      const [key, have] = pick(lots);
      const qty = int(1, Math.min(have, 8));
      const price = pick([60, 80, 100]);
      const ref = `S${(saleNo += 1)}`;
      plan.sale({ item, qty, price, lotKey: key });
      steps.push({ sale: { item, qty, price, lot: key, ref } });
      sales.push({ ref, item, key, price, left: qty });
    } else if (roll < 0.74) {
      const open = sales.filter((s) => s.left > 0);
      if (!open.length) continue;
      const s = pick(open);
      const qty = int(1, s.left);
      plan.saleReturn({ item: s.item, qty, price: s.price, lotKey: s.key });
      s.left -= qty;
      steps.push({ return: { of: s.ref, item: s.item, qty } });
    } else if (roll < 0.86) {
      const sup = pick(suppliers);
      const due = plan.due(sup);
      if (due <= 1) continue;
      const amount = Math.max(1, Math.floor(due / 2));
      plan.paySupplier({ supplier: sup, amount });
      steps.push({ pay_supplier: { supplier: sup, amount } });
    } else if (roll < 0.93) {
      const amount = int(5, 120);
      plan.addExpense(amount);
      steps.push({ expense: { amount } });
    } else {
      const item = pick(items);
      const lots = lotsWithStock(item);
      if (!lots.length) continue;
      const [key, have] = pick(lots);
      const qty = int(1, Math.min(have, 4));
      plan.dump({ item, qty, lotKey: key });
      steps.push({ dump: { item, qty, lot: key } });
    }
  }

  return {
    id: `FZ-${seed}-${index}`,
    title: `Random shop day (seed ${seed}, #${index}, ${steps.length} steps)`,
    area: 'fuzz',
    reqs: ['PUR-001', 'PUR-002', 'STK-001', 'STK-002', 'STK-003', 'STK-004', 'STK-005', 'STK-006', 'SUP-001', 'SUP-002', 'PNL-001', 'INV-001', 'INV-002', 'DSH-001', 'DSH-002', 'DSH-003'],
    setup: { suppliers, items: Object.fromEntries(items.map((n) => [n, { mrp, saleRate: mrp }])) },
    steps,
    expect: {},
  };
}

export { lotKey };
