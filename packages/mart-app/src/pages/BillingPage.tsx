import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { MartApiError, humanizeThrownError } from '../apiErrors';
import { useBillingAmend } from '../billingAmendContext';
import {
  deleteBillingDraft,
  getBillingDraft,
  listBillingDrafts,
  saveBillingDraft,
  type BillingDraftRecord,
} from '../billingDrafts';
import {
  BILLING_BTN_HINT,
  BILLING_DISC_HEADER,
  BILLING_MOBILE_LABEL_HINT,
  BILLING_MOBILE_PLACEHOLDER,
  BILLING_NAME_PLACEHOLDER,
  BILLING_QTY_HEADER,
  BILLING_SHORTCUT_BAR,
  BILLING_SHORTCUT_HELP_LINES,
  billingScanPlaceholder,
  formatShortcutBarItem,
} from '../billingShortcuts';
import { useDataPort } from '../context';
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
} from '../types';

type SaleType = 'CASH_SALE' | 'CREDIT_SALE' | 'RETURN';
type PayChannel = 'CASH' | 'CARD' | 'UPI' | 'CREDIT';

interface CartLine {
  lineId: string;
  productId: string;
  lotId: string;
  barcode: string;
  productName: string;
  productSku: string;
  company: string;
  size: string;
  batchNumber: string;
  quantity: number;
  maxQuantity?: number;
  mrp: number;
  unitPrice: number;
  discountPercent: number;
  discountAmount: number;
  netAmount: number;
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

/**
 * POS-parity billing: mobile card layout + desktop register layout (table + side summary).
 */
export function BillingPage(): JSX.Element {
  const port = useDataPort();
  const { amend, remark, setRemark, clearAmend } = useBillingAmend();
  const [saleType, setSaleType] = useState<SaleType>('CASH_SALE');
  const [paymentChannel, setPaymentChannel] = useState<PayChannel>('CASH');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [redeemAmount, setRedeemAmount] = useState(0);
  const [couponCode, setCouponCode] = useState('');
  const [amountTendered, setAmountTendered] = useState(0);

  const [customer, setCustomer] = useState<MartCustomer | null>(null);
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerHits, setCustomerHits] = useState<MartCustomer[]>([]);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [customerSearchField, setCustomerSearchField] = useState<'mobile' | 'name'>('mobile');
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
  const [lotModal, setLotModal] = useState<MartBarcodeResolution | null>(null);
  const [returnOfInvoiceId, setReturnOfInvoiceId] = useState<string | null>(null);
  const [returnOfInvoiceNumber, setReturnOfInvoiceNumber] = useState<string | null>(null);
  const [returnOfInvoiceTotal, setReturnOfInvoiceTotal] = useState<number | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [loadedAmendId, setLoadedAmendId] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<BillingDraftRecord[]>([]);
  const [shopName, setShopName] = useState('CNP Mart');
  const [receiptFormat, setReceiptFormat] = useState<ReceiptFormatSettings>(
    DEFAULT_RECEIPT_FORMAT_SETTINGS,
  );

  const scanRef = useRef<HTMLInputElement>(null);
  const searchTimer = useRef<number | null>(null);
  const customerTimer = useRef<number | null>(null);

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

  const totals = useMemo(() => {
    const totalMrp = cart.reduce((s, i) => s + i.mrp * i.quantity, 0);
    const lineDiscount = cart.reduce((s, i) => s + i.discountAmount, 0);
    const discountAmount = round2(lineDiscount + redeemAmount);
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
  }, [cart, redeemAmount, amountTendered]);

  const updateQty = (lineId: string, quantity: number): void => {
    setCart((c) =>
      c.map((x) => {
        if (x.lineId !== lineId) return x;
        const capped =
          x.maxQuantity != null
            ? Math.min(Math.max(1, Math.floor(quantity) || 1), x.maxQuantity)
            : quantity;
        return recalc({ ...x, quantity: capped });
      }),
    );
  };

  const updateDisc = (lineId: string, discountPercent: number): void => {
    setCart((c) => c.map((x) => (x.lineId === lineId ? recalc({ ...x, discountPercent }) : x)));
  };

  const removeLine = (lineId: string): void => {
    setCart((c) => c.filter((x) => x.lineId !== lineId));
    setSelectedLineId((cur) => (cur === lineId ? null : cur));
  };

