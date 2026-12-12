// Scenario runner. Executes business stories through the public API, mirrors every step
// in the reference ledger, then compares the app's numbers with (a) the hand-calculated
// `expect:` block of the scenario and (b) the ledger, plus always-true invariants.

import { randomUUID } from 'node:crypto';
import { ApiError } from './client.mjs';
import { Ledger, lotKey, round2 } from './ledger.mjs';

const TOL = 0.01;
const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));
const isoDate = (d) => d.toISOString().slice(0, 10);
const localDate = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

function same(expected, actual) {
  if (typeof expected === 'number') return Math.abs(expected - num(actual)) <= TOL;
  return expected === actual;
}

export async function runScenario(api, cfg, scenario, runId) {
  const checks = [];
  const notes = [];
  const reqs = scenario.reqs ?? [];
  const ledger = new Ledger();
  const tag = `QA-${runId}-${scenario.id}`;
  const ids = { suppliers: {}, items: {}, sales: {}, itemMeta: {}, customers: {} };
  let otherFacilityId = null;
  const outbox = { suppliers: [], purchases: [], supplierPayments: [], expenses: [], invoices: [] };
  let lastBatch = null;
  const outboxCount = () => Object.values(outbox).reduce((n, a) => n + a.length, 0);

  const check = (desc, expected, actual, opts = {}) => {
    let status;
    if (actual === undefined) status = 'NOT_EXPOSED';
    else status = same(expected, actual) ? 'PASS' : 'FAIL';
    checks.push({ scenario: scenario.id, reqs: opts.reqs ?? reqs, desc, expected, actual, status });
  };

  const err = (desc, e) =>
    checks.push({ scenario: scenario.id, reqs, desc, expected: 'no error', actual: String(e.message ?? e), status: 'ERROR' });

  const pnlRange = { from: localDate(-1), to: localDate(1) };
  const readPnl = async () => {
    const r = await api.get(`/api/v1/expenses/profit-loss?from=${pnlRange.from}&to=${pnlRange.to}`);
    return {
      income: num(r.income),
      costs: num(r.costs),
      expenses: num(r.expenses),
      result: num(r.result),
      costOfGoodsSold: r.costOfGoodsSold === undefined ? undefined : num(r.costOfGoodsSold),
      profitOnGoodsSold: r.profitOnGoodsSold === undefined ? undefined : num(r.profitOnGoodsSold),
    };
  };

  const readStock = async (itemName, facilityId = cfg.facilityId) => {
    const rows = await api.get(`/api/v1/stock?facilityId=${facilityId}`);
    const mine = rows.filter((r) => r.productId === ids.items[itemName]);
    const lots = {};
    let total = 0;
    for (const r of mine) {
      const q = num(r.quantityOnHand);
      total += q;
      const k = lotKey(num(r.costPrice), num(r.mrp));
      lots[k] = (lots[k] ?? 0) + q;
    }
    return { total, lots, rows: mine };
  };

  const findLotRow = async (itemName, key) => {
    const { rows } = await readStock(itemName);
    return rows.find((r) => lotKey(num(r.costPrice), num(r.mrp)) === key);
  };

  const readSummaries = async () => {
    const [d, r] = await Promise.all([api.get('/api/v1/dashboard'), api.get('/api/v1/reports')]);
    return {
      todayNet: num(d.todayNetSales),
      dashPurchase: num(d.purchaseTotal),
      discountToday: num(d.discountTotalToday),
      stockValue: num(d.stockValueAtCost),
      repSale: num(r.summary?.saleTotal),
      repPurchase: num(r.summary?.purchaseTotal),
      repExpense: num(r.summary?.expenseTotal),
      repCustDue: num(r.summary?.customerDue),
      repSuppDue: num(r.summary?.supplierDue),
    };
  };

  let basePnl;
  let baseSum;
  try {
    // ---------- setup ----------
    for (const s of scenario.setup?.suppliers ?? []) {
      const row = await api.post('/api/v1/parties/suppliers', { name: `${tag}-${s}`, mobile: undefined });
      ids.suppliers[s] = row.id;
    }
    for (const c of scenario.setup?.customers ?? []) {
      const mobile = `9${String(Date.now()).slice(-6)}${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`;
      const row = await api.post('/api/v1/parties/customers', { name: `${tag}-${c}`, mobile });
      ids.customers[c] = row.id;
    }
    if (scenario.setup?.second_facility) {
      const facilities = await api.get('/api/v1/catalog/facilities');
      otherFacilityId = cfg.secondFacilityId || facilities.find((f) => f.id !== cfg.facilityId)?.id;
      if (!otherFacilityId) throw new Error('scenario needs a second facility (set QA_SECOND_FACILITY_ID)');
    }
    for (const [name, meta] of Object.entries(scenario.setup?.items ?? {})) {
      const row = await api.post('/api/v1/catalog/products', {
        name: `${tag}-${name}`,
        sku: `${tag}-${name}`.slice(0, 60),
        baseBarcode: `${tag}-${name}`.slice(0, 60),
        mrp: meta.mrp,
        saleRate: meta.saleRate ?? meta.mrp,
        purchaseRate: meta.purchaseRate ?? 0,
        gstPercent: 0,
        unit: 'PCS',
        isActive: true,
      });
      ids.items[name] = row.id;
      ids.itemMeta[name] = meta;
    }
    basePnl = await readPnl();
    baseSum = await readSummaries();

    // ---------- steps ----------
    let stepNo = 0;
    for (const step of scenario.steps ?? []) {
      stepNo += 1;
      const [kind, args] = Object.entries(step)[0];
      const label = `step ${stepNo} ${kind}`;
      try {
        await execStep(kind, args, label);
      } catch (e) {
        err(`${label} threw`, e);
        throw e; // later steps depend on this one
      }
    }

    async function execStep(kind, a, label) {
      const today = localDate(0);
      switch (kind) {
        case 'purchase': {
          const mrp = a.mrp ?? ids.itemMeta[a.item].mrp;
          const exp = ledger.purchase({ supplier: a.supplier, item: a.item, qty: a.qty, rate: a.rate, mrp, paid: a.paid ?? 0 });
          const res = await api.post('/api/v1/purchases', {
            facilityId: cfg.facilityId,
            supplierId: ids.suppliers[a.supplier],
            invoiceNumber: `${tag}-${a.ref ?? stepNo}`,
            invoiceDate: today,
            paidAmount: a.paid ?? 0,
            paymentMode: 'CASH',
            items: [
              {
                productId: ids.items[a.item],
                productName: `${tag}-${a.item}`,
                quantity: a.qty,
                purchaseRate: a.rate,
                mrp,
                saleRate: ids.itemMeta[a.item].saleRate ?? mrp,
              },
            ],
          });
          check(`${label}: invoice total`, exp.grandTotal, num(res.grandTotal));
          check(`${label}: amount paid`, exp.paidAmount, num(res.paidAmount));
          check(`${label}: amount due`, exp.dueAmount, num(res.dueAmount));
          check(`${label}: payment status`, exp.paymentStatus, res.paymentStatus);
          break;
        }
        case 'sale': {
          const key = ledger.resolveLot(a.item, a.qty, a.lot);
          const exp = ledger.sale({ item: a.item, qty: a.qty, price: a.price, lotKey: key, discount: a.discount ?? 0, customer: a.customer ?? null, credit: Boolean(a.credit) });
          const lotRow = await findLotRow(a.item, key);
          if (!lotRow) throw new Error(`no stock row for ${a.item} lot ${key}`);
          const res = await api.post('/api/v1/sales', {
            facilityId: cfg.facilityId,
            cashierId: api.user.id,
            paymentChannel: a.credit ? 'CREDIT' : 'CASH',
            originSource: 'OFFLINE_POS',
            saleType: a.credit ? 'CREDIT_SALE' : undefined,
            customerId: a.customer ? ids.customers[a.customer] : undefined,
            discountTotal: a.discount ?? undefined,
            amountTendered: a.credit ? 0 : exp.finalPayable,
            items: [{ productId: ids.items[a.item], lotId: lotRow.lotId, quantity: a.qty, unitPrice: a.price, mrp: a.price }],
          });
          ids.sales[a.ref ?? `S${stepNo}`] = { invoiceId: res.id, lotId: lotRow.lotId, key, price: a.price, item: a.item, customer: a.customer ?? null };
          check(`${label}: bill amount`, exp.finalPayable, num(res.finalPayable));
          break;
        }
        case 'return': {
          const orig = ids.sales[a.of];
          if (!orig) throw new Error(`unknown sale ref ${a.of}`);
          const price = a.price ?? orig.price;
          const exp = ledger.saleReturn({ item: orig.item, qty: a.qty, price, lotKey: orig.key, customer: orig.customer });
          const res = await api.post('/api/v1/sales', {
            facilityId: cfg.facilityId,
            cashierId: api.user.id,
            paymentChannel: 'CASH',
            originSource: 'OFFLINE_POS',
            saleType: 'RETURN',
            returnOfInvoiceId: orig.invoiceId,
            customerId: orig.customer ? ids.customers[orig.customer] : undefined,
            items: [{ productId: ids.items[orig.item], lotId: orig.lotId, quantity: a.qty, unitPrice: price, mrp: price }],
          });
          check(`${label}: refund amount`, exp.finalPayable, num(res.finalPayable));
          break;
        }
        case 'pay_supplier': {
          const before = ledger.due(a.supplier);
          const r = await api.raw('POST', `/api/v1/parties/suppliers/${ids.suppliers[a.supplier]}/payments`, {
            amount: a.amount,
            paymentMode: 'CASH',
            entryDate: today,
          });
          const ok = r.status >= 200 && r.status < 300;
          if (a.amount > before) {
            // SUP-004: paying more than is due must be refused and change nothing.
            check(`${label}: paying ${a.amount} on due ${before} must be refused`, 'refused (4xx)', ok ? `accepted (${r.status})` : 'refused (4xx)', { reqs: ['SUP-004'] });
          } else {
            if (!ok) throw new ApiError(r.status, r.body, 'POST', 'supplier payment');
            ledger.paySupplier({ supplier: a.supplier, amount: a.amount });
            check(`${label}: due returned by payment`, ledger.due(a.supplier), num(r.body?.supplier?.outstandingDue));
          }
          break;
        }
        case 'expense': {
          ledger.addExpense(a.amount);
          await api.post('/api/v1/expenses', {
            expenseDate: today,
            amount: a.amount,
            purpose: `${tag} ${a.purpose ?? 'qa expense'}`,
            category: a.category ?? 'MAINTENANCE',
            paymentMode: 'CASH',
          });
          break;
        }
        case 'dump': {
          const key = ledger.resolveLot(a.item, a.qty, a.lot);
          ledger.dump({ item: a.item, qty: a.qty, lotKey: key });
          const lotRow = await findLotRow(a.item, key);
          await api.post('/api/v1/stock/dump', {
            facilityId: cfg.facilityId,
            productId: ids.items[a.item],
            lotId: lotRow.lotId,
            quantity: a.qty,
            remark: `${tag} write-off`,
          });
          break;
        }
        case 'transfer': {
          const key = ledger.resolveLot(a.item, a.qty, a.lot);
          ledger.transfer({ item: a.item, qty: a.qty, lotKey: key });
          const lotRow = await findLotRow(a.item, key);
          await api.post('/api/v1/stock/transfers', {
            fromFacilityId: cfg.facilityId,
            toFacilityId: otherFacilityId,
            productId: ids.items[a.item],
            lotId: lotRow.lotId,
            quantity: a.qty,
            remark: `${tag} transfer`,
          });
          break;
        }
        case 'correct': {
          const key = ledger.resolveLot(a.item, 0, a.lot);
          ledger.correct({ item: a.item, newQty: a.new_qty, lotKey: key });
          const lotRow = await findLotRow(a.item, key);
          await api.post('/api/v1/stock/correct', {
            facilityId: cfg.facilityId,
            productId: ids.items[a.item],
            lotId: lotRow.lotId,
            newQuantity: a.new_qty,
            remark: `${tag} recount`,
          });
          break;
        }
        // ----- offline device simulation: events queue up, then travel in one sync batch -----
        case 'offline_supplier': {
          const id = randomUUID();
          ids.suppliers[a.name] = id;
          outbox.suppliers.push({ id, tenantId: cfg.tenantId, name: `${tag}-${a.name}`, mobile: null, updatedAt: new Date().toISOString() });
          break;
        }
        case 'offline_purchase': {
          const mrp = a.mrp ?? ids.itemMeta[a.item].mrp;
          ledger.purchase({ supplier: a.supplier, item: a.item, qty: a.qty, rate: a.rate, mrp, paid: a.paid ?? 0 });
          outbox.purchases.push({
            id: randomUUID(),
            tenantId: cfg.tenantId,
            facilityId: cfg.facilityId,
            supplierId: ids.suppliers[a.supplier],
            invoiceNumber: `${tag}-OFF-${stepNo}`,
            invoiceDate: today,
            paidAmount: a.paid ?? 0,
            paymentMode: 'CASH',
            items: [{ productId: ids.items[a.item], productName: `${tag}-${a.item}`, quantity: a.qty, purchaseRate: a.rate, mrp, saleRate: ids.itemMeta[a.item].saleRate ?? mrp }],
          });
          break;
        }
        case 'offline_sale': {
          const key = ledger.resolveLot(a.item, a.qty, a.lot);
          const lotRow = await findLotRow(a.item, key);
          if (!lotRow) throw new Error(`offline sale needs ${a.item} to exist centrally first (add a sync_push before it)`);
          const exp = ledger.sale({ item: a.item, qty: a.qty, price: a.price, lotKey: key });
          outbox.invoices.push({
            id: randomUUID(),
            tenantId: cfg.tenantId,
            facilityId: cfg.facilityId,
            cashierId: api.user.id,
            customerPayload: { id: null, name: 'Walk-in', phone: '' },
            invoiceNumber: `${tag}-INV-${stepNo}`,
            saleType: 'CASH_SALE',
            status: 'COMPLETED',
            subtotal: exp.finalPayable,
            taxTotal: 0,
            discountTotal: 0,
            finalPayable: exp.finalPayable,
            amountTendered: exp.finalPayable,
            paymentChannel: 'CASH',
            originSource: 'OFFLINE_POS',
            createdAt: new Date().toISOString(),
            items: [{ id: randomUUID(), productId: ids.items[a.item], lotId: lotRow.lotId, quantity: a.qty, unitPrice: a.price, calculatedTax: 0, netAmount: exp.finalPayable, mrp: a.price }],
          });
          break;
        }
        case 'offline_pay_supplier': {
          ledger.paySupplier({ supplier: a.supplier, amount: a.amount });
          outbox.supplierPayments.push({ id: randomUUID(), tenantId: cfg.tenantId, supplierId: ids.suppliers[a.supplier], amount: a.amount, paymentMode: 'CASH', entryDate: today });
          break;
        }
        case 'offline_expense': {
          ledger.addExpense(a.amount);
          outbox.expenses.push({ id: randomUUID(), tenantId: cfg.tenantId, facilityId: cfg.facilityId, expenseDate: today, amount: a.amount, purpose: `${tag} offline expense`, category: 'MAINTENANCE', paymentMode: 'CASH' });
          break;
        }
        case 'sync_push': {
          const n = outboxCount();
          if (n > 0) lastBatch = JSON.parse(JSON.stringify(outbox));
          if (!lastBatch) throw new Error('nothing to push');
          const batch = lastBatch;
          const count = Object.values(batch).reduce((x, arr) => x + arr.length, 0);
          const res = await api.post('/api/v1/sync/push', { tenantId: cfg.tenantId, facilityId: cfg.facilityId, deviceId: `qa-${tag}`, ...batch });
          if (a.again) {
            // Same batch sent a second time (e.g. the device did not hear back): nothing may be applied twice.
            check(`${label}: duplicates are recognised`, count, num(res.duplicateCount), { reqs: ['SYN-002'] });
            check(`${label}: duplicates are not applied again`, 0, num(res.acceptedCount), { reqs: ['SYN-002'] });
          } else {
            check(`${label}: every offline event accepted`, count, num(res.acceptedCount), { reqs: ['SYN-001'] });
            check(`${label}: nothing rejected`, 0, num(res.rejectedCount), { reqs: ['SYN-001'] });
            for (const k of Object.keys(outbox)) outbox[k] = [];
          }
          break;
        }
        case 'sync_pull': {
          const res = await api.post('/api/v1/sync/pull', { tenantId: cfg.tenantId, facilityId: cfg.facilityId, deviceId: `qa-${tag}`, since: null });
          for (const item of Object.keys(ids.items)) {
            const pulled = (res.lots ?? []).filter((l) => l.productId === ids.items[item]).reduce((q, l) => q + num(l.quantityOnHand), 0);
            check(`${label}: device receives correct stock of ${item}`, ledger.stockQty(item), pulled, { reqs: ['SYN-003'] });
          }
          for (const sName of Object.keys(ids.suppliers)) {
            const row = (res.suppliers ?? []).find((x) => x.id === ids.suppliers[sName]);
            check(`${label}: device receives supplier ${sName}`, true, Boolean(row), { reqs: ['SYN-004'] });
            if (row) check(`${label}: device sees supplier ${sName} due`, ledger.due(sName), num(row.outstandingDue), { reqs: ['SYN-004'] });
          }
          break;
        }
        case 'expect_error': {
          // Negative test: the app MUST refuse, and nothing may change (verified by final checks).
          const [inner, ia] = Object.entries(a.attempt)[0];
          const status = await attemptRejected(inner, ia);
          check(`${label}: ${inner} must be rejected`, 'rejected (4xx)', status >= 400 && status < 500 ? 'rejected (4xx)' : `HTTP ${status}`);
          break;
        }
        default:
          throw new Error(`unknown step kind: ${kind}`);
      }
    }

    async function attemptRejected(kind, a) {
      if (kind === 'sale') {
        const key = ledger.resolveLot(a.item, a.qty, a.lot ?? undefined);
        const lotRow = await findLotRow(a.item, key);
        const r = await api.raw('POST', '/api/v1/sales', {
          facilityId: cfg.facilityId,
          cashierId: api.user.id,
          paymentChannel: 'CASH',
          originSource: 'OFFLINE_POS',
          items: [{ productId: ids.items[a.item], lotId: lotRow.lotId, quantity: a.qty, unitPrice: a.price, mrp: a.price }],
        });
        return r.status;
      }
      if (kind === 'return') {
        const orig = ids.sales[a.of];
        const r = await api.raw('POST', '/api/v1/sales', {
          facilityId: cfg.facilityId,
          cashierId: api.user.id,
          paymentChannel: 'CASH',
          originSource: 'OFFLINE_POS',
          saleType: 'RETURN',
          returnOfInvoiceId: orig.invoiceId,
          items: [{ productId: ids.items[orig.item], lotId: orig.lotId, quantity: a.qty, unitPrice: orig.price, mrp: orig.price }],
        });
        return r.status;
      }
      if (kind === 'dump') {
        const key = ledger.resolveLot(a.item, 1, a.lot ?? undefined);
        const lotRow = await findLotRow(a.item, key);
        const r = await api.raw('POST', '/api/v1/stock/dump', {
          facilityId: cfg.facilityId,
          productId: ids.items[a.item],
          lotId: lotRow.lotId,
          quantity: a.qty,
        });
        return r.status;
      }
      if (kind === 'transfer') {
        const key = ledger.resolveLot(a.item, 1, a.lot ?? undefined);
        const lotRow = await findLotRow(a.item, key);
        const r = await api.raw('POST', '/api/v1/stock/transfers', {
          fromFacilityId: cfg.facilityId,
          toFacilityId: otherFacilityId,
          productId: ids.items[a.item],
          lotId: lotRow.lotId,
          quantity: a.qty,
        });
        return r.status;
      }
      throw new Error(`expect_error does not support ${kind}`);
    }

    // ---------- verify: scenario hand-calculated expectations ----------
    const expect = scenario.expect ?? {};
    for (const [item, qty] of Object.entries(expect.stock ?? {})) {
      const s = await readStock(item);
      check(`stock of ${item} (hand-calculated)`, qty, s.total);
    }
    for (const [item, lots] of Object.entries(expect.lots ?? {})) {
      const s = await readStock(item);
      check(`${item}: number of batches in stock`, Object.keys(lots).length, Object.values(s.lots).filter((q) => q > 0).length, { reqs: scenario.reqs });
      for (const [k, q] of Object.entries(lots)) check(`${item}: batch ${k} quantity`, q, s.lots[k] ?? 0);
    }

    const suppliers = await api.get('/api/v1/parties/suppliers');
    for (const sName of Object.keys(ids.suppliers)) {
      const row = suppliers.find((x) => x.id === ids.suppliers[sName]);
      const actual = row ? num(row.outstandingDue) : undefined;
      if (expect.supplier_due && sName in expect.supplier_due)
        check(`supplier ${sName} due (hand-calculated)`, expect.supplier_due[sName], actual);
      check(`supplier ${sName} due equals ledger`, ledger.due(sName), actual);
      check(`supplier ${sName} due is never negative`, true, actual === undefined ? undefined : actual >= -TOL, { reqs: ['SUP-003'] });
    }

    // Stock of every item must equal the ledger even when the scenario gave no explicit number.
    for (const item of Object.keys(ids.items)) {
      const s = await readStock(item);
      check(`stock of ${item} equals ledger`, ledger.stockQty(item), s.total);
      check(`stock of ${item} is never negative`, true, s.total >= -TOL, { reqs: ['STK-005'] });
      for (const [k, q] of Object.entries(ledger.lotQtys(item))) {
        check(`${item}: batch ${k} equals ledger`, q, s.lots[k] ?? 0, { reqs: ['STK-006'] });
      }
    }

    // Customer dues (credit sales and returns).
    if (Object.keys(ids.customers).length) {
      const customers = await api.get('/api/v1/parties/customers');
      for (const cName of Object.keys(ids.customers)) {
        const row = customers.find((x) => x.id === ids.customers[cName]);
        const actual = row ? num(row.outstandingDue) : undefined;
        if (expect.customer_due && cName in expect.customer_due)
          check(`customer ${cName} due (hand-calculated)`, expect.customer_due[cName], actual);
        check(`customer ${cName} due equals ledger`, ledger.customer(cName), actual);
      }
    }
    // Stock at the second facility (transfers).
    if (otherFacilityId) {
      for (const item of Object.keys(ids.items)) {
        const o = await readStock(item, otherFacilityId);
        if (expect.stock_elsewhere && item in expect.stock_elsewhere)
          check(`${item} stock at second facility (hand-calculated)`, expect.stock_elsewhere[item], o.total);
        check(`${item} stock at second facility equals ledger`, ledger.elsewhereQty(item), o.total, { reqs: ['STK-007'] });
        const main = await readStock(item);
        check(`${item} total across both facilities equals ledger`, ledger.stockQty(item) + ledger.elsewhereQty(item), main.total + o.total, { reqs: ['STK-007'] });
      }
    }

    // ---------- profit & loss (delta against baseline) ----------
    const afterPnl = await readPnl();
    const delta = {
      income: round2(afterPnl.income - basePnl.income),
      costs: round2(afterPnl.costs - basePnl.costs),
      expenses: round2(afterPnl.expenses - basePnl.expenses),
      result: round2(afterPnl.result - basePnl.result),
      profitOnGoodsSold:
        afterPnl.profitOnGoodsSold === undefined ? undefined : round2(afterPnl.profitOnGoodsSold - (basePnl.profitOnGoodsSold ?? 0)),
      costOfGoodsSold:
        afterPnl.costOfGoodsSold === undefined ? undefined : round2(afterPnl.costOfGoodsSold - (basePnl.costOfGoodsSold ?? 0)),
    };
    const lp = ledger.pnl();
    const pe = expect.pnl ?? {};
    for (const k of ['income', 'costs', 'expenses', 'result']) {
      if (k in pe) check(`P&L ${k} (hand-calculated)`, pe[k], delta[k], { reqs: [...reqs, 'PNL-001'] });
      check(`P&L ${k} equals ledger`, lp[k], delta[k], { reqs: [...reqs, 'PNL-001'] });
    }
    if ('profit_on_sales' in expect)
      check('profit on goods sold (hand-calculated)', expect.profit_on_sales, delta.profitOnGoodsSold, { reqs: ['PNL-010'] });
    check('profit on goods sold equals ledger', ledger.profitOnSales(), delta.profitOnGoodsSold, { reqs: ['PNL-010'] });
    check('cost of goods sold equals ledger', ledger.cogs, delta.costOfGoodsSold, { reqs: ['PNL-010'] });
    notes.push(`profit on goods sold: ${ledger.profitOnSales()} (cash P&L result: ${lp.result})`);

    // ---------- dashboard and reports must agree with the same facts ----------
    const afterSum = await readSummaries();
    const dd = (k) => round2(afterSum[k] - baseSum[k]);
    check('dashboard: today net sales moved by sales - returns', ledger.netSales, dd('todayNet'), { reqs: ['DSH-001'] });
    check('dashboard: purchase total moved by purchase spend', ledger.purchaseSpend, dd('dashPurchase'), { reqs: ['DSH-001'] });
    check('dashboard: discounts today moved by discounts given', ledger.discountsGiven, dd('discountToday'), { reqs: ['DSH-001'] });
    check('dashboard: stock value at cost moved by stock bought - sold - written off', ledger.stockValueAtCost(), dd('stockValue'), { reqs: ['DSH-002'] });
    check('reports: sale total moved by net sales', ledger.netSales, dd('repSale'), { reqs: ['DSH-003'] });
    check('reports: purchase total moved by purchase spend', ledger.purchaseSpend, dd('repPurchase'), { reqs: ['DSH-003'] });
    check('reports: expense total moved by expenses', ledger.expenses, dd('repExpense'), { reqs: ['DSH-003'] });
    check('reports: customer due moved by credit sales - refunds', ledger.totalCustomerDue(), dd('repCustDue'), { reqs: ['DSH-003'] });
    check('reports: supplier due moved by unpaid purchases - payments', ledger.totalSupplierDue(), dd('repSuppDue'), { reqs: ['DSH-003'] });

    // ---------- invariants ----------
    await checkMovementInvariant(api, cfg, ids, ledger, check);
    await checkSupplierLedgerInvariant(api, ids, ledger, check);
  } catch (e) {
    if (!checks.some((c) => c.status === 'ERROR')) err('scenario aborted', e);
  }
  return { id: scenario.id, title: scenario.title, reqs, checks, notes };
}

