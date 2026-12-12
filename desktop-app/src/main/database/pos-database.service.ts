import { v4 as uuidv4 } from 'uuid';
import { getDatabase } from './sqlite-manager';
import { AuthService } from './auth.service';
import {
  allocateInvoiceDiscountToLine,
  computeChangeDue,
  computeInvoiceTotals as computeTotals,
  round2,
} from '../../shared/billing-math';
import { generateInternalEan13 } from '../../shared/barcode-utils';
import { matchesCustomerSearch, rankCustomerMatch } from '../../shared/customer-search';
import { matchesItemSearch, parseItemSearchQuery } from '../../shared/item-search';
import {
  BarcodeResolutionResult,
  CartLineItem,
  CreateInvoicePayload,
  EditInvoicePayload,
  InventoryRow,
  InvoiceStatus,
  ListInvoicesOptions,
  LocalAttendanceRecord,
  LocalOrderInvoice,
  LocalProductLot,
  LocalStocktakeSession,
  OrderOriginSource,
  PaymentChannel,
  PosConfig,
  PosCustomer,
  ProductSearchHit,
  ReturnableLineHit,
  SaleEditLogEntry,
  SaleType,
  SalesReportSummary,
  UserRole,
} from '../../shared/types';

const COMPOSITE_LOT_PREFIX = 'LOT-';
const EAN13_LENGTH = 13;

interface LotRow {
  id: string;
  product_id: string;
  product_name: string;
  product_sku: string;
  base_barcode: string;
  company: string;
  size: string;
  color: string;
  hsn_code: string;
  batch_number: string;
  cost_price: number;
  mrp: number;
  sale_rate: number;
  manufacture_date: string;
  expiry_date: string;
  lot_barcode: string;
  quantity_on_hand: number;
  aisle_shelf_location: string | null;
  facility_id: string;
  updated_at?: string;
}

/** Stock is whole units per lot, so a purchase line needs a positive whole qty and non-negative rates. */
function assertValidPurchaseLines(
  items: Array<{ productName?: string; quantity: number; purchaseRate: number; mrp: number; saleRate?: number }>,
): void {
  if (!items.length) throw new Error('Purchase needs at least one line');
  items.forEach((item, index) => {
    const label = item.productName?.trim() ? `"${item.productName.trim()}"` : `Line ${index + 1}`;
    const qty = Number(item.quantity);
    if (!Number.isFinite(qty) || qty <= 0) throw new Error(`${label}: quantity must be greater than 0`);
    if (!Number.isInteger(qty)) throw new Error(`${label}: quantity must be a whole number`);
    for (const [field, value] of [
      ['purchase rate', item.purchaseRate],
      ['MRP', item.mrp],
      ['sale rate', item.saleRate ?? 0],
    ] as const) {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0) throw new Error(`${label}: ${field} must be 0 or more`);
    }
  });
}

export class PosDatabaseService {
  private authService: AuthService | null = null;

  get auth(): AuthService {
    if (this.authService === null) {
      this.authService = new AuthService(getDatabase());
    }
    return this.authService;
  }

  getConfig(): PosConfig {
    const db = getDatabase();
    const rows = db.prepare('SELECT key, value FROM pos_config').all() as Array<{
      key: string;
      value: string;
    }>;
    const configMap = Object.fromEntries(rows.map((row) => [row.key, row.value]));

    return {
      tenantId: configMap.tenantId,
      facilityId: configMap.facilityId,
      facilityName: configMap.facilityName ?? 'Main Store',
      cashierId: configMap.cashierId,
      deviceId: configMap.deviceId,
      apiBaseUrl: configMap.apiBaseUrl,
      taxRate: parseFloat(configMap.taxRate ?? '18'),
      shopName: configMap.shopName ?? 'Mart POS',
    };
  }

  lookupCustomerByMobile(mobile: string): PosCustomer | null {
    const normalized = mobile.trim();
    if (normalized.length < 10) return null;

    const row = getDatabase()
      .prepare('SELECT * FROM pos_customers WHERE mobile = @mobile')
      .get({ mobile: normalized }) as Record<string, unknown> | undefined;

    if (!row) return null;

    return this.mapCustomer(row);
  }

  upsertCustomer(input: {
    id?: string;
    name: string;
    mobile: string;
    email?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    pincode?: string | null;
    whatsappOptIn?: boolean;
  }): PosCustomer {
    const name = input.name.trim();
    const mobile = input.mobile.trim().replace(/\s+/g, '');
    if (!name) throw new Error('Customer name is required');
    if (!/^\d{10}$/.test(mobile)) throw new Error('Enter a valid 10-digit mobile number');

    const db = getDatabase();
    const byId = input.id
      ? (db.prepare('SELECT * FROM pos_customers WHERE id = @id').get({ id: input.id }) as
          | Record<string, unknown>
          | undefined)
      : undefined;
    const byMobile = db
      .prepare('SELECT * FROM pos_customers WHERE mobile = @mobile')
      .get({ mobile }) as Record<string, unknown> | undefined;

    if (byId && byMobile && String(byMobile.id) !== String(byId.id)) {
      throw new Error('Another customer already uses this mobile number');
    }

    const existing = byId ?? byMobile;
    const cleanOptional = (value: string | null | undefined): string | null | undefined => {
      if (value === undefined) return undefined;
      const trimmed = value?.trim() || null;
      return trimmed;
    };
    // Omitted fields keep prior values on update; explicit null/'' clears them.
    const email = cleanOptional(input.email);
    const address = cleanOptional(input.address);
    const city = cleanOptional(input.city);
    const state = cleanOptional(input.state);
    const pincode = cleanOptional(input.pincode);
    const whatsappOptIn =
      input.whatsappOptIn === undefined
        ? undefined
        : input.whatsappOptIn
          ? 1
          : 0;

    if (existing) {
      const nextEmail = email !== undefined ? email : existing.email ? String(existing.email) : null;
      const nextAddress =
        address !== undefined ? address : existing.address ? String(existing.address) : null;
      const nextCity = city !== undefined ? city : existing.city ? String(existing.city) : null;
      const nextState = state !== undefined ? state : existing.state ? String(existing.state) : null;
      const nextPincode =
        pincode !== undefined ? pincode : existing.pincode ? String(existing.pincode) : null;
      const nextOptIn =
        whatsappOptIn !== undefined
          ? whatsappOptIn
          : Number(existing.whatsapp_opt_in ?? 0) ? 1 : 0;

      db.prepare(
        `UPDATE pos_customers
         SET name = @name,
             mobile = @mobile,
             email = @email,
             address = @address,
             city = @city,
             state = @state,
             pincode = @pincode,
             whatsapp_opt_in = @whatsapp_opt_in,
             is_synced = 0,
             updated_at = datetime('now')
         WHERE id = @id`,
      ).run({
        id: String(existing.id),
        name,
        mobile,
        email: nextEmail,
        address: nextAddress,
        city: nextCity,
        state: nextState,
        pincode: nextPincode,
        whatsapp_opt_in: nextOptIn,
      });
      return this.mapCustomer(
        db.prepare('SELECT * FROM pos_customers WHERE id = @id').get({ id: String(existing.id) }) as Record<
          string,
          unknown
        >,
      );
    }

    const id = input.id?.trim() || uuidv4();
    db.prepare(
      `INSERT INTO pos_customers (
         id, name, mobile, email, address, city, state, pincode,
         previous_due, membership_card, loyalty_points, whatsapp_opt_in, is_synced, updated_at, created_at
       ) VALUES (
         @id, @name, @mobile, @email, @address, @city, @state, @pincode,
         0, NULL, 0, @whatsapp_opt_in, 0, datetime('now'), datetime('now')
       )`,
    ).run({
      id,
      name,
      mobile,
      email: email ?? null,
      address: address ?? null,
      city: city ?? null,
      state: state ?? null,
      pincode: pincode ?? null,
      whatsapp_opt_in: whatsappOptIn ?? 0,
    });

    return this.mapCustomer(
      db.prepare('SELECT * FROM pos_customers WHERE id = @id').get({ id }) as Record<string, unknown>,
    );
  }

  /**
   * Merge contact fields from central `/parties/customers` without touching stock.
   * Preserves local outbox edits (`is_synced = 0`).
   */
  hydrateCustomerDirectory(
    customers: Array<{
      id: string;
      name: string;
      mobile: string;
      email?: string | null;
      address?: string | null;
      city?: string | null;
      state?: string | null;
      pincode?: string | null;
      outstandingDue?: number;
      previousDue?: number;
      membershipCard?: string | null;
      loyaltyPoints?: number;
      whatsappOptIn?: boolean;
    }>,
  ): number {
    const mapped = customers
      .map((c) => ({
        id: String(c.id),
        name: String(c.name ?? '').trim(),
        mobile: String(c.mobile ?? '').replace(/\D/g, ''),
        email: c.email ?? null,
        address: c.address ?? null,
        city: c.city ?? null,
        state: c.state ?? null,
        pincode: c.pincode ?? null,
        previousDue: Number(c.previousDue ?? c.outstandingDue ?? 0),
        membershipCard: c.membershipCard ?? null,
        loyaltyPoints: Number(c.loyaltyPoints ?? 0),
        whatsappOptIn: Boolean(c.whatsappOptIn),
      }))
      .filter((c) => c.id && c.name && c.mobile.length >= 10);

    if (mapped.length === 0) return 0;
    this.applyPulledState({ customers: mapped, lots: [], productDiscards: [] });
    return mapped.length;
  }

  deleteDraftInvoice(invoiceId: string): void {
    const db = getDatabase();
    const row = db
      .prepare('SELECT id, status FROM order_invoices_local WHERE id = @id')
      .get({ id: invoiceId }) as { id: string; status: string } | undefined;

    if (!row) throw new Error('Draft not found');
    if (row.status !== InvoiceStatus.DRAFT) {
      throw new Error('Only draft invoices can be deleted');
    }

    const wipe = db.transaction(() => {
      db.prepare('DELETE FROM order_items_local WHERE order_id = @id').run({ id: invoiceId });
      db.prepare('DELETE FROM order_invoices_local WHERE id = @id AND status = \'DRAFT\'').run({
        id: invoiceId,
      });
    });
    wipe();
  }

  resolveBarcode(barcode: string): BarcodeResolutionResult {
    const normalized = barcode.trim();
    if (normalized.length === 0) throw new Error('Barcode cannot be empty');

    if (normalized.startsWith(COMPOSITE_LOT_PREFIX)) {
      return this.resolveCompositeLot(normalized);
    }
    if (this.isValidEan13(normalized)) {
      return this.resolveEan13(normalized);
    }
    return this.resolveEan13(normalized);
  }

  createInvoice(payload: CreateInvoicePayload): LocalOrderInvoice {
    if (payload.items.length === 0 && payload.status !== InvoiceStatus.DRAFT) {
      throw new Error('Invoice must contain at least one line item');
    }

    if (payload.draftId) {
      return this.saveDraftInvoice(payload.draftId, payload);
    }

    const session = this.auth.getSession();
    if (!session) {
      throw new Error('You must be logged in to create an invoice');
    }

    const config = this.getConfig();
    const db = getDatabase();
    const invoiceId = uuidv4();
    const createdAt = new Date().toISOString();
    const invoiceNumber = this.nextInvoiceNumber(config.facilityId);
    const totals = this.computeInvoiceTotals(payload);
    const amountTendered = payload.amountTendered ?? 0;
    const changeDue = computeChangeDue(totals.finalPayable, amountTendered);
    const customerPayload = this.buildCustomerPayload(payload);
    const paymentChannel =
      payload.saleType === SaleType.CREDIT_SALE ? PaymentChannel.CREDIT : payload.paymentChannel;

    const createTransaction = db.transaction(() => {
      db.prepare(`
        INSERT INTO order_invoices_local (
          id, invoice_number, tenant_id, facility_id, cashier_id, cashier_name,
          sale_type, status, customer_payload, customer_mobile,
          subtotal, taxable_value, tax_total, discount_total, redeem_amount,
          gross_sale, round_off, final_payable, payment_channel, coupon_code,
          bill_discount_percent, amount_tendered, change_due, return_of_invoice_id,
          origin_source, is_synced, created_at
        ) VALUES (
          @id, @invoice_number, @tenant_id, @facility_id, @cashier_id, @cashier_name,
          @sale_type, @status, @customer_payload, @customer_mobile,
          @subtotal, @taxable_value, @tax_total, @discount_total, @redeem_amount,
          @gross_sale, @round_off, @final_payable, @payment_channel, @coupon_code,
          @bill_discount_percent, @amount_tendered, @change_due, @return_of_invoice_id,
          @origin_source, 0, @created_at
        )
      `).run({
        id: invoiceId,
        invoice_number: invoiceNumber,
        tenant_id: config.tenantId,
        facility_id: session.facility.id,
        cashier_id: session.user.id,
        cashier_name: session.user.displayName,
        sale_type: payload.saleType,
        status: payload.status,
        customer_payload: JSON.stringify(customerPayload),
        customer_mobile: payload.customerMobile,
        subtotal: totals.subtotal,
        taxable_value: totals.taxableValue,
        tax_total: totals.taxTotal,
        discount_total: totals.discountTotal,
        redeem_amount: 0,
        gross_sale: totals.grossSale,
        round_off: payload.roundOff,
        final_payable: totals.finalPayable,
        payment_channel: paymentChannel,
        coupon_code: null,
        bill_discount_percent: payload.billDiscountPercent ?? 0,
        amount_tendered: amountTendered,
        change_due: changeDue,
        return_of_invoice_id: payload.returnOfInvoiceId ?? null,
        origin_source: OrderOriginSource.OFFLINE_POS,
        created_at: createdAt,
      });

      this.replaceInvoiceItems(invoiceId, payload.items);

      if (payload.status === InvoiceStatus.COMPLETED) {
        this.applyCompletedInvoiceEffects(payload, totals.finalPayable, invoiceId);
      }
    });

    createTransaction();
    return this.getInvoiceById(invoiceId);
  }

  private saveDraftInvoice(draftId: string, payload: CreateInvoicePayload): LocalOrderInvoice {
    const session = this.auth.getSession();
    if (!session) {
      throw new Error('You must be logged in to update an invoice');
    }

    const existing = this.getInvoiceById(draftId);
    if (existing.status !== InvoiceStatus.DRAFT) {
      throw new Error('Only draft invoices can be edited');
    }

    const db = getDatabase();
    const totals = this.computeInvoiceTotals(payload);
    const amountTendered = payload.amountTendered ?? 0;
    const changeDue = computeChangeDue(totals.finalPayable, amountTendered);
    const customerPayload = this.buildCustomerPayload(payload);
    const paymentChannel =
      payload.saleType === SaleType.CREDIT_SALE ? PaymentChannel.CREDIT : payload.paymentChannel;

    const updateTransaction = db.transaction(() => {
      db.prepare(`
        UPDATE order_invoices_local SET
          sale_type = @sale_type,
          status = @status,
          customer_payload = @customer_payload,
          customer_mobile = @customer_mobile,
          subtotal = @subtotal,
          taxable_value = @taxable_value,
          tax_total = @tax_total,
          discount_total = @discount_total,
          redeem_amount = 0,
          gross_sale = @gross_sale,
          round_off = @round_off,
          final_payable = @final_payable,
          payment_channel = @payment_channel,
          coupon_code = NULL,
          bill_discount_percent = @bill_discount_percent,
          amount_tendered = @amount_tendered,
          change_due = @change_due,
          return_of_invoice_id = @return_of_invoice_id,
          cashier_id = @cashier_id,
          cashier_name = @cashier_name
        WHERE id = @id AND status = 'DRAFT'
      `).run({
        id: draftId,
        sale_type: payload.saleType,
        status: payload.status,
        customer_payload: JSON.stringify(customerPayload),
        customer_mobile: payload.customerMobile,
        subtotal: totals.subtotal,
        taxable_value: totals.taxableValue,
        tax_total: totals.taxTotal,
        discount_total: totals.discountTotal,
        gross_sale: totals.grossSale,
        round_off: payload.roundOff,
        final_payable: totals.finalPayable,
        payment_channel: paymentChannel,
        bill_discount_percent: payload.billDiscountPercent ?? 0,
        amount_tendered: amountTendered,
        change_due: changeDue,
        return_of_invoice_id: payload.returnOfInvoiceId ?? null,
        cashier_id: session.user.id,
        cashier_name: session.user.displayName,
      });

      this.replaceInvoiceItems(draftId, payload.items);

      if (payload.status === InvoiceStatus.COMPLETED) {
        this.applyCompletedInvoiceEffects(payload, totals.finalPayable, draftId);
      }
    });

    updateTransaction();
    return this.getInvoiceById(draftId);
  }

  private computeInvoiceTotals(payload: CreateInvoicePayload): {
    subtotal: number;
    discountTotal: number;
    taxTotal: number;
    taxableValue: number;
    grossSale: number;
    finalPayable: number;
  } {
    return computeTotals({
      items: payload.items,
      billDiscountPercent: payload.billDiscountPercent,
      billDiscountAmount: payload.billDiscountAmount,
      roundOff: payload.roundOff,
    });
  }

  private buildCustomerPayload(payload: {
    customer: PosCustomer | null;
    customerMobile: string;
  }): Record<string, string> {
    return payload.customer
      ? {
          id: payload.customer.id,
          name: payload.customer.name,
          phone: payload.customer.mobile,
          email: payload.customer.email ?? '',
          loyaltyId: '',
        }
      : { name: 'Walk-in Customer', phone: payload.customerMobile };
  }

  private replaceInvoiceItems(invoiceId: string, items: CartLineItem[]): void {
    const db = getDatabase();
    db.prepare('DELETE FROM order_items_local WHERE order_id = @order_id').run({
      order_id: invoiceId,
    });

    const insert = db.prepare(`
      INSERT INTO order_items_local (
        id, order_id, product_id, lot_id, barcode, company, size, color, hsn_code,
        batch_number, serial_number, price_type, box_qty, packet_qty, piece_qty,
        quantity, purchase_rate, mrp, unit_price, discount_percent, discount_amount,
        calculated_tax, net_amount
      ) VALUES (
        @id, @order_id, @product_id, @lot_id, @barcode, @company, @size, @color, @hsn_code,
        @batch_number, @serial_number, @price_type, @box_qty, @packet_qty, @piece_qty,
        @quantity, @purchase_rate, @mrp, @unit_price, @discount_percent, @discount_amount,
        @calculated_tax, @net_amount
      )
    `);

    for (const item of items) {
      insert.run({
        id: item.lineId || uuidv4(),
        order_id: invoiceId,
        product_id: item.productId,
        lot_id: item.lotId,
        barcode: item.barcode,
        company: item.company,
        size: item.size,
        color: item.color,
        hsn_code: item.hsnCode,
        batch_number: item.batchNumber,
        serial_number: item.serialNumber,
        price_type: item.priceType,
        box_qty: item.boxQty,
        packet_qty: item.packetQty,
        piece_qty: item.pieceQty,
        quantity: item.quantity,
        purchase_rate: item.purchaseRate,
        mrp: item.mrp,
        unit_price: item.unitPrice,
        discount_percent: item.discountPercent,
        discount_amount: item.discountAmount,
        calculated_tax: 0,
        net_amount: item.netAmount,
      });
    }
  }