  const addLotToCart = (
    resolution: MartBarcodeResolution,
    lot: MartBarcodeLot,
    barcode: string,
  ): void => {
    const mrp = lot.mrp;
    const saleRate = lot.saleRate && lot.saleRate > 0 ? lot.saleRate : mrp;
    const discountPercent = discountPercentFromMrpSale(mrp, saleRate);
    setCart((prev) => {
      const existing = prev.find((l) => l.lotId === lot.id);
      if (existing) {
        return prev.map((l) =>
          l.lotId === lot.id ? recalc({ ...l, quantity: l.quantity + 1 }) : l,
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
          productSku: resolution.productSku,
          company: lot.company ?? '',
          size: lot.size ?? '',
          batchNumber: lot.batchNumber,
          quantity: 1,
          mrp,
          unitPrice: mrp,
          discountPercent,
          discountAmount: 0,
          netAmount: mrp,
        }),
      ];
    });
    setError(null);
    setScanInput('');
    setSearchOpen(false);
    scanRef.current?.focus();
  };

  const applyResolution = (resolution: MartBarcodeResolution, barcode: string): void => {
    if (resolution.resolutionType === 'MULTI_MRP_SELECTION' && resolution.candidateLots.length > 1) {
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
          return;
        }
        setReturnHits(hits);
        setSearchOpen(true);
        // Invoice no. often returns many lines — let cashier pick; auto-add only single hit.
        const uniqueBills = new Set(hits.map((h) => h.invoiceId));
        if (uniqueBills.size === 1 && hits.length === 1) {
          pickReturnableHit(hits[0]);
        }
        return;
      }
      if (port.resolveBarcode && looksLikeBarcode(value)) {
        applyResolution(await port.resolveBarcode(value), value);
        return;
      }
      if (port.searchProductsForBilling) {
        const hits = await port.searchProductsForBilling(value);
        if (hits.length === 1 && port.resolveBarcode) {
          applyResolution(
            await port.resolveBarcode(hits[0].baseBarcode || hits[0].productSku),
            hits[0].baseBarcode || value,
          );
          return;
        }
        setSearchHits(hits);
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
      return;
    }
    searchTimer.current = window.setTimeout(() => {
      if (saleType === 'RETURN') {
        if (!port.searchReturnableLinesForBilling) return;
        void port.searchReturnableLinesForBilling(trimmed).then((hits) => {
          setReturnHits(hits);
          setSearchHits([]);
          setSearchOpen(hits.length > 0);
        });
        return;
      }
      if (!port.searchProductsForBilling) return;
      void port.searchProductsForBilling(trimmed).then((hits) => {
        setSearchHits(hits);
        setReturnHits([]);
        setSearchOpen(hits.length > 0);
      });
    }, 40);
  };

  const pickProductHit = async (hit: MartProductSearchHit): Promise<void> => {
    setSearchOpen(false);
    setScanInput('');
    try {
      if (!port.resolveBarcode) {
        setError('Barcode resolve not available');
        return;
      }
      const resolution = await port.resolveBarcode(hit.baseBarcode || hit.productSku);
      applyResolution(
        {
          ...resolution,
          productName: hit.productName,
          productSku: hit.productSku,
          productId: hit.productId,
        },
        hit.baseBarcode,
      );
    } catch (err) {
      try {
        // Force refresh — barcode resolve already failed; don't trust stale cache qty.
        const stock = await port.listStock(hit.productName, { forceRefresh: true });
        const lots = stock.filter((s) => s.productId === hit.productId && s.quantityOnHand > 0);
        if (!lots.length) {
          setError(
            humanizeThrownError(
              err,
              'Product is in catalog but has no stock at this store. Receive a purchase first, then bill.',
            ),
          );
          return;
        }
        const preferred = [...lots].sort((a, b) => a.mrp - b.mrp)[0];
        const candidates = lots.map((l) => ({
          id: l.lotId,
          productId: l.productId,
          batchNumber: l.batchNumber,
          costPrice: l.costPrice,
          mrp: l.mrp,
          saleRate: l.saleRate > 0 ? l.saleRate : l.mrp,
          manufactureDate: '',
          expiryDate: l.expiryDate,
          lotBarcode: l.lotBarcode,
          quantityOnHand: l.quantityOnHand,
          aisleShelfLocation: l.aisleShelfLocation,
        }));
        if (lots.length > 1) {
          setLotModal({
            resolutionType: 'MULTI_MRP_SELECTION',
            productId: hit.productId,
            productName: hit.productName,
            productSku: hit.productSku,
            suggestedLot: null,
            candidateLots: candidates,
            fifoRecommendation: candidates[0],
          });
          return;
        }
        addLotToCart(
          {
            resolutionType: 'SINGLE_LOT',
            productId: hit.productId,
            productName: hit.productName,
            productSku: hit.productSku,
            suggestedLot: null,
            candidateLots: candidates,
            fifoRecommendation: null,
          },
          candidates[0],
          preferred.lotBarcode,
        );
      } catch (inner) {
        setError(humanizeThrownError(inner, humanizeThrownError(err, 'Could not add item')));
      }
    }
  };

  const runCustomerSuggest = (value: string, field: 'mobile' | 'name'): void => {
    if (customerTimer.current) window.clearTimeout(customerTimer.current);
    const trimmed = value.trim();
    const query = field === 'mobile' ? normalizeIndianMobile(trimmed) : trimmed;
    if (query.length < 2) {
      setCustomerHits([]);
      setCustomerOpen(false);
      return;
    }
    setCustomerSearchField(field);
    customerTimer.current = window.setTimeout(() => {
      void port.listCustomers(query).then((hits) => {
        setCustomerHits(hits);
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
    setNewCustomerOpen(false);
    setNewCustomerError(null);
  };

  const clearCustomer = (): void => {
    setCustomer(null);
    setCustomerMobile('');
    setCustomerName('');
    setCustomerHits([]);
    setCustomerOpen(false);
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
    setCustomerOpen(true);
    setCustomerSearchField(field);

    if (hits.length === 1) {
      pickCustomer(hits[0]);
      scanRef.current?.focus();
      return;
    }

    if (hits.length > 1) {
      const exact = hits.find((h) =>
        field === 'mobile'
          ? normalizeIndianMobile(h.mobile) === query
          : h.name.trim().toLowerCase() === query.toLowerCase(),
      );
      if (exact) {
        pickCustomer(exact);
        scanRef.current?.focus();
      }
      // Multiple matches: keep dropdown open for an explicit pick.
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
    setRedeemAmount(0);
    setCouponCode('');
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
    setLoadedAmendId(null);
    setDraftId(null);
    clearAmend();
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
      redeemAmount,
      couponCode,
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
    setCart(draft.cart.map((line) => recalc({ ...line })));
    setRedeemAmount(draft.redeemAmount);
    setCouponCode(draft.couponCode);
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
          discountTotal: totals.discountAmount,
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
          })),
        });
        setMessage(
          `Saved ${sale.invoiceNumber ?? sale.id.slice(0, 8)} · ₹${Number(sale.finalPayable).toFixed(2)}${
            paymentChannel === 'CASH' && totals.changeDue > 0
              ? ` · return ₹${totals.changeDue.toFixed(2)}`
              : ''
          }${shouldPrint ? ' · printing…' : ''}`,
        );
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
      setRedeemAmount(0);
      setCouponCode('');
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
        if (lotModal) setLotModal(null);
        else if (window.confirm('Clear current bill?')) clearBill();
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
  });

  const customerBlock = (
    <div className="pos-reg__field pos-reg__field--customer">
      <div className="pos-reg__customer-fields">
        <label className="pos-reg__customer-mobile">
          Mobile <span className="pos-reg__shortcut-hint">{BILLING_MOBILE_LABEL_HINT}</span>
          <div className="pos-reg__customer-row">
            <input
              ref={customerMobileRef}
              value={customerMobile}
              placeholder={BILLING_MOBILE_PLACEHOLDER}
              inputMode="numeric"
              autoComplete="off"
              onChange={(e) => onMobileChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onMobileEnter();
                }
              }}
              onBlur={() => window.setTimeout(() => setCustomerOpen(false), 280)}
            />
          </div>
        </label>
        <label className="pos-reg__customer-name">
          Name
          <div className="pos-reg__customer-row">
            <input
              ref={customerNameRef}
              value={customerName}
              placeholder={BILLING_NAME_PLACEHOLDER}
              autoComplete="off"
              onChange={(e) => onNameChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onNameEnter();
                }
              }}
              onBlur={() => window.setTimeout(() => setCustomerOpen(false), 280)}
            />
            {(customer || customerMobile || customerName) && (
              <button type="button" className="pos-reg__ghost" onClick={clearCustomer} title="Clear customer">
                ✕
              </button>
            )}
          </div>
        </label>
      </div>
      {customer ? (
        <p className="pos-reg__customer-selected">
          Selected · {customer.name} · {customer.mobile}
          {customer.previousDue > 0 ? ` · due ₹${customer.previousDue.toFixed(2)}` : ''}
        </p>
      ) : null}
      {customerOpen && !customer && (
        <ul className="pos-reg__suggest" onMouseDown={(e) => e.preventDefault()}>
          {customerHits.length > 0 ? (
            customerHits.map((hit) => (
              <li key={hit.id}>
                <button type="button" onMouseDown={() => pickCustomer(hit)}>
                  <strong>{hit.name}</strong>
                  <span>
                    {hit.mobile}
                    {hit.previousDue > 0 ? ` · due ₹${hit.previousDue.toFixed(2)}` : ''}
                  </span>
                </button>
              </li>
            ))
          ) : (
            <li>
              <button
                type="button"
                onMouseDown={() =>
                  openNewCustomer({
                    mobile: customerMobile,
                    name: customerName,
                  })
                }
              >
                Add new customer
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
          placeholder={billingScanPlaceholder(saleType === 'RETURN')}
          autoComplete="off"
          disabled={processing}
          onChange={(e) => {
            setScanInput(e.target.value);
            runProductSearch(e.target.value);
          }}
          onBlur={() => window.setTimeout(() => setSearchOpen(false), 150)}
        />
        {searchOpen && saleType === 'RETURN' && returnHits.length > 0 && (
          <ul className="pos-reg__suggest pos-reg__suggest--scan">
            {returnHits.map((hit) => (
              <li key={`${hit.orderItemId}-${hit.invoiceId}`}>
                <button type="button" onMouseDown={() => pickReturnableHit(hit)}>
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
          <ul className="pos-reg__suggest pos-reg__suggest--scan">
            {searchHits.map((hit) => (
              <li key={hit.productId}>
                <button type="button" onMouseDown={() => void pickProductHit(hit)}>
                  <strong>{hit.productName}</strong>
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
        <>
          <label>
            Apply Coupon
            <input
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value)}
              placeholder="Coupon code"
            />
          </label>
          <label>
            Redeem Amount
            <input
              type="number"
              min={0}
              value={redeemAmount}
              onChange={(e) => setRedeemAmount(Number(e.target.value))}
            />
          </label>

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
              <dt>Net Payable</dt>
              <dd>₹{totals.netPay.toFixed(2)}</dd>
            </div>
          </dl>
        </>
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
              {processing ? 'Saving…' : 'Save & Print'}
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
                  {d.label} · {new Date(d.updatedAt).toLocaleString()}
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
        <div className="pos-reg__sale-types" role="tablist" aria-label="Sale type">
          {(
            [
              ['CASH_SALE', 'Cash Sale', 'Cash'],
              ['CREDIT_SALE', 'Credit Sale', 'Credit'],
              ['RETURN', 'Return / Credit Note', 'Return'],
            ] as const
          ).map(([type, label, shortLabel]) => (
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
                }
                if (type === 'CREDIT_SALE') setPaymentChannel('CREDIT');
                if (type === 'CASH_SALE' && paymentChannel === 'CREDIT') setPaymentChannel('CASH');
              }}
            >
              <span className="pos-reg__sale-label--full">{label}</span>
              <span className="pos-reg__sale-label--short">{shortLabel}</span>
            </button>
          ))}
        </div>
        <div className="pos-reg__fields">
          {customerBlock}
          <label className="pos-reg__field pos-reg__field--mode">
            Mode
            <input readOnly value={port.mode === 'online' ? 'Admin (online)' : 'POS (local)'} />
          </label>
        </div>
      </section>

      {error ? <p className="pos-reg__error">{error}</p> : null}

      <div className="pos-reg__main">
        <div className="pos-reg__left">
          <div className="pos-reg__scan-sticky">{scanBlock}</div>

          {/* Mobile cards */}
          <div className="pos-reg__cards">
            {cart.length === 0 ? (
              <p className="pos-reg__empty">
                {saleType === 'RETURN'
                  ? 'Search invoice, customer, or sold product to build the refund'
                  : 'Scan barcode or type a product name to begin billing'}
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
                      <strong>{line.productName}</strong>
                      <small>
                        {line.barcode || line.productSku}
                        {line.batchNumber ? ` · ${line.batchNumber}` : ''}
                      </small>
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
                      {BILLING_QTY_HEADER}
                      <div className="pos-reg__stepper">
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={() => updateQty(line.lineId, line.quantity - 1)}
                        >
                          −
                        </button>
                        <input
                          type="number"
                          min={1}
                          value={line.quantity}
                          onChange={(e) => updateQty(line.lineId, Number(e.target.value))}
                        />
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          onClick={() => updateQty(line.lineId, line.quantity + 1)}
                        >
                          +
                        </button>
                      </div>
                    </label>
                    <label>
                      {BILLING_DISC_HEADER}
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={line.discountPercent}
                        onChange={(e) => updateDisc(line.lineId, Number(e.target.value))}
                      />
                    </label>
                    <div>
                      <small>MRP</small>
                      <strong>₹{line.mrp.toFixed(2)}</strong>
                    </div>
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
                  <th>Batch</th>
                  <th>{BILLING_QTY_HEADER}</th>
                  <th>MRP</th>
                  <th>Sale</th>
                  <th>{BILLING_DISC_HEADER}</th>
                  <th>Disc</th>
                  <th>Net</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {cart.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="pos-reg__empty-row">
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
                      <td>{line.productName}</td>
                      <td>{line.company || '—'}</td>
                      <td>{line.size || '—'}</td>
                      <td>{line.batchNumber || '—'}</td>
                      <td>
                        <input
                          className="pos-reg__qty"
                          type="number"
                          min={1}
                          value={line.quantity}
                          onChange={(e) => updateQty(line.lineId, Number(e.target.value))}
                        />
                      </td>
                      <td>₹{line.mrp.toFixed(2)}</td>
                      <td>₹{(line.quantity > 0 ? line.netAmount / line.quantity : line.mrp).toFixed(2)}</td>
                      <td>
                        <input
                          className="pos-reg__qty"
                          type="number"
                          min={0}
                          max={100}
                          value={line.discountPercent}
                          onChange={(e) => updateDisc(line.lineId, Number(e.target.value))}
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
                  {processing ? 'Saving…' : 'Save & Print'}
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
        <div className="pos-reg__modal" role="dialog">
          <div className="pos-reg__modal-card">
            <h3>Select MRP / lot</h3>
            <p>{lotModal.productName}</p>
            <ul>
              {lotModal.candidateLots.map((lot) => {
                const saleRate = Number(lot.saleRate) || 0;
                const sale = saleRate > 0 ? saleRate : lot.mrp;
                return (
                  <li key={lot.id}>
                    <button
                      type="button"
                      onClick={() => {
                        addLotToCart(lotModal, lot, lot.lotBarcode);
                        setLotModal(null);
                      }}
                    >
                      <strong>MRP ₹{lot.mrp.toFixed(2)}</strong>
                      <span>
                        Rate ₹{sale.toFixed(2)} · Qty {lot.quantityOnHand}
                        {lot.lotBarcode ? ` · ${lot.lotBarcode}` : ''}
                        {' · exp '}
                        {String(lot.expiryDate).slice(0, 10)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <button type="button" className="pos-reg__btn pos-reg__btn--ghost" onClick={() => setLotModal(null)}>
              Cancel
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
          <div className="cust-sheet">
            <header className="cust-sheet__head">
              <div className="cust-sheet__badge" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85">
                  <circle cx="12" cy="8" r="3.2" />
                  <path d="M5 19c1.4-3.5 3.8-5.2 7-5.2s5.6 1.7 7 5.2" strokeLinecap="round" />
                </svg>
              </div>
              <div className="cust-sheet__titles">
                <h3 id="new-cust-title">New customer</h3>
                <p>No match found. Add name and mobile to continue billing.</p>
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
                Cancel
              </button>
              <button
                type="button"
                className="cust-sheet__btn cust-sheet__btn--primary"
                onClick={() => void saveNewCustomer()}
              >
                Save &amp; use
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
