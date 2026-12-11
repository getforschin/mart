import {
  FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { MartApiError, humanizeThrownError } from '../apiErrors';
import { useBillingAmend } from '../billingAmendContext';
import { useBillingSurfaceActive } from '../billingSurfaceContext';
import {
  deleteBillingDraft,
  getBillingDraft,
  listBillingDrafts,
  saveBillingDraft,
  type BillingDraftRecord,
} from '../billingDrafts';
import { displayProductName, getMartLocale, useTranslation } from '@mart/i18n';
import {
  BILLING_BTN_HINT,
  BILLING_MOBILE_LABEL_HINT,
  BILLING_SHORTCUT_BAR,
  BILLING_SHORTCUT_HELP_LINES,
  formatShortcutBarItem,
} from '../billingShortcuts';
import { useDataPort } from '../context';
import { formatDateDisplay, formatDateTimeDisplay } from '../dateFormat';
import { printWebReceipt } from '../printReceipt';
import {
  DEFAULT_RECEIPT_FORMAT_SETTINGS,
  type ReceiptFormatSettings,
} from '../receiptFormatTypes';
import type {
  MartBarcodeLot,
  MartBarcodeResolution,
  MartCustomer,
  MartProductSearchHit,
  MartReturnableLineHit,
  MartSaleRow,
  MartStockRow,
} from '../types';

type SaleType = 'CASH_SALE' | 'CREDIT_SALE' | 'RETURN';
type PayChannel = 'CASH' | 'CARD' | 'UPI' | 'CREDIT';

interface CartLine {
  lineId: string;
  productId: string;
  lotId: string;
  barcode: string;
  productName: string;
  productNameHi?: string | null;
  productSku: string;
  company: string;
  size: string;
  batchNumber: string;
  quantity: number;
  /** Cap: stock on hand for sales, or returnable qty for returns. */
  maxQuantity?: number;
  /** Purchase / cost rate — only revealed to managers via triple-click. */
  costPrice: number;
  mrp: number;
  unitPrice: number;
  discountPercent: number;
  discountAmount: number;
  netAmount: number;
}

function canRevealPurchaseCost(role?: string | null): boolean {
  const r = String(role ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');
  return r === 'MART_ADMIN' || r === 'STORE_MANAGER' || r === 'SUPERADMIN' || r === 'STORE_ADMIN';
}

/** Text-like numeric entry (no spinner); keeps intermediate values like "12.". */
function sanitizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, '');
  const dot = cleaned.indexOf('.');
  if (dot < 0) return cleaned;
  return `${cleaned.slice(0, dot + 1)}${cleaned.slice(dot + 1).replace(/\./g, '')}`;
}

