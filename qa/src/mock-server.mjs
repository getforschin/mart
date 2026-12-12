// A tiny, deliberately simple implementation of the Mart API subset, built from the
// requirements. Its only job is to prove the QA harness itself:
//   - with no bugs injected the whole suite must PASS
//   - with a bug injected the suite must FAIL
// (If a harness cannot fail, a green run means nothing.)

import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const money = (n) => (Math.round(n * 100) / 100).toFixed(2);
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export const BUGS = [
  'oversell', // sale allowed beyond stock
  'return-no-stock', // return does not put stock back
  'payment-ignored', // supplier payment does not reduce due
  'paid-ignored', // paid-at-purchase ignored, whole invoice is due
  'lot-merge', // different cost merges into existing batch
  'pnl-expenses-missed', // expenses left out of P&L
  'pnl-return-ignored', // returns not deducted from income
  'pnl-sales-missed', // sales never reach P&L income (a real bug the first live run found)
  'over-return', // can return more than sold
  'ledger-mismatch', // supplier ledger screen shows wrong due
  'dump-no-stock', // dump does not reduce stock
  'discount-ignored', // bill discount not applied
  'credit-no-due', // credit sale does not raise customer due
  'credit-return-no-due', // return does not lower customer due
  'transfer-keeps-source', // transfer adds at destination but does not remove at source
  'transfer-oversend', // transfer allowed beyond stock
  'correct-wrong', // recount sets the wrong number
  'sync-double-apply', // a re-sent batch is applied again
  'pull-no-suppliers', // pull does not include suppliers (the original purchases bug)
  'full-return-double', // a fully returned sale drops out of income AND its return is subtracted (real bug found by random days)
  'overpay-accepted', // paying a supplier more than is due is silently capped instead of refused
  'profit-is-cash', // 'profit on goods sold' just repeats the cash result (stock bought counted as cost)
  'cogs-returns-ignored', // returned goods are not taken back out of cost of goods sold
  'dash-today-zero', // dashboard 'today' never matches any sale (real bug found in the live run)
  'reports-supplier-due', // reports summary ignores supplier payments
];