  private applyCompletedInvoiceEffects(
    payload: CreateInvoicePayload,
    finalPayable: number,
    invoiceId: string,
    stockDeltas?: Array<{ lotId: string; productId: string; productName: string; delta: number }>,
  ): void {
    const db = getDatabase();
    const config = this.getConfig();
    const isReturn = payload.saleType === SaleType.RETURN;

    const decrementStock = db.prepare(`
      UPDATE product_lots_local
      SET quantity_on_hand = quantity_on_hand - @delta, updated_at = datetime('now')
      WHERE id = @lot_id AND quantity_on_hand >= @delta
    `);
    const incrementStock = db.prepare(`
      UPDATE product_lots_local
      SET quantity_on_hand = quantity_on_hand + @delta, updated_at = datetime('now')
      WHERE id = @lot_id
    `);
    for (const item of payload.items) {
      if (isReturn) {
        const result = incrementStock.run({ lot_id: item.lotId, delta: item.quantity });
        if (result.changes === 0) {
          throw new Error(`Lot not found for return: ${item.productName}`);
        }
        stockDeltas?.push({
          lotId: item.lotId,
          productId: item.productId,
          productName: item.productName,
          delta: item.quantity,
        });
      } else {
        const result = decrementStock.run({ lot_id: item.lotId, delta: item.quantity });
        if (result.changes === 0) {
          throw new Error(`Insufficient stock for ${item.productName} (lot ${item.batchNumber})`);
        }
        stockDeltas?.push({
          lotId: item.lotId,
          productId: item.productId,
          productName: item.productName,
          delta: -item.quantity,
        });
      }
    }

    if (isReturn && payload.returnOfInvoiceId) {
      this.assertReturnQuantitiesAllowed(payload.returnOfInvoiceId, payload.items, invoiceId);
      this.refreshOriginalReturnStatus(payload.returnOfInvoiceId);
    }

    if (
      payload.saleType === SaleType.CREDIT_SALE &&
      payload.customer &&
      payload.customer.id &&
      !payload.customer.id.startsWith('walkin-') &&
      !payload.customer.id.startsWith('draft-cust-')
    ) {
      const dueResult = db
        .prepare(
          'UPDATE pos_customers SET previous_due = previous_due + @amount WHERE id = @id',
        )
        .run({ amount: finalPayable, id: payload.customer.id });
      if (dueResult.changes === 0) {
        throw new Error('Credit sale requires a saved customer on this device');
      }
    } else if (payload.saleType === SaleType.CREDIT_SALE) {
      throw new Error('Credit sale requires a saved customer (lookup by mobile first)');
    }

    if (
      isReturn &&
      payload.customer &&
      payload.customer.id &&
      !payload.customer.id.startsWith('walkin-') &&
      !payload.customer.id.startsWith('draft-cust-')
    ) {
      db.prepare(
        `UPDATE pos_customers
         SET previous_due = CASE
           WHEN previous_due > @amount THEN previous_due - @amount
           ELSE 0
         END
         WHERE id = @id`,
      ).run({ amount: finalPayable, id: payload.customer.id });
    }

    void config;
    void invoiceId;
  }

  /**
   * Opening-stock seeds and cloud pulls can leave two rows for the same SKU+batch
   * (different UUIDs). Prefer the cloud row (lot_barcode without "~" rewrite) and
   * rewrite local FKs so invoice push uses IDs central already knows.
   */
  reconcileDuplicateLots(): { groups: number; orphansRemoved: number; refsRemapped: number } {
    const db = getDatabase();
    const groups = db
      .prepare(
        `SELECT product_sku AS productSku,
                batch_number AS batchNumber,
                facility_id AS facilityId,
                COUNT(*) AS c
         FROM product_lots_local
         WHERE IFNULL(product_sku, '') != ''
           AND IFNULL(batch_number, '') != ''
         GROUP BY product_sku, batch_number, facility_id
         HAVING COUNT(*) > 1`,
      )
      .all() as Array<{
      productSku: string;
      batchNumber: string;
      facilityId: string;
      c: number;
    }>;

    if (groups.length === 0) {
      return { groups: 0, orphansRemoved: 0, refsRemapped: 0 };
    }

    const listLots = db.prepare(
      `SELECT id, product_id AS productId, lot_barcode AS lotBarcode, updated_at AS updatedAt
       FROM product_lots_local
       WHERE product_sku = @productSku
         AND batch_number = @batchNumber
         AND facility_id = @facilityId`,
    );
    const remapOrderItems = db.prepare(
      `UPDATE order_items_local
       SET product_id = @productId, lot_id = @canonicalId
       WHERE lot_id = @orphanId`,
    );
    const remapStockEvents = db.prepare(
      `UPDATE stock_events_local
       SET product_id = @productId, lot_id = @canonicalId
       WHERE lot_id = @orphanId`,
    );
    const remapPurchaseItems = db.prepare(
      `UPDATE purchase_items_local
       SET product_id = @productId, lot_id = @canonicalId
       WHERE lot_id = @orphanId`,
    );
    const remapStocktakeLines = db.prepare(
      `UPDATE stocktake_lines_local
       SET product_id = @productId, lot_id = @canonicalId
       WHERE lot_id = @orphanId`,
    );
    const deleteLot = db.prepare(`DELETE FROM product_lots_local WHERE id = @id`);

    let orphansRemoved = 0;
    let refsRemapped = 0;

    const tx = db.transaction(() => {
      for (const group of groups) {
        const lots = listLots.all({
          productSku: group.productSku,
          batchNumber: group.batchNumber,
          facilityId: group.facilityId,
        }) as Array<{ id: string; productId: string; lotBarcode: string; updatedAt: string }>;
        if (lots.length < 2) continue;

        const ranked = [...lots].sort((a, b) => {
          const aCloud = a.lotBarcode.includes('~') ? 1 : 0;
          const bCloud = b.lotBarcode.includes('~') ? 1 : 0;
          if (aCloud !== bCloud) return aCloud - bCloud;
          return String(b.updatedAt).localeCompare(String(a.updatedAt));
        });
        const canonical = ranked[0];
        for (const orphan of ranked.slice(1)) {
          refsRemapped += remapOrderItems.run({
            productId: canonical.productId,
            canonicalId: canonical.id,
            orphanId: orphan.id,
          }).changes;
          refsRemapped += remapStockEvents.run({
            productId: canonical.productId,
            canonicalId: canonical.id,
            orphanId: orphan.id,
          }).changes;
          refsRemapped += remapPurchaseItems.run({
            productId: canonical.productId,
            canonicalId: canonical.id,
            orphanId: orphan.id,
          }).changes;
          refsRemapped += remapStocktakeLines.run({
            productId: canonical.productId,
            canonicalId: canonical.id,
            orphanId: orphan.id,
          }).changes;
          deleteLot.run({ id: orphan.id });
          orphansRemoved += 1;
        }
      }
    });
    tx();

    return { groups: groups.length, orphansRemoved, refsRemapped };
  }

  getUnsyncedInvoices(): LocalOrderInvoice[] {
    const rows = getDatabase()
      .prepare(
        `SELECT * FROM order_invoices_local WHERE is_synced = 0 AND status = 'COMPLETED' ORDER BY created_at ASC`,
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map((row) => this.hydrateInvoice(row));
  }

  getUnsyncedAttendance(): LocalAttendanceRecord[] {
    return getDatabase()
      .prepare('SELECT * FROM workforce_attendance_local WHERE is_synced = 0 ORDER BY clock_in ASC')
      .all()
      .map((row) => {
        const r = row as Record<string, unknown>;
        return {
          id: String(r.id),
          tenantId: String(r.tenant_id),
          userId: String(r.user_id),
          facilityId: String(r.facility_id),
          clockIn: String(r.clock_in),
          clockOut: r.clock_out ? String(r.clock_out) : null,
          biometricSignatureHash: String(r.biometric_signature_hash),
          isSynced: Number(r.is_synced),
        };
      });
  }

  markInvoicesSynced(invoiceIds: string[]): void {
    if (invoiceIds.length === 0) return;
    const placeholders = invoiceIds.map(() => '?').join(',');
    getDatabase()
      .prepare(`UPDATE order_invoices_local SET is_synced = 1 WHERE id IN (${placeholders})`)
      .run(...invoiceIds);
  }

  markAttendanceSynced(attendanceIds: string[]): void {
    if (attendanceIds.length === 0) return;
    const placeholders = attendanceIds.map(() => '?').join(',');
    getDatabase()
      .prepare(`UPDATE workforce_attendance_local SET is_synced = 1 WHERE id IN (${placeholders})`)
      .run(...attendanceIds);
  }

  markCustomersSynced(ids: string[]): void {
    if (ids.length === 0) return;
    const placeholders = ids.map(() => '?').join(',');
    getDatabase()
      .prepare(`UPDATE pos_customers SET is_synced = 1 WHERE id IN (${placeholders})`)
      .run(...ids);
  }

  markPurchasesSynced(ids: string[]): void {
    if (ids.length === 0) return;
    const placeholders = ids.map(() => '?').join(',');
    getDatabase()
      .prepare(`UPDATE purchases_local SET is_synced = 1 WHERE id IN (${placeholders})`)
      .run(...ids);
  }

  markSupplierPaymentsSynced(ids: string[]): void {
    if (ids.length === 0) return;
    const placeholders = ids.map(() => '?').join(',');
    getDatabase()
      .prepare(`UPDATE supplier_payments_local SET is_synced = 1 WHERE id IN (${placeholders})`)
      .run(...ids);
  }

  markExpensesSynced(ids: string[]): void {
    if (ids.length === 0) return;
    const placeholders = ids.map(() => '?').join(',');
    getDatabase()
      .prepare(`UPDATE expenses_local SET is_synced = 1 WHERE id IN (${placeholders})`)
      .run(...ids);
  }

  markStockEventsSynced(ids: string[]): void {
    if (ids.length === 0) return;
    const placeholders = ids.map(() => '?').join(',');
    getDatabase()
      .prepare(`UPDATE stock_events_local SET is_synced = 1 WHERE id IN (${placeholders})`)
      .run(...ids);
  }

  markProductDiscardsSynced(ids: string[]): void {
    if (ids.length === 0) return;
    const placeholders = ids.map(() => '?').join(',');
    getDatabase()
      .prepare(
        `UPDATE product_discard_local SET is_synced = 1 WHERE sync_id IN (${placeholders})`,
      )
      .run(...ids);
  }

  getUnsyncedProductDiscards(): Array<Record<string, unknown>> {
    return getDatabase()
      .prepare(
        `SELECT * FROM product_discard_local
         WHERE is_synced = 0 AND sync_id IS NOT NULL
         ORDER BY updated_at ASC`,
      )
      .all() as Array<Record<string, unknown>>;
  }

  markSuppliersSynced(ids: string[]): void {
    if (ids.length === 0) return;
    const placeholders = ids.map(() => '?').join(',');
    getDatabase()
      .prepare(`UPDATE pos_suppliers SET is_synced = 1 WHERE id IN (${placeholders})`)
      .run(...ids);
  }

  markExpenseSchedulesSynced(ids: string[]): void {
    if (ids.length === 0) return;
    const placeholders = ids.map(() => '?').join(',');
    getDatabase()
      .prepare(`UPDATE expense_schedules_local SET is_synced = 1 WHERE id IN (${placeholders})`)
      .run(...ids);
  }

  /** Permanently drop rejected outbox rows after operator acknowledges them. */
  abandonSyncIds(kind: 'invoices' | 'purchases' | 'expenses' | 'stock' | 'customers' | 'suppliers', ids: string[]): void {
    if (ids.length === 0) return;
    const placeholders = ids.map(() => '?').join(',');
    const table =
      kind === 'invoices'
        ? 'order_invoices_local'
        : kind === 'purchases'
          ? 'purchases_local'
          : kind === 'expenses'
            ? 'expenses_local'
            : kind === 'stock'
              ? 'stock_events_local'
              : kind === 'customers'
                ? 'pos_customers'
                : 'pos_suppliers';
    getDatabase()
      .prepare(`UPDATE ${table} SET is_synced = 1 WHERE id IN (${placeholders})`)
      .run(...ids);
  }

  setConfigValue(key: string, value: string): void {
    getDatabase()
      .prepare(
        `INSERT INTO pos_config (key, value) VALUES (@key, @value)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      )
      .run({ key, value });
  }

  getConfigValue(key: string): string | null {
    const row = getDatabase()
      .prepare('SELECT value FROM pos_config WHERE key = @key')
      .get({ key }) as { value: string } | undefined;
    return row?.value ?? null;
  }

  getPendingSyncCounts(): {
    bills: number;
    customers: number;
    purchases: number;
    stock: number;
    attendance: number;
  } {
    const db = getDatabase();
    const count = (sql: string): number =>
      Number((db.prepare(sql).get() as { c: number }).c ?? 0);
    return {
      bills: count(
        `SELECT COUNT(*) AS c FROM order_invoices_local WHERE is_synced = 0 AND status = 'COMPLETED'`,
      ),
      customers: count(
        `SELECT COUNT(*) AS c FROM pos_customers WHERE is_synced = 0 AND length(id) = 36 AND id LIKE '________-____-____-____-____________'`,
      ),
      purchases:
        count(`SELECT COUNT(*) AS c FROM purchases_local WHERE is_synced = 0`) +
        count(`SELECT COUNT(*) AS c FROM supplier_payments_local WHERE is_synced = 0`) +
        count(
          `SELECT COUNT(*) AS c FROM pos_suppliers WHERE is_synced = 0 AND length(id) = 36 AND id LIKE '________-____-____-____-____________'`,
        ),
      stock:
        count(`SELECT COUNT(*) AS c FROM stock_events_local WHERE is_synced = 0`) +
        count(
          `SELECT COUNT(*) AS c FROM product_discard_local WHERE is_synced = 0 AND sync_id IS NOT NULL`,
        ) +
        count(`SELECT COUNT(*) AS c FROM expenses_local WHERE is_synced = 0`) +
        count(`SELECT COUNT(*) AS c FROM expense_schedules_local WHERE is_synced = 0`),
      attendance: count(`SELECT COUNT(*) AS c FROM workforce_attendance_local WHERE is_synced = 0`),
    };
  }

  getUnsyncedSuppliers(): Array<Record<string, unknown>> {
    return getDatabase()
      .prepare(
        `SELECT * FROM pos_suppliers WHERE is_synced = 0 AND length(id) = 36 AND id LIKE '________-____-____-____-____________' ORDER BY updated_at ASC`,
      )
      .all() as Array<Record<string, unknown>>;
  }

  getUnsyncedExpenseSchedules(): Array<Record<string, unknown>> {
    return getDatabase()
      .prepare(`SELECT * FROM expense_schedules_local WHERE is_synced = 0 ORDER BY updated_at ASC`)
      .all() as Array<Record<string, unknown>>;
  }

  getUnsyncedCustomers(): Array<Record<string, unknown>> {
    return getDatabase()
      .prepare(
        `SELECT * FROM pos_customers WHERE is_synced = 0 AND length(id) = 36 AND id LIKE '________-____-____-____-____________' ORDER BY updated_at ASC`,
      )
      .all() as Array<Record<string, unknown>>;
  }

  getUnsyncedPurchases(): Array<Record<string, unknown>> {
    const purchases = getDatabase()
      .prepare(`SELECT * FROM purchases_local WHERE is_synced = 0 ORDER BY created_at ASC`)
      .all() as Array<Record<string, unknown>>;
    return purchases.map((purchase) => {
      const items = getDatabase()
        .prepare(`SELECT * FROM purchase_items_local WHERE purchase_id = @id`)
        .all({ id: purchase.id }) as Array<Record<string, unknown>>;
      return { ...purchase, items };
    });
  }

  getUnsyncedSupplierPayments(): Array<Record<string, unknown>> {
    return getDatabase()
      .prepare(`SELECT * FROM supplier_payments_local WHERE is_synced = 0 ORDER BY created_at ASC`)
      .all() as Array<Record<string, unknown>>;
  }

  getUnsyncedExpenses(): Array<Record<string, unknown>> {
    return getDatabase()
      .prepare(`SELECT * FROM expenses_local WHERE is_synced = 0 ORDER BY created_at ASC`)
      .all() as Array<Record<string, unknown>>;
  }

  getUnsyncedStockEvents(): Array<Record<string, unknown>> {
    return getDatabase()
      .prepare(`SELECT * FROM stock_events_local WHERE is_synced = 0 ORDER BY created_at ASC`)
      .all() as Array<Record<string, unknown>>;
  }

  countCustomers(): number {
    const row = getDatabase().prepare(`SELECT COUNT(*) AS n FROM pos_customers`).get() as {
      n: number;
    };
    return Number(row?.n ?? 0);
  }

  listAllCustomers(query = ''): PosCustomer[] {
    const like = `%${query.trim().replace(/%/g, '')}%`;
    // No hard cap — full directory must list after sync (was wrongly LIMIT 500 in dist).
    const rows = getDatabase()
      .prepare(
        query.trim()
          ? `SELECT * FROM pos_customers
             WHERE name LIKE @like COLLATE NOCASE
                OR mobile LIKE @like
                OR IFNULL(membership_card, '') LIKE @like COLLATE NOCASE
                OR IFNULL(address, '') LIKE @like COLLATE NOCASE
                OR IFNULL(city, '') LIKE @like COLLATE NOCASE
                OR IFNULL(pincode, '') LIKE @like
             ORDER BY name ASC`
          : `SELECT * FROM pos_customers ORDER BY name ASC`,
      )
      .all(query.trim() ? { like } : {}) as Array<Record<string, unknown>>;
    return rows.map((row) => this.mapCustomer(row));
  }

  listSuppliersLocal(): Array<{
    id: string;
    name: string;
    mobile: string | null;
    email: string | null;
    gstin: string | null;
    outstandingDue: number;
  }> {
    const rows = getDatabase()
      .prepare(`SELECT * FROM pos_suppliers ORDER BY name ASC`)
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      mobile: r.mobile ? String(r.mobile) : null,
      email: r.email ? String(r.email) : null,
      gstin: r.gstin ? String(r.gstin) : null,
      outstandingDue: Number(r.outstanding_due ?? 0),
    }));
  }

  upsertSupplierLocal(input: {
    id?: string;
    name: string;
    mobile?: string;
    email?: string;
    gstin?: string;
  }): {
    id: string;
    name: string;
    mobile: string | null;
    email: string | null;
    gstin: string | null;
    outstandingDue: number;
  } {
    const name = input.name.trim();
    if (!name) throw new Error('Supplier name required');
    const mobile = input.mobile?.trim() || null;
    const email = input.email?.trim() || null;
    const gstin = input.gstin?.trim() || null;
    const db = getDatabase();

    if (input.id) {
      const existing = db
        .prepare(`SELECT id, outstanding_due AS outstandingDue FROM pos_suppliers WHERE id = @id`)
        .get({ id: input.id }) as { id: string; outstandingDue: number } | undefined;
      if (existing) {
        db.prepare(
          `UPDATE pos_suppliers
           SET name = @name, mobile = @mobile, email = @email, gstin = @gstin,
               is_synced = 0, updated_at = datetime('now')
           WHERE id = @id`,
        ).run({ id: existing.id, name, mobile, email, gstin });
        return {
          id: existing.id,
          name,
          mobile,
          email,
          gstin,
          outstandingDue: Number(existing.outstandingDue ?? 0),
        };
      }
    }

    const id = input.id || uuidv4();
    db.prepare(
      `INSERT INTO pos_suppliers (id, name, mobile, email, gstin, outstanding_due, is_synced, updated_at)
       VALUES (@id, @name, @mobile, @email, @gstin, 0, 0, datetime('now'))`,
    ).run({ id, name, mobile, email, gstin });
    return { id, name, mobile, email, gstin, outstandingDue: 0 };
  }

  listPurchasesLocal(): Array<Record<string, unknown>> {
    const db = getDatabase();
    const purchases = db
      .prepare(`SELECT * FROM purchases_local ORDER BY created_at DESC LIMIT 200`)
      .all() as Array<Record<string, unknown>>;
    const itemStmt = db.prepare(`SELECT * FROM purchase_items_local WHERE purchase_id = @id`);
    return purchases.map((purchase) => ({
      ...purchase,
      items: itemStmt.all({ id: purchase.id }) as Array<Record<string, unknown>>,
    }));
  }

  /** Every purchased line of one product on this device (newest first). */
  getProductPurchaseHistoryLocal(
    productId: string,
    filters: { from?: string; to?: string; supplierId?: string; facilityId?: string } = {},
  ): Array<Record<string, unknown>> {
    const where: string[] = [`i.product_id = @productId`, `p.status = 'COMPLETED'`];
    const params: Record<string, unknown> = { productId };
    if (filters.from) {
      where.push(`p.invoice_date >= @from`);
      params.from = filters.from;
    }
    if (filters.to) {
      where.push(`p.invoice_date <= @to`);
      params.to = filters.to;
    }
    if (filters.supplierId) {
      where.push(`p.supplier_id = @supplierId`);
      params.supplierId = filters.supplierId;
    }
    if (filters.facilityId) {
      where.push(`p.facility_id = @facilityId`);
      params.facilityId = filters.facilityId;
    }
    return getDatabase()
      .prepare(
        `SELECT i.id AS id, i.purchase_id AS purchaseId, p.invoice_number AS invoiceNumber,
                p.invoice_date AS invoiceDate, p.supplier_id AS supplierId, s.name AS supplierName,
                p.facility_id AS facilityId, i.product_id AS productId, i.product_name AS productName,
                i.lot_id AS lotId, i.quantity AS quantity, i.purchase_rate AS purchaseRate,
                i.mrp AS mrp, i.sale_rate AS saleRate,
                (i.quantity * i.purchase_rate) AS lineTotal
         FROM purchase_items_local i
         JOIN purchases_local p ON p.id = i.purchase_id
         LEFT JOIN pos_suppliers s ON s.id = p.supplier_id
         WHERE ${where.join(' AND ')}
         ORDER BY p.invoice_date DESC, p.created_at DESC
         LIMIT 2000`,
      )
      .all(params) as Array<Record<string, unknown>>;
  }

  createPurchaseLocal(input: {
    supplierId: string;
    invoiceNumber?: string;
    invoiceDate: string;
    remark?: string;
    paidAmount?: number;
    paymentMode?: string;
    items: Array<{
      productId?: string;
      productName: string;
      barcode?: string;
      sku?: string;
      quantity: number;
      purchaseRate: number;
      mrp: number;
      saleRate: number;
      gstPercent?: number;
      isNewProduct?: boolean;
    }>;
  }): Record<string, unknown> {
    if (!input.items.length) throw new Error('Purchase needs items');
    assertValidPurchaseLines(input.items);
    const config = this.getConfig();
    const id = uuidv4();
    const createdAt = new Date().toISOString();
    const subtotal = input.items.reduce((s, i) => s + i.quantity * i.purchaseRate, 0);
    const taxTotal = 0;
    const grandTotal = subtotal + taxTotal;
    const paidAmount = Math.min(Math.max(0, input.paidAmount ?? 0), grandTotal);
    const dueAmount = Math.round((grandTotal - paidAmount) * 100) / 100;
    const paymentStatus =
      dueAmount <= 0 ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'UNPAID';

    const tx = getDatabase().transaction(() => {
      getDatabase()
        .prepare(
          `INSERT INTO purchases_local (
            id, tenant_id, facility_id, supplier_id, invoice_number, invoice_date,
            gst_mode, status, remark, other_charges, subtotal, tax_total, grand_total,
            paid_amount, due_amount, payment_status, payment_mode, is_synced, created_at
          ) VALUES (
            @id, @tenant_id, @facility_id, @supplier_id, @invoice_number, @invoice_date,
            'NON_GST', 'COMPLETED', @remark, 0, @subtotal, @tax_total, @grand_total,
            @paid_amount, @due_amount, @payment_status, @payment_mode, 0, @created_at
          )`,
        )
        .run({
          id,
          tenant_id: config.tenantId,
          facility_id: config.facilityId,
          supplier_id: input.supplierId,
          invoice_number: input.invoiceNumber ?? null,
          invoice_date: input.invoiceDate,
          remark: input.remark ?? null,
          subtotal,
          tax_total: taxTotal,
          grand_total: grandTotal,
          paid_amount: paidAmount,
          due_amount: dueAmount,
          payment_status: paymentStatus,
          payment_mode: paidAmount > 0 ? (input.paymentMode ?? 'CASH') : null,
          created_at: createdAt,
        });

      const insertItem = getDatabase().prepare(
        `INSERT INTO purchase_items_local (
          id, purchase_id, product_id, product_name, barcode, sku, quantity,
          purchase_rate, mrp, sale_rate, gst_percent, lot_id, is_new_product
        ) VALUES (
          @id, @purchase_id, @product_id, @product_name, @barcode, @sku, @quantity,
          @purchase_rate, @mrp, @sale_rate, @gst_percent, @lot_id, @is_new_product
        )`,
      );

      for (const item of input.items) {
        let productId = item.productId;
        const isNewProduct = !productId || Boolean(item.isNewProduct);
        if (isNewProduct) {
          productId = productId || uuidv4();
        }

        // Reuse lot only when MRP + cost match; otherwise create a new multi-MRP lot.
        const matchingLot = productId
          ? (getDatabase()
              .prepare(
                `SELECT id FROM product_lots_local
                 WHERE product_id = @product_id AND facility_id = @facility_id
                   AND mrp = @mrp AND cost_price = @cost
                 ORDER BY updated_at DESC LIMIT 1`,
              )
              .get({
                product_id: productId,
                facility_id: config.facilityId,
                mrp: item.mrp,
                cost: item.purchaseRate,
              }) as { id: string } | undefined)
          : undefined;

        const useLotId = matchingLot?.id ?? uuidv4();
        if (!matchingLot) {
          const sku = (item.sku || item.barcode || item.productName).slice(0, 24);
          const barcode = (item.barcode || sku).slice(0, 32);
          const lotBarcode = this.allocateUniqueLotBarcode(`LOT-${useLotId.replace(/-/g, '')}`);
          getDatabase()
            .prepare(
              `INSERT INTO product_lots_local (
                id, product_id, product_name, product_sku, base_barcode, company, size, color, hsn_code,
                batch_number, cost_price, mrp, sale_rate, manufacture_date, expiry_date, lot_barcode,
                quantity_on_hand, aisle_shelf_location, facility_id, updated_at
              ) VALUES (
                @id, @product_id, @product_name, @sku, @barcode, '', '', '', '',
                @batch, @cost, @mrp, @sale, datetime('now'), datetime('now', '+365 days'), @lot_barcode,
                @qty, NULL, @facility_id, datetime('now')
              )`,
            )
            .run({
              id: useLotId,
              product_id: productId,
              product_name: item.productName,
              sku,
              barcode,
              batch: `PUR-${(input.invoiceNumber ?? id).slice(0, 8)}`,
              cost: item.purchaseRate,
              mrp: item.mrp,
              sale: item.saleRate,
              lot_barcode: lotBarcode,
              qty: item.quantity,
              facility_id: config.facilityId,
            });
        } else {
          getDatabase()
            .prepare(
              `UPDATE product_lots_local
               SET quantity_on_hand = quantity_on_hand + @qty,
                   sale_rate = @sale,
                   updated_at = datetime('now')
               WHERE id = @id`,
            )
            .run({ id: useLotId, qty: item.quantity, sale: item.saleRate });
        }

        // Keep sibling lots' "current" sale context: bump updated_at on this lot as latest purchase.
        // listProducts uses latest-updated lot as current MRP/sale/cost.

        insertItem.run({
          id: uuidv4(),
          purchase_id: id,
          product_id: productId,
          product_name: item.productName,
          barcode: item.barcode ?? null,
          sku: item.sku ?? item.barcode ?? null,
          quantity: item.quantity,
          purchase_rate: item.purchaseRate,
          mrp: item.mrp,
          sale_rate: item.saleRate,
          gst_percent: 0,
          lot_id: useLotId,
          is_new_product: isNewProduct ? 1 : 0,
        });
      }

      if (dueAmount > 0) {
        getDatabase()
          .prepare(
            `UPDATE pos_suppliers
             SET outstanding_due = outstanding_due + @due, is_synced = 0, updated_at = datetime('now')
             WHERE id = @id`,
          )
          .run({ due: dueAmount, id: input.supplierId });
      }
    });
    tx();

    return {
      id,
      facilityId: config.facilityId,
      supplierId: input.supplierId,
      invoiceNumber: input.invoiceNumber ?? null,
      invoiceDate: input.invoiceDate,
      grandTotal,
      paidAmount,
      dueAmount,
      paymentStatus,
      status: 'COMPLETED',
      isSynced: 0,
    };
  }

  /**
   * Purchase return / debit note on this device: stock of the exact product + MRP + cost lot
   * goes down (refused when there is not enough), the supplier's due goes down (never below 0).
   * Stored as a purchases_local row with status RETURNED so it syncs like a purchase.
   */
  createPurchaseReturnLocal(input: {
    supplierId: string;
    debitNoteNumber?: string;
    returnDate: string;
    remark?: string;
    items: Array<{
      productId?: string;
      productName: string;
      barcode?: string;
      sku?: string;
      quantity: number;
      purchaseRate: number;
      mrp: number;
      saleRate?: number;
    }>;
  }): Record<string, unknown> {
    if (!input.items.length) throw new Error('Return needs items');
    assertValidPurchaseLines(input.items);
    const db = getDatabase();
    const config = this.getConfig();
    const supplier = db
      .prepare(`SELECT id, outstanding_due FROM pos_suppliers WHERE id = @id`)
      .get({ id: input.supplierId }) as { id: string; outstanding_due: number } | undefined;
    if (!supplier) throw new Error('Supplier not found');

    const round2 = (n: number): number => Math.round(n * 100) / 100;
    const id = uuidv4();
    const total = round2(input.items.reduce((s, i) => s + i.quantity * i.purchaseRate, 0));

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO purchases_local (
          id, tenant_id, facility_id, supplier_id, invoice_number, invoice_date,
          gst_mode, status, remark, other_charges, subtotal, tax_total, grand_total,
          paid_amount, due_amount, payment_status, payment_mode, is_synced, created_at
        ) VALUES (
          @id, @tenant_id, @facility_id, @supplier_id, @invoice_number, @invoice_date,
          'NON_GST', 'RETURNED', @remark, 0, @total, 0, @total,
          0, 0, 'PAID', NULL, 0, @created_at
        )`,
      ).run({
        id,
        tenant_id: config.tenantId,
        facility_id: config.facilityId,
        supplier_id: input.supplierId,
        invoice_number: input.debitNoteNumber?.trim() || null,
        invoice_date: input.returnDate,
        remark: input.remark?.trim() || null,
        total,
        created_at: new Date().toISOString(),
      });

      const insertItem = db.prepare(
        `INSERT INTO purchase_items_local (
          id, purchase_id, product_id, product_name, barcode, sku, quantity,
          purchase_rate, mrp, sale_rate, gst_percent, lot_id, is_new_product
        ) VALUES (
          @id, @purchase_id, @product_id, @product_name, @barcode, @sku, @quantity,
          @purchase_rate, @mrp, @sale_rate, 0, @lot_id, 0
        )`,
      );
      const findLots = db.prepare(
        `SELECT id, quantity_on_hand FROM product_lots_local
         WHERE product_id = @product_id AND facility_id = @facility_id
           AND mrp = @mrp AND cost_price = @cost AND quantity_on_hand > 0
         ORDER BY updated_at ASC`,
      );
      const takeFromLot = db.prepare(
        `UPDATE product_lots_local
         SET quantity_on_hand = quantity_on_hand - @take, updated_at = datetime('now')
         WHERE id = @id`,
      );

      for (const item of input.items) {
        if (!item.productId) throw new Error(`"${item.productName}": pick a product from the catalog`);
        const lots = findLots.all({
          product_id: item.productId,
          facility_id: config.facilityId,
          mrp: item.mrp,
          cost: item.purchaseRate,
        }) as Array<{ id: string; quantity_on_hand: number }>;
        const available = lots.reduce((sum, l) => sum + Number(l.quantity_on_hand), 0);
        if (available < item.quantity) {
          throw new Error(
            `"${item.productName}" (MRP ₹${item.mrp}, cost ₹${item.purchaseRate}): only ${available} in stock here, cannot return ${item.quantity}`,
          );
        }
        let remaining = item.quantity;
        for (const lot of lots) {
          if (remaining <= 0) break;
          const take = Math.min(Number(lot.quantity_on_hand), remaining);
          takeFromLot.run({ id: lot.id, take });
          remaining -= take;
        }
        insertItem.run({
          id: uuidv4(),
          purchase_id: id,
          product_id: item.productId,
          product_name: item.productName,
          barcode: item.barcode ?? null,
          sku: item.sku ?? item.barcode ?? null,
          quantity: item.quantity,
          purchase_rate: item.purchaseRate,
          mrp: item.mrp,
          sale_rate: item.saleRate && item.saleRate > 0 ? item.saleRate : item.mrp,
          lot_id: lots[0]?.id ?? null,
        });
      }

      const applied = Math.min(Math.max(0, Number(supplier.outstanding_due)), total);
      if (applied > 0) {
        db.prepare(
          `UPDATE pos_suppliers
           SET outstanding_due = outstanding_due - @applied, is_synced = 0, updated_at = datetime('now')
           WHERE id = @id`,
        ).run({ applied, id: input.supplierId });
      }
    });
    tx();