function parseDecimalInput(raw: string): number | null {
  if (raw.trim() === '' || raw.trim() === '.') return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function sanitizeIntegerInput(raw: string): string {
  return raw.replace(/\D/g, '');
}

function parseIntegerInput(raw: string): number | null {
  if (raw.trim() === '') return 1;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function discountPercentFromMrpSale(mrp: number, saleRate: number): number {
  const base = Number(mrp) || 0;
  if (base <= 0) return 0;
  const sale = Number(saleRate) || 0;
  if (sale <= 0 || sale >= base) return 0;
  return round2(Math.max(0, Math.min(100, ((base - sale) / base) * 100)));
}

function recalc(line: CartLine): CartLine {
  const qty = Math.max(1, Math.floor(line.quantity) || 1);
  const lineSale = round2(line.unitPrice * qty);
  const discountAmount = round2((lineSale * (line.discountPercent || 0)) / 100);
  return {
    ...line,
    quantity: qty,
    discountAmount,
    netAmount: round2(lineSale - discountAmount),
  };
}

function newId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function looksLikeBarcode(value: string): boolean {
  const trimmed = value.trim();
  if (/^LOT-/i.test(trimmed)) return true;
  if (/^\d{8,14}$/.test(trimmed)) return true;
  return false;
}

/** Normalize Indian mobiles: strip +91 / leading 0, keep up to 10 digits. */
function normalizeIndianMobile(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.length >= 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
}

function isValidMobile(mobile: string): boolean {
  return /^\d{10}$/.test(mobile);
}

function stockRowToLot(row: MartStockRow): MartBarcodeLot {
  return {
    id: row.lotId,
    productId: row.productId,
    batchNumber: row.batchNumber,
    costPrice: row.costPrice,
    mrp: row.mrp,
    saleRate: row.saleRate > 0 ? row.saleRate : row.mrp,
    manufactureDate: '',
    expiryDate: row.expiryDate,
    lotBarcode: row.lotBarcode,
    quantityOnHand: row.quantityOnHand,
    aisleShelfLocation: row.aisleShelfLocation,
  };
}

/** Build a barcode resolution from cached stock rows — avoids a network round-trip. */
function resolutionFromStockRows(
  rows: MartStockRow[],
  meta?: {
    productName?: string;
    productNameHi?: string | null;
    productSku?: string;
    productId?: string;
  },
): MartBarcodeResolution | null {
  const inStock = rows.filter((r) => r.quantityOnHand > 0);
  if (inStock.length === 0) return null;

  const productId = meta?.productId ?? inStock[0].productId;
  const productLots = inStock
    .filter((r) => r.productId === productId)
    .slice()
    .sort((a, b) => String(a.expiryDate).localeCompare(String(b.expiryDate)));
  if (productLots.length === 0) return null;

  const candidates = productLots.map(stockRowToLot);
  const distinctMrp = new Set(candidates.map((c) => c.mrp)).size;
  const multi = distinctMrp > 1 && candidates.length > 1;

  return {
    resolutionType: multi ? 'MULTI_MRP_SELECTION' : 'SINGLE_LOT',
    productId,
    productName: meta?.productName ?? productLots[0].productName,
    productNameHi: meta?.productNameHi ?? productLots[0].productNameHi ?? null,
    productSku: meta?.productSku ?? productLots[0].sku,
    suggestedLot: candidates[0],
    candidateLots: candidates,
    fifoRecommendation: candidates[0],
  };
}

function matchStockByBarcode(rows: MartStockRow[], barcode: string): MartStockRow[] {
  const q = barcode.trim().toLowerCase();
  if (!q) return [];
  return rows.filter(
    (r) =>
      r.quantityOnHand > 0 &&
      (r.lotBarcode.toLowerCase() === q || r.sku.toLowerCase() === q),
  );
}

/**
 * POS-parity billing: mobile card layout + desktop register layout (table + side summary).
 */
export function BillingPage(): JSX.Element {
  const { t } = useTranslation();
  const locale = getMartLocale();
  const surfaceActive = useBillingSurfaceActive();
  const port = useDataPort();
  const { amend, remark, setRemark, clearAmend, returnSession, clearReturn } = useBillingAmend();
  const [saleType, setSaleType] = useState<SaleType>('CASH_SALE');
  const [paymentChannel, setPaymentChannel] = useState<PayChannel>('CASH');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [amountTendered, setAmountTendered] = useState(0);
  const [sessionRole, setSessionRole] = useState<string | undefined>();
  const [costTip, setCostTip] = useState<{
    lineId: string;
    label: string;
    x: number;
    y: number;
  } | null>(null);
  const costTipTimer = useRef<number | null>(null);
  const nameClickRef = useRef<{ lineId: string; count: number; at: number }>({
    lineId: '',
    count: 0,
    at: 0,
  });
  /** Draft text while editing Qty / Sale / Disc so typing feels like a normal textbox. */
  const [rateDraft, setRateDraft] = useState<{ key: string; value: string } | null>(null);

  const [customer, setCustomer] = useState<MartCustomer | null>(null);
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerHits, setCustomerHits] = useState<MartCustomer[]>([]);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [customerSuggestIndex, setCustomerSuggestIndex] = useState(0);
  const [customerSearchField, setCustomerSearchField] = useState<'mobile' | 'name'>('mobile');
  const [lotSuggestIndex, setLotSuggestIndex] = useState(0);
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newCustomerError, setNewCustomerError] = useState<string | null>(null);
  const customerMobileRef = useRef<HTMLInputElement>(null);
  const customerNameRef = useRef<HTMLInputElement>(null);
  const newNameRef = useRef<HTMLInputElement>(null);
  const newMobileRef = useRef<HTMLInputElement>(null);

  const [scanInput, setScanInput] = useState('');
  const [searchHits, setSearchHits] = useState<MartProductSearchHit[]>([]);
  const [returnHits, setReturnHits] = useState<MartReturnableLineHit[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [suggestIndex, setSuggestIndex] = useState(0);
  const [lotModal, setLotModal] = useState<MartBarcodeResolution | null>(null);
  const [returnOfInvoiceId, setReturnOfInvoiceId] = useState<string | null>(null);
  const [returnOfInvoiceNumber, setReturnOfInvoiceNumber] = useState<string | null>(null);
  const [returnOfInvoiceTotal, setReturnOfInvoiceTotal] = useState<number | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [loadedAmendId, setLoadedAmendId] = useState<string | null>(null);
  const [loadedReturnId, setLoadedReturnId] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<BillingDraftRecord[]>([]);
  const [shopName, setShopName] = useState('CNP Mart');
  const [receiptFormat, setReceiptFormat] = useState<ReceiptFormatSettings>(
    DEFAULT_RECEIPT_FORMAT_SETTINGS,
  );

  const scanRef = useRef<HTMLInputElement>(null);
  const searchTimer = useRef<number | null>(null);
  const customerTimer = useRef<number | null>(null);
  const errorClearTimer = useRef<number | null>(null);

  const showTransientError = (msg: string, ms = 2500): void => {
    if (errorClearTimer.current) window.clearTimeout(errorClearTimer.current);
    setError(msg);
    errorClearTimer.current = window.setTimeout(() => {
      setError((cur) => (cur === msg ? null : cur));
      errorClearTimer.current = null;
    }, ms);
  };

  useEffect(() => {
    return () => {
      if (errorClearTimer.current) window.clearTimeout(errorClearTimer.current);
    };
  }, []);

  const draftTenantKey =
    typeof window !== 'undefined'
      ? localStorage.getItem('mart_tenant_id') || 'default'
      : 'default';

  const refreshDrafts = (): void => {
    setDrafts(listBillingDrafts(draftTenantKey));
  };

  useEffect(() => {
    refreshDrafts();
    void port.getReceiptPrintSettings?.().then((settings) => {
      setReceiptFormat(settings);
      if (settings.shopProfile.legalName.trim()) {
        setShopName(settings.shopProfile.legalName.trim());
      }
    }).catch(() => {
      /* keep defaults if API unavailable */
    });
    void port.getSessionInfo?.().then((info) => {
      if (info?.facilityName) setShopName((prev) => (prev === 'CNP Mart' ? info.facilityName : prev));
      setSessionRole(info?.role ? String(info.role) : undefined);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- draft tenant key is stable per login
  }, [port, draftTenantKey]);

  useEffect(() => {
    scanRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!amend?.invoiceId || !port.getSale) return;
    if (loadedAmendId === amend.invoiceId) return;
    let cancelled = false;
    void (async () => {
      try {
        const sale = await port.getSale!(amend.invoiceId);
        if (cancelled) return;
        if (sale.status && sale.status !== 'COMPLETED') {
          setError('Only completed sales can be amended');
          return;
        }
        setLoadedReturnId(null);
        setReturnOfInvoiceId(null);
        setReturnOfInvoiceNumber(null);
        setReturnOfInvoiceTotal(null);
        setReturnHits([]);
        setSearchOpen(false);
        setDraftId(null);
        setCart(
          (sale.items ?? []).map((line) =>
            recalc({
              lineId: line.lineId || newId(),
              productId: line.productId,
              lotId: line.lotId,
              barcode: line.barcode || '',
              productName: line.productName || '',
              productSku: '',
              company: '',
              size: '',
              batchNumber: line.batchNumber || '',
              quantity: line.quantity,
              costPrice: 0,
              mrp: line.mrp ?? line.unitPrice,
              unitPrice: line.unitPrice,
              discountPercent: line.discountPercent ?? 0,
              discountAmount: line.discountAmount ?? 0,
              netAmount: line.netAmount,
            }),
          ),
        );
        setSaleType((sale.saleType as SaleType) || 'CASH_SALE');
        setPaymentChannel(
          sale.saleType === 'CREDIT_SALE'
            ? 'CREDIT'
            : ((sale.paymentChannel as PayChannel) || 'CASH'),
        );
        if (sale.customerId || sale.customerMobile) {
          const cust: MartCustomer = {
            id: sale.customerId || `walkin-${sale.customerMobile}`,
            name: sale.customerName || 'Walk-in',
            mobile: sale.customerMobile || '',
            email: null,
            address: null,
            city: null,
            state: null,
            pincode: null,
            previousDue: 0,
            membershipCard: null,
            loyaltyPoints: 0,
            isSynced: 1,
          };
          setCustomer(cust);
          setCustomerMobile(cust.mobile);
          setCustomerName(cust.name);
        } else {
          setCustomer(null);
          setCustomerMobile('');
          setCustomerName('');
        }
        setLoadedAmendId(amend.invoiceId);
        setMessage(null);
        setError(null);
        scanRef.current?.focus();
      } catch (err) {
        if (!cancelled) {
          setError(humanizeThrownError(err, 'Failed to load sale for amend'));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [amend?.invoiceId, loadedAmendId, port]);

  useEffect(() => {
    if (!returnSession?.invoiceId) return;
    if (loadedReturnId === returnSession.invoiceId) return;
    if (!port.getSale && !port.searchReturnableLinesForBilling) {
      setError('Return against invoice is not available');
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        setLoadedAmendId(null);
        setDraftId(null);
        setCart([]);
        setSelectedLineId(null);
        setAmountTendered(0);
        setSaleType('RETURN');
        setPaymentChannel('CASH');
        setSearchHits([]);
        setSuggestIndex(0);

        let invoiceNumber = returnSession.invoiceNumber?.trim() || null;
        let linkedTotal: number | null = null;
        if (port.getSale) {
          const sale = await port.getSale(returnSession.invoiceId);
          if (cancelled) return;
          if (sale.status && sale.status !== 'COMPLETED') {
            setError('Only completed sales can be returned');
            clearReturn();
            return;
          }
          if (sale.saleType === 'RETURN') {
            setError('Cannot create a return against another return bill');
            clearReturn();
            return;
          }
          invoiceNumber = sale.invoiceNumber?.trim() || invoiceNumber || sale.id.slice(0, 8);
          linkedTotal = Number(sale.netPayable ?? sale.finalPayable ?? 0) || 0;
          if (sale.customerId || sale.customerMobile) {
            const cust: MartCustomer = {
              id: sale.customerId || `walkin-${sale.customerMobile}`,
              name: sale.customerName || 'Walk-in',
              mobile: sale.customerMobile || '',
              email: null,
              address: null,
              city: null,
              state: null,
              pincode: null,
              previousDue: 0,
              membershipCard: null,
              loyaltyPoints: 0,
              isSynced: 1,
            };
            setCustomer(cust);
            setCustomerMobile(cust.mobile);
            setCustomerName(cust.name === 'Walk-in' ? '' : cust.name);
          } else {
            setCustomer(null);
            setCustomerMobile('');
            setCustomerName('');
          }
        }

        setReturnOfInvoiceId(returnSession.invoiceId);
        setReturnOfInvoiceNumber(invoiceNumber);
        setReturnOfInvoiceTotal(linkedTotal);

        const query = invoiceNumber || returnSession.invoiceId;
        setScanInput(query);

        if (port.searchReturnableLinesForBilling) {
          const hits = await port.searchReturnableLinesForBilling(query);
          if (cancelled) return;
          const forInvoice = hits.filter((h) => h.invoiceId === returnSession.invoiceId);
          const usable = (forInvoice.length > 0 ? forInvoice : hits).filter(
            (h) => Number(h.quantityReturnable) > 0,
          );
          if (usable.length === 0) {
            setReturnHits([]);
            setSearchOpen(false);
            setError(`No returnable items left on ${invoiceNumber || 'this bill'}`);
          } else {
            setReturnHits(usable);
            setSearchOpen(true);
            setSuggestIndex(0);
            setError(null);
            if (usable[0]) {
              setReturnOfInvoiceNumber(
                usable[0].invoiceNumber || invoiceNumber || usable[0].invoiceId.slice(0, 8),
              );
              setReturnOfInvoiceTotal(Number(usable[0].invoiceTotal) || linkedTotal);
              if (!port.getSale && (usable[0].customerMobile || usable[0].customerName)) {
                setCustomerMobile(usable[0].customerMobile || '');
                setCustomerName(
                  usable[0].customerName === 'Walk-in' ? '' : usable[0].customerName || '',
                );
                if (usable[0].customerId && !usable[0].customerId.startsWith('walkin-')) {
                  setCustomer({
                    id: usable[0].customerId,
                    name: usable[0].customerName || 'Customer',
                    mobile: usable[0].customerMobile || '',
                    email: null,
                    address: null,
                    city: null,
                    state: null,
                    pincode: null,
                    previousDue: 0,
                    membershipCard: null,
                    loyaltyPoints: 0,
                  });
                }
              }
            }
          }
        } else {
          setError(null);
        }

        setLoadedReturnId(returnSession.invoiceId);
        setMessage(`Return against ${invoiceNumber || returnSession.invoiceId.slice(0, 8)} — pick items`);
        scanRef.current?.focus();
      } catch (err) {
        if (!cancelled) {
          setError(humanizeThrownError(err, 'Failed to open sale for return'));
          clearReturn();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [returnSession?.invoiceId, loadedReturnId, port, clearReturn]);

  const totals = useMemo(() => {
    const totalMrp = cart.reduce((s, i) => s + i.mrp * i.quantity, 0);
    const discountAmount = round2(cart.reduce((s, i) => s + i.discountAmount, 0));
    const discountPercent = totalMrp > 0 ? round2((discountAmount / totalMrp) * 100) : 0;
    const totalSale = round2(Math.max(totalMrp - discountAmount, 0));
    const netBeforeRound = totalSale;
    const rounded = Math.round(netBeforeRound);
    const netPay = round2(rounded);
    const changeDue =
      amountTendered > 0 ? round2(Math.max(amountTendered - netPay, 0)) : 0;
    return {
      totalMrp: round2(totalMrp),
      totalSale,
      discountAmount,
      discountPercent,
      roundOff: round2(rounded - netBeforeRound),
      netPay,
      changeDue,
    };
  }, [cart, amountTendered]);

  const qtyCapMessage = (max: number): string =>
    saleType === 'RETURN'
      ? `Only ${max} returnable for this line`
      : `Only ${max} available in stock`;

  const updateQty = (lineId: string, quantity: number): void => {
    const line = cart.find((x) => x.lineId === lineId);
    const requested = Math.max(1, Math.floor(quantity) || 1);
    if (line?.maxQuantity != null && requested > line.maxQuantity) {
      showTransientError(qtyCapMessage(line.maxQuantity));
    }
    setCart((c) =>
      c.map((x) => {
        if (x.lineId !== lineId) return x;
        const next = Math.max(1, Math.floor(quantity) || 1);
        const capped =
          x.maxQuantity != null ? Math.min(next, x.maxQuantity) : next;
        return recalc({ ...x, quantity: capped });
      }),
    );
  };

  const updateDisc = (lineId: string, discountPercent: number): void => {
    const pct = Math.max(0, Math.min(100, Number(discountPercent) || 0));
    setCart((c) => c.map((x) => (x.lineId === lineId ? recalc({ ...x, discountPercent: pct }) : x)));
  };

  /** Effective per-unit sale rate after line discount (from MRP). */
  const lineSaleRate = (line: CartLine): number => {
    const mrp = Number(line.mrp) || 0;
    const pct = Number(line.discountPercent) || 0;
    if (mrp > 0) return round2(mrp * (1 - pct / 100));
    return round2(line.quantity > 0 ? line.netAmount / line.quantity : Number(line.unitPrice) || 0);
  };

  /** Edit sale rate → discount % recalculates from MRP (and vice versa via updateDisc). */
  const updateSaleRate = (lineId: string, saleRate: number): void => {
    setCart((c) =>
      c.map((x) => {
        if (x.lineId !== lineId) return x;
        const mrp = Number(x.mrp) || 0;
        const sale = Math.max(0, Number(saleRate) || 0);
        if (mrp <= 0) {
          return recalc({ ...x, unitPrice: sale, discountPercent: 0 });
        }
        const capped = Math.min(sale, mrp);
        return recalc({
          ...x,
          unitPrice: mrp,
          discountPercent: discountPercentFromMrpSale(mrp, capped),
        });
      }),
    );
  };

  type LineEditField = 'sale' | 'disc' | 'qty';

  const rateFieldKey = (lineId: string, field: LineEditField): string => `${lineId}:${field}`;

  const rateFieldValue = (lineId: string, field: LineEditField, current: number): string => {
    const key = rateFieldKey(lineId, field);
    if (rateDraft?.key === key) return rateDraft.value;
    return String(current);
  };

  const clampRateInput = (
    lineId: string,
    field: 'sale' | 'disc',
    value: number,
  ): number => {
    if (field === 'disc') return Math.max(0, Math.min(100, value));
    const line = cart.find((x) => x.lineId === lineId);
    const mrp = Number(line?.mrp) || 0;
    const sale = Math.max(0, value);
    return mrp > 0 ? Math.min(sale, mrp) : sale;
  };

  const clampQtyInput = (lineId: string, value: number): number => {
    const line = cart.find((x) => x.lineId === lineId);
    const next = Math.max(1, Math.floor(value) || 1);
    if (line?.maxQuantity != null) return Math.min(next, line.maxQuantity);
    return next;
  };

  const onRateFieldFocus = (lineId: string, field: LineEditField, current: number): void => {
    setRateDraft({ key: rateFieldKey(lineId, field), value: String(current) });
  };

  const onQtyFieldChange = (lineId: string, raw: string): void => {
    const cleaned = sanitizeIntegerInput(raw);
    if (cleaned === '') {
      setRateDraft({ key: rateFieldKey(lineId, 'qty'), value: cleaned });
      return;
    }
    const parsed = parseIntegerInput(cleaned);
    if (parsed == null) {
      setRateDraft({ key: rateFieldKey(lineId, 'qty'), value: cleaned });
      return;
    }
    const clamped = clampQtyInput(lineId, parsed);
    setRateDraft({ key: rateFieldKey(lineId, 'qty'), value: String(clamped) });
    updateQty(lineId, clamped);
  };

  const onQtyFieldBlur = (lineId: string): void => {
    const key = rateFieldKey(lineId, 'qty');
    if (rateDraft?.key === key) {
      const parsed = parseIntegerInput(rateDraft.value) ?? 1;
      updateQty(lineId, clampQtyInput(lineId, parsed));
    }
    setRateDraft((cur) => (cur?.key === key ? null : cur));
  };

  const onRateFieldChange = (
    lineId: string,
    field: 'sale' | 'disc',
    raw: string,
  ): void => {
    const cleaned = sanitizeDecimalInput(raw);
    // Keep incomplete drafts ("", ".", "12.") so typing stays textbox-like.
    if (cleaned === '' || cleaned === '.' || cleaned.endsWith('.')) {
      setRateDraft({ key: rateFieldKey(lineId, field), value: cleaned });
      if (cleaned === '' || cleaned === '.') {
        if (field === 'sale') updateSaleRate(lineId, 0);
        else updateDisc(lineId, 0);
      }
      return;
    }
    const parsed = parseDecimalInput(cleaned);
    if (parsed == null) {
      setRateDraft({ key: rateFieldKey(lineId, field), value: cleaned });
      return;
    }
    const clamped = clampRateInput(lineId, field, parsed);
    setRateDraft({ key: rateFieldKey(lineId, field), value: String(clamped) });
    if (field === 'sale') updateSaleRate(lineId, clamped);
    else updateDisc(lineId, clamped);
  };

  const onRateFieldBlur = (lineId: string, field: 'sale' | 'disc'): void => {
    const key = rateFieldKey(lineId, field);
    if (rateDraft?.key === key) {
      const parsed = parseDecimalInput(rateDraft.value) ?? 0;
      const clamped = clampRateInput(lineId, field, parsed);
      if (field === 'sale') updateSaleRate(lineId, clamped);
      else updateDisc(lineId, clamped);
    }
    setRateDraft((cur) => (cur?.key === key ? null : cur));
  };

  const removeLine = (lineId: string): void => {
    setCart((c) => c.filter((x) => x.lineId !== lineId));
    setSelectedLineId((cur) => (cur === lineId ? null : cur));
  };

  const revealPurchaseCost = async (
    event: ReactMouseEvent<HTMLElement>,
    line: CartLine,
  ): Promise<void> => {
    event.stopPropagation();
    event.preventDefault();
    if (!canRevealPurchaseCost(sessionRole)) return;

    const now = Date.now();
    const clicks = nameClickRef.current;
    if (clicks.lineId !== line.lineId || now - clicks.at > 900) {
      clicks.lineId = line.lineId;
      clicks.count = 1;
    } else {
      clicks.count += 1;
    }
    clicks.at = now;
    if (clicks.count < 3) return;
    clicks.count = 0;

    const rect = event.currentTarget.getBoundingClientRect();
    let cost = Number(line.costPrice) || 0;
    if (cost <= 0) {
      try {
        const stock = await port.listStock();
        const match =
          stock.find((s) => s.lotId === line.lotId) ??
          stock.find((s) => s.productId === line.productId && s.quantityOnHand > 0) ??
          stock.find((s) => s.productId === line.productId);
        cost = Number(match?.costPrice) || 0;
        if (cost > 0) {
          setCart((prev) =>
            prev.map((row) => (row.lineId === line.lineId ? { ...row, costPrice: cost } : row)),
          );
        }
      } catch {
        /* keep 0 */
      }
    }

    if (costTipTimer.current) window.clearTimeout(costTipTimer.current);
    setCostTip({
      lineId: line.lineId,
      label: `Purchase ₹${cost.toFixed(2)}`,
      x: rect.left + rect.width / 2,
      y: rect.top,
    });
    costTipTimer.current = window.setTimeout(() => {
      setCostTip((cur) => (cur?.lineId === line.lineId ? null : cur));
      costTipTimer.current = null;
    }, 2000);
  };

  const renderItemName = (line: CartLine): JSX.Element => {
    const privileged = canRevealPurchaseCost(sessionRole);
    return (
      <span
        className="pos-reg__item-name"
        onClick={(e) => {
          void revealPurchaseCost(e, line);
        }}
        onMouseDown={(e) => {
          // Keep triple-click from selecting the whole table cell.
          if (privileged && e.detail >= 2) e.preventDefault();
        }}
      >
        {displayProductName(
          { productName: line.productName, productNameHi: line.productNameHi },
          locale,
        )}
      </span>
    );
  };

  const addLotToCart = (
    resolution: MartBarcodeResolution,
    lot: MartBarcodeLot,
    barcode: string,
  ): void => {
    const available = Math.max(0, Math.floor(Number(lot.quantityOnHand) || 0));
    if (available <= 0) {
      showTransientError('No stock available for this item');
      return;
    }
    const mrp = lot.mrp;
    const saleRate = lot.saleRate && lot.saleRate > 0 ? lot.saleRate : mrp;
    const discountPercent = discountPercentFromMrpSale(mrp, saleRate);
    let blockedAt: number | null = null;
    setCart((prev) => {
      const existing = prev.find((l) => l.lotId === lot.id);
      if (existing) {
        const max = existing.maxQuantity ?? available;
        if (existing.quantity >= max) {
          blockedAt = max;
          return prev.map((l) =>
            l.lotId === lot.id ? { ...l, maxQuantity: max } : l,
          );
        }
        return prev.map((l) =>
          l.lotId === lot.id
            ? recalc({
                ...l,
                maxQuantity: max,
                quantity: Math.min(l.quantity + 1, max),
              })
            : l,
        );
      }
      return [
        ...prev,
        recalc({
          lineId: newId(),
          productId: resolution.productId,
          lotId: lot.id,
          barcode,
          productName: resolution.productName,
          productNameHi: resolution.productNameHi ?? null,
          productSku: resolution.productSku,
          company: lot.company ?? '',
          size: lot.size ?? '',
          batchNumber: lot.batchNumber,
          quantity: 1,
          maxQuantity: available,
          costPrice: Number(lot.costPrice) || 0,
          mrp,
          unitPrice: mrp,
          discountPercent,
          discountAmount: 0,
          netAmount: mrp,
        }),
      ];
    });
    if (blockedAt != null) showTransientError(qtyCapMessage(blockedAt));
    else setError(null);
    setScanInput('');
    setSearchOpen(false);
    scanRef.current?.focus();
  };

  const applyResolution = (resolution: MartBarcodeResolution, barcode: string): void => {
    if (resolution.resolutionType === 'MULTI_MRP_SELECTION' && resolution.candidateLots.length > 1) {
      setLotSuggestIndex(0);
      setLotModal(resolution);
      return;
    }
    const lot = resolution.suggestedLot ?? resolution.fifoRecommendation ?? resolution.candidateLots[0];
    if (!lot) {
      setError('No stock lot found for this item');
      return;
    }
    addLotToCart(resolution, lot, barcode);
  };

  const explainScanFailure = async (err: unknown, scanned: string): Promise<string> => {
    const code = err instanceof MartApiError ? err.errorCode : undefined;
    if (code === 'PRODUCT_NOT_FOUND' && port.lookupBarcodeProduct && looksLikeBarcode(scanned)) {
      try {
        const draft = await port.lookupBarcodeProduct(scanned);
        if (draft.found && draft.name) {
          return `“${draft.name}” is not stocked here yet. Open Purchases → New product, Lookup ${scanned}, enter MRP, and receive stock — then bill.`;
        }
      } catch {
        // fall through to standard humanized message
      }
    }
    return humanizeThrownError(err, 'Scan failed');
  };

  const pickReturnableHit = (hit: MartReturnableLineHit): void => {
    if (returnOfInvoiceId && returnOfInvoiceId !== hit.invoiceId) {
      setError(
        `This return is already linked to another bill. Clear the cart to return against ${hit.invoiceNumber || hit.invoiceId.slice(0, 8)}.`,
      );
      return;
    }
    setReturnOfInvoiceId(hit.invoiceId);
    setReturnOfInvoiceNumber(hit.invoiceNumber || hit.invoiceId.slice(0, 8));
    setReturnOfInvoiceTotal(Number(hit.invoiceTotal) || 0);
    setCustomerName(hit.customerName === 'Walk-in' ? '' : hit.customerName);
    setCustomerMobile(hit.customerMobile);
    if (hit.customerId && !hit.customerId.startsWith('walkin-')) {
      setCustomer({
        id: hit.customerId,
        name: hit.customerName || 'Customer',
        mobile: hit.customerMobile || '',
        email: null,
        address: null,
        city: null,
        state: null,
        pincode: null,
        previousDue: 0,
        membershipCard: null,
        loyaltyPoints: 0,
      });
    } else {
      setCustomer(null);
    }

    const mrp = hit.mrp > 0 ? hit.mrp : hit.unitPrice;
    const discountPercent =
      hit.discountPercent > 0
        ? hit.discountPercent
        : hit.netAmount != null && hit.netAmount > 0 && hit.quantitySold > 0
          ? discountPercentFromMrpSale(mrp, hit.netAmount / hit.quantitySold)
          : hit.discountAmount != null && hit.discountAmount > 0 && hit.quantitySold > 0
            ? discountPercentFromMrpSale(
                mrp,
                Math.max(0, mrp * hit.quantitySold - hit.discountAmount) / hit.quantitySold,
              )
            : discountPercentFromMrpSale(mrp, hit.unitPrice);

    setCart((prev) => {
      const existing = prev.find(
        (l) => l.lotId === hit.lotId && l.unitPrice === mrp && l.maxQuantity != null,
      );
      if (existing) {
        const nextQty = Math.min(
          existing.maxQuantity ?? existing.quantity + 1,
          existing.quantity + 1,
        );
        return prev.map((l) =>
          l.lineId === existing.lineId ? recalc({ ...l, quantity: nextQty }) : l,
        );
      }
      return [
        ...prev,
        recalc({
          lineId: newId(),
          productId: hit.productId,
          lotId: hit.lotId,
          barcode: hit.baseBarcode,
          productName: hit.productName,
          productSku: hit.productSku,
          company: hit.company,
          size: hit.size,
          batchNumber: hit.batchNumber,
          quantity: 1,
          maxQuantity: hit.quantityReturnable,
          costPrice: 0,
          mrp,
          unitPrice: mrp,
          discountPercent,
          discountAmount: 0,
          netAmount: mrp,
        }),
      ];
    });
    setScanInput('');
    setSearchOpen(false);
    setReturnHits([]);
    setError(null);
    scanRef.current?.focus();
  };

  const handleScanSubmit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (searchOpen) {
      if (saleType === 'RETURN' && returnHits.length > 0) {
        const hit = returnHits[Math.max(0, Math.min(suggestIndex, returnHits.length - 1))];
        if (hit) {
          pickReturnableHit(hit);
          return;
        }
      }
      if (saleType !== 'RETURN' && searchHits.length > 0) {
        const hit = searchHits[Math.max(0, Math.min(suggestIndex, searchHits.length - 1))];
        if (hit) {
          void pickProductHit(hit);
          return;
        }
      }
    }
    const value = scanInput.trim();
    if (!value) return;
    setError(null);
    try {
      if (saleType === 'RETURN') {
        if (!port.searchReturnableLinesForBilling) {
          setError('Returnable search is not available');
          return;
        }
        const hits =
          returnHits.length > 0
            ? returnHits
            : await port.searchReturnableLinesForBilling(value);
        if (hits.length === 0) {
          setError(`No bill / sold lines matching “${value}”`);
          setReturnHits([]);
          setSearchOpen(false);
          setSuggestIndex(0);
          return;
        }
        setReturnHits(hits);
        setSuggestIndex(0);
        setSearchOpen(true);
        // Invoice no. often returns many lines — let cashier pick; auto-add only single hit.
        const uniqueBills = new Set(hits.map((h) => h.invoiceId));
        if (uniqueBills.size === 1 && hits.length === 1) {
          pickReturnableHit(hits[0]);
        }
        return;
      }
      if (looksLikeBarcode(value)) {
        // Prefer cached facility stock (instant) before network barcode resolve.
        try {
          const stock = await port.listStock();
          const local = resolutionFromStockRows(matchStockByBarcode(stock, value));
          if (local) {
            applyResolution(local, value);
            return;
          }
        } catch {
          /* fall through to network resolve */
        }
        if (port.resolveBarcode) {
          applyResolution(await port.resolveBarcode(value), value);
          return;
        }
      }
      if (port.searchProductsForBilling) {
        const hits =
          searchOpen && searchHits.length > 0
            ? searchHits
            : await port.searchProductsForBilling(value);
        if (hits.length === 1) {
          await pickProductHit(hits[0]);
          return;
        }
        setSearchHits(hits);
        setSuggestIndex(0);
        setSearchOpen(hits.length > 0);
        if (hits.length === 0) {
          setError(
            `No product found for “${value}”. Try Purchases → New product → Lookup if this is a new barcode.`,
          );
        }
      }
    } catch (err) {
      setError(await explainScanFailure(err, value));
    }
  };

  const runProductSearch = (value: string): void => {
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    const trimmed = value.trim();
    // RETURN mode: allow digit strings (invoice numbers look like barcodes).
    if (trimmed.length < 2 || (saleType !== 'RETURN' && looksLikeBarcode(trimmed))) {
      setSearchHits([]);
      setReturnHits([]);
      setSearchOpen(false);
      setSuggestIndex(0);
      return;
    }
    searchTimer.current = window.setTimeout(() => {
      if (saleType === 'RETURN') {
        if (!port.searchReturnableLinesForBilling) return;
        void port.searchReturnableLinesForBilling(trimmed).then((hits) => {
          setReturnHits(hits);
          setSearchHits([]);
          setSuggestIndex(0);
          setSearchOpen(hits.length > 0);
        });
        return;
      }
      if (!port.searchProductsForBilling) return;
      void port.searchProductsForBilling(trimmed).then((hits) => {
        setSearchHits(hits);
        setReturnHits([]);
        setSuggestIndex(0);
        setSearchOpen(hits.length > 0);
      });
    }, 40);
  };

  const pickProductHit = async (hit: MartProductSearchHit): Promise<void> => {
    setSearchOpen(false);
    setScanInput('');
    setError(null);
    const barcode = hit.baseBarcode || hit.productSku;
    try {
      // Instant path: search already came from cached stock — add without network resolve.
      const stock = await port.listStock();
      const local = resolutionFromStockRows(
        stock.filter((s) => s.productId === hit.productId),
        {
          productId: hit.productId,
          productName: hit.productName,
          productNameHi: hit.productNameHi,
          productSku: hit.productSku,
        },
      );
      if (local) {
        applyResolution(local, barcode);
        return;
      }

      if (port.resolveBarcode) {
        const resolution = await port.resolveBarcode(barcode);
        applyResolution(
          {
            ...resolution,
            productName: hit.productName,
            productNameHi: hit.productNameHi ?? resolution.productNameHi,
            productSku: hit.productSku,
            productId: hit.productId,
          },
          barcode,
        );
        return;
      }

      setError(
        'Product is in catalog but has no stock at this store. Receive a purchase first, then bill.',
      );
    } catch (err) {
      try {
        // Last resort: force-refresh stock then add.
        const stock = await port.listStock(hit.productName, { forceRefresh: true });
        const local = resolutionFromStockRows(
          stock.filter((s) => s.productId === hit.productId),
          {
            productId: hit.productId,
            productName: hit.productName,
            productNameHi: hit.productNameHi,
            productSku: hit.productSku,
          },
        );
        if (local) {
          applyResolution(local, barcode);
          return;
        }
        setError(
          humanizeThrownError(
            err,
            'Product is in catalog but has no stock at this store. Receive a purchase first, then bill.',
          ),
        );
      } catch (inner) {
        setError(humanizeThrownError(inner, humanizeThrownError(err, 'Could not add item')));
      }
    }
  };

  const onScanKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    const count = saleType === 'RETURN' ? returnHits.length : searchHits.length;
    const listOpen = searchOpen && count > 0;
    if (!listOpen) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSuggestIndex((i) => Math.min(count - 1, i + 1));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSuggestIndex((i) => Math.max(0, i - 1));
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setSearchOpen(false);
      setSuggestIndex(0);
    }
  };

  useEffect(() => {
    if (!searchOpen) return;
    const selected = document.querySelector<HTMLElement>(
      '.pos-reg__suggest--scan [aria-selected="true"]',
    );
    selected?.scrollIntoView({ block: 'nearest' });
  }, [suggestIndex, searchOpen, searchHits.length, returnHits.length]);

  useEffect(() => {
    if (!customerOpen || customer) return;
    const selected = document.querySelector<HTMLElement>(
      '.pos-reg__suggest--customer [aria-selected="true"]',
    );
    selected?.scrollIntoView({ block: 'nearest' });
  }, [customerSuggestIndex, customerOpen, customer, customerHits.length]);

  const runCustomerSuggest = (value: string, field: 'mobile' | 'name'): void => {
    if (customerTimer.current) window.clearTimeout(customerTimer.current);
    const trimmed = value.trim();
    const query = field === 'mobile' ? normalizeIndianMobile(trimmed) : trimmed;
    if (query.length < 2) {
      setCustomerHits([]);
      setCustomerOpen(false);
      setCustomerSuggestIndex(0);
      return;
    }
    setCustomerSearchField(field);
    customerTimer.current = window.setTimeout(() => {
      void port.listCustomers(query).then((hits) => {
        setCustomerHits(hits);
        setCustomerSuggestIndex(0);
        setCustomerOpen(true);
      });
    }, 180);
  };

  const pickCustomer = (c: MartCustomer): void => {
    setCustomer(c);
    setCustomerMobile(c.mobile);
    setCustomerName(c.name);
    setCustomerHits([]);
    setCustomerOpen(false);
    setCustomerSuggestIndex(0);
    setNewCustomerOpen(false);
    setNewCustomerError(null);
  };

  const clearCustomer = (): void => {
    setCustomer(null);
    setCustomerMobile('');
    setCustomerName('');
    setCustomerHits([]);
    setCustomerOpen(false);
    setCustomerSuggestIndex(0);
  };

  const customerListOptionCount = customerHits.length > 0 ? customerHits.length : 1;

  const pickCustomerSuggest = (): boolean => {
    if (!customerOpen || customer) return false;
    if (customerHits.length > 0) {
      const hit =
        customerHits[Math.max(0, Math.min(customerSuggestIndex, customerHits.length - 1))];
      if (!hit) return false;
      pickCustomer(hit);
      scanRef.current?.focus();
      return true;
    }
    openNewCustomer({
      mobile: customerMobile,
      name: customerName,
    });
    return true;
  };

  const onCustomerFieldKeyDown = (
    event: ReactKeyboardEvent<HTMLInputElement>,
    field: 'mobile' | 'name',
  ): void => {
    const listOpen = customerOpen && !customer;
    if (listOpen) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setCustomerSuggestIndex((i) => Math.min(customerListOptionCount - 1, i + 1));
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setCustomerSuggestIndex((i) => Math.max(0, i - 1));
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setCustomerOpen(false);
        setCustomerSuggestIndex(0);
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        pickCustomerSuggest();
        return;
      }
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      if (field === 'mobile') onMobileEnter();
      else onNameEnter();
      return;
    }

    if (event.key === 'Delete' && (customer || customerMobile || customerName) && !listOpen) {
      const target = event.currentTarget;
      if (target.selectionStart === 0 && target.selectionEnd === target.value.length) {
        event.preventDefault();
        clearCustomer();
      }
    }
  };

  const openNewCustomer = (opts?: { mobile?: string; name?: string }): void => {
    setNewMobile(normalizeIndianMobile(opts?.mobile ?? customerMobile));
    setNewName((opts?.name ?? customerName).trim());
    setNewCustomerError(null);
    setNewCustomerOpen(true);
    setCustomerOpen(false);
    window.setTimeout(() => {
      const mobile = normalizeIndianMobile(opts?.mobile ?? customerMobile);
      const name = (opts?.name ?? customerName).trim();
      if (mobile && !name) newNameRef.current?.focus();
      else if (name && !mobile) newMobileRef.current?.focus();
      else newNameRef.current?.focus();
    }, 0);
  };

  const saveNewCustomer = async (): Promise<void> => {
    const name = newName.trim();
    const mobile = normalizeIndianMobile(newMobile);
    if (!name) {
      setNewCustomerError('Enter customer name');
      newNameRef.current?.focus();
      return;
    }
    if (!isValidMobile(mobile)) {
      setNewCustomerError('Enter a valid 10-digit mobile number');
      newMobileRef.current?.focus();
      return;
    }
    setNewCustomerError(null);
    try {
      pickCustomer(await port.saveCustomer({ name, mobile }));
    } catch (err) {
      setNewCustomerError(humanizeThrownError(err, 'Could not save customer'));
    }
  };

  const onMobileChange = (raw: string): void => {
    const mobile = normalizeIndianMobile(raw);
    setCustomerMobile(mobile);
    if (customer) setCustomer(null);
    runCustomerSuggest(mobile, 'mobile');
  };

  const onNameChange = (raw: string): void => {
    setCustomerName(raw);
    if (customer) setCustomer(null);
    runCustomerSuggest(raw, 'name');
  };

  const settleCustomerHits = (
    field: 'mobile' | 'name',
    query: string,
    hits: MartCustomer[],
  ): void => {
    setCustomerHits(hits);
    setCustomerSuggestIndex(0);
    setCustomerOpen(true);
    setCustomerSearchField(field);

    if (hits.length === 1) {
      pickCustomer(hits[0]);
      scanRef.current?.focus();
      return;
    }

    if (hits.length > 1) {
      const exactIdx = hits.findIndex((h) =>
        field === 'mobile'
          ? normalizeIndianMobile(h.mobile) === query
          : h.name.trim().toLowerCase() === query.toLowerCase(),
      );
      if (exactIdx >= 0) {
        pickCustomer(hits[exactIdx]);
        scanRef.current?.focus();
        return;
      }
      // Multiple matches: keep dropdown open — ↑↓ then Enter to pick.
      return;
    }

    openNewCustomer({
      mobile: field === 'mobile' ? query : customerMobile,
      name: field === 'name' ? query : customerName,
    });
  };

  const onMobileEnter = (): void => {
    const mobile = normalizeIndianMobile(customerMobile);
    if (!mobile) {
      customerNameRef.current?.focus();
      return;
    }
    if (customerOpen && !customer && pickCustomerSuggest()) return;
    if (customerHits.length > 0 && customerSearchField === 'mobile') {
      settleCustomerHits('mobile', mobile, customerHits);
      return;
    }
    void port.listCustomers(mobile).then((hits) => {
      settleCustomerHits('mobile', mobile, hits);
    });
  };

  const onNameEnter = (): void => {
    const name = customerName.trim();
    if (!name) {
      customerMobileRef.current?.focus();
      return;
    }
    if (customerOpen && !customer && pickCustomerSuggest()) return;
    if (customerHits.length > 0 && customerSearchField === 'name') {
      settleCustomerHits('name', name, customerHits);
      return;
    }
    void port.listCustomers(name).then((hits) => {
      settleCustomerHits('name', name, hits);
    });
  };

  const resolvedCustomerName = (): string =>
    (customer?.name || customerName).trim();

  const resolvedCustomerMobile = (): string =>
    normalizeIndianMobile(customer?.mobile || customerMobile);

  const requireBillingCustomer = (): string | null => {
    const name = resolvedCustomerName();
    const mobile = resolvedCustomerMobile();
    if (customer) return null;
    if (!name) return 'Select or add a customer — walk-in is not allowed';
    if (!isValidMobile(mobile)) return 'Enter a valid 10-digit mobile for the customer';
    return null;
  };

  const clearBill = (): void => {
    setCart([]);
    setSelectedLineId(null);
    setAmountTendered(0);
    setMessage(null);
    setError(null);
    clearCustomer();
    setSaleType('CASH_SALE');
    setPaymentChannel('CASH');
    setReturnOfInvoiceId(null);
    setReturnOfInvoiceNumber(null);
    setReturnOfInvoiceTotal(null);
    setReturnHits([]);
    setSearchOpen(false);
    setScanInput('');
    setLoadedAmendId(null);
    setLoadedReturnId(null);
    setDraftId(null);
    clearAmend();
    clearReturn();
    refreshDrafts();
    scanRef.current?.focus();
  };

  const printSale = (sale: MartSaleRow, lines: CartLine[], formatOverride?: ReceiptFormatSettings): void => {
    const format = formatOverride ?? receiptFormat;
    const formatShop = format.shopProfile.legalName.trim();
    const printed = printWebReceipt(
      {
        shopName: formatShop || shopName,
        invoiceNumber: sale.invoiceNumber ?? sale.id.slice(0, 8),
        createdAt: sale.createdAt,
        customerName: sale.customerName ?? (resolvedCustomerName() || 'Customer'),
        customerMobile: sale.customerMobile ?? (resolvedCustomerMobile() || undefined),
        saleType: sale.saleType ?? saleType,
        paymentChannel: sale.paymentChannel,
        items: lines.map((line) => ({
          productName: line.productName,
          quantity: line.quantity,
          netAmount: line.netAmount,
          mrp: line.mrp,
          discountAmount: line.discountAmount,
          discountPercent: line.discountPercent,
          barcode: line.barcode,
          batchNumber: line.batchNumber,
        })),
        totalMrp: totals.totalMrp,
        subtotal: totals.totalSale,
        discountAmount: totals.discountAmount,
        netPay: Number(sale.finalPayable) || totals.netPay,
        roundOff: totals.roundOff,
        amountTendered:
          sale.amountTendered ??
          (paymentChannel === 'CASH' && amountTendered > 0 ? amountTendered : undefined),
        changeDue:
          sale.changeDue ??
          (paymentChannel === 'CASH' && amountTendered > 0 ? totals.changeDue : undefined),
      },
      format,
    );
    if (!printed) {
      setError('Could not open the print dialog — try Save & Print again');
    }
  };

  const printSaleFresh = async (sale: MartSaleRow, lines: CartLine[]): Promise<void> => {
    let format = receiptFormat;
    try {
      if (port.getReceiptPrintSettings) {
        format = await port.getReceiptPrintSettings();
        setReceiptFormat(format);
        if (format.shopProfile.legalName.trim()) {
          setShopName(format.shopProfile.legalName.trim());
        }
      }
    } catch {
      /* use cached format */
    }
    printSale(sale, lines, format);
  };

  const saveAsDraft = (): void => {
    if (amend?.invoiceId) {
      setError('Amendments cannot be saved as draft — use Save amendment');
      return;
    }
    if (cart.length === 0 && !draftId) {
      setError('Add at least one item before saving a draft');
      return;
    }
    const customerError = requireBillingCustomer();
    if (customerError) {
      setError(customerError);
      return;
    }
    const id = draftId ?? newId();
    const name = resolvedCustomerName();
    const mobile = resolvedCustomerMobile();
    const saved = saveBillingDraft(draftTenantKey, {
      id,
      label: `${name}${mobile ? ` · ${mobile}` : ''} · ₹${totals.netPay.toFixed(2)}`,
      saleType,
      paymentChannel,
      customerId: customer?.id ?? null,
      customerName: name,
      customerMobile: mobile,
      cart,
      netPay: totals.netPay,
    });
    setDraftId(saved.id);
    refreshDrafts();
    setError(null);
    setMessage(`Draft saved · ₹${totals.netPay.toFixed(2)} — open anytime from Drafts`);
  };

  const loadDraft = (id: string): void => {
    if (!id) return;
    const draft = getBillingDraft(draftTenantKey, id);
    if (!draft) {
      setError('Draft not found');
      refreshDrafts();
      return;
    }
    setDraftId(draft.id);
    setSaleType(draft.saleType);
    setPaymentChannel(draft.paymentChannel);
    setCart(
      draft.cart.map((line) =>
        recalc({
          ...line,
          costPrice: Number(line.costPrice) || 0,
        }),
      ),
    );
    setCustomerName(draft.customerName === 'Walk-in' ? '' : draft.customerName);
    setCustomerMobile(draft.customerMobile);
    if (draft.customerId) {
      setCustomer({
        id: draft.customerId,
        name: draft.customerName,
        mobile: draft.customerMobile,
        email: null,
        address: null,
        city: null,
        state: null,
        pincode: null,
        previousDue: 0,
        membershipCard: null,
        loyaltyPoints: 0,
      });
    } else {
      setCustomer(null);
    }
    setError(null);
    setMessage(`Loaded draft · ₹${draft.netPay.toFixed(2)}`);
    scanRef.current?.focus();
  };

  const removeDraft = (): void => {
    if (!draftId) return;
    if (!window.confirm('Delete this draft?')) return;
    deleteBillingDraft(draftTenantKey, draftId);
    clearBill();
    setMessage('Draft deleted');
  };

  const completeSale = async (options?: { print?: boolean }): Promise<void> => {
    const shouldPrint = Boolean(options?.print);
    if (cart.length === 0) {
      setError('Add at least one item');
      return;
    }
    const customerError = requireBillingCustomer();
    if (customerError) {
      setError(customerError);
      return;
    }
    if (saleType === 'CREDIT_SALE' && !customer) {
      setError('Credit sale requires a saved customer — select or add from the list');
      return;
    }

    const isAmend = Boolean(amend?.invoiceId);
    if (isAmend && !port.editSale) {
      setError('editSale is not available');
      return;
    }
    if (!isAmend && !port.createSale) {
      setError('createSale is not available');
      return;
    }
    if (isAmend && !remark.trim()) {
      setError('Enter a reason for this amendment');
      return;
    }

    setProcessing(true);
    setError(null);
    const cartSnapshot = [...cart];
    try {
      let sale: MartSaleRow;
      if (isAmend && amend) {
        sale = await port.editSale!({
          invoiceId: amend.invoiceId,
          saleType,
          paymentChannel: saleType === 'CREDIT_SALE' ? 'CREDIT' : paymentChannel,
          customerName: resolvedCustomerName(),
          customerMobile: resolvedCustomerMobile() || undefined,
          customerId: customer?.id,
          billDiscountPercent: 0,
          billDiscountAmount: 0,
          roundOff: totals.roundOff,
          remark: remark.trim(),
          items: cart.map((line) => ({
            lineId: line.lineId,
            productId: line.productId,
            lotId: line.lotId,
            productName: line.productName,
            batchNumber: line.batchNumber,
            barcode: line.barcode,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            mrp: line.mrp,
            discountPercent: line.discountPercent,
            discountAmount: line.discountAmount,
            netAmount: line.netAmount,
          })),
        });
        setMessage(
          `Amended ${sale.invoiceNumber ?? sale.id.slice(0, 8)} · ₹${Number(sale.finalPayable).toFixed(2)}`,
        );
        clearAmend();
        setLoadedAmendId(null);
      } else {
        sale = await port.createSale!({
          customerName: resolvedCustomerName(),
          customerMobile: resolvedCustomerMobile() || undefined,
          customerId: customer?.id,
          paymentChannel: saleType === 'CREDIT_SALE' ? 'CREDIT' : paymentChannel,
          saleType,
          returnOfInvoiceId: saleType === 'RETURN' ? returnOfInvoiceId ?? undefined : undefined,
          // Line discounts are sent on items; keep header at 0 to avoid double-counting.
          discountTotal: 0,
          amountTendered:
            paymentChannel === 'CASH' &&
            saleType !== 'CREDIT_SALE' &&
            saleType !== 'RETURN' &&
            amountTendered > 0
              ? amountTendered
              : undefined,
          items: cart.map((line) => ({
            productId: line.productId,
            lotId: line.lotId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            mrp: line.mrp,
            discountPercent: line.discountPercent,
            discountAmount: line.discountAmount,
          })),
        });
        setMessage(
          `Saved ${sale.invoiceNumber ?? sale.id.slice(0, 8)} · ₹${Number(sale.finalPayable).toFixed(2)}${
            paymentChannel === 'CASH' && totals.changeDue > 0
              ? ` · return ₹${totals.changeDue.toFixed(2)}`
              : ''
          }${shouldPrint ? ' · printing…' : ''}`,
        );
        if (saleType === 'RETURN') {
          clearReturn();
          setLoadedReturnId(null);
          setReturnOfInvoiceId(null);
          setReturnOfInvoiceNumber(null);
          setReturnOfInvoiceTotal(null);
          setReturnHits([]);
          setSearchOpen(false);
          setScanInput('');
          setSaleType('CASH_SALE');
        }
      }

      if (shouldPrint) {
        await printSaleFresh(sale, cartSnapshot);
      }

      if (draftId) {
        deleteBillingDraft(draftTenantKey, draftId);
        setDraftId(null);
        refreshDrafts();
      }

      setCart([]);
      setSelectedLineId(null);
      setAmountTendered(0);
      if (!isAmend) clearCustomer();
      scanRef.current?.focus();
    } catch (err) {
      setError(humanizeThrownError(err, 'Sale failed'));
    } finally {
      setProcessing(false);
    }
  };

  useEffect(() => {
    if (!surfaceActive) return;
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (event.key === 'F2') {
        event.preventDefault();
        scanRef.current?.focus();
        scanRef.current?.select();
        return;
      }
      if (event.key === 'F3') {
        event.preventDefault();
        customerMobileRef.current?.focus();
        customerMobileRef.current?.select();
        return;
      }
      if (lotModal) {
        const lots = lotModal.candidateLots;
        if (event.key === 'Escape') {
          event.preventDefault();
          setLotModal(null);
          setLotSuggestIndex(0);
          scanRef.current?.focus();
          return;
        }
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setLotSuggestIndex((i) => Math.min(lots.length - 1, i + 1));
          return;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          setLotSuggestIndex((i) => Math.max(0, i - 1));
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          const lot = lots[Math.max(0, Math.min(lotSuggestIndex, lots.length - 1))];
          if (lot) {
            addLotToCart(lotModal, lot, lot.lotBarcode);
            setLotModal(null);
            setLotSuggestIndex(0);
            scanRef.current?.focus();
          }
          return;
        }
        if (/^[1-9]$/.test(event.key)) {
          const idx = Number(event.key) - 1;
          if (idx < lots.length) {
            event.preventDefault();
            const lot = lots[idx];
            addLotToCart(lotModal, lot, lot.lotBarcode);
            setLotModal(null);
            setLotSuggestIndex(0);
            scanRef.current?.focus();
          }
          return;
        }
      }

      if (event.key === 'F4') {
        event.preventDefault();
        const lineId = selectedLineId ?? cart[cart.length - 1]?.lineId;
        if (!lineId) return;
        const raw = window.prompt('Line discount %', '0');
        if (raw == null) return;
        updateDisc(lineId, Number(raw));
        return;
      }
      if (event.key === 'F6') {
        event.preventDefault();
        saveAsDraft();
        return;
      }
      if (event.key === 'F8') {
        event.preventDefault();
        void completeSale({ print: false });
        return;
      }
      if (event.key === 'F12') {
        event.preventDefault();
        void completeSale({ print: true });
        return;
      }
      if (event.key === '?' && !typing) {
        event.preventDefault();
        window.alert(BILLING_SHORTCUT_HELP_LINES.join('\n'));
        return;
      }
      if (typing) return;
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        const lineId = selectedLineId ?? cart[cart.length - 1]?.lineId;
        if (!lineId) return;
        const line = cart.find((l) => l.lineId === lineId);
        if (line) updateQty(lineId, line.quantity + 1);
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        const lineId = selectedLineId ?? cart[cart.length - 1]?.lineId;
        if (!lineId) return;
        const line = cart.find((l) => l.lineId === lineId);
        if (line) updateQty(lineId, line.quantity - 1);
      } else if (event.key === 'Delete') {
        event.preventDefault();
        const lineId = selectedLineId ?? cart[cart.length - 1]?.lineId;
        if (lineId) removeLine(lineId);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        if (newCustomerOpen) {
          setNewCustomerOpen(false);
          setNewCustomerError(null);
          return;
        }
        if (window.confirm('Clear current bill?')) clearBill();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        const idx = cart.findIndex((i) => i.lineId === selectedLineId);
        const next = cart[Math.min(cart.length - 1, Math.max(0, idx + 1))];
        if (next) setSelectedLineId(next.lineId);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        const idx = cart.findIndex((i) => i.lineId === selectedLineId);
        const next = cart[Math.max(0, idx <= 0 ? 0 : idx - 1)];
        if (next) setSelectedLineId(next.lineId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // Rebind each render while open so handlers see latest cart / sale actions (same as prior behavior).
  });

  const customerBlock = (
    <div className="pos-reg__field pos-reg__field--customer">
      <div className="pos-reg__customer-fields">
        <label className="pos-reg__customer-mobile">
          <span className="pos-reg__customer-label">
            {t('billing.mobileLabel')}{' '}
            <span className="pos-reg__shortcut-hint">{BILLING_MOBILE_LABEL_HINT}</span>
          </span>
          <input
            ref={customerMobileRef}
            value={customerMobile}
            placeholder={t('billing.mobilePlaceholder')}
            inputMode="numeric"
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={customerOpen && !customer}
            aria-controls="pos-reg-customer-suggest"
            onChange={(e) => onMobileChange(e.target.value)}
            onKeyDown={(e) => onCustomerFieldKeyDown(e, 'mobile')}
            onBlur={() => window.setTimeout(() => setCustomerOpen(false), 280)}
          />
        </label>
        <label className="pos-reg__customer-name">
          <span className="pos-reg__customer-label">{t('billing.nameLabel')}</span>
          <input
            ref={customerNameRef}
            value={customerName}
            placeholder={t('billing.namePlaceholder')}
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={customerOpen && !customer}
            aria-controls="pos-reg-customer-suggest"
            onChange={(e) => onNameChange(e.target.value)}
            onKeyDown={(e) => onCustomerFieldKeyDown(e, 'name')}
            onBlur={() => window.setTimeout(() => setCustomerOpen(false), 280)}
          />
        </label>
        <div className="pos-reg__customer-clear">
          <span className="pos-reg__customer-label" aria-hidden="true">
            &nbsp;
          </span>
          {(customer || customerMobile || customerName) ? (
            <button
              type="button"
              className="pos-reg__ghost pos-reg__customer-clear-btn"
              onClick={clearCustomer}
              title="Clear customer"
              aria-label="Clear customer"
            >
              ✕
            </button>
          ) : (
            <span className="pos-reg__customer-clear-slot" aria-hidden="true" />
          )}
        </div>
        {customer ? (
          <p className="pos-reg__customer-selected">
            Selected · {customer.name} · {customer.mobile}
            {customer.previousDue > 0 ? ` · due ₹${customer.previousDue.toFixed(2)}` : ''}
          </p>
        ) : null}
      </div>
      {customerOpen && !customer && (
        <ul
          id="pos-reg-customer-suggest"
          className="pos-reg__suggest pos-reg__suggest--customer"
          role="listbox"
          onMouseDown={(e) => e.preventDefault()}
        >
          {customerHits.length > 0 ? (
            customerHits.map((hit, index) => (
              <li key={hit.id} role="option" aria-selected={index === customerSuggestIndex}>
                <button
                  type="button"
                  className={index === customerSuggestIndex ? 'is-active' : undefined}
                  onMouseEnter={() => setCustomerSuggestIndex(index)}
                  onMouseDown={() => {
                    pickCustomer(hit);
                    scanRef.current?.focus();
                  }}
                >
                  <strong>{hit.name}</strong>
                  <span>
                    {hit.mobile}
                    {hit.previousDue > 0 ? ` · due ₹${hit.previousDue.toFixed(2)}` : ''}
                  </span>
                </button>
              </li>
            ))
          ) : (
            <li role="option" aria-selected={customerSuggestIndex === 0}>
              <button
                type="button"
                className={customerSuggestIndex === 0 ? 'is-active' : undefined}
                onMouseDown={() =>
                  openNewCustomer({
                    mobile: customerMobile,
                    name: customerName,
                  })
                }
              >
                {t('billing.addCustomer')}
                {customerMobile || customerName
                  ? ` — ${[customerName.trim(), customerMobile].filter(Boolean).join(' · ')}`
                  : ''}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );

  const scanBlock = (
    <form className="pos-reg__scan" onSubmit={(e) => void handleScanSubmit(e)}>
      <div className="pos-reg__scan-wrap">
        <input
          ref={scanRef}
          value={scanInput}
          placeholder={
            saleType === 'RETURN' ? t('billing.scanPlaceholderReturn') : t('billing.scanPlaceholder')
          }
          autoComplete="off"
          disabled={processing}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={searchOpen}
          aria-controls="pos-reg-scan-suggest"
          onChange={(e) => {
            setScanInput(e.target.value);
            runProductSearch(e.target.value);
          }}
          onKeyDown={onScanKeyDown}
          onBlur={() => window.setTimeout(() => setSearchOpen(false), 150)}
        />
        {searchOpen && saleType === 'RETURN' && returnHits.length > 0 && (
          <ul
            id="pos-reg-scan-suggest"
            className="pos-reg__suggest pos-reg__suggest--scan"
            role="listbox"
          >
            {returnHits.map((hit, index) => (
              <li key={`${hit.orderItemId}-${hit.invoiceId}`} role="option" aria-selected={index === suggestIndex}>
                <button
                  type="button"
                  className={index === suggestIndex ? 'is-active' : undefined}
                  onMouseEnter={() => setSuggestIndex(index)}
                  onMouseDown={() => pickReturnableHit(hit)}
                >
                  <strong>{hit.productName}</strong>
                  <span>
                    {hit.customerName}
                    {hit.invoiceNumber ? ` · ${hit.invoiceNumber}` : ''}
                    {` · returnable ${hit.quantityReturnable}`}
                    {` · ₹${hit.unitPrice.toFixed(2)}`}
                    {` · bill ₹${hit.invoiceTotal.toFixed(0)}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {searchOpen && saleType !== 'RETURN' && searchHits.length > 0 && (
          <ul
            id="pos-reg-scan-suggest"
            className="pos-reg__suggest pos-reg__suggest--scan"
            role="listbox"
          >
            {searchHits.map((hit, index) => (
              <li key={hit.productId} role="option" aria-selected={index === suggestIndex}>
                <button
                  type="button"
                  className={index === suggestIndex ? 'is-active' : undefined}
                  onMouseEnter={() => setSuggestIndex(index)}
                  onMouseDown={() => void pickProductHit(hit)}
                >
                  <strong>
                    {displayProductName(
                      { productName: hit.productName, productNameHi: hit.productNameHi },
                      locale,
                    )}
                  </strong>
                  <span>
                    Qty {hit.quantityOnHand}
                    {' · '}
                    MRP ₹
                    {hit.mrpMin === hit.mrpMax
                      ? hit.mrpMin.toFixed(2)
                      : `${hit.mrpMin.toFixed(0)}–${hit.mrpMax.toFixed(0)}`}
                    {' · '}
                    Rate ₹
                    {hit.saleRateMin === hit.saleRateMax
                      ? hit.saleRateMin.toFixed(2)
                      : `${hit.saleRateMin.toFixed(0)}–${hit.saleRateMax.toFixed(0)}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button type="submit" className="pos-reg__btn pos-reg__btn--primary" disabled={processing}>
        Add
      </button>
    </form>
  );

  const summaryBlock = (
    <div className="pos-reg__summary">
      {saleType === 'RETURN' ? (
        <div className="pos-reg__refund-calc">
          <h3 className="pos-reg__refund-calc__title">Refund calculator</h3>
          <p className="pos-reg__refund-calc__hint">
            Add sold lines to check the refund before you save the credit note.
          </p>
          <dl className="pos-reg__totals">
            <div>
              <dt>Against bill</dt>
              <dd>
                {returnOfInvoiceId
                  ? returnOfInvoiceNumber || returnOfInvoiceId.slice(0, 8)
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>Original bill</dt>
              <dd>
                {returnOfInvoiceTotal != null
                  ? `₹${returnOfInvoiceTotal.toFixed(2)}`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>Return MRP</dt>
              <dd>₹{totals.totalMrp.toFixed(2)}</dd>
            </div>
            <div>
              <dt>Less discount</dt>
              <dd>₹{totals.discountAmount.toFixed(2)}</dd>
            </div>
            <div>
              <dt>Discount %</dt>
              <dd>{totals.discountPercent.toFixed(2)}%</dd>
            </div>
            <div>
              <dt>Before round off</dt>
              <dd>₹{totals.totalSale.toFixed(2)}</dd>
            </div>
            <div>
              <dt>Round off</dt>
              <dd>₹{totals.roundOff.toFixed(2)}</dd>
            </div>
            <div className="pos-reg__totals-net pos-reg__totals-net--refund">
              <dt>Refund due</dt>
              <dd>₹{totals.netPay.toFixed(2)}</dd>
            </div>
          </dl>
        </div>
      ) : (
        <dl className="pos-reg__totals">
          <div>
            <dt>Total MRP</dt>
            <dd>₹{totals.totalMrp.toFixed(2)}</dd>
          </div>
          <div>
            <dt>Discount</dt>
            <dd>₹{totals.discountAmount.toFixed(2)}</dd>
          </div>
          <div>
            <dt>Discount %</dt>
            <dd>{totals.discountPercent.toFixed(2)}%</dd>
          </div>
          <div>
            <dt>Total Sale</dt>
            <dd>₹{totals.totalSale.toFixed(2)}</dd>
          </div>
          <div>
            <dt>Round Off</dt>
            <dd>₹{totals.roundOff.toFixed(2)}</dd>
          </div>
          <div className="pos-reg__totals-net">
            <dt>{t('billing.netPayable')}</dt>
            <dd>₹{totals.netPay.toFixed(2)}</dd>
          </div>
        </dl>
      )}

      {saleType === 'RETURN' ? <p className="pos-reg__pay-label">Refund via</p> : null}
      <div className="pos-reg__pay">
        {(['CASH', 'CARD', 'UPI', 'CREDIT'] as const).map((ch) => (
          <button
            key={ch}
            type="button"
            className={paymentChannel === ch ? 'active' : undefined}
            disabled={saleType === 'CREDIT_SALE' && ch !== 'CREDIT'}
            onClick={() => setPaymentChannel(ch)}
          >
            {ch}
          </button>
        ))}
      </div>

      {paymentChannel === 'CASH' &&
      saleType !== 'CREDIT_SALE' &&
      saleType !== 'RETURN' ? (
        <div className="pos-reg__cash-change">
          <label className="pos-reg__cash-change__field">
            Cash received
            <input
              type="number"
              min={0}
              step="0.01"
              value={amountTendered || ''}
              onChange={(e) => setAmountTendered(Number(e.target.value) || 0)}
              placeholder={totals.netPay.toFixed(2)}
              inputMode="decimal"
            />
          </label>
          <div
            className={
              totals.changeDue > 0
                ? 'pos-reg__cash-change__return pos-reg__cash-change__return--due'
                : 'pos-reg__cash-change__return'
            }
          >
            <span>Return</span>
            <strong>₹{totals.changeDue.toFixed(2)}</strong>
          </div>
        </div>
      ) : null}

      <div className="pos-reg__save-actions">
        {amend ? (
          <button
            type="button"
            className="pos-reg__btn pos-reg__btn--success pos-reg__btn--block pos-reg__btn--with-shortcut"
            disabled={processing || cart.length === 0}
            onClick={() => void completeSale({ print: false })}
          >
            {processing ? 'Saving…' : 'Save amendment'}
            <small>{BILLING_BTN_HINT.savePrintAmend}</small>
          </button>
        ) : (
          <>
            <button
              type="button"
              className="pos-reg__btn pos-reg__btn--success pos-reg__btn--block pos-reg__btn--with-shortcut"
              disabled={processing || cart.length === 0}
              onClick={() => void completeSale({ print: true })}
            >
              {processing ? t('common.loading') : t('billing.savePrint')}
              <small>{BILLING_BTN_HINT.savePrint}</small>
            </button>
            <button
              type="button"
              className="pos-reg__btn pos-reg__btn--primary pos-reg__btn--block pos-reg__btn--with-shortcut"
              disabled={processing || cart.length === 0}
              onClick={() => void completeSale({ print: false })}
            >
              Save
              <small>{BILLING_BTN_HINT.save}</small>
            </button>
            <button
              type="button"
              className="pos-reg__btn pos-reg__btn--ghost pos-reg__btn--block pos-reg__btn--with-shortcut"
              disabled={processing}
              onClick={saveAsDraft}
            >
              {draftId ? 'Update Draft' : 'Save as Draft'}
              <small>{BILLING_BTN_HINT.draft}</small>
            </button>
          </>
        )}
      </div>
      {!amend ? (
        <div className="pos-reg__draft-row">
          <label>
            Open Draft
            <select
              value={draftId ?? ''}
              onChange={(e) => {
                const id = e.target.value;
                if (!id) return;
                loadDraft(id);
              }}
            >
              <option value="">Select draft…</option>
              {drafts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label} · {formatDateTimeDisplay(d.updatedAt)}
                </option>
              ))}
            </select>
          </label>
          {draftId ? (
            <button type="button" className="pos-reg__btn pos-reg__btn--ghost" onClick={removeDraft}>
              Delete draft
            </button>
          ) : null}
        </div>
      ) : null}
      <button
        type="button"
        className="pos-reg__btn pos-reg__btn--ghost pos-reg__btn--block pos-reg__btn--with-shortcut"
        onClick={clearBill}
      >
        {amend ? 'Cancel amend' : draftId ? 'Close Draft / New Bill' : 'Clear Bill'}
        <small>{BILLING_BTN_HINT.clear}</small>
      </button>
      {draftId && !amend ? <p className="pos-reg__saved">Editing draft</p> : null}
      {message ? <p className="pos-reg__saved">{message}</p> : null}
    </div>
  );

  return (
    <div className="pos-reg">
      {amend ? (
        <div className="billing-amend-banner">
          <div>
            <strong>Amending {amend.invoiceNumber ?? amend.invoiceId.slice(0, 8)}</strong>
            <span>Scan to add lines · change qty/price · stock &amp; dues correct on save</span>
          </div>
          <label className="billing-amend-banner__reason">
            Reason
            <input
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="Why is this bill changing?"
            />
          </label>
          <button type="button" className="mart-btn mart-btn--ghost mart-btn--sm" onClick={clearBill}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="pos-reg__shortcuts">
          {BILLING_SHORTCUT_BAR.map((item) => (
            <span key={`${item.key}-${item.label}`}>{formatShortcutBarItem(item)}</span>
          ))}
        </div>
      )}

      <section className="pos-reg__toolbar">
        <div className="pos-reg__sale-types" role="tablist" aria-label={t('billing.saleType')}>
          {(
            [
              ['CASH_SALE', 'billing.cashSale', 'billing.cashShort'],
              ['CREDIT_SALE', 'billing.creditSale', 'billing.creditShort'],
              ['RETURN', 'billing.return', 'billing.returnShort'],
            ] as const
          ).map(([type, labelKey, shortKey]) => (
            <button
              key={type}
              type="button"
              role="tab"
              aria-selected={saleType === type}
              className={saleType === type ? 'active' : undefined}
              onClick={() => {
                setSaleType(type);
                if (type !== 'RETURN') {
                  setReturnOfInvoiceId(null);
                  setReturnOfInvoiceNumber(null);
                  setReturnOfInvoiceTotal(null);
                  setReturnHits([]);
                  setLoadedReturnId(null);
                  clearReturn();
                }
                if (type === 'CREDIT_SALE') setPaymentChannel('CREDIT');
                if (type === 'CASH_SALE' && paymentChannel === 'CREDIT') setPaymentChannel('CASH');
              }}
            >
              <span className="pos-reg__sale-label--full">{t(labelKey)}</span>
              <span className="pos-reg__sale-label--short">{t(shortKey)}</span>
            </button>
          ))}
        </div>
        <div className="pos-reg__fields">{customerBlock}</div>
      </section>

      {error ? <p className="pos-reg__error">{error}</p> : null}

      <div className="pos-reg__main">
        <div className="pos-reg__left">
          <div className="pos-reg__scan-sticky">{scanBlock}</div>

          {/* Mobile cards */}
          <div className="pos-reg__cards">
            {cart.length === 0 ? (
              <p className="pos-reg__empty">
                {saleType === 'RETURN' ? t('billing.cartEmptyReturn') : t('billing.cartEmpty')}
              </p>
            ) : (
              cart.map((line, index) => (
                <article
                  key={line.lineId}
                  className={
                    selectedLineId === line.lineId
                      ? 'pos-reg__card pos-reg__card--selected'
                      : 'pos-reg__card'
                  }
                  onClick={() => setSelectedLineId(line.lineId)}
                >
                  <header>
                    <span>{index + 1}</span>
                    <div>
                      <strong>{renderItemName(line)}</strong>
                      <small>{line.barcode || line.productSku}</small>
                    </div>
                    <button
                      type="button"
                      title={BILLING_BTN_HINT.remove}
                      aria-label={BILLING_BTN_HINT.remove}
                      onClick={() => removeLine(line.lineId)}
                    >
                      ✕
                    </button>
                  </header>
                  <div className="pos-reg__card-grid">
                    <label className="pos-reg__qty-field">
                      {t('billing.qty')}
                      <div className="pos-reg__stepper">
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          value={rateFieldValue(line.lineId, 'qty', line.quantity)}
                          onFocus={() => onRateFieldFocus(line.lineId, 'qty', line.quantity)}
                          onChange={(e) => onQtyFieldChange(line.lineId, e.target.value)}
                          onBlur={() => onQtyFieldBlur(line.lineId)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={t('billing.qty')}
                        />
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRateDraft((cur) =>
                              cur?.key === rateFieldKey(line.lineId, 'qty') ? null : cur,
                            );
                            updateQty(line.lineId, line.quantity - 1);
                          }}
                        >
                          −
                        </button>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRateDraft((cur) =>
                              cur?.key === rateFieldKey(line.lineId, 'qty') ? null : cur,
                            );
                            updateQty(line.lineId, line.quantity + 1);
                          }}
                        >
                          +
                        </button>
                      </div>
                    </label>
                    <div>
                      <small>MRP</small>
                      <strong>₹{line.mrp.toFixed(2)}</strong>
                    </div>
                    <label>
                      Sale
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={rateFieldValue(line.lineId, 'sale', lineSaleRate(line))}
                        onFocus={() => onRateFieldFocus(line.lineId, 'sale', lineSaleRate(line))}
                        onChange={(e) => onRateFieldChange(line.lineId, 'sale', e.target.value)}
                        onBlur={() => onRateFieldBlur(line.lineId, 'sale')}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </label>
                    <label>
                      {t('billing.disc')}
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={rateFieldValue(line.lineId, 'disc', line.discountPercent)}
                        onFocus={() => onRateFieldFocus(line.lineId, 'disc', line.discountPercent)}
                        onChange={(e) => onRateFieldChange(line.lineId, 'disc', e.target.value)}
                        onBlur={() => onRateFieldBlur(line.lineId, 'disc')}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </label>
                    <div>
                      <small>Net</small>
                      <strong>₹{line.netAmount.toFixed(2)}</strong>
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>

          {/* Desktop POS table */}
          <div className="pos-reg__table-wrap">
            <table className="pos-reg__table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Barcode</th>
                  <th>Item</th>
                  <th>Company</th>
                  <th>Size</th>
                  <th>{t('billing.qty')}</th>
                  <th>MRP</th>
                  <th>Sale</th>
                  <th>{t('billing.disc')}</th>
                  <th>Disc</th>
                  <th>Net</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {cart.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="pos-reg__empty-row">
                      {saleType === 'RETURN'
                        ? 'Search invoice, customer, or sold product to build the refund'
                        : 'Scan barcode or type a product name to begin billing'}
                    </td>
                  </tr>
                ) : (
                  cart.map((line, index) => (
                    <tr
                      key={line.lineId}
                      className={
                        selectedLineId === line.lineId ? 'pos-reg__row--selected' : undefined
                      }
                      onClick={() => setSelectedLineId(line.lineId)}
                    >
                      <td>{index + 1}</td>
                      <td>{line.barcode || line.productSku}</td>
                      <td>{renderItemName(line)}</td>
                      <td>{line.company || '—'}</td>
                      <td>{line.size || '—'}</td>
                      <td>
                        <div
                          className="pos-reg__stepper pos-reg__stepper--compact"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="text"
                            inputMode="numeric"
                            autoComplete="off"
                            value={rateFieldValue(line.lineId, 'qty', line.quantity)}
                            onFocus={() => onRateFieldFocus(line.lineId, 'qty', line.quantity)}
                            onChange={(e) => onQtyFieldChange(line.lineId, e.target.value)}
                            onBlur={() => onQtyFieldBlur(line.lineId)}
                            aria-label="Quantity"
                          />
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            onClick={() => {
                              setRateDraft((cur) =>
                                cur?.key === rateFieldKey(line.lineId, 'qty') ? null : cur,
                              );
                              updateQty(line.lineId, line.quantity - 1);
                            }}
                          >
                            −
                          </button>
                          <button
                            type="button"
                            aria-label="Increase quantity"
                            onClick={() => {
                              setRateDraft((cur) =>
                                cur?.key === rateFieldKey(line.lineId, 'qty') ? null : cur,
                              );
                              updateQty(line.lineId, line.quantity + 1);
                            }}
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td>₹{line.mrp.toFixed(2)}</td>
                      <td>
                        <input
                          className="pos-reg__qty"
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={rateFieldValue(line.lineId, 'sale', lineSaleRate(line))}
                          onFocus={() => onRateFieldFocus(line.lineId, 'sale', lineSaleRate(line))}
                          onChange={(e) => onRateFieldChange(line.lineId, 'sale', e.target.value)}
                          onBlur={() => onRateFieldBlur(line.lineId, 'sale')}
                          onClick={(e) => e.stopPropagation()}
                          aria-label="Sale rate"
                        />
                      </td>
                      <td>
                        <input
                          className="pos-reg__qty"
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={rateFieldValue(line.lineId, 'disc', line.discountPercent)}
                          onFocus={() => onRateFieldFocus(line.lineId, 'disc', line.discountPercent)}
                          onChange={(e) => onRateFieldChange(line.lineId, 'disc', e.target.value)}
                          onBlur={() => onRateFieldBlur(line.lineId, 'disc')}
                          onClick={(e) => e.stopPropagation()}
                          aria-label="Discount percent"
                        />
                      </td>
                      <td>₹{line.discountAmount.toFixed(2)}</td>
                      <td>₹{line.netAmount.toFixed(2)}</td>
                      <td>
                        <button
                          type="button"
                          title={BILLING_BTN_HINT.remove}
                          aria-label={BILLING_BTN_HINT.remove}
                          onClick={() => removeLine(line.lineId)}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="pos-reg__footer">
            Customer Previous Due: ₹{(customer?.previousDue ?? 0).toFixed(2)}
          </div>
        </div>

        <aside className="pos-reg__right">{summaryBlock}</aside>
      </div>

      {/* Mobile sticky checkout (hidden on desktop) */}
      <div className="pos-reg__mobile-dock">
        <div className="pos-reg__mobile-dock__pay">
          {(['CASH', 'CARD', 'UPI', 'CREDIT'] as const).map((ch) => (
            <button
              key={ch}
              type="button"
              className={paymentChannel === ch ? 'active' : undefined}
              disabled={saleType === 'CREDIT_SALE' && ch !== 'CREDIT'}
              onClick={() => setPaymentChannel(ch)}
            >
              {ch}
            </button>
          ))}
        </div>
        <div className="pos-reg__mobile-dock__bar">
          <div className="pos-reg__mobile-dock__total">
            <span>
              {saleType === 'RETURN' ? 'Refund' : `${cart.length} item${cart.length === 1 ? '' : 's'}`}
              {saleType === 'RETURN' && cart.length > 0
                ? ` · ${cart.length} item${cart.length === 1 ? '' : 's'}`
                : ''}
            </span>
            <strong>₹{totals.netPay.toFixed(2)}</strong>
          </div>
          <div className="pos-reg__mobile-dock__actions">
            {amend ? (
              <button
                type="button"
                className="pos-reg__btn pos-reg__btn--success"
                disabled={processing || cart.length === 0}
                onClick={() => void completeSale({ print: false })}
              >
                {processing ? 'Saving…' : 'Save amend'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="pos-reg__btn pos-reg__btn--success"
                  disabled={processing || cart.length === 0}
                  onClick={() => void completeSale({ print: true })}
                >
                  {processing ? t('common.loading') : t('billing.savePrint')}
                </button>
                <button
                  type="button"
                  className="pos-reg__btn pos-reg__btn--primary"
                  disabled={processing || cart.length === 0}
                  onClick={() => void completeSale({ print: false })}
                >
                  Save
                </button>
                <button
                  type="button"
                  className="pos-reg__btn pos-reg__btn--ghost"
                  disabled={processing}
                  onClick={saveAsDraft}
                >
                  {draftId ? 'Update Draft' : 'Draft'}
                </button>
              </>
            )}
          </div>
        </div>
        <details className="pos-reg__mobile-more">
          <summary>Bill details &amp; options</summary>
          <div className="pos-reg__mobile-summary">{summaryBlock}</div>
        </details>
      </div>

      {lotModal && (
        <div className="pos-reg__modal" role="dialog" aria-modal="true" aria-label="Select MRP / lot">
          <div className="pos-reg__modal-card">
            <h3>Select MRP / lot</h3>
            <p>{lotModal.productName}</p>
            <p className="pos-reg__modal-sub">↑↓ then Enter · or press 1–9 · Esc cancel</p>
            <ul role="listbox">
              {lotModal.candidateLots.map((lot, index) => {
                const saleRate = Number(lot.saleRate) || 0;
                const sale = saleRate > 0 ? saleRate : lot.mrp;
                return (
                  <li key={lot.id} role="option" aria-selected={index === lotSuggestIndex}>
                    <button
                      type="button"
                      className={index === lotSuggestIndex ? 'is-active' : undefined}
                      onMouseEnter={() => setLotSuggestIndex(index)}
                      onClick={() => {
                        addLotToCart(lotModal, lot, lot.lotBarcode);
                        setLotModal(null);
                        setLotSuggestIndex(0);
                        scanRef.current?.focus();
                      }}
                    >
                      <strong>
                        {index < 9 ? `${index + 1}. ` : ''}MRP ₹{lot.mrp.toFixed(2)}
                      </strong>
                      <span>
                        Rate ₹{sale.toFixed(2)} · Qty {lot.quantityOnHand}
                        {lot.lotBarcode ? ` · ${lot.lotBarcode}` : ''}
                        {' · exp '}
                        {formatDateDisplay(lot.expiryDate)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              className="pos-reg__btn pos-reg__btn--ghost"
              onClick={() => {
                setLotModal(null);
                setLotSuggestIndex(0);
                scanRef.current?.focus();
              }}
            >
              Cancel · Esc
            </button>
          </div>
        </div>
      )}

      {newCustomerOpen && (
        <div
          className="pos-reg__modal cust-sheet-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-cust-title"
        >
          <form
            className="cust-sheet"
            onSubmit={(e) => {
              e.preventDefault();
              void saveNewCustomer();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setNewCustomerOpen(false);
                setNewCustomerError(null);
              }
            }}
          >
            <header className="cust-sheet__head">
              <div className="cust-sheet__badge" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85">
                  <circle cx="12" cy="8" r="3.2" />
                  <path d="M5 19c1.4-3.5 3.8-5.2 7-5.2s5.6 1.7 7 5.2" strokeLinecap="round" />
                </svg>
              </div>
              <div className="cust-sheet__titles">
                <h3 id="new-cust-title">New customer</h3>
                <p>No match found. Add name and mobile · Enter to save · Esc cancel</p>
              </div>
              <button
                type="button"
                className="cust-sheet__close"
                aria-label="Close"
                onClick={() => {
                  setNewCustomerOpen(false);
                  setNewCustomerError(null);
                }}
              >
                ×
              </button>
            </header>
            <div className="cust-sheet__body">
              <label className="cust-sheet__field">
                <span>Full name</span>
                <input
                  ref={newNameRef}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Rahul Sharma"
                  autoComplete="off"
                />
              </label>
              <label className="cust-sheet__field">
                <span>Mobile number</span>
                <div className="cust-sheet__mobile">
                  <span className="cust-sheet__prefix">+91</span>
                  <input
                    ref={newMobileRef}
                    value={newMobile}
                    onChange={(e) => setNewMobile(normalizeIndianMobile(e.target.value))}
                    placeholder="9876543210"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={10}
                  />
                </div>
                <em className="cust-sheet__hint">10 digits · used for credit dues and WhatsApp bills</em>
              </label>
              {newCustomerError ? <p className="cust-sheet__error">{newCustomerError}</p> : null}
            </div>
            <footer className="cust-sheet__footer">
              <button
                type="button"
                className="cust-sheet__btn cust-sheet__btn--ghost"
                onClick={() => {
                  setNewCustomerOpen(false);
                  setNewCustomerError(null);
                }}
              >
                Cancel · Esc
              </button>
              <button type="submit" className="cust-sheet__btn cust-sheet__btn--primary">
                Save &amp; use · Enter
              </button>
            </footer>
          </form>
        </div>
      )}

      {costTip ? (
        <div
          className="pos-reg__cost-tip-fixed"
          role="status"
          style={{ left: costTip.x, top: costTip.y }}
        >
          {costTip.label}
        </div>
      ) : null}
    </div>
  );
}