export function startMock({ bug = null, port = 0 } = {}) {
  const user = { id: randomUUID(), email: 'qa@mock', username: 'admin', fullName: 'QA', role: 'ADMIN', tenantId: 't' };
  const facilities = [
    { id: '00000000-0000-0000-0000-000000000002', name: 'Store', type: 'RETAIL_STORE' },
    { id: '00000000-0000-0000-0000-000000000003', name: 'Warehouse', type: 'WAREHOUSE' },
  ];
  const products = new Map();
  const suppliers = new Map();
  const customers = new Map();
  const lots = new Map(); // lotId -> { id, productId, cost, mrp, qty: { facilityId: n } }
  const movements = [];
  const purchases = [];
  const sales = new Map();
  const expenses = [];

  const qty = (l, f) => l.qty[f] ?? 0;
  const lotFor = (productId, cost, mrp) => {
    for (const l of lots.values()) {
      if (l.productId !== productId) continue;
      if (bug === 'lot-merge') return l;
      if (r2(l.cost) === r2(cost) && r2(l.mrp) === r2(mrp)) return l;
    }
    const l = { id: randomUUID(), productId, cost, mrp, qty: {} };
    lots.set(l.id, l);
    return l;
  };
  const seenEvents = new Set();
  const doPurchase = (body) => {
    const total = r2(body.items.reduce((s, i) => s + i.quantity * i.purchaseRate, 0));
    const paid = bug === 'paid-ignored' ? 0 : r2(Math.min(Math.max(body.paidAmount ?? 0, 0), total));
    const due = r2(total - paid);
    for (const i of body.items) {
      const lot = lotFor(i.productId, i.purchaseRate, i.mrp);
      lot.qty[body.facilityId] = qty(lot, body.facilityId) + i.quantity;
      mv(body.facilityId, lot, 'PURCHASE', i.quantity);
    }
    const sp = suppliers.get(body.supplierId);
    sp.outstandingDue = r2(sp.outstandingDue + due);
    const rec = {
      id: randomUUID(),
      supplierId: body.supplierId,
      grandTotal: money(total),
      paidAmount: money(paid),
      dueAmount: due,
      paymentStatus: paid >= total ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID',
      invoiceDate: body.invoiceDate,
    };
    purchases.push(rec);
    return rec;
  };
  const send = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const fail = (res, status, msg) => send(res, status, { success: false, message: msg });
  const mv = (f, l, type, q) => movements.push({ facilityId: f, productId: l.productId, lotId: l.id, movementType: type, quantity: String(q) });

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    let body = {};
    if (req.method !== 'GET') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      try {
        body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
      } catch {
        return fail(res, 400, 'bad json');
      }
    }
    const m = (re) => p.match(re);

    if (p === '/api/v1/auth/login') return send(res, 200, { token: 'mock', user });
    if (p === '/api/v1/catalog/facilities') return send(res, 200, facilities);

    if (p === '/api/v1/parties/customers' && req.method === 'POST') {
      const c = { id: randomUUID(), name: body.name, mobile: body.mobile, outstandingDue: 0 };
      customers.set(c.id, c);
      return send(res, 201, { ...c, outstandingDue: money(0) });
    }
    if (p === '/api/v1/parties/customers' && req.method === 'GET')
      return send(res, 200, [...customers.values()].map((c) => ({ ...c, outstandingDue: money(c.outstandingDue) })));

    if (p === '/api/v1/parties/suppliers' && req.method === 'POST') {
      const s = { id: randomUUID(), name: body.name, outstandingDue: 0 };
      suppliers.set(s.id, s);
      return send(res, 201, { ...s, outstandingDue: money(0) });
    }
    if (p === '/api/v1/parties/suppliers' && req.method === 'GET')
      return send(res, 200, [...suppliers.values()].map((s) => ({ ...s, outstandingDue: money(s.outstandingDue) })));

    let mm = m(/^\/api\/v1\/parties\/suppliers\/([^/]+)\/payments$/);
    if (mm && req.method === 'POST') {
      const s = suppliers.get(mm[1]);
      if (!s) return fail(res, 404, 'Supplier not found');
      const applied = r2(Math.min(body.amount, s.outstandingDue));
      if (applied <= 0) return fail(res, 400, 'Nothing to pay');
      if (bug !== 'overpay-accepted' && body.amount > s.outstandingDue) return fail(res, 400, 'Payment is more than the amount due');
      if (bug !== 'payment-ignored') s.outstandingDue = r2(s.outstandingDue - applied);
      return send(res, 201, { supplier: { ...s, outstandingDue: money(s.outstandingDue) }, entry: {} });
    }
    mm = m(/^\/api\/v1\/parties\/suppliers\/([^/]+)\/ledger$/);
    if (mm) {
      const s = suppliers.get(mm[1]);
      const due = bug === 'ledger-mismatch' ? s.outstandingDue + 1 : s.outstandingDue;
      return send(res, 200, {
        supplier: s,
        outstandingDue: due,
        purchases: purchases.filter((x) => x.supplierId === s.id).map((x) => ({ ...x, dueAmount: money(x.dueAmount) })),
        entries: [],
      });
    }

    if (p === '/api/v1/catalog/products' && req.method === 'POST') {
      const prod = { id: randomUUID(), ...body };
      products.set(prod.id, prod);
      return send(res, 201, prod);
    }

    if (p === '/api/v1/purchases' && req.method === 'POST') {
      const rec = doPurchase(body);
      return send(res, 201, { ...rec, dueAmount: money(rec.dueAmount) });
    }

    if (p === '/api/v1/sync/push' && req.method === 'POST') {
      let accepted = 0;
      let duplicate = 0;
      const once = (id, fn) => {
        if (seenEvents.has(id) && bug !== 'sync-double-apply') {
          duplicate += 1;
          return;
        }
        seenEvents.add(id);
        accepted += 1;
        fn();
      };
      for (const x of body.suppliers ?? []) once(x.id, () => suppliers.set(x.id, { id: x.id, name: x.name, outstandingDue: 0 }));
      for (const x of body.purchases ?? []) once(x.id, () => doPurchase(x));
      for (const x of body.supplierPayments ?? []) once(x.id, () => {
        const sp = suppliers.get(x.supplierId);
        sp.outstandingDue = r2(sp.outstandingDue - Math.min(x.amount, sp.outstandingDue));
      });
      for (const x of body.expenses ?? []) once(x.id, () => expenses.push(Number(x.amount)));
      for (const x of body.invoices ?? []) once(x.id, () => {
        for (const i of x.items) {
          const l = lots.get(i.lotId);
          l.qty[x.facilityId] = qty(l, x.facilityId) - i.quantity;
          mv(x.facilityId, l, 'SALE', i.quantity);
        }
        const cost = x.items.reduce((a, i) => a + i.quantity * lots.get(i.lotId).cost, 0);
        sales.set(x.id, { id: x.id, saleType: 'CASH_SALE', finalPayable: money(x.finalPayable), soldQty: 0, returnedQty: 0, discount: 0, cost });
      });
      return send(res, 200, { processedCount: accepted + duplicate, acceptedCount: accepted, duplicateCount: duplicate, rejectedCount: 0, results: [] });
    }

    if (p === '/api/v1/sync/pull' && req.method === 'POST') {
      return send(res, 200, {
        pulledAt: new Date().toISOString(),
        customers: [],
        suppliers: bug === 'pull-no-suppliers' ? undefined : [...suppliers.values()].map((x) => ({ ...x, outstandingDue: Number(x.outstandingDue) })),
        lots: [...lots.values()]
          .filter((l) => body.facilityId in l.qty)
          .map((l) => ({ id: l.id, productId: l.productId, quantityOnHand: qty(l, body.facilityId), facilityId: body.facilityId })),
      });
    }

    if (p === '/api/v1/stock' && req.method === 'GET') {
      const f = url.searchParams.get('facilityId');
      return send(
        res,
        200,
        [...lots.values()]
          .filter((l) => f in l.qty)
          .map((l) => ({
            lotId: l.id,
            productId: l.productId,
            quantityOnHand: String(qty(l, f)),
            costPrice: money(l.cost),
            mrp: money(l.mrp),
            facilityId: f,
          })),
      );
    }
    if (p === '/api/v1/stock/movements') return send(res, 200, movements);

    if (p === '/api/v1/stock/dump' && req.method === 'POST') {
      const l = lots.get(body.lotId);
      if (!l || qty(l, body.facilityId) < body.quantity) return fail(res, 400, 'Insufficient stock to dump');
      if (bug !== 'dump-no-stock') l.qty[body.facilityId] -= body.quantity;
      mv(body.facilityId, l, 'DUMP', body.quantity);
      return send(res, 201, {});
    }

    if (p === '/api/v1/stock/transfers' && req.method === 'POST') {
      const l = lots.get(body.lotId);
      if (!l) return fail(res, 400, 'no lot');
      if (bug !== 'transfer-oversend' && qty(l, body.fromFacilityId) < body.quantity) return fail(res, 400, 'Insufficient stock for transfer');
      if (bug !== 'transfer-keeps-source') l.qty[body.fromFacilityId] = qty(l, body.fromFacilityId) - body.quantity;
      l.qty[body.toFacilityId] = qty(l, body.toFacilityId) + body.quantity;
      mv(body.fromFacilityId, l, 'TRANSFER_OUT', body.quantity);
      mv(body.toFacilityId, l, 'TRANSFER_IN', body.quantity);
      return send(res, 201, { id: randomUUID(), status: 'RECEIVED' });
    }

    if (p === '/api/v1/stock/correct' && req.method === 'POST') {
      const l = lots.get(body.lotId);
      if (!l || !(body.facilityId in l.qty)) return fail(res, 404, 'Stock row not found');
      const target = bug === 'correct-wrong' ? body.newQuantity + 1 : body.newQuantity;
      const delta = target - qty(l, body.facilityId);
      l.qty[body.facilityId] = target;
      mv(body.facilityId, l, 'CORRECTION', delta);
      return send(res, 201, {});
    }

    if (p === '/api/v1/sales' && req.method === 'POST') {
      const isReturn = body.saleType === 'RETURN';
      const isCredit = body.saleType === 'CREDIT_SALE';
      for (const i of body.items) {
        const l = lots.get(i.lotId);
        if (!l) return fail(res, 400, 'No stock row');
        if (!isReturn && bug !== 'oversell' && qty(l, body.facilityId) < i.quantity) return fail(res, 400, 'Insufficient stock');
        if (isReturn && bug !== 'over-return') {
          const orig = sales.get(body.returnOfInvoiceId);
          if (!orig || orig.returnedQty + i.quantity > orig.soldQty) return fail(res, 400, 'Return exceeds sold quantity');
        }
      }
      let total = 0;
      let cost = 0;
      for (const i of body.items) {
        const l = lots.get(i.lotId);
        total += i.quantity * i.unitPrice;
        cost += i.quantity * l.cost;
        if (isReturn) {
          if (bug !== 'return-no-stock') l.qty[body.facilityId] = qty(l, body.facilityId) + i.quantity;
          sales.get(body.returnOfInvoiceId).returnedQty += i.quantity;
        } else l.qty[body.facilityId] = qty(l, body.facilityId) - i.quantity;
        mv(body.facilityId, l, isReturn ? 'RETURN' : 'SALE', i.quantity);
      }
      if (bug !== 'discount-ignored') total = Math.max(0, total - (body.discountTotal ?? 0));
      total = r2(total);
      const cust = body.customerId ? customers.get(body.customerId) : null;
      if (isCredit && cust && bug !== 'credit-no-due') cust.outstandingDue = r2(cust.outstandingDue + total);
      if (isReturn && cust && bug !== 'credit-return-no-due') cust.outstandingDue = r2(Math.max(0, cust.outstandingDue - total));
      const id = randomUUID();
      const rec = {
        id,
        saleType: body.saleType ?? 'CASH_SALE',
        finalPayable: money(total),
        soldQty: body.items.reduce((s, i) => s + i.quantity, 0),
        returnedQty: 0,
        cost,
        discount: bug === 'discount-ignored' ? 0 : Math.min(body.discountTotal ?? 0, body.items.reduce((a, i) => a + i.quantity * i.unitPrice, 0)),
      };
      sales.set(id, rec);
      return send(res, 201, { id, finalPayable: money(total) });
    }

    if (p === '/api/v1/dashboard') {
      let net = 0;
      let disc = 0;
      for (const x of sales.values()) {
        net += x.saleType === 'RETURN' ? -Number(x.finalPayable) : Number(x.finalPayable);
        if (x.saleType !== 'RETURN') disc += x.discount ?? 0;
      }
      let stockValue = 0;
      for (const l of lots.values()) for (const q of Object.values(l.qty)) stockValue += q * l.cost;
      return send(res, 200, {
        todayNetSales: bug === 'dash-today-zero' ? 0 : net,
        purchaseTotal: purchases.reduce((a, x) => a + Number(x.grandTotal), 0),
        discountTotalToday: disc,
        stockValueAtCost: stockValue,
      });
    }
    if (p === '/api/v1/reports') {
      let net = 0;
      for (const x of sales.values()) net += x.saleType === 'RETURN' ? -Number(x.finalPayable) : Number(x.finalPayable);
      const supDue = bug === 'reports-supplier-due' ? purchases.reduce((a, x) => a + x.dueAmount, 0) : [...suppliers.values()].reduce((a, x) => a + x.outstandingDue, 0);
      return send(res, 200, {
        summary: {
          saleTotal: net,
          purchaseTotal: purchases.reduce((a, x) => a + Number(x.grandTotal), 0),
          expenseTotal: expenses.reduce((a, x) => a + x, 0),
          customerDue: [...customers.values()].reduce((a, x) => a + x.outstandingDue, 0),
          supplierDue: supDue,
        },
      });
    }

    if (p === '/api/v1/expenses' && req.method === 'POST') {
      expenses.push(Number(body.amount));
      return send(res, 201, {});
    }
    if (p === '/api/v1/expenses/profit-loss') {
      let income = 0;
      if (bug !== 'pnl-sales-missed')
        for (const s of sales.values()) {
          if (s.saleType === 'RETURN') income -= bug === 'pnl-return-ignored' ? 0 : Number(s.finalPayable);
          else if (bug === 'full-return-double' && s.soldQty > 0 && s.returnedQty >= s.soldQty) continue;
          else income += Number(s.finalPayable);
        }
      const costs = purchases.reduce((s, x) => s + Number(x.grandTotal), 0);
      const exp = bug === 'pnl-expenses-missed' ? 0 : expenses.reduce((s, x) => s + x, 0);
      let cogs = 0;
      for (const s of sales.values()) {
        if (s.saleType === 'RETURN') cogs -= bug === 'cogs-returns-ignored' ? 0 : s.cost;
        else cogs += s.cost;
      }
      const result = income - costs - exp;
      return send(res, 200, {
        income: money(income),
        costs: money(costs),
        expenses: money(exp),
        result: money(result),
        costOfGoodsSold: money(cogs),
        profitOnGoodsSold: money(bug === 'profit-is-cash' ? result : income - cogs - exp),
      });
    }

    fail(res, 404, `mock: no route ${req.method} ${p}`);
  });

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      resolve({ port: server.address().port, close: () => new Promise((r) => server.close(r)) });
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bug = process.argv[2] || null;
  const { port } = await startMock({ bug, port: 3999 });
  console.log(`mock Mart API on http://127.0.0.1:${port} (bug=${bug})`);
}
