import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Real-SQL test of the offline purchase edit: stock (lot quantity) and supplier due are
 * reversed + re-applied, and edits that would remove already-sold units are refused.
 * Runs on node:sqlite through a thin better-sqlite3-shaped adapter.
 */

// node:sqlite is scheme-only, so vite cannot resolve a static import of it.
const { DatabaseSync } = createRequire(__filename)('node:sqlite') as {
  DatabaseSync: new (path: string) => NodeSqlite;
};
interface NodeSqlite {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...params: unknown[]): unknown;
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
  };
}

type Params = Record<string, unknown> | undefined;

function adapt(db: NodeSqlite) {
  return {
    exec: (sql: string) => db.exec(sql),
    prepare: (sql: string) => {
      const stmt = db.prepare(sql);
      return {
        run: (p?: Params) => (p ? stmt.run(p) : stmt.run()),
        get: (p?: Params) => (p ? stmt.get(p) : stmt.get()),
        all: (p?: Params) => (p ? stmt.all(p) : stmt.all()),
      };
    },
    transaction: <T>(fn: () => T) => () => {
      db.exec('BEGIN');
      try {
        const out = fn();
        db.exec('COMMIT');
        return out;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('./sqlite-manager', () => ({ getDatabase: () => holder.db }));

import { PosDatabaseService } from './pos-database.service';

const SCHEMA = `
  CREATE TABLE pos_config (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE pos_suppliers (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, mobile TEXT, email TEXT, gstin TEXT,
    outstanding_due REAL NOT NULL DEFAULT 0, is_synced INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE purchases_local (
    id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, facility_id TEXT NOT NULL, supplier_id TEXT NOT NULL,
    invoice_number TEXT, invoice_date TEXT NOT NULL, gst_mode TEXT NOT NULL DEFAULT 'NON_GST',
    status TEXT NOT NULL DEFAULT 'COMPLETED', remark TEXT, other_charges REAL NOT NULL DEFAULT 0,
    subtotal REAL NOT NULL DEFAULT 0, tax_total REAL NOT NULL DEFAULT 0, grand_total REAL NOT NULL DEFAULT 0,
    paid_amount REAL NOT NULL DEFAULT 0, due_amount REAL NOT NULL DEFAULT 0,
    payment_status TEXT NOT NULL DEFAULT 'UNPAID', payment_mode TEXT,
    is_synced INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
  );
  CREATE TABLE purchase_items_local (
    id TEXT PRIMARY KEY, purchase_id TEXT NOT NULL, product_id TEXT NOT NULL, product_name TEXT NOT NULL,
    barcode TEXT, sku TEXT, quantity INTEGER NOT NULL, purchase_rate REAL NOT NULL, mrp REAL NOT NULL,
    sale_rate REAL NOT NULL, gst_percent REAL NOT NULL DEFAULT 0, lot_id TEXT,
    is_new_product INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE product_lots_local (
    id TEXT PRIMARY KEY, product_id TEXT NOT NULL, product_name TEXT NOT NULL, product_sku TEXT NOT NULL,
    base_barcode TEXT NOT NULL, company TEXT NOT NULL DEFAULT '', size TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '', hsn_code TEXT NOT NULL DEFAULT '', batch_number TEXT NOT NULL,
    cost_price REAL NOT NULL, mrp REAL NOT NULL, sale_rate REAL NOT NULL, manufacture_date TEXT NOT NULL,
    expiry_date TEXT NOT NULL, lot_barcode TEXT NOT NULL UNIQUE, quantity_on_hand INTEGER NOT NULL DEFAULT 0,
    aisle_shelf_location TEXT, facility_id TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE order_items_local (id TEXT PRIMARY KEY, lot_id TEXT NOT NULL);
  CREATE TABLE stocktake_lines_local (id TEXT PRIMARY KEY, lot_id TEXT NOT NULL);
`;

const PRODUCT = 'p-scooter-1l';

function line(mrp: number, cost: number, qty: number) {
  return {
    productId: PRODUCT,
    productName: 'Scooter 1L',
    barcode: '8901234567890',
    quantity: qty,
    purchaseRate: cost,
    mrp,
    saleRate: mrp - 10,
  };
}

describe('offline purchase edit (stock + supplier due)', () => {
  let raw: NodeSqlite;
  let svc: PosDatabaseService;

  const lots = () =>
    raw
      .prepare(`SELECT id, mrp, cost_price AS cost, quantity_on_hand AS qty FROM product_lots_local ORDER BY mrp, cost_price`)
      .all() as Array<{ id: string; mrp: number; cost: number; qty: number }>;
  const supplierDue = () =>
    (raw.prepare(`SELECT outstanding_due AS d FROM pos_suppliers WHERE id = 's1'`).get() as { d: number }).d;

  beforeEach(() => {
    raw = new DatabaseSync(':memory:');
    raw.exec(SCHEMA);
    raw.exec(`
      INSERT INTO pos_config (key, value) VALUES ('tenantId','t1'),('facilityId','f1'),('deviceId','d1');
      INSERT INTO pos_suppliers (id, name) VALUES ('s1','Oil Traders'), ('s2','Other Co');
    `);
    holder.db = adapt(raw);
    svc = new PosDatabaseService();
  });

  function createBill() {
    return svc.createPurchaseLocal({
      supplierId: 's1',
      invoiceNumber: 'INV-1',
      invoiceDate: '2026-12-01',
      paidAmount: 500,
      paymentMode: 'CASH',
      items: [line(250, 219, 10), line(250, 199, 5)],
    }) as { id: string; grandTotal: number; dueAmount: number };
  }

  it('keeps separate lots per MRP + cost and books the supplier due', () => {
    const bill = createBill();
    expect(bill.grandTotal).toBe(10 * 219 + 5 * 199); // 3185
    expect(bill.dueAmount).toBe(2685);
    expect(supplierDue()).toBe(2685);
    expect(lots()).toEqual([
      expect.objectContaining({ mrp: 250, cost: 199, qty: 5 }),
      expect.objectContaining({ mrp: 250, cost: 219, qty: 10 }),
    ]);
  });

  it('edit qty + rate: lots, totals and supplier due follow the new bill', () => {
    const bill = createBill();
    const updated = svc.updatePurchaseLocal(bill.id, {
      paidAmount: 500,
      items: [line(250, 219, 12), line(250, 189, 5)], // qty 10 -> 12, cost 199 -> 189 (new lot)
    }) as { grandTotal: number; dueAmount: number };

    expect(updated.grandTotal).toBe(12 * 219 + 5 * 189); // 3573
    expect(updated.dueAmount).toBe(3073);
    expect(supplierDue()).toBe(3073);
    // old 250/199 lot is emptied and unreferenced -> removed; new 250/189 lot holds 5
    expect(lots()).toEqual([
      expect.objectContaining({ mrp: 250, cost: 189, qty: 5 }),
      expect.objectContaining({ mrp: 250, cost: 219, qty: 12 }),
    ]);
    const items = svc.listPurchasesLocal()[0].items as Array<Record<string, unknown>>;
    expect(items).toHaveLength(2);
    expect(svc.listPurchasesLocal()[0].is_synced).toBe(0);
  });

  it('removing a line takes its stock back out and clears its due', () => {
    const bill = createBill();
    svc.updatePurchaseLocal(bill.id, { paidAmount: 0, items: [line(250, 219, 10)] });
    expect(lots()).toEqual([expect.objectContaining({ mrp: 250, cost: 219, qty: 10 })]);
    expect(supplierDue()).toBe(2190);
  });

  it('refuses an edit that would remove units already sold', () => {
    const bill = createBill();
    // 9 of the 10 @219 were sold at the counter
    raw.exec(`UPDATE product_lots_local SET quantity_on_hand = 1 WHERE cost_price = 219`);

    expect(() =>
      svc.updatePurchaseLocal(bill.id, { items: [line(250, 219, 8), line(250, 199, 5)] }),
    ).toThrow(/Cannot save this edit.*only 1 in stock.*remove 2/s);

    // nothing changed (rolled back)
    expect(lots().find((l) => l.cost === 219)?.qty).toBe(1);
    expect(supplierDue()).toBe(2685);

    // reducing by no more than what is left is fine
    svc.updatePurchaseLocal(bill.id, { items: [line(250, 219, 9), line(250, 199, 5)] });
    expect(lots().find((l) => l.cost === 219)?.qty).toBe(0);
  });

  it('does not delete a lot that already has sales on it', () => {
    const bill = createBill();
    const lot199 = lots().find((l) => l.cost === 199)!;
    raw.prepare(`INSERT INTO order_items_local (id, lot_id) VALUES ('oi1', ?)`).run(lot199.id);
    // a sale line still points at the lot (e.g. sold then fully returned): keep the row for history
    svc.updatePurchaseLocal(bill.id, { items: [line(250, 219, 10)] });
    expect(lots().some((l) => l.id === lot199.id)).toBe(true);
    expect(lots().find((l) => l.id === lot199.id)?.qty).toBe(0);
  });

  it('moves the due when the supplier changes', () => {
    const bill = createBill();
    svc.updatePurchaseLocal(bill.id, {
      supplierId: 's2',
      paidAmount: 0,
      items: [line(250, 219, 10), line(250, 199, 5)],
    });
    expect(supplierDue()).toBe(0);
    expect(
      (raw.prepare(`SELECT outstanding_due AS d FROM pos_suppliers WHERE id = 's2'`).get() as { d: number }).d,
    ).toBe(3185);
  });

  it('validates quantities', () => {
    const bill = createBill();
    expect(() => svc.updatePurchaseLocal(bill.id, { items: [line(250, 219, 0)] })).toThrow(/greater than 0/);
    expect(() => svc.updatePurchaseLocal(bill.id, { items: [line(250, 219, 2.5)] })).toThrow(/whole number/);
    expect(() => svc.createPurchaseLocal({ supplierId: 's1', invoiceDate: '2026-12-01', items: [line(250, 219, -1)] })).toThrow(
      /greater than 0/,
    );
  });

  it('only unsynced bills can be edited here', () => {
    const bill = createBill();
    raw.exec(`UPDATE purchases_local SET is_synced = 1`);
    expect(() => svc.updatePurchaseLocal(bill.id, { items: [line(250, 219, 10)] })).toThrow(/already synced/);
  });

  it('product history lists every purchase of the product with filters', () => {
    createBill();
    svc.createPurchaseLocal({
      supplierId: 's2',
      invoiceNumber: 'INV-2',
      invoiceDate: '2026-12-10',
      items: [line(300, 249, 4)],
    });
    const all = svc.getProductPurchaseHistoryLocal(PRODUCT);
    expect(all).toHaveLength(3);
    expect(all[0]).toMatchObject({ invoiceNumber: 'INV-2', supplierName: 'Other Co', mrp: 300, purchaseRate: 249 });
    const onlyEarly = svc.getProductPurchaseHistoryLocal(PRODUCT, { to: '2026-12-05' });
    expect(onlyEarly).toHaveLength(2);
    expect(svc.getProductPurchaseHistoryLocal(PRODUCT, { supplierId: 's2' })).toHaveLength(1);
  });
  it('purchase return reduces the exact lot and the supplier due', () => {
    createBill(); // 10 @250/219 + 5 @250/199, due = 10*219+5*199-500 = 2685
    const ret = svc.createPurchaseReturnLocal({
      supplierId: 's1',
      debitNoteNumber: 'DN-1',
      returnDate: '2026-12-05',
      items: [line(250, 199, 2)],
    }) as { id: string; grandTotal: number; status: string };
    expect(ret.status).toBe('RETURNED');
    expect(ret.grandTotal).toBe(398);
    expect(lots().map((l) => [l.mrp, l.cost, l.qty])).toEqual([
      [250, 199, 3],
      [250, 219, 10],
    ]);
    expect(supplierDue()).toBe(2685 - 398);
    // returns never show up in product purchase history
    expect(svc.getProductPurchaseHistoryLocal(PRODUCT)).toHaveLength(2);
    // and cannot be edited
    expect(() => svc.updatePurchaseLocal(ret.id, { items: [line(250, 199, 1)] })).toThrow(/completed/);
  });

  it('refuses to return more than the lot holds and rolls everything back', () => {
    createBill();
    expect(() =>
      svc.createPurchaseReturnLocal({
        supplierId: 's1',
        returnDate: '2026-12-05',
        items: [line(250, 219, 4), line(250, 199, 6)],
      }),
    ).toThrow(/only 5 in stock/);
    expect(lots().map((l) => l.qty)).toEqual([5, 10]);
    expect(supplierDue()).toBe(2685);
    expect(svc.listPurchasesLocal()).toHaveLength(1);
  });

  it('never drives the supplier due below zero', () => {
    svc.createPurchaseLocal({
      supplierId: 's1',
      invoiceDate: '2026-12-01',
      paidAmount: 1000,
      items: [line(250, 100, 10)],
    });
    svc.createPurchaseReturnLocal({ supplierId: 's1', returnDate: '2026-12-02', items: [line(250, 100, 10)] });
    expect(supplierDue()).toBe(0);
  });
});
