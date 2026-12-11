import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { humanizeThrownError, useBillingAmendOptional } from '@mart/app';
import { v4 as uuidv4 } from 'uuid';
import {
  computeChangeDue,
  discountPercentFromMrpSale,
  recalcLineNet,
  resolveReturnLinePricing,
  round2,
} from '../../shared/billing-math';
import {
  BarcodeResolutionResult,
  CartLineItem,
  CreateInvoicePayload,
  InvoiceStatus,
  LocalOrderInvoice,
  LocalProductLot,
  PaymentChannel,
  PosConfig,
  PosCustomer,
  PosSession,
  ReturnableLineHit,
  SaleType,
  SyncStatusEvent,
  UserRole,
} from '../../shared/types';

function recalcLine(item: CartLineItem): CartLineItem {
  const qty = Math.max(1, Math.floor(item.quantity) || 1);
  const { discountAmount, netAmount, calculatedTax } = recalcLineNet(
    item.unitPrice,
    qty,
    item.discountPercent || 0,
  );
  return {
    ...item,
    quantity: qty,
    pieceQty: qty,
    discountAmount,
    calculatedTax,
    netAmount,
  };
}

export function usePosBilling(session: PosSession) {
  const billingAmend = useBillingAmendOptional();
  const [config, setConfig] = useState<PosConfig | null>(null);
  const [cartItems, setCartItems] = useState<CartLineItem[]>([]);
  const [saleType, setSaleType] = useState<SaleType>(SaleType.CASH_SALE);
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customer, setCustomer] = useState<PosCustomer | null>(null);
  const [amountTendered, setAmountTendered] = useState(0);
  const [returnOfInvoiceId, setReturnOfInvoiceId] = useState<string | null>(null);
  const [returnOfInvoiceNumber, setReturnOfInvoiceNumber] = useState<string | null>(null);
  const [returnOfInvoiceTotal, setReturnOfInvoiceTotal] = useState<number | null>(null);
  const [paymentChannel, setPaymentChannel] = useState<PaymentChannel>(PaymentChannel.CASH);
  const [lotSelection, setLotSelection] = useState<{
    resolution: BarcodeResolutionResult;
  } | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatusEvent | null>(null);
  const [isOnline, setIsOnline] = useState(false);
  const [lastInvoice, setLastInvoice] = useState<LocalOrderInvoice | null>(null);
  const [processing, setProcessing] = useState(false);
  const [nextInvoicePreview, setNextInvoicePreview] = useState('…');
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftInvoiceNumber, setDraftInvoiceNumber] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<LocalOrderInvoice[]>([]);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [amendingInvoiceId, setAmendingInvoiceId] = useState<string | null>(null);
  const [amendingInvoiceNumber, setAmendingInvoiceNumber] = useState<string | null>(null);
  const [loadedAmendId, setLoadedAmendId] = useState<string | null>(null);
  const [loadedReturnId, setLoadedReturnId] = useState<string | null>(null);
  const [pendingReturnSearch, setPendingReturnSearch] = useState<string | null>(null);
  const scanErrorClearTimer = useRef<number | null>(null);

  const showTransientScanError = useCallback((msg: string, ms = 2500): void => {
    if (scanErrorClearTimer.current) window.clearTimeout(scanErrorClearTimer.current);
    setScanError(msg);
    scanErrorClearTimer.current = window.setTimeout(() => {
      setScanError((cur) => (cur === msg ? null : cur));
      scanErrorClearTimer.current = null;
    }, ms);
  }, []);

  useEffect(() => {
    return () => {
      if (scanErrorClearTimer.current) window.clearTimeout(scanErrorClearTimer.current);
    };
  }, []);

  const refreshInvoicePreview = useCallback(() => {
    void window.posApi!.previewNextInvoiceNumber().then(setNextInvoicePreview);
  }, []);

  const refreshDrafts = useCallback(() => {
    void window.posApi!.listDraftInvoices().then(setDrafts);
  }, []);

  useEffect(() => {
    void window.posApi!.getConfig().then(setConfig);
    refreshInvoicePreview();
    refreshDrafts();
    const timer = window.setInterval(refreshInvoicePreview, 1000);
    const unsubscribe = window.posApi!.onSyncStatus((event) => {
      setSyncStatus(event);
      setIsOnline(event.online);
    });
    return () => {
      window.clearInterval(timer);
      unsubscribe();
    };
  }, [refreshInvoicePreview, refreshDrafts]);

  const totals = useMemo(() => {
    const totalMrp = cartItems.reduce((sum, item) => sum + item.mrp * item.quantity, 0);
    const discountAmount = round2(
      cartItems.reduce((sum, item) => sum + item.discountAmount, 0),
    );
    const discountPercent =
      totalMrp > 0 ? round2((discountAmount / totalMrp) * 100) : 0;
    const totalSale = round2(Math.max(totalMrp - discountAmount, 0));
    const netBeforeRound = totalSale;
    const rounded = Math.round(netBeforeRound);
    const roundOff = round2(rounded - netBeforeRound);
    const netPay = round2(rounded);
    const changeDue = computeChangeDue(netPay, amountTendered);

    return {
      totalMrp: round2(totalMrp),
      totalSale,
      discountAmount,
      discountPercent,
      roundOff,
      netPay,
      changeDue,
    };
  }, [cartItems, amountTendered]);

  const qtyCapMessage = useCallback(
    (max: number): string =>
      saleType === SaleType.RETURN
        ? `Only ${max} returnable for this line`
        : `Only ${max} available in stock`,
    [saleType],
  );

  const buildLineItem = useCallback(
    (lot: LocalProductLot, resolution: BarcodeResolutionResult, barcode: string): CartLineItem => {
      const mrp = lot.mrp;
      const saleRate = lot.saleRate > 0 ? lot.saleRate : mrp;
      const discountPercent = discountPercentFromMrpSale(mrp, saleRate);
      const available = Math.max(0, Math.floor(Number(lot.quantityOnHand) || 0));
      return recalcLine({
        lineId: uuidv4(),
        productId: resolution.productId,
        lotId: lot.id,
        barcode,
        productName: resolution.productName,
        productSku: resolution.productSku,
        company: lot.company,
        size: lot.size,
        color: lot.color,
        hsnCode: lot.hsnCode,
        batchNumber: lot.batchNumber,
        serialNumber: '',
        priceType: 'MRP',
        boxQty: 0,
        packetQty: 0,
        pieceQty: 1,
        quantity: 1,
        maxQuantity: available > 0 ? available : undefined,
        purchaseRate: lot.costPrice,
        mrp,
        unitPrice: mrp,
        discountPercent,
        discountAmount: 0,
        calculatedTax: 0,
        netAmount: mrp,
        expiryDate: lot.expiryDate,
      });
    },
    [],
  );

  const addLotToCart = useCallback(
    (lot: LocalProductLot, resolution: BarcodeResolutionResult, barcode: string) => {
      const available = Math.max(0, Math.floor(Number(lot.quantityOnHand) || 0));
      if (available <= 0) {
        showTransientScanError('No stock available for this item');
        return;
      }
      let blockedAt: number | null = null;
      setCartItems((prev) => {
        const existing = prev.find((item) => item.lotId === lot.id);
        if (existing) {
          const max = existing.maxQuantity ?? available;
          if (existing.quantity >= max) {
            blockedAt = max;
            return prev.map((item) =>
              item.lotId === lot.id ? { ...item, maxQuantity: max } : item,
            );
          }
          return prev.map((item) =>
            item.lotId === lot.id
              ? recalcLine({
                  ...item,
                  maxQuantity: max,
                  quantity: Math.min(item.quantity + 1, max),
                })
              : item,
          );
        }
        const line = buildLineItem(lot, resolution, barcode);
        setSelectedLineId(line.lineId);
        return [...prev, line];
      });
      setLotSelection(null);
      if (blockedAt != null) showTransientScanError(qtyCapMessage(blockedAt));
      else setScanError(null);
    },
    [buildLineItem, qtyCapMessage, showTransientScanError],
  );

  const updateLineQuantity = useCallback(
    (lineId: string, quantity: number) => {
      setCartItems((prev) => {
        const line = prev.find((item) => item.lineId === lineId);
        const requested = Math.max(1, Math.floor(quantity) || 1);
        if (line?.maxQuantity != null && requested > line.maxQuantity) {
          showTransientScanError(qtyCapMessage(line.maxQuantity));
        }
        return prev.map((item) => {
          if (item.lineId !== lineId) return item;
          const next = Math.max(1, Math.floor(quantity) || 1);
          const capped =
            item.maxQuantity != null ? Math.min(next, item.maxQuantity) : next;
          return recalcLine({ ...item, quantity: capped });
        });
      });
    },
    [qtyCapMessage, showTransientScanError],
  );

  const updateLineDiscountPercent = useCallback((lineId: string, discountPercent: number) => {
    const pct = Math.max(0, Math.min(100, discountPercent || 0));
    setCartItems((prev) =>
      prev.map((item) =>
        item.lineId === lineId ? recalcLine({ ...item, discountPercent: pct }) : item,
      ),
    );
  }, []);

  /** Edit sale rate → discount % from MRP (unitPrice stays MRP basis). */
  const updateLineSaleRate = useCallback((lineId: string, saleRate: number) => {
    setCartItems((prev) =>
      prev.map((item) => {
        if (item.lineId !== lineId) return item;
        const mrp = Number(item.mrp) || 0;
        const sale = Math.max(0, Number(saleRate) || 0);
        if (mrp <= 0) {
          return recalcLine({ ...item, unitPrice: sale, discountPercent: 0 });
        }
        const capped = Math.min(sale, mrp);
        return recalcLine({
          ...item,
          unitPrice: mrp,
          discountPercent: discountPercentFromMrpSale(mrp, capped),
        });
      }),
    );
  }, []);

  const bumpSelectedQuantity = useCallback(
    (delta: number) => {
      setCartItems((prev) => {
        if (prev.length === 0) return prev;
        const targetId = selectedLineId ?? prev[prev.length - 1].lineId;
        return prev.map((item) => {
          if (item.lineId !== targetId) return item;
          const next = Math.max(1, item.quantity + delta);
          const capped =
            item.maxQuantity != null ? Math.min(next, item.maxQuantity) : next;
          if (item.maxQuantity != null && next > item.maxQuantity) {
            showTransientScanError(qtyCapMessage(item.maxQuantity));
          }
          return recalcLine({ ...item, quantity: capped });
        });
      });
    },
    [selectedLineId, qtyCapMessage, showTransientScanError],
  );

  const scanBarcode = useCallback(
    async (barcode: string) => {
      setScanError(null);
      try {
        const resolution = await window.posApi!.resolveBarcode(barcode);
        if (resolution.resolutionType === 'MULTI_MRP_SELECTION') {
          setLotSelection({ resolution });
          return;
        }
        const lot = resolution.suggestedLot ?? resolution.candidateLots[0];
        if (!lot) {
          setScanError('No stock available for this barcode');
          return;
        }
        addLotToCart(lot, resolution, barcode);
      } catch (error) {
        setScanError(humanizeThrownError(error, 'Scan failed'));
      }
    },
    [addLotToCart],
  );

  const searchProducts = useCallback(async (query: string) => {
    return window.posApi!.searchProducts(query);
  }, []);

  const searchReturnableLines = useCallback(async (query: string) => {
    return window.posApi!.searchReturnableLines(query);
  }, []);

  const addReturnableLine = useCallback((hit: ReturnableLineHit) => {
    if (returnOfInvoiceId && returnOfInvoiceId !== hit.invoiceId) {
      setScanError(
        `This return is already linked to another bill. Clear the cart to return against ${hit.invoiceNumber || hit.invoiceId.slice(0, 8)}.`,
      );
      return;
    }
    setReturnOfInvoiceId(hit.invoiceId);
    setReturnOfInvoiceNumber(hit.invoiceNumber || hit.invoiceId.slice(0, 8));
    setReturnOfInvoiceTotal(Number(hit.invoiceTotal) || 0);
    if (hit.customerMobile || hit.customerName) {
      setCustomerMobile(hit.customerMobile);
      setCustomerName(hit.customerName === 'Walk-in' ? '' : hit.customerName);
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
    }

    const priced = resolveReturnLinePricing({
      mrp: hit.mrp,
      unitPrice: hit.unitPrice,
      quantitySold: hit.quantitySold,
      discountPercent: hit.discountPercent,
      discountAmount: hit.discountAmount,
      netAmount: hit.netAmount,
    });

    setCartItems((prev) => {
      const existing = prev.find(
        (item) =>
          item.lotId === hit.lotId &&
          item.unitPrice === priced.unitPrice &&
          item.maxQuantity != null,
      );
      if (existing) {
        const nextQty = Math.min(
          existing.maxQuantity ?? existing.quantity + 1,
          existing.quantity + 1,
        );
        return prev.map((item) =>
          item.lineId === existing.lineId ? recalcLine({ ...item, quantity: nextQty }) : item,
        );
      }
      const line = recalcLine({
        lineId: uuidv4(),
        productId: hit.productId,
        lotId: hit.lotId,
        barcode: hit.baseBarcode,
        productName: hit.productName,
        productSku: hit.productSku,
        company: hit.company,
        size: hit.size,
        color: '',
        hsnCode: '',
        batchNumber: hit.batchNumber,
        serialNumber: '',
        priceType: 'MRP',
        boxQty: 0,
        packetQty: 0,
        pieceQty: 1,
        quantity: 1,
        maxQuantity: hit.quantityReturnable,
        purchaseRate: 0,
        mrp: priced.mrp,
        unitPrice: priced.unitPrice,
        discountPercent: priced.discountPercent,
        discountAmount: 0,
        calculatedTax: 0,
        netAmount: priced.mrp,
        expiryDate: '',
      });
      setSelectedLineId(line.lineId);
      return [...prev, line];
    });
    setScanError(null);
  }, [returnOfInvoiceId]);

  const searchCustomers = useCallback(async (query: string) => {
    return window.posApi!.searchCustomers(query);
  }, []);

  const addProductByBarcode = useCallback(
    async (barcode: string) => {
      await scanBarcode(barcode);
    },
    [scanBarcode],
  );

  const applyCustomer = useCallback((selected: PosCustomer) => {
    setCustomer(selected);
    setCustomerMobile(selected.mobile);
    setCustomerName(selected.name);
  }, []);

  const clearCustomer = useCallback(() => {
    setCustomer(null);
    setCustomerMobile('');
    setCustomerName('');
  }, []);

  const saveCustomer = useCallback(
    async (input: {
      name: string;
      mobile: string;
      email?: string | null;
      whatsappOptIn?: boolean;
    }) => {
      const saved = await window.posApi!.upsertCustomer(input);
      applyCustomer(saved);
      return saved;
    },
    [applyCustomer],
  );

  const lookupCustomer = useCallback(async (mobile: string) => {
    const result = await window.posApi!.lookupCustomerByMobile(mobile);
    if (result) {
      setCustomer(result);
      setCustomerMobile(result.mobile);
      setCustomerName(result.name);
    }
    return result;
  }, []);

  const resetBill = useCallback(() => {
    setCartItems([]);
    setCustomer(null);
    setCustomerMobile('');
    setCustomerName('');
    setAmountTendered(0);
    setReturnOfInvoiceId(null);
    setReturnOfInvoiceNumber(null);
    setReturnOfInvoiceTotal(null);
    setDraftId(null);
    setDraftInvoiceNumber(null);
    setSaleType(SaleType.CASH_SALE);
    setPaymentChannel(PaymentChannel.CASH);
    setSelectedLineId(null);
    setScanError(null);
    setAmendingInvoiceId(null);
    setAmendingInvoiceNumber(null);
    setLoadedAmendId(null);
    setLoadedReturnId(null);
    setPendingReturnSearch(null);
    billingAmend?.clearAmend();
    billingAmend?.clearReturn();
  }, [billingAmend?.clearAmend, billingAmend?.clearReturn]);

  const loadAmendInvoice = useCallback(async (invoiceId: string) => {
    const canAmend = [UserRole.STORE_MANAGER, UserRole.MART_ADMIN, UserRole.SUPERADMIN].includes(
      session.user.role,
    );
    if (!canAmend) {
      setScanError('Only managers can amend completed sales');
      return;
    }
    setProcessing(true);
    try {
      const invoice = await window.posApi!.getInvoice(invoiceId);
      if (invoice.status !== InvoiceStatus.COMPLETED) {
        setScanError('Only completed sales can be amended');
        return;
      }
      setDraftId(null);
      setDraftInvoiceNumber(null);
      setLoadedReturnId(null);
      setPendingReturnSearch(null);
      setReturnOfInvoiceId(null);
      setReturnOfInvoiceNumber(null);
      setReturnOfInvoiceTotal(null);
      setAmendingInvoiceId(invoice.id);
      setAmendingInvoiceNumber(invoice.invoiceNumber || null);
      setCartItems(invoice.items.map((item) => recalcLine(item)));
      setSaleType(invoice.saleType);
      setPaymentChannel(invoice.paymentChannel);
      setCustomerMobile(invoice.customerMobile || '');
      const name =
        invoice.customerPayload?.name && invoice.customerPayload.name !== 'Walk-in Customer'
          ? invoice.customerPayload.name
          : '';
      setCustomerName(name);
      const customerId = invoice.customerPayload?.id;
      setCustomer(
        invoice.customerMobile || customerId
          ? {
              id: customerId || `walkin-${invoice.customerMobile}`,
              name: name || 'Walk-in',
              mobile: invoice.customerMobile || '',
              email: invoice.customerPayload?.email || null,
              address: null,
              city: null,
              state: null,
              pincode: null,
              previousDue: 0,
              membershipCard: null,
              loyaltyPoints: 0,
            }
          : null,
      );
      setAmountTendered(invoice.amountTendered || 0);
      setReturnOfInvoiceId(invoice.returnOfInvoiceId);
      setSelectedLineId(invoice.items[0]?.lineId ?? null);
      setLoadedAmendId(invoice.id);
      setScanError(null);
    } catch (error) {
      setScanError(error instanceof Error ? error.message : 'Failed to open sale for amend');
    } finally {
      setProcessing(false);
    }
  }, [session.user.role]);

  const loadReturnInvoice = useCallback(async (invoiceId: string, invoiceNumber?: string | null) => {
    setProcessing(true);
    try {
      const invoice = await window.posApi!.getInvoice(invoiceId);
      if (invoice.status !== InvoiceStatus.COMPLETED) {
        setScanError('Only completed sales can be returned');
        billingAmend?.clearReturn();
        return;
      }
      if (invoice.saleType === SaleType.RETURN) {
        setScanError('Cannot create a return against another return bill');
        billingAmend?.clearReturn();
        return;
      }

      setDraftId(null);
      setDraftInvoiceNumber(null);
      setAmendingInvoiceId(null);
      setAmendingInvoiceNumber(null);
      setLoadedAmendId(null);
      billingAmend?.clearAmend();
      setCartItems([]);
      setSelectedLineId(null);
      setAmountTendered(0);
      setSaleType(SaleType.RETURN);
      setPaymentChannel(PaymentChannel.CASH);

      const number =
        invoice.invoiceNumber?.trim() ||
        invoiceNumber?.trim() ||
        invoice.id.slice(0, 8);
      setReturnOfInvoiceId(invoice.id);
      setReturnOfInvoiceNumber(number);
      setReturnOfInvoiceTotal(Number(invoice.finalPayable) || 0);

      setCustomerMobile(invoice.customerMobile || '');
      const name =
        invoice.customerPayload?.name && invoice.customerPayload.name !== 'Walk-in Customer'
          ? invoice.customerPayload.name
          : '';
      setCustomerName(name);
      const customerId = invoice.customerPayload?.id;
      setCustomer(
        invoice.customerMobile || customerId
          ? {
              id: customerId || `walkin-${invoice.customerMobile}`,
              name: name || 'Walk-in',
              mobile: invoice.customerMobile || '',
              email: invoice.customerPayload?.email || null,
              address: null,
              city: null,
              state: null,
              pincode: null,
              previousDue: 0,
              membershipCard: null,
              loyaltyPoints: 0,
            }
          : null,
      );

      const hits = await window.posApi!.searchReturnableLines(number);
      const forInvoice = hits.filter((h) => h.invoiceId === invoice.id);
      const usable = (forInvoice.length > 0 ? forInvoice : hits).filter(
        (h) => Number(h.quantityReturnable) > 0,
      );
      if (usable.length === 0) {
        setPendingReturnSearch(null);
        setScanError(`No returnable items left on ${number}`);
      } else {
        setScanError(null);
        setPendingReturnSearch(number);
      }

      setLoadedReturnId(invoice.id);
    } catch (error) {
      setScanError(error instanceof Error ? error.message : 'Failed to open sale for return');
      billingAmend?.clearReturn();
    } finally {
      setProcessing(false);
    }
  }, [billingAmend]);

  useEffect(() => {
    const targetId = billingAmend?.amend?.invoiceId ?? null;
    if (!targetId) return;
    if (loadedAmendId === targetId || amendingInvoiceId === targetId) return;
    void loadAmendInvoice(targetId);
  }, [
    billingAmend?.amend?.invoiceId,
    loadedAmendId,
    amendingInvoiceId,
    loadAmendInvoice,
  ]);

  useEffect(() => {
    const targetId = billingAmend?.returnSession?.invoiceId ?? null;
    if (!targetId) return;
    if (loadedReturnId === targetId) return;
    void loadReturnInvoice(targetId, billingAmend?.returnSession?.invoiceNumber);
  }, [
    billingAmend?.returnSession?.invoiceId,
    billingAmend?.returnSession?.invoiceNumber,
    loadedReturnId,
    loadReturnInvoice,
  ]);

  const deleteDraft = useCallback(
    async (invoiceId: string) => {
      setProcessing(true);
      try {
        await window.posApi!.deleteDraftInvoice(invoiceId);
        if (draftId === invoiceId) {
          resetBill();
        }
        refreshDrafts();
        refreshInvoicePreview();
        setScanError(null);
      } catch (error) {
        setScanError(error instanceof Error ? error.message : 'Failed to delete draft');
      } finally {
        setProcessing(false);
      }
    },
    [draftId, refreshDrafts, refreshInvoicePreview, resetBill],
  );

  const loadDraft = useCallback(async (invoiceId: string) => {
    setProcessing(true);
    try {
      const invoice = await window.posApi!.getInvoice(invoiceId);
      if (invoice.status !== InvoiceStatus.DRAFT) {
        setScanError('Only draft invoices can be edited');
        return;
      }
      setDraftId(invoice.id);
      setDraftInvoiceNumber(invoice.invoiceNumber);
      setCartItems(invoice.items.map((item) => recalcLine(item)));
      setSaleType(invoice.saleType);
      setPaymentChannel(invoice.paymentChannel);
      setCustomerMobile(invoice.customerMobile || '');
      const name =
        invoice.customerPayload?.name && invoice.customerPayload.name !== 'Walk-in Customer'
          ? invoice.customerPayload.name
          : '';
      setCustomerName(name);
      setCustomer(
        invoice.customerMobile
          ? {
              id: `draft-cust-${invoice.id}`,
              name: name || 'Walk-in',
              mobile: invoice.customerMobile,
              email: invoice.customerPayload?.email || null,
              address: null,
              city: null,
              state: null,
              pincode: null,
              previousDue: 0,
              membershipCard: null,
              loyaltyPoints: 0,
            }
          : null,
      );
      setAmountTendered(invoice.amountTendered || 0);
      setReturnOfInvoiceId(invoice.returnOfInvoiceId);
      setSelectedLineId(invoice.items[0]?.lineId ?? null);
      setScanError(null);
    } catch (error) {
      setScanError(error instanceof Error ? error.message : 'Failed to open draft');
    } finally {
      setProcessing(false);
    }
  }, []);

  const saveInvoice = useCallback(
    async (status: InvoiceStatus, options?: { print?: boolean }) => {
      const shouldPrint = Boolean(options?.print) && status === InvoiceStatus.COMPLETED;

      if (status === InvoiceStatus.COMPLETED && cartItems.length === 0) {
        setScanError('Add at least one item before saving invoice');
        return null;
      }

      const typedNameCheck = (customer?.name || customerName).trim();
      const typedMobileCheck = (customer?.mobile || customerMobile).replace(/\D/g, '');
      if (
        status === InvoiceStatus.COMPLETED &&
        !customer &&
        (!typedNameCheck || typedMobileCheck.length !== 10)
      ) {
        setScanError('Select or add a customer — walk-in is not allowed');
        return null;
      }

      if (
        status === InvoiceStatus.COMPLETED &&
        saleType === SaleType.CREDIT_SALE &&
        (!customer ||
          customer.id.startsWith('walkin-') ||
          customer.id.startsWith('draft-cust-'))
      ) {
        setScanError('Credit sale requires a saved customer (enter mobile + name)');
        return null;
      }

      if (amendingInvoiceId && status !== InvoiceStatus.COMPLETED) {
        setScanError('Amendments must be saved as completed sales');
        return null;
      }
      if (amendingInvoiceId && !(billingAmend?.remark ?? '').trim()) {
        setScanError('Enter a reason for this amendment');
        return null;
      }

      setProcessing(true);
      try {
        const typedName = (customer?.name || customerName).trim();
        const typedMobile = (customer?.mobile || customerMobile).trim();
        const customerPayload: PosCustomer | null =
          customer ??
          (typedName && typedMobile.length >= 10
            ? {
                id: `walkin-${typedMobile}`,
                name: typedName,
                mobile: typedMobile,
                email: null,
                address: null,
                city: null,
                state: null,
                pincode: null,
                previousDue: 0,
                membershipCard: null,
                loyaltyPoints: 0,
              }
            : null);

        let invoice: LocalOrderInvoice;
        if (amendingInvoiceId) {
          invoice = await window.posApi!.editInvoice({
            invoiceId: amendingInvoiceId,
            items: cartItems,
            saleType,
            paymentChannel:
              saleType === SaleType.CREDIT_SALE ? PaymentChannel.CREDIT : paymentChannel,
            customer: customerPayload,
            customerMobile,
            billDiscountPercent: 0,
            billDiscountAmount: 0,
            roundOff: totals.roundOff,
            amountTendered:
              paymentChannel === PaymentChannel.CASH && saleType !== SaleType.CREDIT_SALE
                ? amountTendered || totals.netPay
                : 0,
            remark: billingAmend?.remark.trim() || undefined,
          });
        } else {
          const payload: CreateInvoicePayload = {
            draftId,
            items: cartItems,
            saleType,
            paymentChannel:
              saleType === SaleType.CREDIT_SALE ? PaymentChannel.CREDIT : paymentChannel,
            customer: customerPayload,
            customerMobile,
            employeeName: session.user.displayName,
            billDiscountPercent: 0,
            billDiscountAmount: 0,
            roundOff: totals.roundOff,
            amountTendered:
              paymentChannel === PaymentChannel.CASH && saleType !== SaleType.CREDIT_SALE
                ? amountTendered || totals.netPay
                : 0,
            returnOfInvoiceId,
            status,
          };
          invoice = await window.posApi!.createInvoice(payload);
        }

        setLastInvoice(invoice);
        refreshInvoicePreview();
        refreshDrafts();
        if (status === InvoiceStatus.COMPLETED) {
          if (shouldPrint && !amendingInvoiceId) {
            try {
              await window.posApi!.printReceipt(invoice.id);
            } catch {
              // Print is best-effort; sale already saved.
            }
          }
          resetBill();
        } else {
          setDraftId(invoice.id);
          setDraftInvoiceNumber(invoice.invoiceNumber);
        }
        setScanError(null);
        return invoice;
      } catch (error) {
        setScanError(error instanceof Error ? error.message : 'Save failed');
        return null;
      } finally {
        setProcessing(false);
      }
    },
    [
      cartItems,
      draftId,
      amendingInvoiceId,
      billingAmend?.remark,
      saleType,
      paymentChannel,
      customer,
      customerMobile,
      customerName,
      session.user.displayName,
      amountTendered,
      returnOfInvoiceId,
      totals.roundOff,
      totals.netPay,
      refreshInvoicePreview,
      refreshDrafts,
      resetBill,
    ],
  );

  const removeLine = useCallback((lineId: string) => {
    setCartItems((prev) => prev.filter((item) => item.lineId !== lineId));
    setSelectedLineId((prev) => (prev === lineId ? null : prev));
  }, []);

  const clearCart = useCallback(() => {
    resetBill();
    refreshDrafts();
  }, [resetBill, refreshDrafts]);

  return {
    config,
    session,
    cartItems,
    saleType,
    setSaleType,
    customerMobile,
    setCustomerMobile,
    customerName,
    setCustomerName,
    customer,
    applyCustomer,
    clearCustomer,
    saveCustomer,
    lookupCustomer,
    searchCustomers,
    deleteDraft,
    amountTendered,
    setAmountTendered,
    returnOfInvoiceId,
    setReturnOfInvoiceId,
    returnOfInvoiceNumber,
    returnOfInvoiceTotal,
    clearReturnLink: () => {
      setReturnOfInvoiceId(null);
      setReturnOfInvoiceNumber(null);
      setReturnOfInvoiceTotal(null);
      setLoadedReturnId(null);
      setPendingReturnSearch(null);
      billingAmend?.clearReturn();
    },
    paymentChannel,
    setPaymentChannel,
    lotSelection,
    scanError,
    setScanError,
    syncStatus,
    isOnline,
    lastInvoice,
    nextInvoicePreview,
    draftId,
    draftInvoiceNumber,
    drafts,
    refreshDrafts,
    loadDraft,
    processing,
    totals,
    selectedLineId,
    setSelectedLineId,
    bumpSelectedQuantity,
    scanBarcode,
    searchProducts,
    searchReturnableLines,
    addReturnableLine,
    addProductByBarcode,
    updateLineQuantity,
    updateLineDiscountPercent,
    updateLineSaleRate,
    selectLot: (lot: LocalProductLot) => {
      if (!lotSelection) return;
      addLotToCart(lot, lotSelection.resolution, lot.baseBarcode);
    },
    cancelLotSelection: () => setLotSelection(null),
    removeLine,
    clearCart,
    saveInvoice,
    amendingInvoiceId,
    amendingInvoiceNumber,
    amendRemark: billingAmend?.remark ?? '',
    setAmendRemark: billingAmend?.setRemark ?? (() => undefined),
    cancelAmend: resetBill,
    pendingReturnSearch,
    consumePendingReturnSearch: () => setPendingReturnSearch(null),
  };
}
