import { describe, expect, it } from 'vitest';
import { buildPickerOptions, buildProductPriceIndex, lotStockFor } from './purchaseUtils';
import type { MartProduct, MartStockRow } from './types';

const product = (id: string, name: string, extra: Partial<MartProduct> = {}): MartProduct => ({
  id,
  name,
  sku: `SKU-${id}`,
  baseBarcode: `890${id}`,
  brand: null,
  category: null,
  hsnCode: null,
  ...extra,
});

const lot = (productId: string, mrp: number, cost: number, qty: number, facilityId = 'f1'): MartStockRow => ({
  lotId: `${productId}-${mrp}-${cost}-${facilityId}`,
  productId,
  productName: productId,
  sku: '',
  batchNumber: '',
  mrp,
  saleRate: mrp - 10,
  costPrice: cost,
  quantityOnHand: qty,
  lotBarcode: '',
  facilityId,
  expiryDate: '',
  aisleShelfLocation: null,
  lastSoldAt: null,
});

describe('buildPickerOptions', () => {
  const products = [
    product('1', 'Scooter', { mrp: 300, purchaseRate: 249, saleRate: 290 }),
    product('2', 'Bicycle', { mrp: 100, purchaseRate: 80, saleRate: 95 }),
  ];
  const stock = [
    lot('1', 250, 219, 5),
    lot('1', 250, 219, 3, 'f2'),
    lot('1', 250, 199, 0),
    lot('1', 300, 249, 7),
  ];
  const index = buildProductPriceIndex(products, stock);

  it('returns nothing for an empty query', () => {
    expect(buildPickerOptions(products, stock, index, '  ', { combos: true, allowNew: true })).toEqual([]);
  });

  it('lists one row per MRP/cost lot and merges facilities', () => {
    const out = buildPickerOptions(products, stock, index, 'scooter', { combos: true, allowNew: false });
    expect(out.map((o) => [o.mrp, o.purchaseRate, o.stockQty])).toEqual(
      expect.arrayContaining([
        [250, 219, 8],
        [250, 199, 0],
        [300, 249, 7],
      ]),
    );
    expect(out).toHaveLength(3);
    // lots with stock come before the empty one
    expect(out[out.length - 1].stockQty).toBe(0);
  });

  it('falls back to catalog rates when a product has no lots', () => {
    const [row] = buildPickerOptions(products, stock, index, 'bicycle', { combos: true, allowNew: false });
    expect(row).toMatchObject({ mrp: 100, purchaseRate: 80, saleRate: 95, stockQty: null });
  });

  it('gives one row per product when combos are off', () => {
    const out = buildPickerOptions(products, stock, index, 'scooter', { combos: false, allowNew: false });
    expect(out).toHaveLength(1);
  });

  it('puts an exact barcode first and appends the new-product row', () => {
    const out = buildPickerOptions(products, stock, index, '8902', { combos: false, allowNew: true });
    expect(out[0].product?.id).toBe('2');
    expect(out[out.length - 1].type).toBe('new');
  });

  it('matches a numeric token against lot prices', () => {
    const out = buildPickerOptions(products, stock, index, 'scooter 199', { combos: false, allowNew: false });
    expect(out[0].product?.id).toBe('1');
  });
});

describe('lotStockFor', () => {
  const stock = [lot('1', 250, 219, 5), lot('1', 250, 219, 3, 'f2')];
  it('sums the exact lot across facilities', () => {
    expect(lotStockFor(stock, '1', 250, 219)).toBe(8);
  });
  it('returns null when the combination is new', () => {
    expect(lotStockFor(stock, '1', 250, 199)).toBeNull();
  });
});