const SIGNED = { PURCHASE: 1, RETURN: 1, TRANSFER_IN: 1, SALE: -1, DUMP: -1, TRANSFER_OUT: -1, CORRECTION: 1 /* quantity is the signed change */ };

async function checkMovementInvariant(api, cfg, ids, ledger, check) {
  const [moves] = await Promise.all([api.get('/api/v1/stock/movements')]);
  for (const [item, productId] of Object.entries(ids.items)) {
    const mine = moves.filter((m) => m.productId === productId && m.facilityId === cfg.facilityId);
    if (mine.some((m) => !(m.movementType in SIGNED))) continue; // corrections/audits: not covered here
    const sum = mine.reduce((s, m) => s + SIGNED[m.movementType] * num(m.quantity), 0);
    check(`movement history of ${item} adds up to stock`, ledger.stockQty(item), sum, { reqs: ['INV-001'] });
  }
}

async function checkSupplierLedgerInvariant(api, ids, ledger, check) {
  for (const [name, id] of Object.entries(ids.suppliers)) {
    const l = await api.get(`/api/v1/parties/suppliers/${id}/ledger`);
    check(`supplier ${name}: ledger screen due equals ledger`, ledger.due(name), num(l.outstandingDue), { reqs: ['INV-002'] });
    const billed = (l.purchases ?? []).reduce((s, p) => s + num(p.dueAmount), 0);
    check(`supplier ${name}: purchase bills still due never exceed total owed`, true, billed + TOL >= num(l.outstandingDue), { reqs: ['INV-002'] });
  }
}