    return {
      id,
      facilityId: config.facilityId,
      supplierId: input.supplierId,
      invoiceNumber: input.debitNoteNumber?.trim() || null,
      invoiceDate: input.returnDate,
      grandTotal: total,
      paidAmount: 0,
      dueAmount: 0,
      paymentStatus: 'PAID',
      status: 'RETURNED',
      isSynced: 0,
    };
  }

  /**
   * Edit a purchase that has not synced yet (reverse + re-apply in one transaction):
   * lot quantities and the supplier balance are adjusted by the difference, and the edit is
   * refused when it would remove units that were already sold, moved or dumped.
   */
  updatePurchaseLocal(
    purchaseId: string,
    input: {
      supplierId?: string;
      invoiceNumber?: string | null;
      invoiceDate?: string;
      remark?: string | null;
      paidAmount?: number;
      paymentMode?: string;
      items: Array<{
        productId?: string;
        productName: string;
        barcode?: string;
        sku?: string;
        quantity: number;
        purchaseRate: number;
        mrp: number;
        saleRate: number;
        gstPercent?: number;
        isNewProduct?: boolean;
      }>;
    },
  ): Record<string, unknown> {
    const db = getDatabase();
    const purchase = db
      .prepare(`SELECT * FROM purchases_local WHERE id = @id`)
      .get({ id: purchaseId }) as Record<string, unknown> | undefined;
    if (!purchase) throw new Error('Purchase not found');
    if (Number(purchase.is_synced) === 1) {
      throw new Error('This purchase is already synced to the server. Edit it from the Admin portal (online).');
    }
    if (String(purchase.status ?? 'COMPLETED') !== 'COMPLETED') {
      throw new Error('Only completed purchases can be edited');
    }
    assertValidPurchaseLines(input.items);

    const facilityId = String(purchase.facility_id);
    const oldSupplierId = String(purchase.supplier_id);
    const newSupplierId = input.supplierId?.trim() || oldSupplierId;
    const oldDue = Number(purchase.due_amount ?? 0);
    const oldPaid = Number(purchase.paid_amount ?? 0);
    const invoiceNumber =
      input.invoiceNumber === undefined
        ? ((purchase.invoice_number as string | null) ?? null)
        : input.invoiceNumber?.trim() || null;
    const invoiceDate = input.invoiceDate?.trim() || String(purchase.invoice_date);
    const remark =
      input.remark === undefined ? ((purchase.remark as string | null) ?? null) : input.remark?.trim() || null;

    const supplierExists = db
      .prepare(`SELECT id FROM pos_suppliers WHERE id = @id`)
      .get({ id: newSupplierId });
    if (!supplierExists) throw new Error('Supplier not found');

    const round2 = (n: number): number => Math.round(n * 100) / 100;
    const subtotal = round2(input.items.reduce((sum, i) => sum + i.quantity * i.purchaseRate, 0));
    const grandTotal = subtotal;
    const paidAmount = round2(Math.min(Math.max(0, input.paidAmount ?? oldPaid), grandTotal));
    const dueAmount = round2(grandTotal - paidAmount);
    const paymentStatus = dueAmount <= 0 ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'UNPAID';
    const paymentMode =
      paidAmount > 0 ? (input.paymentMode ?? (purchase.payment_mode as string | null) ?? 'CASH') : null;

    const tx = db.transaction(() => {
      const oldItems = db
        .prepare(`SELECT * FROM purchase_items_local WHERE purchase_id = @id`)
        .all({ id: purchaseId }) as Array<Record<string, unknown>>;
      const oldLotIds = [...new Set(oldItems.map((i) => i.lot_id).filter(Boolean).map(String))];
      const lotById = db.prepare(
        `SELECT id, product_id, mrp, cost_price, quantity_on_hand FROM product_lots_local WHERE id = @id`,
      );
      const oldLots = oldLotIds
        .map((lotId) => lotById.get({ id: lotId }) as Record<string, unknown> | undefined)
        .filter((l): l is Record<string, unknown> => Boolean(l));

      const deltas = new Map<string, number>();
      const labels = new Map<string, string>();
      const addDelta = (lotId: string, delta: number): void => {
        deltas.set(lotId, (deltas.get(lotId) ?? 0) + delta);
      };
      for (const item of oldItems) {
        if (!item.lot_id) continue;
        const lotId = String(item.lot_id);
        addDelta(lotId, -Number(item.quantity));
        labels.set(
          lotId,
          `"${item.product_name}" (MRP ₹${Number(item.mrp)}, cost ₹${Number(item.purchase_rate)})`,
        );
      }

      const findLot = db.prepare(
        `SELECT id FROM product_lots_local
         WHERE product_id = @product_id AND facility_id = @facility_id
           AND mrp = @mrp AND cost_price = @cost
         ORDER BY updated_at DESC LIMIT 1`,
      );
      const insertLot = db.prepare(
        `INSERT INTO product_lots_local (
           id, product_id, product_name, product_sku, base_barcode, company, size, color, hsn_code,
           batch_number, cost_price, mrp, sale_rate, manufacture_date, expiry_date, lot_barcode,
           quantity_on_hand, aisle_shelf_location, facility_id, updated_at
         ) VALUES (
           @id, @product_id, @product_name, @sku, @barcode, '', '', '', '',
           @batch, @cost, @mrp, @sale, datetime('now'), datetime('now', '+365 days'), @lot_barcode,
           0, NULL, @facility_id, datetime('now')
         )`,
      );
      const setLotSale = db.prepare(
        `UPDATE product_lots_local SET sale_rate = @sale, updated_at = datetime('now') WHERE id = @id`,
      );
      const insertItem = db.prepare(
        `INSERT INTO purchase_items_local (
           id, purchase_id, product_id, product_name, barcode, sku, quantity,
           purchase_rate, mrp, sale_rate, gst_percent, lot_id, is_new_product
         ) VALUES (
           @id, @purchase_id, @product_id, @product_name, @barcode, @sku, @quantity,
           @purchase_rate, @mrp, @sale_rate, 0, @lot_id, @is_new_product
         )`,
      );

      const newRows: Array<Record<string, unknown>> = [];
      for (const item of input.items) {
        const isNewProduct = !item.productId || Boolean(item.isNewProduct);
        const productId = item.productId || uuidv4();
        const sale = item.saleRate > 0 ? item.saleRate : item.mrp;

        // Reuse the lot this bill already had when product + MRP + cost still match.
        let lotId: string | undefined = oldLots.find(
          (l) =>
            String(l.product_id) === productId &&
            round2(Number(l.mrp)) === round2(item.mrp) &&
            round2(Number(l.cost_price)) === round2(item.purchaseRate),
        )?.id as string | undefined;
        if (!lotId) {
          lotId = (
            findLot.get({
              product_id: productId,
              facility_id: facilityId,
              mrp: item.mrp,
              cost: item.purchaseRate,
            }) as { id: string } | undefined
          )?.id;
        }
        if (!lotId) {
          lotId = uuidv4();
          const sku = (item.sku || item.barcode || item.productName).slice(0, 24);
          insertLot.run({
            id: lotId,
            product_id: productId,
            product_name: item.productName,
            sku,
            barcode: (item.barcode || sku).slice(0, 32),
            batch: `PUR-${(invoiceNumber ?? purchaseId).slice(0, 8)}`,
            cost: item.purchaseRate,
            mrp: item.mrp,
            sale,
            lot_barcode: this.allocateUniqueLotBarcode(`LOT-${lotId.replace(/-/g, '')}`),
            facility_id: facilityId,
          });
        } else {
          setLotSale.run({ id: lotId, sale });
        }
        if (!labels.has(lotId)) {
          labels.set(lotId, `"${item.productName}" (MRP ₹${item.mrp}, cost ₹${item.purchaseRate})`);
        }
        addDelta(lotId, item.quantity);
        newRows.push({
          id: uuidv4(),
          purchase_id: purchaseId,
          product_id: productId,
          product_name: item.productName,
          barcode: item.barcode ?? null,
          sku: item.sku ?? item.barcode ?? null,
          quantity: item.quantity,
          purchase_rate: item.purchaseRate,
          mrp: item.mrp,
          sale_rate: sale,
          lot_id: lotId,
          is_new_product: isNewProduct ? 1 : 0,
        });
      }

      // Apply stock changes; refuse when a lot would go below zero.
      for (const [lotId, delta] of deltas) {
        if (delta === 0) continue;
        const lot = lotById.get({ id: lotId }) as { quantity_on_hand: number } | undefined;
        const onHand = Number(lot?.quantity_on_hand ?? 0);
        if (onHand + delta < 0) {
          throw new Error(
            `Cannot save this edit: ${labels.get(lotId) ?? 'a lot'} has only ${onHand} in stock now, ` +
              `but the edit needs to remove ${-delta}. The rest was already sold, transferred or dumped.`,
          );
        }
        db.prepare(
          `UPDATE product_lots_local
           SET quantity_on_hand = quantity_on_hand + @delta, updated_at = datetime('now')
           WHERE id = @id`,
        ).run({ id: lotId, delta });
      }

      db.prepare(`DELETE FROM purchase_items_local WHERE purchase_id = @id`).run({ id: purchaseId });
      for (const row of newRows) insertItem.run(row);

      // Lots this edit emptied and nothing references any more are removed.
      const keptLotIds = new Set(newRows.map((r) => String(r.lot_id)));
      for (const lotId of oldLotIds) {
        if (keptLotIds.has(lotId)) continue;
        const lot = lotById.get({ id: lotId }) as { quantity_on_hand: number } | undefined;
        if (!lot || Number(lot.quantity_on_hand) !== 0) continue;
        const refs = (table: string): number =>
          Number(
            (
              db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE lot_id = @id`).get({ id: lotId }) as {
                c: number;
              }
            ).c,
          );
        if (
          refs('purchase_items_local') === 0 &&
          refs('order_items_local') === 0 &&
          refs('stocktake_lines_local') === 0
        ) {
          db.prepare(`DELETE FROM product_lots_local WHERE id = @id`).run({ id: lotId });
        }
      }

      db.prepare(
        `UPDATE purchases_local
         SET supplier_id = @supplier_id, invoice_number = @invoice_number, invoice_date = @invoice_date,
             remark = @remark, subtotal = @subtotal, grand_total = @grand_total, paid_amount = @paid_amount,
             due_amount = @due_amount, payment_status = @payment_status, payment_mode = @payment_mode,
             is_synced = 0
         WHERE id = @id`,
      ).run({
        id: purchaseId,
        supplier_id: newSupplierId,
        invoice_number: invoiceNumber,
        invoice_date: invoiceDate,
        remark,
        subtotal,
        grand_total: grandTotal,
        paid_amount: paidAmount,
        due_amount: dueAmount,
        payment_status: paymentStatus,
        payment_mode: paymentMode,
      });

      const adjustSupplier = (supplierId: string, change: number): void => {
        if (round2(change) === 0) return;
        db.prepare(
          `UPDATE pos_suppliers
           SET outstanding_due = MAX(0, ROUND(outstanding_due + @change, 2)),
               is_synced = 0, updated_at = datetime('now')
           WHERE id = @id`,
        ).run({ id: supplierId, change });
      };
      if (oldSupplierId === newSupplierId) {
        adjustSupplier(newSupplierId, dueAmount - oldDue);
      } else {
        adjustSupplier(oldSupplierId, -oldDue);
        adjustSupplier(newSupplierId, dueAmount);
      }
    });
    tx();

    return {
      id: purchaseId,
      facilityId,
      supplierId: newSupplierId,
      invoiceNumber,
      invoiceDate,
      grandTotal,
      paidAmount,
      dueAmount,
      paymentStatus,
      status: 'COMPLETED',
      isSynced: 0,
    };
  }

  paySupplierLocal(input: {
    supplierId: string;
    amount: number;
    paymentMode: string;
    entryDate: string;
    remark?: string;
  }): { outstandingDue: number; paymentId: string } {
    const config = this.getConfig();
    const supplier = getDatabase()
      .prepare(`SELECT * FROM pos_suppliers WHERE id = @id`)
      .get({ id: input.supplierId }) as Record<string, unknown> | undefined;
    if (!supplier) throw new Error('Supplier not found');
    const due = Number(supplier.outstanding_due ?? 0);
    if (!(input.amount > 0)) throw new Error('Payment amount must be greater than zero');
    if (due <= 0) throw new Error('Nothing to pay: this supplier has no amount due');
    if (Math.round(input.amount * 100) > Math.round(due * 100)) {
      throw new Error(`Payment ${input.amount.toFixed(2)} is more than the amount due ${due.toFixed(2)}`);
    }
    const applied = input.amount;
    const paymentId = uuidv4();
    const tx = getDatabase().transaction(() => {
      getDatabase()
        .prepare(
          `UPDATE pos_suppliers
           SET outstanding_due = outstanding_due - @amt, is_synced = 0, updated_at = datetime('now')
           WHERE id = @id`,
        )
        .run({ amt: applied, id: input.supplierId });
      getDatabase()
        .prepare(
          `INSERT INTO supplier_payments_local (
            id, tenant_id, supplier_id, amount, payment_mode, entry_date, remark, reference_no, is_synced, created_at
          ) VALUES (
            @id, @tenant_id, @supplier_id, @amount, @payment_mode, @entry_date, @remark, NULL, 0, @created_at
          )`,
        )
        .run({
          id: paymentId,
          tenant_id: config.tenantId,
          supplier_id: input.supplierId,
          amount: applied,
          payment_mode: input.paymentMode,
          entry_date: input.entryDate,
          remark: input.remark ?? 'Supplier payment',
          created_at: new Date().toISOString(),
        });
    });
    tx();
    const updated = getDatabase()
      .prepare(`SELECT outstanding_due FROM pos_suppliers WHERE id = @id`)
      .get({ id: input.supplierId }) as { outstanding_due: number };
    return { outstandingDue: Number(updated.outstanding_due), paymentId };
  }

  createExpenseLocal(input: {
    expenseDate: string;
    amount: number;
    purpose: string;
    category?: string;
    paymentMode?: string;
    payee?: string;
    notes?: string;
  }): Record<string, unknown> {
    if (input.amount <= 0) throw new Error('Amount must be positive');
    const config = this.getConfig();
    const id = uuidv4();
    getDatabase()
      .prepare(
        `INSERT INTO expenses_local (
          id, tenant_id, facility_id, expense_date, amount, purpose, category, payment_mode,
          payee, notes, is_recurring_generated, schedule_id, period_key, created_by, is_synced, created_at
        ) VALUES (
          @id, @tenant_id, @facility_id, @expense_date, @amount, @purpose, @category, @payment_mode,
          @payee, @notes, 0, NULL, NULL, @created_by, 0, @created_at
        )`,
      )
      .run({
        id,
        tenant_id: config.tenantId,
        facility_id: config.facilityId,
        expense_date: input.expenseDate,
        amount: input.amount,
        purpose: input.purpose.trim(),
        category: input.category ?? 'MISC',
        payment_mode: input.paymentMode ?? 'CASH',
        payee: input.payee ?? null,
        notes: input.notes ?? null,
        created_by: this.auth.getSession()?.user.displayName ?? 'POS',
        created_at: new Date().toISOString(),
      });
    return { id, ...input, isSynced: 0 };
  }

  listExpensesLocal(from?: string, to?: string): Array<Record<string, unknown>> {
    const params: Record<string, string> = {};
    let sql = `SELECT * FROM expenses_local WHERE 1=1`;
    if (from) {
      sql += ` AND expense_date >= @from`;
      params.from = from;
    }
    if (to) {
      sql += ` AND expense_date <= @to`;
      params.to = to;
    }
    sql += ` ORDER BY expense_date DESC, created_at DESC LIMIT 500`;
    return getDatabase().prepare(sql).all(params) as Array<Record<string, unknown>>;
  }

  upsertExpenseScheduleLocal(input: {
    id?: string;
    purpose: string;
    amount: number;
    dayOfMonth: number;
    category?: string;
    paymentMode?: string;
    payee?: string;
    notes?: string;
    isActive?: boolean;
  }): Record<string, unknown> {
    if (input.dayOfMonth < 1 || input.dayOfMonth > 28) throw new Error('dayOfMonth must be 1–28');
    const config = this.getConfig();
    const id = input.id ?? uuidv4();
    const now = new Date().toISOString();
    getDatabase()
      .prepare(
        `INSERT INTO expense_schedules_local (
          id, tenant_id, facility_id, purpose, category, amount, day_of_month, payment_mode,
          payee, notes, is_active, start_month, end_month, is_synced, created_at, updated_at
        ) VALUES (
          @id, @tenant_id, @facility_id, @purpose, @category, @amount, @day_of_month, @payment_mode,
          @payee, @notes, @is_active, NULL, NULL, 0, @now, @now
        )
        ON CONFLICT(id) DO UPDATE SET
          purpose = excluded.purpose,
          category = excluded.category,
          amount = excluded.amount,
          day_of_month = excluded.day_of_month,
          payment_mode = excluded.payment_mode,
          payee = excluded.payee,
          notes = excluded.notes,
          is_active = excluded.is_active,
          is_synced = 0,
          updated_at = excluded.updated_at`,
      )
      .run({
        id,
        tenant_id: config.tenantId,
        facility_id: config.facilityId,
        purpose: input.purpose,
        category: input.category ?? 'MISC',
        amount: input.amount,
        day_of_month: input.dayOfMonth,
        payment_mode: input.paymentMode ?? 'BANK',
        payee: input.payee ?? null,
        notes: input.notes ?? null,
        is_active: input.isActive === false ? 0 : 1,
        now,
      });
    return { id, ...input };
  }

  listExpenseSchedulesLocal(): Array<Record<string, unknown>> {
    return getDatabase()
      .prepare(`SELECT * FROM expense_schedules_local ORDER BY purpose ASC`)
      .all() as Array<Record<string, unknown>>;
  }

  runExpenseSchedulesLocal(asOf?: string): { posted: number } {
    const asOfDate = asOf ?? new Date().toISOString().slice(0, 10);
    const periodKey = asOfDate.slice(0, 7);
    const asOfDay = Number(asOfDate.slice(8, 10));
    const schedules = this.listExpenseSchedulesLocal().filter((s) => Number(s.is_active) === 1);
    let posted = 0;
    for (const schedule of schedules) {
      const day = Number(schedule.day_of_month);
      if (day < 1 || day > 28 || asOfDay < day) continue;
      const exists = getDatabase()
        .prepare(
          `SELECT 1 AS ok FROM expenses_local
           WHERE schedule_id = @schedule_id AND period_key = @period_key`,
        )
        .get({ schedule_id: String(schedule.id), period_key: periodKey });
      if (exists) continue;
      const config = this.getConfig();
      getDatabase()
        .prepare(
          `INSERT INTO expenses_local (
            id, tenant_id, facility_id, expense_date, amount, purpose, category, payment_mode,
            payee, notes, is_recurring_generated, schedule_id, period_key, created_by, is_synced, created_at
          ) VALUES (
            @id, @tenant_id, @facility_id, @expense_date, @amount, @purpose, @category, @payment_mode,
            @payee, @notes, 1, @schedule_id, @period_key, 'schedule-runner', 0, @created_at
          )`,
        )
        .run({
          id: uuidv4(),
          tenant_id: config.tenantId,
          facility_id: config.facilityId,
          expense_date: asOfDate,
          amount: Number(schedule.amount),
          purpose: `${String(schedule.purpose)} (${periodKey})`,
          category: String(schedule.category ?? 'MISC'),
          payment_mode: schedule.payment_mode ? String(schedule.payment_mode) : 'BANK',
          payee: schedule.payee ? String(schedule.payee) : null,
          notes: schedule.notes ? String(schedule.notes) : null,
          schedule_id: String(schedule.id),
          period_key: periodKey,
          created_at: new Date().toISOString(),
        });
      posted += 1;
    }
    return { posted };
  }

  getLocalProfitLoss(from: string, to: string): Record<string, unknown> {
    // A fully returned sale is marked RETURNED but still happened; its return invoice is subtracted.
    const sales = getDatabase()
      .prepare(
        `SELECT o.sale_type, o.final_payable,
                COALESCE((SELECT SUM(i.quantity * COALESCE(l.cost_price, i.purchase_rate))
                          FROM order_items_local i LEFT JOIN product_lots_local l ON l.id = i.lot_id
                          WHERE i.order_id = o.id), 0) AS cost
         FROM order_invoices_local o
         WHERE (o.status = 'COMPLETED' OR (o.status = 'RETURNED' AND o.sale_type != 'RETURN'))
           AND substr(o.created_at, 1, 10) >= @from AND substr(o.created_at, 1, 10) <= @to`,
      )
      .all({ from, to }) as Array<{ sale_type: string; final_payable: number; cost: number }>;
    const netSales = sales.reduce((sum, s) => {
      const amt = Number(s.final_payable);
      return sum + (s.sale_type === 'RETURN' ? -amt : amt);
    }, 0);
    const costOfGoodsSold = sales.reduce(
      (sum, s) => sum + (s.sale_type === 'RETURN' ? -Number(s.cost) : Number(s.cost)),
      0,
    );
    const purchaseSpend = Number(
      (
        getDatabase()
          .prepare(
            `SELECT COALESCE(SUM(CASE WHEN status = 'RETURNED' THEN -grand_total ELSE grand_total END), 0) AS v
             FROM purchases_local
             WHERE status IN ('COMPLETED', 'RETURNED') AND invoice_date >= @from AND invoice_date <= @to`,
          )
          .get({ from, to }) as { v: number }
      ).v,
    );
    const expenses = Number(
      (
        getDatabase()
          .prepare(
            `SELECT COALESCE(SUM(amount), 0) AS v FROM expenses_local
             WHERE expense_date >= @from AND expense_date <= @to`,
          )
          .get({ from, to }) as { v: number }
      ).v,
    );
    return {
      from,
      to,
      income: Math.round(netSales * 100) / 100,
      costs: Math.round(purchaseSpend * 100) / 100,
      expenses: Math.round(expenses * 100) / 100,
      result: Math.round((netSales - purchaseSpend - expenses) * 100) / 100,
      costOfGoodsSold: Math.round(costOfGoodsSold * 100) / 100,
      profitOnGoodsSold: Math.round((netSales - costOfGoodsSold - expenses) * 100) / 100,
    };
  }

  dumpStockLocal(input: {
    productId: string;
    lotId: string;
    quantity: number;
    remark?: string;
  }): void {
    if (input.quantity <= 0) throw new Error('Quantity must be positive');
    const config = this.getConfig();
    const id = uuidv4();
    const tx = getDatabase().transaction(() => {
      const result = getDatabase()
        .prepare(
          `UPDATE product_lots_local
           SET quantity_on_hand = quantity_on_hand - @qty, updated_at = datetime('now')
           WHERE id = @lot_id AND facility_id = @facility_id AND quantity_on_hand >= @qty`,
        )
        .run({
          qty: input.quantity,
          lot_id: input.lotId,
          facility_id: config.facilityId,
        });
      if (result.changes === 0) throw new Error('Insufficient stock to dump');
      getDatabase()
        .prepare(
          `INSERT INTO stock_events_local (
            id, tenant_id, facility_id, event_type, product_id, lot_id, quantity,
            new_quantity, to_facility_id, remark, is_synced, created_at
          ) VALUES (
            @id, @tenant_id, @facility_id, 'DUMP', @product_id, @lot_id, @quantity,
            NULL, NULL, @remark, 0, @created_at
          )`,
        )
        .run({
          id,
          tenant_id: config.tenantId,
          facility_id: config.facilityId,
          product_id: input.productId,
          lot_id: input.lotId,
          quantity: input.quantity,
          remark: input.remark ?? 'Stock dump',
          created_at: new Date().toISOString(),
        });
    });
    tx();
  }

  correctStockLocal(input: {
    productId: string;
    lotId: string;
    newQuantity: number;
    remark?: string;
  }): void {
    if (input.newQuantity < 0) throw new Error('Quantity cannot be negative');
    const config = this.getConfig();
    const id = uuidv4();
    const tx = getDatabase().transaction(() => {
      const result = getDatabase()
        .prepare(
          `UPDATE product_lots_local
           SET quantity_on_hand = @qty, updated_at = datetime('now')
           WHERE id = @lot_id AND facility_id = @facility_id`,
        )
        .run({
          qty: input.newQuantity,
          lot_id: input.lotId,
          facility_id: config.facilityId,
        });
      if (result.changes === 0) throw new Error('Lot not found');
      getDatabase()
        .prepare(
          `INSERT INTO stock_events_local (
            id, tenant_id, facility_id, event_type, product_id, lot_id, quantity,
            new_quantity, to_facility_id, remark, is_synced, created_at
          ) VALUES (
            @id, @tenant_id, @facility_id, 'CORRECTION', @product_id, @lot_id, 0,
            @new_quantity, NULL, @remark, 0, @created_at
          )`,
        )
        .run({
          id,
          tenant_id: config.tenantId,
          facility_id: config.facilityId,
          product_id: input.productId,
          lot_id: input.lotId,
          new_quantity: input.newQuantity,
          remark: input.remark ?? 'Stock correction',
          created_at: new Date().toISOString(),
        });
    });
    tx();
  }

  applyPulledState(payload: {
    suppliers?: Array<{
      id: string;
      name: string;
      mobile?: string | null;
      email?: string | null;
      gstin?: string | null;
      outstandingDue?: number;
    }>;
    customers: Array<{
      id: string;
      name: string;
      mobile: string;
      email: string | null;
      address?: string | null;
      city?: string | null;
      state?: string | null;
      pincode?: string | null;
      previousDue: number;
      membershipCard: string | null;
      loyaltyPoints: number;
      whatsappOptIn?: boolean;
    }>;
    lots: Array<{
      id: string;
      productId: string;
      productName: string;
      productSku: string;
      baseBarcode: string;
      company: string;
      size: string;
      color: string;
      hsnCode: string;
      batchNumber: string;
      costPrice: number;
      mrp: number;
      saleRate: number;
      manufactureDate: string;
      expiryDate: string;
      lotBarcode: string;
      quantityOnHand: number;
      aisleShelfLocation: string | null;
      facilityId: string;
    }>;
    productDiscards?: Array<{
      productId: string;
      productName: string;
      productSku: string;
      baseBarcode: string;
      isDiscarded: boolean;
      discardedAt: string | null;
      discardReason: string | null;
    }>;
  }): void {
    const db = getDatabase();
    // If local outbox still has stock-affecting events, never clobber quantity_on_hand
    // with a stale central snapshot (push may have failed or be mid-flight).
    const pendingStockAffecting = Number(
      (
        db
          .prepare(
            `SELECT
               (SELECT COUNT(*) FROM order_invoices_local WHERE is_synced = 0 AND status = 'COMPLETED')
             + (SELECT COUNT(*) FROM stock_events_local WHERE is_synced = 0)
             AS c`,
          )
          .get() as { c: number }
      ).c ?? 0,
    );
    const preserveLocalStockQty = pendingStockAffecting > 0;

    const upsertCustomer = db.prepare(
      `INSERT INTO pos_customers (
         id, name, mobile, email, address, city, state, pincode,
         previous_due, membership_card, loyalty_points, whatsapp_opt_in, is_synced, updated_at, created_at
       ) VALUES (
         @id, @name, @mobile, @email, @address, @city, @state, @pincode,
         @previous_due, @membership_card, @loyalty_points, @whatsapp_opt_in, 1, datetime('now'), datetime('now')
       )
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         mobile = excluded.mobile,
         email = excluded.email,
         address = CASE
           WHEN pos_customers.is_synced = 0 THEN pos_customers.address
           ELSE excluded.address
         END,
         city = CASE
           WHEN pos_customers.is_synced = 0 THEN pos_customers.city
           ELSE excluded.city
         END,
         state = CASE
           WHEN pos_customers.is_synced = 0 THEN pos_customers.state
           ELSE excluded.state
         END,
         pincode = CASE
           WHEN pos_customers.is_synced = 0 THEN pos_customers.pincode
           ELSE excluded.pincode
         END,
         previous_due = CASE
           WHEN pos_customers.is_synced = 0 THEN pos_customers.previous_due
           ELSE excluded.previous_due
         END,
         membership_card = excluded.membership_card,
         loyalty_points = excluded.loyalty_points,
         whatsapp_opt_in = CASE
           WHEN pos_customers.is_synced = 0 THEN pos_customers.whatsapp_opt_in
           ELSE excluded.whatsapp_opt_in
         END,
         is_synced = CASE
           WHEN pos_customers.is_synced = 0 THEN 0
           ELSE 1
         END,
         updated_at = datetime('now')`,
    );
    const upsertLotPreserveQty = db.prepare(
      `INSERT INTO product_lots_local (
        id, product_id, product_name, product_sku, base_barcode, company, size, color, hsn_code,
        batch_number, cost_price, mrp, sale_rate, manufacture_date, expiry_date, lot_barcode,
        quantity_on_hand, aisle_shelf_location, facility_id, updated_at
      ) VALUES (
        @id, @product_id, @product_name, @product_sku, @base_barcode, @company, @size, @color, @hsn_code,
        @batch_number, @cost_price, @mrp, @sale_rate, @manufacture_date, @expiry_date, @lot_barcode,
        @quantity_on_hand, @aisle_shelf_location, @facility_id, datetime('now')
      )
      ON CONFLICT(id) DO UPDATE SET
        product_name = excluded.product_name,
        mrp = excluded.mrp,
        sale_rate = excluded.sale_rate,
        cost_price = excluded.cost_price,
        expiry_date = excluded.expiry_date,
        aisle_shelf_location = excluded.aisle_shelf_location,
        updated_at = datetime('now')`,
    );
    const upsertLotReplaceQty = db.prepare(
      `INSERT INTO product_lots_local (
        id, product_id, product_name, product_sku, base_barcode, company, size, color, hsn_code,
        batch_number, cost_price, mrp, sale_rate, manufacture_date, expiry_date, lot_barcode,
        quantity_on_hand, aisle_shelf_location, facility_id, updated_at
      ) VALUES (
        @id, @product_id, @product_name, @product_sku, @base_barcode, @company, @size, @color, @hsn_code,
        @batch_number, @cost_price, @mrp, @sale_rate, @manufacture_date, @expiry_date, @lot_barcode,
        @quantity_on_hand, @aisle_shelf_location, @facility_id, datetime('now')
      )
      ON CONFLICT(id) DO UPDATE SET
        product_name = excluded.product_name,
        quantity_on_hand = excluded.quantity_on_hand,
        mrp = excluded.mrp,
        sale_rate = excluded.sale_rate,
        cost_price = excluded.cost_price,
        expiry_date = excluded.expiry_date,
        aisle_shelf_location = excluded.aisle_shelf_location,
        updated_at = datetime('now')`,
    );

    const findMobileConflict = db.prepare(
      `SELECT id FROM pos_customers WHERE mobile = @mobile AND id != @id`,
    );
    const deleteById = db.prepare(`DELETE FROM pos_customers WHERE id = @id`);
    const localCustomerSynced = db.prepare(
      `SELECT is_synced FROM pos_customers WHERE id = @id`,
    );

    const upsertSupplierPulled = db.prepare(
      `INSERT INTO pos_suppliers (id, name, mobile, email, gstin, outstanding_due, is_synced, updated_at)
       VALUES (@id, @name, @mobile, @email, @gstin, @outstanding_due, 1, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         name = CASE WHEN pos_suppliers.is_synced = 0 THEN pos_suppliers.name ELSE excluded.name END,
         mobile = CASE WHEN pos_suppliers.is_synced = 0 THEN pos_suppliers.mobile ELSE excluded.mobile END,
         email = CASE WHEN pos_suppliers.is_synced = 0 THEN pos_suppliers.email ELSE excluded.email END,
         gstin = CASE WHEN pos_suppliers.is_synced = 0 THEN pos_suppliers.gstin ELSE excluded.gstin END,
         outstanding_due = CASE
           WHEN pos_suppliers.is_synced = 0 THEN pos_suppliers.outstanding_due
           ELSE excluded.outstanding_due
         END,
         updated_at = datetime('now')`,
    );

    const tx = db.transaction(() => {
      for (const s of payload.suppliers ?? []) {
        if (!s.id || !s.name) continue;
        upsertSupplierPulled.run({
          id: s.id,
          name: s.name,
          mobile: s.mobile ?? null,
          email: s.email ?? null,
          gstin: s.gstin ?? null,
          outstanding_due: Number(s.outstandingDue ?? 0),
        });
      }
      for (const c of payload.customers) {
        const mobile = String(c.mobile ?? '').trim().replace(/\s+/g, '');
        if (!mobile) continue;

        // Prefer central id when a local seed/demo row already owns this mobile.
        // Do not delete a conflict row that still has unsynced local edits.
        const conflict = findMobileConflict.get({ mobile, id: c.id }) as
          | { id: string }
          | undefined;
        if (conflict) {
          const conflictSynced = localCustomerSynced.get({ id: conflict.id }) as
            | { is_synced: number }
            | undefined;
          if (conflictSynced && Number(conflictSynced.is_synced) === 0) {
            continue;
          }
          deleteById.run({ id: conflict.id });
        }

        upsertCustomer.run({
          id: c.id,
          name: c.name,
          mobile,
          email: c.email,
          address: c.address ?? null,
          city: c.city ?? null,
          state: c.state ?? null,
          pincode: c.pincode ?? null,
          previous_due: c.previousDue,
          membership_card: c.membershipCard,
          loyalty_points: c.loyaltyPoints,
          whatsapp_opt_in: c.whatsappOptIn ? 1 : 0,
        });
      }
      const upsertLot = preserveLocalStockQty ? upsertLotPreserveQty : upsertLotReplaceQty;
      const findLotBarcodeOwner = db.prepare(
        `SELECT id FROM product_lots_local WHERE lot_barcode = @lot_barcode LIMIT 1`,
      );
      const releaseLotBarcode = db.prepare(
        `UPDATE product_lots_local
         SET lot_barcode = @new_barcode, updated_at = datetime('now')
         WHERE id = @id`,
      );

      for (const lot of payload.lots) {
        const desiredBarcode = String(lot.lotBarcode || `LOT-${lot.id}`).trim();
        const owner = findLotBarcodeOwner.get({ lot_barcode: desiredBarcode }) as
          | { id: string }
          | undefined;
        // Central lot id must own the barcode. If a different local row holds it
        // (demo seed / truncated LOT-xxxxxxxx collision), free it first.
        if (owner && owner.id !== lot.id) {
          releaseLotBarcode.run({
            id: owner.id,
            new_barcode: this.allocateUniqueLotBarcode(`${desiredBarcode}~${owner.id.slice(0, 8)}`),
          });
        }

        upsertLot.run({
          id: lot.id,
          product_id: lot.productId,
          product_name: lot.productName,
          product_sku: lot.productSku,
          base_barcode: lot.baseBarcode,
          company: lot.company,
          size: lot.size,
          color: lot.color,
          hsn_code: lot.hsnCode,
          batch_number: lot.batchNumber,
          cost_price: lot.costPrice,
          mrp: lot.mrp,
          sale_rate: lot.saleRate,
          manufacture_date: lot.manufactureDate,
          expiry_date: lot.expiryDate,
          lot_barcode: desiredBarcode,
          quantity_on_hand: lot.quantityOnHand,
          aisle_shelf_location: lot.aisleShelfLocation,
          facility_id: lot.facilityId,
        });
      }

      const upsertDiscard = db.prepare(
        `INSERT INTO product_discard_local (
           product_id, product_name, product_sku, base_barcode, is_discarded,
           discarded_at, discard_reason, last_sold_at, quantity_on_hand,
           sync_id, is_synced, updated_at
         ) VALUES (
           @product_id, @product_name, @product_sku, @base_barcode, @is_discarded,
           @discarded_at, @discard_reason, NULL, 0,
           NULL, 1, datetime('now')
         )
         ON CONFLICT(product_id) DO UPDATE SET
           product_name = excluded.product_name,
           product_sku = excluded.product_sku,
           base_barcode = excluded.base_barcode,
           is_discarded = CASE
             WHEN product_discard_local.is_synced = 0 THEN product_discard_local.is_discarded
             ELSE excluded.is_discarded
           END,
           discarded_at = CASE
             WHEN product_discard_local.is_synced = 0 THEN product_discard_local.discarded_at
             ELSE excluded.discarded_at
           END,
           discard_reason = CASE
             WHEN product_discard_local.is_synced = 0 THEN product_discard_local.discard_reason
             ELSE excluded.discard_reason
           END,
           is_synced = CASE
             WHEN product_discard_local.is_synced = 0 THEN 0
             ELSE 1
           END,
           updated_at = datetime('now')`,
      );
      for (const row of payload.productDiscards ?? []) {
        upsertDiscard.run({
          product_id: row.productId,
          product_name: row.productName,
          product_sku: row.productSku,
          base_barcode: row.baseBarcode,
          is_discarded: row.isDiscarded ? 1 : 0,
          discarded_at: row.discardedAt,
          discard_reason: row.discardReason,
        });
      }
    });
    tx();
    // After cloud lots land, drop seed duplicates so billing/sync use central UUIDs.
    this.reconcileDuplicateLots();
  }

  listDeadStockLocal(idleDays = 90): {
    idleDays: number;
    candidates: Array<Record<string, unknown>>;
    deadWithStock: Array<Record<string, unknown>>;
    discarded: Array<Record<string, unknown>>;
    summary: { candidates: number; deadWithStock: number; discarded: number };
  } {
    const days = Math.max(30, Math.min(365, idleDays));
    const config = this.getConfig();
    const db = getDatabase();
    const now = Date.now();

    const products = db
      .prepare(
        `SELECT product_id AS productId,
                MAX(product_name) AS productName,
                MAX(product_sku) AS sku,
                MAX(base_barcode) AS baseBarcode,
                MAX(company) AS brand,
                SUM(quantity_on_hand) AS quantityOnHand,
                MIN(updated_at) AS firstSeenAt
         FROM product_lots_local
         WHERE facility_id = @facility_id
         GROUP BY product_id`,
      )
      .all({ facility_id: config.facilityId }) as Array<Record<string, unknown>>;

    const lastSoldRows = db
      .prepare(
        `SELECT i.product_id AS productId, MAX(o.created_at) AS lastSoldAt
         FROM order_items_local i
         INNER JOIN order_invoices_local o ON o.id = i.order_id
         WHERE o.status = 'COMPLETED'
         GROUP BY i.product_id`,
      )
      .all() as Array<{ productId: string; lastSoldAt: string }>;
    const lastSold = new Map(lastSoldRows.map((r) => [String(r.productId), String(r.lastSoldAt)]));

    const discardRows = db
      .prepare(`SELECT * FROM product_discard_local`)
      .all() as Array<Record<string, unknown>>;
    const discardByProduct = new Map(discardRows.map((r) => [String(r.product_id), r]));

    const candidates: Array<Record<string, unknown>> = [];
    const deadWithStock: Array<Record<string, unknown>> = [];
    const discarded: Array<Record<string, unknown>> = [];
    const seen = new Set<string>();

    const buildRow = (
      productId: string,
      productName: string,
      sku: string,
      baseBarcode: string,
      brand: string | null,
      qty: number,
      firstSeenAt: string | null,
      discard: Record<string, unknown> | undefined,
    ): Record<string, unknown> => {
      const soldAt = lastSold.get(productId) ?? null;
      const anchor = soldAt
        ? new Date(soldAt).getTime()
        : firstSeenAt
          ? new Date(firstSeenAt).getTime()
          : now;
      const idle = Math.max(0, Math.floor((now - anchor) / (24 * 3600 * 1000)));
      const isDiscarded = discard ? Number(discard.is_discarded) === 1 : false;
      return {
        productId,
        productName,
        sku,
        baseBarcode,
        brand,
        category: null,
        quantityOnHand: qty,
        lastSoldAt: soldAt,
        idleDays: idle,
        discardedAt: discard?.discarded_at ? String(discard.discarded_at) : null,
        discardReason: discard?.discard_reason ? String(discard.discard_reason) : null,
        label: isDiscarded
          ? 'DISCARDED'
          : qty <= 0 && idle >= days
            ? 'DISCARD_CANDIDATE'
            : qty > 0 && idle >= days
              ? 'DEAD_WITH_STOCK'
              : 'ACTIVE',
      };
    };

    for (const p of products) {
      const productId = String(p.productId);
      seen.add(productId);
      const discard = discardByProduct.get(productId);
      const qty = Number(p.quantityOnHand ?? 0);
      const row = buildRow(
        productId,
        String(p.productName ?? ''),
        String(p.sku ?? ''),
        String(p.baseBarcode ?? ''),
        p.brand ? String(p.brand) : null,
        qty,
        p.firstSeenAt ? String(p.firstSeenAt) : null,
        discard,
      );
      if (row.label === 'DISCARDED') discarded.push(row);
      else if (row.label === 'DISCARD_CANDIDATE') candidates.push(row);
      else if (row.label === 'DEAD_WITH_STOCK') deadWithStock.push(row);
    }

    for (const [productId, discard] of discardByProduct) {
      if (seen.has(productId) || Number(discard.is_discarded) !== 1) continue;
      discarded.push(
        buildRow(
          productId,
          String(discard.product_name ?? ''),
          String(discard.product_sku ?? ''),
          String(discard.base_barcode ?? ''),
          null,
          Number(discard.quantity_on_hand ?? 0),
          null,
          discard,
        ),
      );
    }

    const byIdle = (a: Record<string, unknown>, b: Record<string, unknown>) =>
      Number(b.idleDays ?? 0) - Number(a.idleDays ?? 0);
    candidates.sort(byIdle);
    deadWithStock.sort(byIdle);
    discarded.sort((a, b) =>
      String(b.discardedAt ?? '').localeCompare(String(a.discardedAt ?? '')),
    );

    return {
      idleDays: days,
      candidates,
      deadWithStock,
      discarded,
      summary: {
        candidates: candidates.length,
        deadWithStock: deadWithStock.length,
        discarded: discarded.length,
      },
    };
  }

  discardProductLocal(productId: string, reason?: string): Record<string, unknown> {
    const config = this.getConfig();
    const db = getDatabase();
    const stock = db
      .prepare(
        `SELECT COALESCE(SUM(quantity_on_hand), 0) AS qty,
                MAX(product_name) AS productName,
                MAX(product_sku) AS sku,
                MAX(base_barcode) AS baseBarcode
         FROM product_lots_local
         WHERE facility_id = @facility_id AND product_id = @product_id`,
      )
      .get({ facility_id: config.facilityId, product_id: productId }) as
      | { qty: number; productName: string; sku: string; baseBarcode: string }
      | undefined;
    const qty = Number(stock?.qty ?? 0);
    if (qty > 0) {
      throw new Error(
        `Cannot discard while ${qty} units remain. Dump/write-off stock to zero first.`,
      );
    }

    const existing = db
      .prepare(`SELECT * FROM product_discard_local WHERE product_id = @product_id`)
      .get({ product_id: productId }) as Record<string, unknown> | undefined;
    const syncId = uuidv4();
    const discardedAt = new Date().toISOString();
    const discardReason = (reason ?? 'No sales / zero stock discard').slice(0, 256);
    const productName = String(stock?.productName ?? existing?.product_name ?? '');
    const sku = String(stock?.sku ?? existing?.product_sku ?? '');
    const baseBarcode = String(stock?.baseBarcode ?? existing?.base_barcode ?? '');

    db.prepare(
      `INSERT INTO product_discard_local (
         product_id, product_name, product_sku, base_barcode, is_discarded,
         discarded_at, discard_reason, last_sold_at, quantity_on_hand,
         sync_id, is_synced, updated_at
       ) VALUES (
         @product_id, @product_name, @product_sku, @base_barcode, 1,
         @discarded_at, @discard_reason, NULL, 0,
         @sync_id, 0, datetime('now')
       )
       ON CONFLICT(product_id) DO UPDATE SET
         product_name = excluded.product_name,
         product_sku = excluded.product_sku,
         base_barcode = excluded.base_barcode,
         is_discarded = 1,
         discarded_at = excluded.discarded_at,
         discard_reason = excluded.discard_reason,
         quantity_on_hand = 0,
         sync_id = excluded.sync_id,
         is_synced = 0,
         updated_at = datetime('now')`,
    ).run({
      product_id: productId,
      product_name: productName,
      product_sku: sku,
      base_barcode: baseBarcode,
      discarded_at: discardedAt,
      discard_reason: discardReason,
      sync_id: syncId,
    });

    return {
      id: productId,
      name: productName,
      sku,
      baseBarcode,
      isActive: false,
      discardedAt,
      discardReason,
    };
  }

  restoreProductLocal(productId: string): Record<string, unknown> {
    const db = getDatabase();
    const existing = db
      .prepare(`SELECT * FROM product_discard_local WHERE product_id = @product_id`)
      .get({ product_id: productId }) as Record<string, unknown> | undefined;
    if (!existing) {
      throw new Error('Product discard record not found');
    }
    const syncId = uuidv4();
    db.prepare(
      `UPDATE product_discard_local
       SET is_discarded = 0,
           discarded_at = NULL,
           discard_reason = NULL,
           sync_id = @sync_id,
           is_synced = 0,
           updated_at = datetime('now')
       WHERE product_id = @product_id`,
    ).run({ product_id: productId, sync_id: syncId });

    return {
      id: productId,
      name: String(existing.product_name ?? ''),
      sku: String(existing.product_sku ?? ''),
      baseBarcode: String(existing.base_barcode ?? ''),
      isActive: true,
      discardedAt: null,
      discardReason: null,
    };
  }

  clockIn(biometricHash: string): LocalAttendanceRecord {
    const session = this.auth.getSession();
    if (!session) throw new Error('Login required');

    const config = this.getConfig();
    const id = uuidv4();
    const clockIn = new Date().toISOString();

    getDatabase()
      .prepare(
        `INSERT INTO workforce_attendance_local (id, tenant_id, user_id, facility_id, clock_in, clock_out, biometric_signature_hash, is_synced)
         VALUES (@id, @tenant_id, @user_id, @facility_id, @clock_in, NULL, @hash, 0)`,
      )
      .run({
        id,
        tenant_id: config.tenantId,
        user_id: session.user.id,
        facility_id: session.facility.id,
        clock_in: clockIn,
        hash: biometricHash,
      });

    return {
      id,
      tenantId: config.tenantId,
      userId: session.user.id,
      facilityId: session.facility.id,
      clockIn,
      clockOut: null,
      biometricSignatureHash: biometricHash,
      isSynced: 0,
    };
  }

  clockOut(attendanceId: string): LocalAttendanceRecord {
    const clockOut = new Date().toISOString();
    const result = getDatabase()
      .prepare(
        'UPDATE workforce_attendance_local SET clock_out = @clock_out WHERE id = @id AND clock_out IS NULL',
      )
      .run({ id: attendanceId, clock_out: clockOut });

    if (result.changes === 0) throw new Error('Attendance record not found or already clocked out');

    const row = getDatabase()
      .prepare('SELECT * FROM workforce_attendance_local WHERE id = @id')
      .get({ id: attendanceId }) as Record<string, unknown>;

    return {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      userId: String(row.user_id),
      facilityId: String(row.facility_id),
      clockIn: String(row.clock_in),
      clockOut: row.clock_out ? String(row.clock_out) : null,
      biometricSignatureHash: String(row.biometric_signature_hash),
      isSynced: Number(row.is_synced),
    };
  }

  /** Invoice no = DDMMYYYY + daily sequence, e.g. 26112026-0001 */
  private todayInvoiceDateKey(now = new Date()): string {
    const pad = (value: number, size: number): string => String(value).padStart(size, '0');
    return `${pad(now.getDate(), 2)}${pad(now.getMonth() + 1, 2)}${now.getFullYear()}`;
  }

  private nextSequenceForDate(dateKey: string): number {
    const db = getDatabase();
    const prefix = `${dateKey}-`;
    const rows = db
      .prepare(
        `SELECT invoice_number FROM order_invoices_local
         WHERE invoice_number LIKE @like
         ORDER BY invoice_number DESC
         LIMIT 50`,
      )
      .all({ like: `${prefix}%` }) as Array<{ invoice_number: string }>;

    let maxSeq = 0;
    for (const row of rows) {
      const tail = String(row.invoice_number).slice(prefix.length);
      const seq = Number.parseInt(tail, 10);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
    return maxSeq + 1;
  }

  private formatInvoiceNumber(dateKey: string, sequence: number): string {
    return `${dateKey}-${String(sequence).padStart(4, '0')}`;
  }

  private nextInvoiceNumber(_facilityId: string): string {
    const db = getDatabase();
    const dateKey = this.todayInvoiceDateKey();
    let sequence = this.nextSequenceForDate(dateKey);
    let invoiceNumber = this.formatInvoiceNumber(dateKey, sequence);

    while (
      db
        .prepare('SELECT 1 AS ok FROM order_invoices_local WHERE invoice_number = @invoice_number')
        .get({ invoice_number: invoiceNumber })
    ) {
      sequence += 1;
      invoiceNumber = this.formatInvoiceNumber(dateKey, sequence);
    }
    return invoiceNumber;
  }

  previewNextInvoiceNumber(): string {
    const dateKey = this.todayInvoiceDateKey();
    const sequence = this.nextSequenceForDate(dateKey);
    return this.formatInvoiceNumber(dateKey, sequence);
  }

  searchProducts(query: string, limit = 25): ProductSearchHit[] {
    const normalized = query.trim();
    if (normalized.length < 1) return [];

    const config = this.getConfig();
    const { text, numbers } = parseItemSearchQuery(normalized);
    const prefilter = (text[0] ?? (numbers[0] != null ? String(numbers[0]) : '')).replace(/%/g, '');
    const like = prefilter ? `%${prefilter}%` : '%';

    const rows = getDatabase()
      .prepare(
        `SELECT product_id, product_name, product_sku, base_barcode, company, size,
                quantity_on_hand, mrp, sale_rate
         FROM product_lots_local
         WHERE facility_id = @facility_id
           AND quantity_on_hand > 0
           AND product_id NOT IN (SELECT product_id FROM product_discard_local WHERE is_discarded = 1)
           AND (
             @prefilter = ''
             OR product_name LIKE @like COLLATE NOCASE
             OR product_sku LIKE @like COLLATE NOCASE
             OR base_barcode LIKE @like COLLATE NOCASE
             OR company LIKE @like COLLATE NOCASE
             OR CAST(mrp AS TEXT) LIKE @like
             OR CAST(sale_rate AS TEXT) LIKE @like
           )
         ORDER BY product_name ASC
         LIMIT @fetch_limit`,
      )
      .all({
        facility_id: config.facilityId,
        like,
        prefilter,
        fetch_limit: Math.max(limit * 40, 200),
      }) as Array<Record<string, unknown>>;

    const byProduct = new Map<
      string,
      ProductSearchHit & { prices: number[] }
    >();

    for (const row of rows) {
      const productId = String(row.product_id);
      const mrp = Number(row.mrp ?? 0);
      const saleRate = Number(row.sale_rate ?? 0);
      const qty = Number(row.quantity_on_hand ?? 0);
      const existing = byProduct.get(productId);
      if (!existing) {
        byProduct.set(productId, {
          productId,
          productName: String(row.product_name),
          productSku: String(row.product_sku),
          baseBarcode: String(row.base_barcode),
          company: String(row.company ?? ''),
          size: String(row.size ?? ''),
          quantityOnHand: qty,
          mrpMin: mrp,
          mrpMax: mrp,
          saleRate,
          prices: [mrp, saleRate].filter((n) => Number.isFinite(n) && n > 0),
        });
      } else {
        existing.quantityOnHand += qty;
        existing.mrpMin = Math.min(existing.mrpMin, mrp);
        existing.mrpMax = Math.max(existing.mrpMax, mrp);
        if (saleRate > 0 && (existing.saleRate <= 0 || saleRate < existing.saleRate)) {
          existing.saleRate = saleRate;
        }
        for (const p of [mrp, saleRate]) {
          if (Number.isFinite(p) && p > 0 && !existing.prices.includes(p)) {
            existing.prices.push(p);
          }
        }
      }
    }

    return [...byProduct.values()]
      .filter((hit) =>
        matchesItemSearch(normalized, {
          name: hit.productName,
          sku: hit.productSku,
          barcode: hit.baseBarcode,
          company: hit.company,
          prices: hit.prices,
        }),
      )
      .sort((a, b) => a.productName.localeCompare(b.productName))
      .slice(0, limit)
      .map(({ prices: _prices, ...hit }) => hit);
  }

  /**
   * RETURN mode search: previously sold lines that still have returnable qty.
   * Matches product name / customer / invoice number.
   */
  searchReturnableLines(query: string, limit = 40): ReturnableLineHit[] {
    const normalized = query.trim();
    if (normalized.length < 1) return [];

    const config = this.getConfig();
    const { text, numbers } = parseItemSearchQuery(normalized);
    const prefilter = (text[0] ?? (numbers[0] != null ? String(numbers[0]) : '')).replace(/%/g, '');
    const like = prefilter ? `%${prefilter}%` : '%';

    const rows = getDatabase()
      .prepare(
        `SELECT o.id AS invoice_id,
                o.invoice_number,
                o.customer_mobile,
                o.customer_payload,
                o.final_payable AS invoice_total,
                o.discount_total AS invoice_discount_total,
                o.created_at AS sold_at,
                i.id AS order_item_id,
                i.product_id,
                i.lot_id,
                i.quantity AS qty_sold,
                i.unit_price,
                i.mrp,
                i.discount_percent,
                i.discount_amount,
                i.net_amount,
                i.barcode,
                i.batch_number,
                i.company,
                i.size,
                COALESCE(l.product_name, '') AS product_name,
                COALESCE(l.product_sku, '') AS product_sku,
                COALESCE(NULLIF(l.base_barcode, ''), NULLIF(i.barcode, ''), '') AS base_barcode,
                (
                  SELECT COALESCE(SUM(oi2.unit_price * oi2.quantity), 0)
                  FROM order_items_local oi2
                  WHERE oi2.order_id = o.id
                ) AS invoice_gross
         FROM order_items_local i
         JOIN order_invoices_local o ON o.id = i.order_id
         LEFT JOIN product_lots_local l ON l.id = i.lot_id
         WHERE o.facility_id = @facility_id
           AND o.sale_type != 'RETURN'
           AND o.status IN ('COMPLETED', 'RETURNED')
           AND (
             @prefilter = ''
             OR COALESCE(l.product_name, '') LIKE @like COLLATE NOCASE
             OR COALESCE(l.product_sku, '') LIKE @like COLLATE NOCASE
             OR COALESCE(l.base_barcode, '') LIKE @like COLLATE NOCASE
             OR COALESCE(i.barcode, '') LIKE @like COLLATE NOCASE
             OR COALESCE(i.company, '') LIKE @like COLLATE NOCASE
             OR COALESCE(o.invoice_number, '') LIKE @like COLLATE NOCASE
             OR COALESCE(o.customer_mobile, '') LIKE @like COLLATE NOCASE
             OR o.customer_payload LIKE @like COLLATE NOCASE
             OR CAST(i.unit_price AS TEXT) LIKE @like
             OR CAST(i.mrp AS TEXT) LIKE @like
           )
         ORDER BY o.created_at DESC
         LIMIT @fetch_limit`,
      )
      .all({
        facility_id: config.facilityId,
        like,
        prefilter,
        fetch_limit: Math.max(limit * 30, 300),
      }) as Array<Record<string, unknown>>;

    const returnedCache = new Map<string, Map<string, number>>();
    const aggregated = new Map<
      string,
      ReturnableLineHit & { prices: number[] }
    >();

    for (const row of rows) {
      const invoiceId = String(row.invoice_id);
      const productId = String(row.product_id);
      const lotId = String(row.lot_id);
      const productName = String(row.product_name ?? '');
      const productSku = String(row.product_sku ?? '');
      const baseBarcode = String(row.base_barcode ?? '');
      const company = String(row.company ?? '');
      const unitPrice = Number(row.unit_price ?? 0);
      const mrp = Number(row.mrp ?? 0);
      const qtySold = Number(row.qty_sold ?? 0);
      const priced = allocateInvoiceDiscountToLine({
        unitPrice,
        quantity: qtySold,
        mrp,
        discountPercent: Number(row.discount_percent ?? 0),
        discountAmount: Number(row.discount_amount ?? 0),
        netAmount: Number(row.net_amount ?? 0),
        invoiceGross: Number(row.invoice_gross ?? 0),
        invoiceDiscountTotal: Number(row.invoice_discount_total ?? 0),
      });

      let payload: Record<string, string> = {};
      try {
        payload = JSON.parse(String(row.customer_payload ?? '{}')) as Record<string, string>;
      } catch {
        payload = {};
      }
      const customerName =
        payload.name && payload.name !== 'Walk-in Customer' ? String(payload.name) : '';
      const customerMobile = String(row.customer_mobile ?? payload.phone ?? '');
      const invoiceNumber = String(row.invoice_number ?? '');

      const qLower = normalized.toLowerCase();
      const qDigits = normalized.replace(/\D/g, '');
      const invoiceDigits = invoiceNumber.replace(/\D/g, '');
      const matchesProduct = matchesItemSearch(normalized, {
        name: productName || customerName || invoiceNumber,
        sku: productSku,
        barcode: baseBarcode,
        company: company || customerMobile,
        prices: [mrp, unitPrice, priced.netAmount].filter((n) => Number.isFinite(n) && n > 0),
      });
      const matchesBill =
        customerName.toLowerCase().includes(qLower) ||
        customerMobile.includes(normalized) ||
        customerMobile.replace(/\D/g, '').includes(qDigits) ||
        invoiceNumber.toLowerCase().includes(qLower) ||
        (qDigits.length >= 4 && invoiceDigits.includes(qDigits)) ||
        (qDigits.length >= 4 && invoiceId.replace(/-/g, '').includes(qDigits));
      if (!matchesProduct && !matchesBill) continue;

      const aggKey = `${invoiceId}|${productId}|${lotId}|${unitPrice}`;
      const existing = aggregated.get(aggKey);
      if (existing) {
        existing.quantitySold += qtySold;
        if (existing.netAmount != null) {
          existing.netAmount = round2(Number(existing.netAmount) + priced.netAmount);
        }
        if (existing.discountAmount != null) {
          existing.discountAmount = round2(Number(existing.discountAmount) + priced.discountAmount);
        }
        continue;
      }

      aggregated.set(aggKey, {
        invoiceId,
        invoiceNumber,
        orderItemId: String(row.order_item_id),
        productId,
        lotId,
        productName: productName || 'Item',
        productSku,
        baseBarcode,
        company,
        size: String(row.size ?? ''),
        batchNumber: String(row.batch_number ?? ''),
        mrp,
        unitPrice,
        discountPercent: priced.discountPercent,
        discountAmount: priced.discountAmount,
        netAmount: priced.netAmount,
        quantitySold: qtySold,
        quantityReturned: 0,
        quantityReturnable: 0,
        customerName: customerName || 'Walk-in',
        customerMobile,
        customerId: payload.id ? String(payload.id) : null,
        invoiceTotal: Number(row.invoice_total ?? 0),
        soldAt: String(row.sold_at ?? ''),
        prices: [mrp, unitPrice, priced.netAmount].filter((n) => Number.isFinite(n) && n > 0),
      });
    }

    const hits: ReturnableLineHit[] = [];
    for (const hit of aggregated.values()) {
      let returnedMap = returnedCache.get(hit.invoiceId);
      if (!returnedMap) {
        returnedMap = this.getReturnedQtyMap(hit.invoiceId);
        returnedCache.set(hit.invoiceId, returnedMap);
      }
      const key = `${hit.productId}|${hit.lotId}`;
      const quantityReturned = returnedMap.get(key) ?? 0;
      // Shared returned pool across same lot — subtract prior hits' sold qty already counted returnable.
      const priorSoldSameLot = hits
        .filter(
          (h) =>
            h.invoiceId === hit.invoiceId &&
            h.productId === hit.productId &&
            h.lotId === hit.lotId,
        )
        .reduce((s, h) => s + h.quantitySold, 0);
      const returnedLeft = Math.max(0, quantityReturned - priorSoldSameLot);
      const returnedForThis = Math.min(hit.quantitySold, returnedLeft);
      const quantityReturnable = Math.max(0, hit.quantitySold - returnedForThis);
      if (quantityReturnable <= 0) continue;

      const { prices: _prices, ...rest } = hit;
      hits.push({
        ...rest,
        quantityReturned: returnedForThis,
        quantityReturnable,
      });
      if (hits.length >= limit) break;
    }

    return hits;
  }

  private getReturnedQtyMap(
    originalInvoiceId: string,
    excludeReturnInvoiceId?: string,
  ): Map<string, number> {
    const rows = getDatabase()
      .prepare(
        `SELECT i.product_id, i.lot_id, SUM(i.quantity) AS qty
         FROM order_items_local i
         JOIN order_invoices_local o ON o.id = i.order_id
         WHERE o.return_of_invoice_id = @id
           AND o.sale_type = 'RETURN'
           AND o.status = 'COMPLETED'
           AND (@exclude_id IS NULL OR o.id != @exclude_id)
         GROUP BY i.product_id, i.lot_id`,
      )
      .all({
        id: originalInvoiceId,
        exclude_id: excludeReturnInvoiceId ?? null,
      }) as Array<Record<string, unknown>>;

    const map = new Map<string, number>();
    for (const row of rows) {
      map.set(`${String(row.product_id)}|${String(row.lot_id)}`, Number(row.qty ?? 0));
    }
    return map;
  }

  private getSoldQtyMap(originalInvoiceId: string): Map<string, number> {
    const rows = getDatabase()
      .prepare(
        `SELECT product_id, lot_id, SUM(quantity) AS qty
         FROM order_items_local
         WHERE order_id = @id
         GROUP BY product_id, lot_id`,
      )
      .all({ id: originalInvoiceId }) as Array<Record<string, unknown>>;
    const map = new Map<string, number>();
    for (const row of rows) {
      map.set(`${String(row.product_id)}|${String(row.lot_id)}`, Number(row.qty ?? 0));
    }
    return map;
  }

  private assertReturnQuantitiesAllowed(
    originalInvoiceId: string,
    items: Array<{ productId: string; lotId: string; quantity: number; productName: string }>,
    excludeReturnInvoiceId?: string,
  ): void {
    const sold = this.getSoldQtyMap(originalInvoiceId);
    const returned = this.getReturnedQtyMap(originalInvoiceId, excludeReturnInvoiceId);
    const pending = new Map<string, number>();
    for (const item of items) {
      const key = `${item.productId}|${item.lotId}`;
      pending.set(key, (pending.get(key) ?? 0) + item.quantity);
    }
    for (const [key, qty] of pending) {
      const allowed = Math.max(0, (sold.get(key) ?? 0) - (returned.get(key) ?? 0));
      if (qty > allowed) {
        const name = items.find((i) => `${i.productId}|${i.lotId}` === key)?.productName ?? 'item';
        throw new Error(
          `Return qty ${qty} for ${name} exceeds returnable ${allowed} on the original bill`,
        );
      }
    }
  }

  /** Mark original COMPLETED↔RETURNED based on whether every sold qty is fully returned. */
  private refreshOriginalReturnStatus(originalInvoiceId: string): void {
    const db = getDatabase();
    const row = db
      .prepare(
        `SELECT id, sale_type, status FROM order_invoices_local WHERE id = @id`,
      )
      .get({ id: originalInvoiceId }) as Record<string, unknown> | undefined;
    if (!row || String(row.sale_type) === 'RETURN') return;
    if (!['COMPLETED', 'RETURNED'].includes(String(row.status))) return;

    const sold = this.getSoldQtyMap(originalInvoiceId);
    const returned = this.getReturnedQtyMap(originalInvoiceId);
    let fullyReturned = sold.size > 0;
    for (const [key, qtySold] of sold) {
      if ((returned.get(key) ?? 0) < qtySold) {
        fullyReturned = false;
        break;
      }
    }
    const nextStatus = fullyReturned ? InvoiceStatus.RETURNED : InvoiceStatus.COMPLETED;
    db.prepare(`UPDATE order_invoices_local SET status = @status WHERE id = @id`).run({
      id: originalInvoiceId,
      status: nextStatus,
    });
  }

  listInventory(
    query = '',
    options: { inStockOnly?: boolean; sortBy?: 'name' | 'mrp' | 'qty'; limit?: number } = {},
  ): InventoryRow[] {
    const config = this.getConfig();
    const normalized = query.trim();
    const like = `%${normalized.replace(/%/g, '')}%`;
    const inStockOnly = options.inStockOnly !== false;
    const sortBy = options.sortBy ?? 'name';
    const limit = options.limit ?? 500;

    const orderSql =
      sortBy === 'mrp'
        ? 'mrp ASC, product_name ASC'
        : sortBy === 'qty'
          ? 'quantity_on_hand DESC, product_name ASC'
          : 'product_name ASC, mrp ASC';

    const stockSql = inStockOnly ? 'AND quantity_on_hand > 0' : '';
    const searchSql =
      normalized.length === 0
        ? ''
        : `AND (
             product_name LIKE @like COLLATE NOCASE
             OR product_sku LIKE @like COLLATE NOCASE
             OR base_barcode LIKE @like COLLATE NOCASE
             OR lot_barcode LIKE @like COLLATE NOCASE
           )`;

    const rows = getDatabase()
      .prepare(
        `SELECT * FROM product_lots_local
         WHERE facility_id = @facility_id
           ${stockSql}
           ${searchSql}
         ORDER BY ${orderSql}
         LIMIT @limit`,
      )
      .all(
        normalized.length === 0
          ? { facility_id: config.facilityId, limit }
          : { facility_id: config.facilityId, like, limit },
      ) as LotRow[];

    const lastSoldRows = getDatabase()
      .prepare(
        `SELECT i.product_id AS productId, MAX(o.created_at) AS lastSoldAt
         FROM order_items_local i
         INNER JOIN order_invoices_local o ON o.id = i.order_id
         WHERE o.status = 'COMPLETED'
         GROUP BY i.product_id`,
      )
      .all() as Array<{ productId: string; lastSoldAt: string }>;
    const lastSold = new Map(lastSoldRows.map((r) => [String(r.productId), String(r.lastSoldAt)]));

    return rows.map((row) => ({
      ...this.mapLotRow(row),
      facilityId: row.facility_id,
      lastSoldAt: lastSold.get(row.product_id) ?? null,
    }));
  }

  searchCustomers(query: string, limit = 15): PosCustomer[] {
    const normalized = query.trim();
    if (normalized.length < 2) return [];
    const firstToken = normalized.split(/\s+/).filter(Boolean)[0] ?? normalized;
    const like = `%${firstToken.replace(/%/g, '')}%`;
    const rows = getDatabase()
      .prepare(
        `SELECT * FROM pos_customers
         WHERE mobile LIKE @like OR name LIKE @like COLLATE NOCASE
         ORDER BY name ASC
         LIMIT 200`,
      )
      .all({ like }) as Array<Record<string, unknown>>;
    return rows
      .map((row) => this.mapCustomer(row))
      .filter((c) => matchesCustomerSearch(normalized, { name: c.name, mobile: c.mobile }))
      .sort(
        (a, b) =>
          rankCustomerMatch(normalized, { name: a.name, mobile: a.mobile }) -
            rankCustomerMatch(normalized, { name: b.name, mobile: b.mobile }) ||
          a.name.localeCompare(b.name),
      )
      .slice(0, limit);
  }

  listInvoices(limitOrOptions: number | ListInvoicesOptions = 3000): LocalOrderInvoice[] {
    const options: ListInvoicesOptions =
      typeof limitOrOptions === 'number' ? { limit: limitOrOptions } : limitOrOptions ?? {};
    const limit = Math.min(Math.max(1, options.limit ?? 3000), 10000);
    const sortBy =
      options.sortBy === 'finalPayable'
        ? 'final_payable'
        : options.sortBy === 'invoiceNumber'
          ? 'invoice_number'
          : 'created_at';
    const sortDir = options.sortDir === 'asc' ? 'ASC' : 'DESC';
    const where: string[] = [];
    const params: Record<string, unknown> = { limit };

    if (options.status && options.status !== 'ALL') {
      where.push(`status = @status`);
      params.status = options.status;
    } else if (!options.status) {
      where.push(`status != 'DRAFT'`);
    }

    if (options.from) {
      where.push(`created_at >= @from`);
      params.from = options.from;
    }
    if (options.to) {
      where.push(`created_at <= @to`);
      params.to = options.to;
    }
    if (options.query?.trim()) {
      const q = `%${options.query.trim().replace(/%/g, '')}%`;
      where.push(
        `(invoice_number LIKE @q OR customer_mobile LIKE @q OR customer_payload LIKE @q COLLATE NOCASE)`,
      );
      params.q = q;
    }
    const customerId = options.customerId?.trim();
    const customerMobile = options.customerMobile?.trim();
    if (customerId || customerMobile) {
      const parts: string[] = [];
      if (customerId) {
        parts.push(`json_extract(customer_payload, '$.id') = @customerId`);
        params.customerId = customerId;
      }
      if (customerMobile) {
        parts.push(`customer_mobile = @customerMobile`);
        params.customerMobile = customerMobile;
      }
      where.push(`(${parts.join(' OR ')})`);
    }

    const sql = `SELECT * FROM order_invoices_local
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY ${sortBy} ${sortDir}
      LIMIT @limit`;
    const rows = getDatabase().prepare(sql).all(params) as Array<Record<string, unknown>>;
    return rows.map((row) => this.hydrateInvoice(row));
  }

  listDraftInvoices(): LocalOrderInvoice[] {
    const rows = getDatabase()
      .prepare(
        `SELECT * FROM order_invoices_local
         WHERE status = 'DRAFT'
         ORDER BY created_at DESC
         LIMIT 100`,
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map((row) => this.hydrateInvoice(row));
  }

  getInvoice(invoiceId: string): LocalOrderInvoice {
    return this.getInvoiceById(invoiceId);
  }

  listSaleEditLog(invoiceId: string): SaleEditLogEntry[] {
    const rows = getDatabase()
      .prepare(
        `SELECT * FROM sale_edit_log WHERE invoice_id = @invoice_id ORDER BY edited_at DESC`,
      )
      .all({ invoice_id: invoiceId }) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      invoiceId: String(row.invoice_id),
      editedByUserId: String(row.edited_by_user_id),
      editedByName: String(row.edited_by_name ?? ''),
      editedAt: String(row.edited_at),
      remark: row.remark != null ? String(row.remark) : null,
      beforeJson: String(row.before_json),
      afterJson: String(row.after_json),
      stockDeltaJson: String(row.stock_delta_json ?? '[]'),
    }));
  }

  editInvoice(payload: EditInvoicePayload): LocalOrderInvoice {
    const session = this.auth.getSession();
    if (!session) throw new Error('You must be logged in to edit a sale');

    const allowed: UserRole[] = [UserRole.STORE_MANAGER, UserRole.MART_ADMIN, UserRole.SUPERADMIN];
    if (!allowed.includes(session.user.role)) {
      throw new Error('Only managers can edit completed sales');
    }

    if (!payload.items?.length) {
      throw new Error('Edited sale must contain at least one line item');
    }

    const existing = this.getInvoiceById(payload.invoiceId);
    if (existing.status !== InvoiceStatus.COMPLETED) {
      throw new Error('Only completed sales can be edited');
    }

    const db = getDatabase();
    const totals = computeTotals({
      items: payload.items,
      billDiscountPercent: payload.billDiscountPercent,
      billDiscountAmount: payload.billDiscountAmount,
      roundOff: payload.roundOff,
    });
    const amountTendered = payload.amountTendered ?? existing.amountTendered;
    const changeDue = computeChangeDue(totals.finalPayable, amountTendered);
    const customerPayload = this.buildCustomerPayload(payload);
    const paymentChannel =
      payload.saleType === SaleType.CREDIT_SALE ? PaymentChannel.CREDIT : payload.paymentChannel;
    const wasSynced = existing.isSynced === 1;
    const nextAmendVersion = (existing.amendVersion || 0) + 1;
    const syncClientEventId = wasSynced ? uuidv4() : existing.syncClientEventId;
    const editLogId = uuidv4();
    const editedAt = new Date().toISOString();

    const createLike: CreateInvoicePayload = {
      items: payload.items,
      saleType: payload.saleType,
      paymentChannel,
      customer: payload.customer,
      customerMobile: payload.customerMobile,
      employeeName: session.user.displayName,
      billDiscountPercent: payload.billDiscountPercent,
      billDiscountAmount: payload.billDiscountAmount,
      roundOff: payload.roundOff,
      amountTendered,
      status: InvoiceStatus.COMPLETED,
      returnOfInvoiceId: existing.returnOfInvoiceId,
    };

    const stockDeltas: Array<{
      lotId: string;
      productId: string;
      productName: string;
      delta: number;
    }> = [];

    const tx = db.transaction(() => {
      // Reverse previous stock + dues, then apply the new bill.
      this.reverseCompletedInvoiceEffects(existing, stockDeltas);
      this.applyCompletedInvoiceEffects(createLike, totals.finalPayable, existing.id, stockDeltas);

      db.prepare(`
        UPDATE order_invoices_local SET
          sale_type = @sale_type,
          customer_payload = @customer_payload,
          customer_mobile = @customer_mobile,
          subtotal = @subtotal,
          taxable_value = @taxable_value,
          tax_total = @tax_total,
          discount_total = @discount_total,
          redeem_amount = 0,
          gross_sale = @gross_sale,
          round_off = @round_off,
          final_payable = @final_payable,
          payment_channel = @payment_channel,
          bill_discount_percent = @bill_discount_percent,
          amount_tendered = @amount_tendered,
          change_due = @change_due,
          amend_version = @amend_version,
          sync_client_event_id = @sync_client_event_id,
          is_synced = 0
        WHERE id = @id
      `).run({
        id: existing.id,
        sale_type: payload.saleType,
        customer_payload: JSON.stringify(customerPayload),
        customer_mobile: payload.customerMobile,
        subtotal: totals.subtotal,
        taxable_value: totals.taxableValue,
        tax_total: totals.taxTotal,
        discount_total: totals.discountTotal,
        gross_sale: totals.grossSale,
        round_off: payload.roundOff,
        final_payable: totals.finalPayable,
        payment_channel: paymentChannel,
        bill_discount_percent: payload.billDiscountPercent ?? 0,
        amount_tendered: amountTendered,
        change_due: changeDue,
        amend_version: nextAmendVersion,
        sync_client_event_id: syncClientEventId,
      });

      this.replaceInvoiceItems(existing.id, payload.items);

      const afterSnapshot = {
        ...existing,
        saleType: payload.saleType,
        paymentChannel,
        customerPayload,
        customerMobile: payload.customerMobile,
        subtotal: totals.subtotal,
        taxableValue: totals.taxableValue,
        taxTotal: totals.taxTotal,
        discountTotal: totals.discountTotal,
        grossSale: totals.grossSale,
        roundOff: payload.roundOff,
        finalPayable: totals.finalPayable,
        billDiscountPercent: payload.billDiscountPercent ?? 0,
        amountTendered,
        changeDue,
        amendVersion: nextAmendVersion,
        items: payload.items,
      };

      db.prepare(`
        INSERT INTO sale_edit_log (
          id, invoice_id, edited_by_user_id, edited_by_name, edited_at,
          remark, before_json, after_json, stock_delta_json
        ) VALUES (
          @id, @invoice_id, @edited_by_user_id, @edited_by_name, @edited_at,
          @remark, @before_json, @after_json, @stock_delta_json
        )
      `).run({
        id: editLogId,
        invoice_id: existing.id,
        edited_by_user_id: session.user.id,
        edited_by_name: session.user.displayName,
        edited_at: editedAt,
        remark: payload.remark?.trim() || null,
        before_json: JSON.stringify(existing),
        after_json: JSON.stringify(afterSnapshot),
        stock_delta_json: JSON.stringify(stockDeltas),
      });
    });

    tx();
    return this.getInvoiceById(existing.id);
  }

  private reverseCompletedInvoiceEffects(
    invoice: LocalOrderInvoice,
    stockDeltas?: Array<{ lotId: string; productId: string; productName: string; delta: number }>,
  ): void {
    const db = getDatabase();
    const isReturn = invoice.saleType === SaleType.RETURN;
    const decrementStock = db.prepare(`
      UPDATE product_lots_local
      SET quantity_on_hand = quantity_on_hand - @delta, updated_at = datetime('now')
      WHERE id = @lot_id AND quantity_on_hand >= @delta
    `);
    const incrementStock = db.prepare(`
      UPDATE product_lots_local
      SET quantity_on_hand = quantity_on_hand + @delta, updated_at = datetime('now')
      WHERE id = @lot_id
    `);

    for (const item of invoice.items) {
      if (isReturn) {
        // Original return added stock; reverse removes it.
        const result = decrementStock.run({ lot_id: item.lotId, delta: item.quantity });
        if (result.changes === 0) {
          throw new Error(`Cannot reverse return stock for ${item.productName}`);
        }
        stockDeltas?.push({
          lotId: item.lotId,
          productId: item.productId,
          productName: item.productName,
          delta: -item.quantity,
        });
      } else {
        // Original sale removed stock; reverse restores it.
        const result = incrementStock.run({ lot_id: item.lotId, delta: item.quantity });
        if (result.changes === 0) {
          throw new Error(`Lot not found while reversing sale: ${item.productName}`);
        }
        stockDeltas?.push({
          lotId: item.lotId,
          productId: item.productId,
          productName: item.productName,
          delta: item.quantity,
        });
      }
    }

    const customerId = this.resolveInvoiceCustomerId(invoice);
    if (invoice.saleType === SaleType.CREDIT_SALE && customerId) {
      db.prepare(
        `UPDATE pos_customers
         SET previous_due = CASE
           WHEN previous_due > @amount THEN previous_due - @amount
           ELSE 0
         END
         WHERE id = @id`,
      ).run({ amount: invoice.finalPayable, id: customerId });
    } else if (isReturn && customerId) {
      db.prepare(
        'UPDATE pos_customers SET previous_due = previous_due + @amount WHERE id = @id',
      ).run({ amount: invoice.finalPayable, id: customerId });
    }
  }

  private resolveInvoiceCustomerId(invoice: LocalOrderInvoice): string | null {
    const fromPayload = invoice.customerPayload?.id?.trim();
    if (fromPayload && !fromPayload.startsWith('walkin-') && !fromPayload.startsWith('draft-cust-')) {
      return fromPayload;
    }
    const mobile = (invoice.customerMobile || invoice.customerPayload?.phone || '').trim();
    if (!mobile) return null;
    const row = getDatabase()
      .prepare('SELECT id FROM pos_customers WHERE mobile = @mobile LIMIT 1')
      .get({ mobile }) as { id: string } | undefined;
    return row?.id ?? null;
  }

  getSalesReportSummary(): SalesReportSummary {
    const db = getDatabase();
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    const totals = db
      .prepare(
        `SELECT
           COUNT(*) AS invoice_count,
           COALESCE(SUM(final_payable), 0) AS sales_total
         FROM order_invoices_local
         WHERE status = 'COMPLETED'`,
      )
      .get() as Record<string, number>;

    const lastHour = db
      .prepare(
        `SELECT
           COUNT(*) AS invoice_count,
           COALESCE(SUM(final_payable), 0) AS sales_total
         FROM order_invoices_local
         WHERE status = 'COMPLETED' AND created_at >= @since`,
      )
      .get({ since }) as Record<string, number>;

    return {
      invoiceCount: Number(totals.invoice_count ?? 0),
      salesTotal: Number(totals.sales_total ?? 0),
      lastHourInvoiceCount: Number(lastHour.invoice_count ?? 0),
      lastHourSalesTotal: Number(lastHour.sales_total ?? 0),
    };
  }

  private getInvoiceById(invoiceId: string): LocalOrderInvoice {
    const row = getDatabase()
      .prepare('SELECT * FROM order_invoices_local WHERE id = @id')
      .get({ id: invoiceId }) as Record<string, unknown>;

    if (!row) throw new Error(`Invoice ${invoiceId} not found`);
    return this.hydrateInvoice(row);
  }

  private hydrateInvoice(row: Record<string, unknown>): LocalOrderInvoice {
    const itemRows = getDatabase()
      .prepare(
        `SELECT i.*,
                COALESCE(l.product_name, '') AS product_name,
                COALESCE(l.product_sku, '') AS product_sku,
                COALESCE(l.expiry_date, '') AS expiry_date
         FROM order_items_local i
         LEFT JOIN product_lots_local l ON l.id = i.lot_id
         WHERE i.order_id = @order_id`,
      )
      .all({ order_id: String(row.id) }) as Array<Record<string, unknown>>;

    const items: CartLineItem[] = itemRows.map((item) => ({
      lineId: String(item.id),
      productId: String(item.product_id),
      lotId: String(item.lot_id),
      barcode: String(item.barcode ?? ''),
      productName: String(item.product_name ?? ''),
      productSku: String(item.product_sku ?? ''),
      company: String(item.company ?? ''),
      size: String(item.size ?? ''),
      color: String(item.color ?? ''),
      hsnCode: String(item.hsn_code ?? ''),
      batchNumber: String(item.batch_number ?? ''),
      serialNumber: String(item.serial_number ?? ''),
      priceType: String(item.price_type ?? 'MRP'),
      boxQty: Number(item.box_qty ?? 0),
      packetQty: Number(item.packet_qty ?? 0),
      pieceQty: Number(item.piece_qty ?? 0),
      quantity: Number(item.quantity),
      purchaseRate: Number(item.purchase_rate ?? 0),
      mrp: Number(item.mrp ?? 0),
      unitPrice: Number(item.unit_price),
      discountPercent: Number(item.discount_percent ?? 0),
      discountAmount: Number(item.discount_amount ?? 0),
      calculatedTax: Number(item.calculated_tax),
      netAmount: Number(item.net_amount),
      expiryDate: String(item.expiry_date ?? ''),
    }));

    return {
      id: String(row.id),
      invoiceNumber: String(row.invoice_number ?? ''),
      tenantId: String(row.tenant_id),
      facilityId: String(row.facility_id),
      cashierId: String(row.cashier_id),
      cashierName: String(row.cashier_name ?? ''),
      saleType: row.sale_type as SaleType,
      status: row.status as InvoiceStatus,
      customerPayload: JSON.parse(String(row.customer_payload)) as Record<string, string>,
      customerMobile: String(row.customer_mobile ?? ''),
      subtotal: Number(row.subtotal),
      taxableValue: Number(row.taxable_value ?? 0),
      taxTotal: Number(row.tax_total),
      discountTotal: Number(row.discount_total),
      redeemAmount: Number(row.redeem_amount ?? 0),
      grossSale: Number(row.gross_sale ?? 0),
      roundOff: Number(row.round_off ?? 0),
      finalPayable: Number(row.final_payable),
      paymentChannel: row.payment_channel as PaymentChannel,
      originSource: row.origin_source as OrderOriginSource,
      couponCode: row.coupon_code ? String(row.coupon_code) : null,
      billDiscountPercent: Number(row.bill_discount_percent ?? 0),
      amountTendered: Number(row.amount_tendered ?? 0),
      changeDue: Number(row.change_due ?? 0),
      returnOfInvoiceId: row.return_of_invoice_id ? String(row.return_of_invoice_id) : null,
      isSynced: Number(row.is_synced),
      amendVersion: Number(row.amend_version ?? 0),
      syncClientEventId: row.sync_client_event_id ? String(row.sync_client_event_id) : null,
      createdAt: String(row.created_at),
      items,
    };
  }

  // ---------- Stocktake ----------
  startStocktake(remark?: string): LocalStocktakeSession {
    const session = this.auth.getSession();
    if (!session) throw new Error('Login required for stocktake');
    const config = this.getConfig();
    const id = uuidv4();
    const now = new Date().toISOString();
    const db = getDatabase();

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO stocktake_sessions_local (
          id, tenant_id, facility_id, started_by, status, remark, committed_at, is_synced, created_at, updated_at
        ) VALUES (
          @id, @tenant_id, @facility_id, @started_by, 'IN_PROGRESS', @remark, NULL, 0, @now, @now
        )`,
      ).run({
        id,
        tenant_id: config.tenantId,
        facility_id: session.facility.id,
        started_by: session.user.id,
        remark: remark ?? null,
        now,
      });

      const lots = db
        .prepare(
          `SELECT id, product_id, quantity_on_hand FROM product_lots_local WHERE facility_id = @facility_id`,
        )
        .all({ facility_id: session.facility.id }) as Array<{
        id: string;
        product_id: string;
        quantity_on_hand: number;
      }>;

      const insertLine = db.prepare(
        `INSERT INTO stocktake_lines_local (
          id, session_id, product_id, lot_id, expected_qty, counted_qty, remark
        ) VALUES (@id, @session_id, @product_id, @lot_id, @expected_qty, NULL, NULL)`,
      );
      for (const lot of lots) {
        insertLine.run({
          id: uuidv4(),
          session_id: id,
          product_id: lot.product_id,
          lot_id: lot.id,
          expected_qty: lot.quantity_on_hand,
        });
      }
    });
    tx();
    return this.getStocktakeSession(id);
  }

  listStocktakeSessions(): LocalStocktakeSession[] {
    const rows = getDatabase()
      .prepare(
        `SELECT id FROM stocktake_sessions_local ORDER BY created_at DESC LIMIT 50`,
      )
      .all() as Array<{ id: string }>;
    return rows.map((r) => this.getStocktakeSession(r.id));
  }

  getStocktakeSession(sessionId: string): LocalStocktakeSession {
    const row = getDatabase()
      .prepare(`SELECT * FROM stocktake_sessions_local WHERE id = @id`)
      .get({ id: sessionId }) as Record<string, unknown> | undefined;
    if (!row) throw new Error('Stocktake session not found');

    const lines = getDatabase()
      .prepare(
        `SELECT l.*, p.product_name, p.batch_number
         FROM stocktake_lines_local l
         LEFT JOIN product_lots_local p ON p.id = l.lot_id
         WHERE l.session_id = @session_id
         ORDER BY p.product_name ASC`,
      )
      .all({ session_id: sessionId }) as Array<Record<string, unknown>>;

    return {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      facilityId: String(row.facility_id),
      startedBy: String(row.started_by),
      status: row.status as LocalStocktakeSession['status'],
      remark: row.remark ? String(row.remark) : null,
      committedAt: row.committed_at ? String(row.committed_at) : null,
      isSynced: Number(row.is_synced ?? 0),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      lines: lines.map((l) => ({
        id: String(l.id),
        sessionId: String(l.session_id),
        productId: String(l.product_id),
        lotId: String(l.lot_id),
        productName: l.product_name ? String(l.product_name) : undefined,
        batchNumber: l.batch_number ? String(l.batch_number) : undefined,
        expectedQty: Number(l.expected_qty),
        countedQty: l.counted_qty == null ? null : Number(l.counted_qty),
        remark: l.remark ? String(l.remark) : null,
      })),
    };
  }

  updateStocktakeCount(input: {
    sessionId: string;
    lotId: string;
    countedQty: number;
    remark?: string;
  }): LocalStocktakeSession {
    if (input.countedQty < 0) throw new Error('Counted quantity cannot be negative');
    const session = this.getStocktakeSession(input.sessionId);
    if (session.status !== 'IN_PROGRESS') throw new Error('Stocktake is not in progress');

    getDatabase()
      .prepare(
        `UPDATE stocktake_lines_local
         SET counted_qty = @counted_qty, remark = @remark
         WHERE session_id = @session_id AND lot_id = @lot_id`,
      )
      .run({
        counted_qty: input.countedQty,
        remark: input.remark ?? null,
        session_id: input.sessionId,
        lot_id: input.lotId,
      });
    getDatabase()
      .prepare(
        `UPDATE stocktake_sessions_local SET updated_at = @now WHERE id = @id`,
      )
      .run({ now: new Date().toISOString(), id: input.sessionId });

    return this.getStocktakeSession(input.sessionId);
  }

  commitStocktake(sessionId: string): LocalStocktakeSession {
    const session = this.getStocktakeSession(sessionId);
    if (session.status !== 'IN_PROGRESS') throw new Error('Stocktake is not in progress');

    const config = this.getConfig();
    const now = new Date().toISOString();
    const db = getDatabase();

    const tx = db.transaction(() => {
      for (const line of session.lines) {
        if (line.countedQty == null) continue;
        const variance = line.countedQty - line.expectedQty;
        if (variance === 0) continue;

        db.prepare(
          `UPDATE product_lots_local
           SET quantity_on_hand = @qty, updated_at = datetime('now')
           WHERE id = @lot_id AND facility_id = @facility_id`,
        ).run({
          qty: line.countedQty,
          lot_id: line.lotId,
          facility_id: session.facilityId,
        });

        db.prepare(
          `INSERT INTO stock_events_local (
            id, tenant_id, facility_id, event_type, product_id, lot_id, quantity,
            new_quantity, to_facility_id, remark, is_synced, created_at
          ) VALUES (
            @id, @tenant_id, @facility_id, 'CORRECTION', @product_id, @lot_id, 0,
            @new_quantity, NULL, @remark, 0, @created_at
          )`,
        ).run({
          id: uuidv4(),
          tenant_id: config.tenantId,
          facility_id: session.facilityId,
          product_id: line.productId,
          lot_id: line.lotId,
          new_quantity: line.countedQty,
          remark: `Stocktake ${sessionId} variance ${variance}`,
          created_at: now,
        });
      }

      db.prepare(
        `UPDATE stocktake_sessions_local
         SET status = 'COMMITTED', committed_at = @now, updated_at = @now
         WHERE id = @id`,
      ).run({ id: sessionId, now });
    });
    tx();
    return this.getStocktakeSession(sessionId);
  }

  cancelStocktake(sessionId: string): LocalStocktakeSession {
    const session = this.getStocktakeSession(sessionId);
    if (session.status !== 'IN_PROGRESS') throw new Error('Only in-progress stocktakes can be cancelled');
    getDatabase()
      .prepare(
        `UPDATE stocktake_sessions_local
         SET status = 'CANCELLED', updated_at = @now WHERE id = @id`,
      )
      .run({ id: sessionId, now: new Date().toISOString() });
    return this.getStocktakeSession(sessionId);
  }

  getDashboardSnapshot(): Record<string, unknown> {
    const db = getDatabase();
    const config = this.getConfig();
    const today = new Date().toISOString().slice(0, 10);
    const monthStart = `${today.slice(0, 7)}-01`;

    const productCount = Number(
      (db.prepare(`SELECT COUNT(DISTINCT product_id) AS c FROM product_lots_local WHERE facility_id = @f`).get({
        f: config.facilityId,
      }) as { c: number }).c,
    );
    const customerCount = Number(
      (db.prepare(`SELECT COUNT(*) AS c FROM pos_customers`).get() as { c: number }).c,
    );
    const todaySales = db
      .prepare(
        `SELECT COUNT(*) AS invoice_count,
                COALESCE(SUM(CASE WHEN sale_type = 'RETURN' THEN -final_payable ELSE final_payable END), 0) AS sales_total,
                COALESCE(SUM(discount_total), 0) AS discount_total
         FROM order_invoices_local
         WHERE status = 'COMPLETED' AND created_at >= @today`,
      )
      .get({ today }) as Record<string, number>;

    const hourlyRows = db
      .prepare(
        `SELECT CAST(strftime('%H', created_at) AS INTEGER) AS hour,
                COUNT(*) AS orders,
                COALESCE(SUM(CASE WHEN sale_type = 'RETURN' THEN -final_payable ELSE final_payable END), 0) AS sales
         FROM order_invoices_local
         WHERE status = 'COMPLETED' AND created_at >= @today
         GROUP BY hour
         ORDER BY hour`,
      )
      .all({ today }) as Array<{ hour: number; orders: number; sales: number }>;
    const hourlyMap = new Map(hourlyRows.map((r) => [Number(r.hour), r]));
    const todayHourlyOrders = Array.from({ length: 24 }, (_, hour) => {
      const row = hourlyMap.get(hour);
      return {
        hour,
        label: `${String(hour).padStart(2, '0')}:00`,
        orders: Number(row?.orders ?? 0),
        sales: Number(row?.sales ?? 0),
      };
    });

    const paymentMixToday = (
      db
        .prepare(
          `SELECT payment_channel AS channel,
                  COALESCE(SUM(final_payable), 0) AS amount
           FROM order_invoices_local
           WHERE status = 'COMPLETED' AND sale_type != 'RETURN' AND created_at >= @today
           GROUP BY payment_channel`,
        )
        .all({ today }) as Array<{ channel: string; amount: number }>
    ).map((r) => ({ channel: String(r.channel ?? 'OTHER'), amount: Number(r.amount ?? 0) }));

    const newCustomersThisMonth = Number(
      (db
        .prepare(
          `SELECT COUNT(*) AS c FROM pos_customers
           WHERE COALESCE(NULLIF(created_at, ''), updated_at, '1970-01-01') >= @monthStart`,
        )
        .get({ monthStart }) as { c: number }).c,
    );

    const idleCutoff = new Date();
    idleCutoff.setDate(idleCutoff.getDate() - 90);
    const recentSoldIds = new Set(
      (
        db
          .prepare(
            `SELECT DISTINCT i.product_id AS productId
             FROM order_items_local i
             INNER JOIN order_invoices_local o ON o.id = i.order_id
             WHERE o.status = 'COMPLETED' AND o.created_at >= @cutoff`,
          )
          .all({ cutoff: idleCutoff.toISOString() }) as Array<{ productId: string }>
      ).map((r) => String(r.productId)),
    );
    const discardedIds = new Set(
      (
        db
          .prepare(`SELECT product_id AS id FROM product_discard_local WHERE is_discarded = 1`)
          .all() as Array<{ id: string }>
      ).map((r) => String(r.id)),
    );
    const lowStockItems = (
      db
        .prepare(
          `SELECT product_id AS productId,
                  MAX(product_name) AS productName,
                  MAX(product_sku) AS sku,
                  SUM(quantity_on_hand) AS quantityOnHand,
                  5 AS minStock
           FROM product_lots_local
           WHERE facility_id = @f
           GROUP BY product_id
           HAVING SUM(quantity_on_hand) <= 5
           ORDER BY SUM(quantity_on_hand) ASC
           LIMIT 40`,
        )
        .all({ f: config.facilityId }) as Array<Record<string, unknown>>
    )
      .filter((r) => {
        const productId = String(r.productId);
        if (discardedIds.has(productId)) return false;
        const qty = Number(r.quantityOnHand ?? 0);
        if (qty <= 0) return recentSoldIds.has(productId);
        return true;
      })
      .slice(0, 8)
      .map((r) => ({
        productId: String(r.productId),
        productName: String(r.productName),
        sku: String(r.sku ?? ''),
        quantityOnHand: Number(r.quantityOnHand ?? 0),
        minStock: Number(r.minStock ?? 5),
      }));

    const outOfStock = Number(
      (db
        .prepare(
          `SELECT COUNT(*) AS c FROM product_lots_local
           WHERE facility_id = @f AND quantity_on_hand <= 0`,
        )
        .get({ f: config.facilityId }) as { c: number }).c,
    );
    const stockValue = Number(
      (db
        .prepare(
          `SELECT COALESCE(SUM(quantity_on_hand * cost_price), 0) AS v
           FROM product_lots_local WHERE facility_id = @f`,
        )
        .get({ f: config.facilityId }) as { v: number }).v,
    );

    const recentSales = (
      db
        .prepare(
          `SELECT id, invoice_number AS invoiceNumber, final_payable AS finalPayable,
                  payment_channel AS paymentChannel, created_at AS createdAt,
                  customer_mobile AS customerMobile
           FROM order_invoices_local
           WHERE status = 'COMPLETED'
           ORDER BY created_at DESC
           LIMIT 8`,
        )
        .all() as Array<Record<string, unknown>>
    ).map((r) => ({
      id: String(r.id),
      invoiceNumber: r.invoiceNumber ? String(r.invoiceNumber) : null,
      finalPayable: Number(r.finalPayable ?? 0),
      paymentChannel: String(r.paymentChannel ?? ''),
      createdAt: String(r.createdAt ?? ''),
      customerMobile: r.customerMobile ? String(r.customerMobile) : null,
    }));

    const todayNet = Number(todaySales.sales_total ?? 0);
    const todayOrderCount = Number(todaySales.invoice_count ?? 0);

    return {
      totalProducts: productCount,
      productCount,
      totalCustomers: customerCount,
      customerCount,
      totalSales: todayNet,
      salesTotal: todayNet,
      todayNetSales: todayNet,
      todayInvoiceCount: todayOrderCount,
      todayOrderCount,
      todayHourlyOrders,
      paymentMixToday,
      newCustomersThisMonth,
      discountTotalToday: Number(todaySales.discount_total ?? 0),
      lowStockCount: lowStockItems.length,
      lowStockItems,
      outOfStockCount: outOfStock,
      stockValueAtCost: stockValue,
      recentSales,
    };
  }

  private resolveCompositeLot(lotBarcode: string): BarcodeResolutionResult {
    const config = this.getConfig();
    const row = getDatabase()
      .prepare(
        `SELECT * FROM product_lots_local
         WHERE lot_barcode = @lot_barcode AND facility_id = @facility_id AND quantity_on_hand > 0
           AND product_id NOT IN (SELECT product_id FROM product_discard_local WHERE is_discarded = 1)`,
      )
      .get({ lot_barcode: lotBarcode, facility_id: config.facilityId }) as LotRow | undefined;

    if (!row) throw new Error(`Lot barcode ${lotBarcode} not found or out of stock`);

    const lot = this.mapLotRow(row);
    return {
      resolutionType: 'COMPOSITE_LOT_DIRECT',
      productId: lot.productId,
      productName: lot.productName,
      productSku: lot.productSku,
      suggestedLot: lot,
      candidateLots: [lot],
      fifoRecommendation: lot,
    };
  }

  private resolveEan13(ean13: string): BarcodeResolutionResult {
    const config = this.getConfig();
    const rows = getDatabase()
      .prepare(
        `SELECT * FROM product_lots_local
         WHERE base_barcode = @barcode AND facility_id = @facility_id AND quantity_on_hand > 0
           AND product_id NOT IN (SELECT product_id FROM product_discard_local WHERE is_discarded = 1)
         ORDER BY expiry_date ASC`,
      )
      .all({ barcode: ean13, facility_id: config.facilityId }) as LotRow[];

    if (rows.length === 0) throw new Error(`No inventory found for barcode ${ean13}`);

    const lots = rows.map((row) => this.mapLotRow(row));
    const fifoRecommendation = lots[0];
    const distinctMrp = new Set(lots.map((lot) => lot.mrp));

    return {
      resolutionType: distinctMrp.size > 1 ? 'MULTI_MRP_SELECTION' : 'SINGLE_LOT',
      productId: rows[0].product_id,
      productName: rows[0].product_name,
      productSku: rows[0].product_sku,
      suggestedLot: fifoRecommendation,
      candidateLots: lots,
      fifoRecommendation,
    };
  }

  barcodeExists(barcode: string): boolean {
    const normalized = barcode.trim();
    if (!normalized) return false;
    const row = getDatabase()
      .prepare(
        `SELECT 1 AS ok FROM product_lots_local
         WHERE base_barcode = @barcode OR lot_barcode = @barcode
         LIMIT 1`,
      )
      .get({ barcode: normalized }) as { ok: number } | undefined;
    return Boolean(row);
  }

  lotBarcodeExists(lotBarcode: string, excludeLotId?: string): boolean {
    const normalized = lotBarcode.trim();
    if (!normalized) return false;
    const row = getDatabase()
      .prepare(
        excludeLotId
          ? `SELECT 1 AS ok FROM product_lots_local
             WHERE lot_barcode = @lot_barcode AND id != @exclude_id LIMIT 1`
          : `SELECT 1 AS ok FROM product_lots_local WHERE lot_barcode = @lot_barcode LIMIT 1`,
      )
      .get(
        excludeLotId
          ? { lot_barcode: normalized, exclude_id: excludeLotId }
          : { lot_barcode: normalized },
      ) as { ok: number } | undefined;
    return Boolean(row);
  }

  /** Always returns a lot_barcode that satisfies product_lots_local.lot_barcode UNIQUE. */
  allocateUniqueLotBarcode(preferred: string, excludeLotId?: string): string {
    const base = (preferred.trim() || `LOT-${uuidv4()}`).slice(0, 48);
    if (!this.lotBarcodeExists(base, excludeLotId)) return base;
    for (let i = 1; i <= 99; i += 1) {
      const candidate = `${base.slice(0, 40)}-${i}`;
      if (!this.lotBarcodeExists(candidate, excludeLotId)) return candidate;
    }
    return `LOT-${uuidv4()}`;
  }

  getLotById(lotId: string): LocalProductLot | null {
    const row = getDatabase()
      .prepare(`SELECT * FROM product_lots_local WHERE id = @id LIMIT 1`)
      .get({ id: lotId }) as LotRow | undefined;
    return row ? this.mapLotRow(row) : null;
  }

  /**
   * Allocate next internal EAN-13 and optionally assign to all lots of a product.
   * Sequence stored in pos_config.barcode_seq_product.
   */
  allocateProductBarcode(input: {
    productId?: string;
    lotId?: string;
    prefix5?: string;
    assign?: boolean;
  }): { barcode: string; productId: string | null; assignedLots: number } {
    const prefix = (input.prefix5 ?? this.getConfigValue('barcode_prefix') ?? '00001').replace(/\D/g, '');
    let seq = parseInt(this.getConfigValue('barcode_seq_product') ?? '1', 10);
    if (!Number.isFinite(seq) || seq < 1) seq = 1;

    let barcode = '';
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const candidate = generateInternalEan13(prefix, seq);
      seq += 1;
      if (!this.barcodeExists(candidate)) {
        barcode = candidate;
        break;
      }
    }
    if (!barcode) throw new Error('Could not allocate a unique barcode');

    this.setConfigValue('barcode_seq_product', String(seq));
    this.setConfigValue('barcode_prefix', prefix.replace(/\D/g, '').padStart(5, '0').slice(-5));

    let productId = input.productId?.trim() || null;
    if (!productId && input.lotId) {
      const lot = this.getLotById(input.lotId);
      productId = lot?.productId ?? null;
    }

    let assignedLots = 0;
    if (input.assign !== false && productId) {
      const result = getDatabase()
        .prepare(
          `UPDATE product_lots_local
           SET base_barcode = @barcode
           WHERE product_id = @product_id`,
        )
        .run({ barcode, product_id: productId });
      assignedLots = Number(result.changes ?? 0);
    }

    return { barcode, productId, assignedLots };
  }

  private mapLotRow(row: LotRow): LocalProductLot {
    return {
      id: row.id,
      productId: row.product_id,
      productName: row.product_name,
      productSku: row.product_sku,
      baseBarcode: row.base_barcode,
      company: row.company ?? '',
      size: row.size ?? '',
      color: row.color ?? '',
      hsnCode: row.hsn_code ?? '',
      batchNumber: row.batch_number,
      costPrice: row.cost_price,
      mrp: row.mrp,
      saleRate: row.sale_rate || row.mrp,
      manufactureDate: row.manufacture_date,
      expiryDate: row.expiry_date,
      lotBarcode: row.lot_barcode,
      quantityOnHand: row.quantity_on_hand,
      aisleShelfLocation: row.aisle_shelf_location,
      updatedAt: row.updated_at,
    };
  }

  private mapCustomer(row: Record<string, unknown>): PosCustomer {
    return {
      id: String(row.id),
      name: String(row.name),
      mobile: String(row.mobile),
      email: row.email ? String(row.email) : null,
      address: row.address ? String(row.address) : null,
      city: row.city ? String(row.city) : null,
      state: row.state ? String(row.state) : null,
      pincode: row.pincode ? String(row.pincode) : null,
      previousDue: Number(row.previous_due ?? 0),
      membershipCard: row.membership_card ? String(row.membership_card) : null,
      loyaltyPoints: Number(row.loyalty_points ?? 0),
      whatsappOptIn: Number(row.whatsapp_opt_in ?? 0) === 1,
      isSynced: Number(row.is_synced ?? 1),
    };
  }

  private isValidEan13(barcode: string): boolean {
    if (barcode.length !== EAN13_LENGTH || !/^\d{13}$/.test(barcode)) return false;
    const digits = barcode.split('').map((char) => parseInt(char, 10));
    let sum = 0;
    for (let index = 0; index < 12; index += 1) {
      sum += digits[index] * (index % 2 === 0 ? 1 : 3);
    }
    return (10 - (sum % 10)) % 10 === digits[12];
  }
}

export const posDatabaseService = new PosDatabaseService();
