import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react';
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
  RecentBillsButtons,
  formatShortcutBarItem,
  useBillingSurfaceActive,
} from '@mart/app';
import {
  InvoiceStatus,
  LocalProductLot,
  PaymentChannel,
  PosCustomer,
  PosSession,
  ProductSearchHit,
  ReturnableLineHit,
  SaleType,
  UserRole,
} from '../../shared/types';

function canRevealPurchaseCost(role?: string | null): boolean {
  const r = String(role ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');
  return (
    r === UserRole.MART_ADMIN ||
    r === UserRole.STORE_MANAGER ||
    r === UserRole.SUPERADMIN ||
    r === 'STORE_ADMIN'
  );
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

function lineSaleRate(item: {
  mrp: number;
  discountPercent: number;
  quantity: number;
  netAmount: number;
}): number {
  const mrp = Number(item.mrp) || 0;
  const pct = Number(item.discountPercent) || 0;
  if (mrp > 0) return Number((mrp * (1 - pct / 100)).toFixed(2));
  return Number(
    (item.quantity > 0 ? item.netAmount / item.quantity : item.mrp).toFixed(2),
  );
}
import { usePosBilling } from '../hooks/usePosBilling';
import { LotSelectionModal } from '../components/LotSelectionModal';
import { CustomerEntryModal } from '../components/CustomerEntryModal';
import { SyncStatusBar } from '../components/SyncStatusBar';

interface PosBillingPageProps {
  session: PosSession;
  onLogout?: () => void;
  embedded?: boolean;
}

function normalizeIndianMobile(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.length >= 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
}

async function printSavedInvoice(sale: { id: string }): Promise<void> {
  const result = await window.posApi!.printReceipt(sale.id);
  if (!result.printed) {
    throw new Error(result.message || 'Receipt was not sent to the printer');
  }
}

export function PosBillingPage({ session, onLogout, embedded = false }: PosBillingPageProps): JSX.Element {
  const surfaceActive = useBillingSurfaceActive();
  const billing = usePosBilling(session);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [searchHits, setSearchHits] = useState<ProductSearchHit[]>([]);
  const [returnHits, setReturnHits] = useState<ReturnableLineHit[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [suggestIndex, setSuggestIndex] = useState(0);
  const [customerSuggestIndex, setCustomerSuggestIndex] = useState(0);
  const [customerMobileInput, setCustomerMobileInput] = useState('');
  const [customerNameInput, setCustomerNameInput] = useState('');
  const [customerHits, setCustomerHits] = useState<PosCustomer[]>([]);
  const [customerSuggestOpen, setCustomerSuggestOpen] = useState(false);
  const [customerSearchField, setCustomerSearchField] = useState<'mobile' | 'name'>('mobile');
  const [customerModal, setCustomerModal] = useState<{
    name: string;
    mobile: string;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const customerMobileRef = useRef<HTMLInputElement>(null);
  const customerNameRef = useRef<HTMLInputElement>(null);
  const searchTimer = useRef<number | null>(null);
  const customerTimer = useRef<number | null>(null);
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
  const canSeePurchaseCost = canRevealPurchaseCost(session.user.role);

  useEffect(() => {
    const query = billing.pendingReturnSearch?.trim();
    if (!query) return;
    let cancelled = false;
    setBarcodeInput(query);
    void billing.searchReturnableLines(query).then((hits) => {
      if (cancelled) return;
      const invoiceId = billing.returnOfInvoiceId;
      const forInvoice = invoiceId ? hits.filter((h) => h.invoiceId === invoiceId) : hits;
      const usable = (forInvoice.length > 0 ? forInvoice : hits).filter(
        (h) => Number(h.quantityReturnable) > 0,
      );
      setReturnHits(usable);
      setSuggestIndex(0);
      setSearchOpen(usable.length > 0);
      billing.consumePendingReturnSearch();
      inputRef.current?.focus();
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-run when return seed changes
  }, [billing.pendingReturnSearch, billing.returnOfInvoiceId]);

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
    const item = billing.cartItems.find((x) => x.lineId === lineId);
    const mrp = Number(item?.mrp) || 0;
    const sale = Math.max(0, value);
    return mrp > 0 ? Math.min(sale, mrp) : sale;
  };

  const clampQtyInput = (lineId: string, value: number): number => {
    const item = billing.cartItems.find((x) => x.lineId === lineId);
    const next = Math.max(1, Math.floor(value) || 1);
    if (item?.maxQuantity != null) return Math.min(next, item.maxQuantity);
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
    billing.updateLineQuantity(lineId, clamped);
  };

  const onQtyFieldBlur = (lineId: string): void => {
    const key = rateFieldKey(lineId, 'qty');
    if (rateDraft?.key === key) {
      const parsed = parseIntegerInput(rateDraft.value) ?? 1;
      billing.updateLineQuantity(lineId, clampQtyInput(lineId, parsed));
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
        if (field === 'sale') billing.updateLineSaleRate(lineId, 0);
        else billing.updateLineDiscountPercent(lineId, 0);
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
    if (field === 'sale') billing.updateLineSaleRate(lineId, clamped);
    else billing.updateLineDiscountPercent(lineId, clamped);
  };

  const onRateFieldBlur = (lineId: string, field: 'sale' | 'disc'): void => {
    const key = rateFieldKey(lineId, field);
    if (rateDraft?.key === key) {
      const parsed = parseDecimalInput(rateDraft.value) ?? 0;
      const clamped = clampRateInput(lineId, field, parsed);
      if (field === 'sale') billing.updateLineSaleRate(lineId, clamped);
      else billing.updateLineDiscountPercent(lineId, clamped);
    }
    setRateDraft((cur) => (cur?.key === key ? null : cur));
  };

  const revealPurchaseCost = (
    event: ReactMouseEvent<HTMLElement>,
    lineId: string,
    purchaseRate: number,
  ): void => {
    event.stopPropagation();
    event.preventDefault();
    if (!canSeePurchaseCost) return;

    const now = Date.now();
    const clicks = nameClickRef.current;
    if (clicks.lineId !== lineId || now - clicks.at > 900) {
      clicks.lineId = lineId;
      clicks.count = 1;
    } else {
      clicks.count += 1;
    }
    clicks.at = now;
    if (clicks.count < 3) return;
    clicks.count = 0;

    const rect = event.currentTarget.getBoundingClientRect();
    const cost = Number(purchaseRate) || 0;
    if (costTipTimer.current) window.clearTimeout(costTipTimer.current);
    setCostTip({
      lineId,
      label: `Purchase ₹${cost.toFixed(2)}`,
      x: rect.left + rect.width / 2,
      y: rect.top,
    });
    costTipTimer.current = window.setTimeout(() => {
      setCostTip((cur) => (cur?.lineId === lineId ? null : cur));
      costTipTimer.current = null;
    }, 2000);
  };

  useEffect(() => {
    if (billing.customer) {
      setCustomerMobileInput(billing.customer.mobile);
      setCustomerNameInput(billing.customer.name);
      setCustomerHits([]);
      setCustomerSuggestOpen(false);
    } else if (!billing.customerMobile && !billing.customerName) {
      setCustomerMobileInput('');
      setCustomerNameInput('');
    }
  }, [billing.customer, billing.customerMobile, billing.customerName]);

  useEffect(() => {
    if (!surfaceActive) return;
    inputRef.current?.focus();
  }, [surfaceActive]);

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
        inputRef.current?.focus();
        inputRef.current?.select();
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
        const lineId = billing.selectedLineId ?? billing.cartItems[billing.cartItems.length - 1]?.lineId;
        if (!lineId) return;
        const raw = window.prompt('Line discount %', '0');
        if (raw == null) return;
        billing.updateLineDiscountPercent(lineId, Number(raw));
        return;
      }
      if (event.key === 'F6') {
        event.preventDefault();
        void billing.saveInvoice(InvoiceStatus.DRAFT);
        return;
      }
      if (event.key === 'F8') {
        event.preventDefault();
        void billing.saveInvoice(InvoiceStatus.COMPLETED, { print: false });
        return;
      }
      if (event.key === 'F12') {
        event.preventDefault();
        void billing.saveInvoice(InvoiceStatus.COMPLETED, { print: true });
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
        billing.bumpSelectedQuantity(1);
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        billing.bumpSelectedQuantity(-1);
      } else if (event.key === 'Delete') {
        event.preventDefault();
        const lineId = billing.selectedLineId ?? billing.cartItems[billing.cartItems.length - 1]?.lineId;
        if (lineId) billing.removeLine(lineId);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        if (billing.lotSelection) billing.cancelLotSelection();
        else if (confirm('Clear current bill?')) billing.clearCart();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        const idx = billing.cartItems.findIndex((i) => i.lineId === billing.selectedLineId);
        const next = billing.cartItems[Math.min(billing.cartItems.length - 1, Math.max(0, idx + 1))];
        if (next) billing.setSelectedLineId(next.lineId);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        const idx = billing.cartItems.findIndex((i) => i.lineId === billing.selectedLineId);
        const next = billing.cartItems[Math.max(0, idx <= 0 ? 0 : idx - 1)];
        if (next) billing.setSelectedLineId(next.lineId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [billing, surfaceActive]);

  const runSearch = (value: string): void => {
    if (searchTimer.current !== null) {
      window.clearTimeout(searchTimer.current);
    }
    const trimmed = value.trim();
    // RETURN mode: allow digit strings (invoice numbers look like barcodes).
    if (
      trimmed.length < 2 ||
      (billing.saleType !== SaleType.RETURN && looksLikeBarcode(trimmed))
    ) {
      setSearchHits([]);
      setReturnHits([]);
      setSearchOpen(false);
      setSuggestIndex(0);
      return;
    }
    searchTimer.current = window.setTimeout(() => {
      if (billing.saleType === SaleType.RETURN) {
        void billing.searchReturnableLines(trimmed).then((hits) => {
          setReturnHits(hits);
          setSearchHits([]);
          setSuggestIndex(0);
          setSearchOpen(hits.length > 0);
        });
        return;
      }
      void billing.searchProducts(trimmed).then((hits) => {
        setSearchHits(hits);
        setReturnHits([]);
        setSuggestIndex(0);
        setSearchOpen(hits.length > 0);
      });
    }, 180);
  };

  const runCustomerSuggest = (value: string, field: 'mobile' | 'name'): void => {
    if (customerTimer.current !== null) {
      window.clearTimeout(customerTimer.current);
    }
    const trimmed = value.trim();
    const query = field === 'mobile' ? normalizeIndianMobile(trimmed) : trimmed;
    if (query.length < 2) {
      setCustomerHits([]);
      setCustomerSuggestOpen(false);
      setCustomerSuggestIndex(0);
      return;
    }
    setCustomerSearchField(field);
    customerTimer.current = window.setTimeout(() => {
      void billing.searchCustomers(query).then((hits) => {
        setCustomerHits(hits);
        setCustomerSuggestIndex(0);
        setCustomerSuggestOpen(true);
      });
    }, 180);
  };

  const openNewCustomerModal = (opts?: { name?: string; mobile?: string }): void => {
    setCustomerModal({
      name: (opts?.name ?? customerNameInput).trim(),
      mobile: normalizeIndianMobile(opts?.mobile ?? customerMobileInput),
    });
    setCustomerSuggestOpen(false);
  };

  const handleScan = (event: React.FormEvent): void => {
    event.preventDefault();
    if (searchOpen) {
      if (billing.saleType === SaleType.RETURN && returnHits.length > 0) {
        const hit = returnHits[Math.max(0, Math.min(suggestIndex, returnHits.length - 1))];
        if (hit) {
          pickReturnable(hit);
          return;
        }
      }
      if (billing.saleType !== SaleType.RETURN && searchHits.length > 0) {
        const hit = searchHits[Math.max(0, Math.min(suggestIndex, searchHits.length - 1))];
        if (hit) {
          void pickProduct(hit);
          return;
        }
      }
    }
    const value = barcodeInput.trim();
    if (!value) return;

    if (billing.saleType === SaleType.RETURN || !looksLikeBarcode(value)) {
      void (async () => {
        try {
          if (billing.saleType === SaleType.RETURN) {
            const hits =
              returnHits.length > 0
                ? returnHits
                : await billing.searchReturnableLines(value);
            if (hits.length === 0) {
              billing.setScanError(`No bill / sold lines matching "${value}"`);
              setReturnHits([]);
              setSearchOpen(false);
              setSuggestIndex(0);
              return;
            }
            setReturnHits(hits);
            setSuggestIndex(0);
            setSearchOpen(true);
            // Invoice-number hits can span many lines — open list; don't auto-pick.
            const uniqueBills = new Set(hits.map((h) => h.invoiceId));
            if (uniqueBills.size === 1 && hits.length === 1) {
              pickReturnable(hits[0]);
            } else {
              billing.setScanError(null);
            }
            return;
          }
          const hits =
            searchHits.length > 0 ? searchHits : await billing.searchProducts(value);
          if (hits.length === 0) {
            billing.setScanError(`No products matching "${value}"`);
            setSearchHits([]);
            setSearchOpen(false);
            setSuggestIndex(0);
            return;
          }
          if (hits.length === 1) {
            setSearchHits(hits);
            setSuggestIndex(0);
            await pickProduct(hits[0]);
            return;
          }
          setSearchHits(hits);
          setSuggestIndex(0);
          setSearchOpen(true);
          billing.setScanError(null);
        } catch (error) {
          billing.setScanError(
            error instanceof Error ? error.message : 'Product search failed',
          );
        }
      })();
      return;
    }

    void billing.scanBarcode(value);
    setBarcodeInput('');
    setSearchHits([]);
    setReturnHits([]);
    setSearchOpen(false);
    setSuggestIndex(0);
    inputRef.current?.focus();
  };

  useEffect(() => {
    if (!searchOpen) return;
    const selected = document.querySelector<HTMLElement>(
      '.product-suggest [aria-selected="true"]',
    );
    selected?.scrollIntoView({ block: 'nearest' });
  }, [suggestIndex, searchOpen, searchHits.length, returnHits.length]);

  const onScanKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    const count =
      billing.saleType === SaleType.RETURN ? returnHits.length : searchHits.length;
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

  const pickProduct = async (hit: ProductSearchHit): Promise<void> => {
    setBarcodeInput('');
    setSearchHits([]);
    setReturnHits([]);
    setSearchOpen(false);
    setSuggestIndex(0);
    await billing.addProductByBarcode(hit.baseBarcode);
    inputRef.current?.focus();
  };

  const pickReturnable = (hit: ReturnableLineHit): void => {
    setBarcodeInput('');
    setSearchHits([]);
    setReturnHits([]);
    setSearchOpen(false);
    setSuggestIndex(0);
    billing.addReturnableLine(hit);
    setCustomerMobileInput(hit.customerMobile);
    setCustomerNameInput(hit.customerName === 'Walk-in' ? '' : hit.customerName);
    inputRef.current?.focus();
  };

  const pickCustomer = (selected: PosCustomer): void => {
    billing.applyCustomer(selected);
    setCustomerMobileInput(selected.mobile);
    setCustomerNameInput(selected.name);
    setCustomerHits([]);
    setCustomerSuggestOpen(false);
    setCustomerSuggestIndex(0);
    setCustomerModal(null);
  };

  const customerListOptionCount = customerHits.length > 0 ? customerHits.length : 1;

  const pickCustomerSuggest = (): boolean => {
    if (!customerSuggestOpen || billing.customer) return false;
    if (customerHits.length > 0) {
      const hit =
        customerHits[Math.max(0, Math.min(customerSuggestIndex, customerHits.length - 1))];
      if (!hit) return false;
      pickCustomer(hit);
      inputRef.current?.focus();
      return true;
    }
    openNewCustomerModal({
      mobile: customerMobileInput,
      name: customerNameInput,
    });
    return true;
  };

  const onCustomerFieldKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    field: 'mobile' | 'name',
  ): void => {
    const listOpen = customerSuggestOpen && !billing.customer;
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
        setCustomerSuggestOpen(false);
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
      void handleCustomerEnter(field);
    }
  };

  const handleMobileChange = (value: string): void => {
    const mobile = normalizeIndianMobile(value);
    setCustomerMobileInput(mobile);
    billing.setCustomerMobile(mobile);
    if (billing.customer) billing.clearCustomer();
    runCustomerSuggest(mobile, 'mobile');
  };

  const handleNameChange = (value: string): void => {
    setCustomerNameInput(value);
    billing.setCustomerName(value);
    if (billing.customer) billing.clearCustomer();
    runCustomerSuggest(value, 'name');
  };

  const handleCustomerEnter = async (field: 'mobile' | 'name'): Promise<void> => {
    const query =
      field === 'mobile'
        ? normalizeIndianMobile(customerMobileInput)
        : customerNameInput.trim();
    if (!query) {
      if (field === 'mobile') customerNameRef.current?.focus();
      else customerMobileRef.current?.focus();
      return;
    }
    if (customerSuggestOpen && !billing.customer && pickCustomerSuggest()) return;

    const hits =
      customerHits.length > 0 && customerSearchField === field
        ? customerHits
        : await billing.searchCustomers(query);

    setCustomerHits(hits);
    setCustomerSuggestIndex(0);
    setCustomerSuggestOpen(true);
    setCustomerSearchField(field);

    if (hits.length === 1) {
      pickCustomer(hits[0]);
      inputRef.current?.focus();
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
        inputRef.current?.focus();
        return;
      }
      // Keep dropdown open — ↑↓ then Enter to pick.
      return;
    }

    openNewCustomerModal({
      mobile: customerMobileInput,
      name: customerNameInput,
    });
  };

  const handleClearCustomer = (): void => {
    billing.clearCustomer();
    billing.setCustomerMobile('');
    billing.setCustomerName('');
    setCustomerMobileInput('');
    setCustomerNameInput('');
    setCustomerHits([]);
    setCustomerSuggestOpen(false);
    setCustomerSuggestIndex(0);
    customerMobileRef.current?.focus();
  };

  useEffect(() => {
    if (!customerSuggestOpen || billing.customer) return;
    const selected = document.querySelector<HTMLElement>(
      '.customer-suggest [aria-selected="true"]',
    );
    selected?.scrollIntoView({ block: 'nearest' });
  }, [customerSuggestIndex, customerSuggestOpen, billing.customer, customerHits.length]);

  const handleDeleteDraft = (): void => {
    if (!billing.draftId) return;
    const ok = window.confirm(`Delete draft ${billing.draftInvoiceNumber}?`);
    if (!ok) return;
    void billing.deleteDraft(billing.draftId);
  };

  return (
    <div className={`billing-app ${embedded ? 'billing-app--embedded' : ''}`}>
      {!embedded && (
        <header className="billing-topbar">
          <div className="billing-topbar__left">
            <strong>{billing.config?.shopName ?? 'CNP Mart POS'}</strong>
            <span>{session.facility.name}</span>
            <span className={`status-pill ${billing.isOnline ? 'online' : 'offline'}`}>
              {billing.isOnline ? 'Online' : 'Offline'}
            </span>
          </div>
          <div className="billing-topbar__right">
            <span>{session.user.displayName}</span>
            {onLogout && (
              <button type="button" className="btn btn--ghost" onClick={onLogout}>
                Logout
              </button>
            )}
          </div>
        </header>
      )}

      {/* AppShell already shows SyncStatusHeader when embedded — avoid double noisy bars */}
      {!embedded ? (
        <SyncStatusBar isOnline={billing.isOnline} syncStatus={billing.syncStatus} />
      ) : null}

      {billing.amendingInvoiceId ? (
        <div className="billing-amend-banner">
          <div>
            <strong>
              Amending {billing.amendingInvoiceNumber ?? billing.amendingInvoiceId.slice(0, 8)}
            </strong>
            <span>Add/remove lines with normal billing · stock &amp; dues correct on save</span>
          </div>
          <label className="billing-amend-banner__reason">
            Reason
            <input
              value={billing.amendRemark}
              onChange={(e) => billing.setAmendRemark(e.target.value)}
              placeholder="Why is this bill changing?"
            />
          </label>
          <button type="button" className="btn btn--ghost" onClick={billing.cancelAmend}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="shortcut-bar">
          {BILLING_SHORTCUT_BAR.map((item) => (
            <span key={`${item.key}-${item.label}`}>{formatShortcutBarItem(item)}</span>
          ))}
          <span className={`status-pill ${billing.isOnline ? 'online' : 'offline'}`}>
            {billing.isOnline ? 'Online' : 'Offline'}
          </span>
        </div>
      )}

      <section className="billing-toolbar">
        <div className="sale-type-group">
          {[
            { type: SaleType.CASH_SALE, label: 'Cash Sale' },
            { type: SaleType.CREDIT_SALE, label: 'Credit Sale' },
            { type: SaleType.RETURN, label: 'Return / Credit Note' },
          ].map(({ type, label }) => (
            <button
              key={type}
              type="button"
              className={`sale-type-btn ${billing.saleType === type ? 'active' : ''}`}
              onClick={() => {
                billing.setSaleType(type);
                if (type !== SaleType.RETURN) {
                  billing.clearReturnLink();
                  setReturnHits([]);
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <RecentBillsButtons onPrintSale={printSavedInvoice} />

        <div className="billing-fields">
          <label>
            Invoice No
            <input
              readOnly
              value={
                billing.amendingInvoiceNumber ??
                billing.draftInvoiceNumber ??
                billing.nextInvoicePreview
              }
              title={
                billing.amendingInvoiceId
                  ? 'Amending completed invoice — number kept'
                  : billing.draftId
                    ? 'Editing draft — number kept on complete'
                    : 'DDMMYYYY + daily sequence (assigned at save)'
              }
            />
          </label>
          <div className="draft-controls">
            <label>
              Open Draft
              <select
                value={billing.draftId ?? ''}
                onChange={(e) => {
                  const id = e.target.value;
                  if (!id) {
                    billing.clearCart();
                    return;
                  }
                  void billing.loadDraft(id);
                }}
                disabled={billing.processing}
              >
                <option value="">New bill</option>
                {billing.drafts.map((draft) => (
                  <option key={draft.id} value={draft.id}>
                    {draft.invoiceNumber} · ₹{draft.finalPayable.toFixed(2)} ·{' '}
                    {draft.customerMobile || 'Walk-in'}
                  </option>
                ))}
              </select>
            </label>
            {billing.draftId && (
              <button
                type="button"
                className="btn btn--ghost draft-delete-btn"
                disabled={billing.processing}
                onClick={handleDeleteDraft}
              >
                Delete draft
              </button>
            )}
          </div>
          <div className="billing-field--suggest billing-field--customer">
            <div className="customer-dual-fields">
              <label className="customer-dual-fields__mobile">
                <span className="customer-dual-fields__label">
                  Mobile <span className="shortcut-inline-hint">{BILLING_MOBILE_LABEL_HINT}</span>
                </span>
                <input
                  ref={customerMobileRef}
                  value={customerMobileInput}
                  onChange={(e) => handleMobileChange(e.target.value)}
                  onKeyDown={(e) => onCustomerFieldKeyDown(e, 'mobile')}
                  onBlur={() => {
                    window.setTimeout(() => setCustomerSuggestOpen(false), 280);
                  }}
                  placeholder={BILLING_MOBILE_PLACEHOLDER}
                  inputMode="numeric"
                  autoComplete="off"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={customerSuggestOpen && !billing.customer}
                  aria-controls="pos-customer-suggest"
                />
              </label>
              <label className="customer-dual-fields__name">
                <span className="customer-dual-fields__label">Name</span>
                <input
                  ref={customerNameRef}
                  value={customerNameInput}
                  onChange={(e) => handleNameChange(e.target.value)}
                  onKeyDown={(e) => onCustomerFieldKeyDown(e, 'name')}
                  onBlur={() => {
                    window.setTimeout(() => setCustomerSuggestOpen(false), 280);
                  }}
                  placeholder={BILLING_NAME_PLACEHOLDER}
                  autoComplete="off"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={customerSuggestOpen && !billing.customer}
                  aria-controls="pos-customer-suggest"
                />
              </label>
              <div className="customer-dual-fields__clear">
                <span className="customer-dual-fields__label" aria-hidden="true">
                  &nbsp;
                </span>
                {billing.customer || customerMobileInput || customerNameInput ? (
                  <button
                    type="button"
                    className="btn btn--ghost customer-clear-btn"
                    onClick={handleClearCustomer}
                    title="Clear customer"
                    aria-label="Clear customer"
                  >
                    ✕
                  </button>
                ) : (
                  <span className="customer-clear-slot" aria-hidden="true" />
                )}
              </div>
              {billing.customer ? (
                <p className="customer-selected-note">
                  Selected · {billing.customer.name} · {billing.customer.mobile}
                  {billing.customer.previousDue > 0
                    ? ` · due ₹${billing.customer.previousDue.toFixed(2)}`
                    : ''}
                </p>
              ) : null}
            </div>
            {customerSuggestOpen && !billing.customer && (
              <ul
                id="pos-customer-suggest"
                className="product-suggest customer-suggest"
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
                          inputRef.current?.focus();
                        }}
                      >
                        <span className="product-suggest__name">{hit.name}</span>
                        <span className="product-suggest__meta">
                          {hit.mobile}
                          {hit.previousDue > 0
                            ? ` · due ₹${hit.previousDue.toFixed(2)}`
                            : ''}
                        </span>
                      </button>
                    </li>
                  ))
                ) : (
                  <li role="option" aria-selected={customerSuggestIndex === 0}>
                    <button
                      type="button"
                      className={`customer-suggest__new${customerSuggestIndex === 0 ? ' is-active' : ''}`}
                      onMouseDown={() =>
                        openNewCustomerModal({
                          mobile: customerMobileInput,
                          name: customerNameInput,
                        })
                      }
                    >
                      <span className="product-suggest__name">Add new customer</span>
                      <span className="product-suggest__meta">
                        {[customerNameInput.trim(), customerMobileInput]
                          .filter(Boolean)
                          .join(' · ') || 'Enter name + 10-digit mobile'}
                      </span>
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>
          <label>
            Employee
            <input readOnly value={session.user.displayName} />
          </label>
        </div>
      </section>

      <div className="billing-main">
        <div className="billing-left">
          <form onSubmit={handleScan} className="scan-row scan-row--search">
            <div className="scan-input-wrap">
              <input
                ref={inputRef}
                value={barcodeInput}
                onChange={(e) => {
                  setBarcodeInput(e.target.value);
                  runSearch(e.target.value);
                }}
                onKeyDown={onScanKeyDown}
                onFocus={() => {
                  if (searchHits.length > 0 || returnHits.length > 0) setSearchOpen(true);
                }}
                onBlur={() => {
                  window.setTimeout(() => setSearchOpen(false), 150);
                }}
                placeholder={billingScanPlaceholder(billing.saleType === SaleType.RETURN)}
                disabled={billing.processing}
                autoComplete="off"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={searchOpen}
                aria-controls="pos-scan-suggest"
              />
              {searchOpen && billing.saleType === SaleType.RETURN && returnHits.length > 0 && (
                <ul id="pos-scan-suggest" className="product-suggest" role="listbox">
                  {returnHits.map((hit, index) => (
                    <li
                      key={`${hit.orderItemId}-${hit.invoiceId}`}
                      role="option"
                      aria-selected={index === suggestIndex}
                    >
                      <button
                        type="button"
                        className={index === suggestIndex ? 'is-active' : undefined}
                        onMouseEnter={() => setSuggestIndex(index)}
                        onMouseDown={() => pickReturnable(hit)}
                      >
                        <span className="product-suggest__name">{hit.productName}</span>
                        <span className="product-suggest__meta">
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
              {searchOpen && billing.saleType !== SaleType.RETURN && searchHits.length > 0 && (
                <ul id="pos-scan-suggest" className="product-suggest" role="listbox">
                  {searchHits.map((hit, index) => (
                    <li key={hit.productId} role="option" aria-selected={index === suggestIndex}>
                      <button
                        type="button"
                        className={index === suggestIndex ? 'is-active' : undefined}
                        onMouseEnter={() => setSuggestIndex(index)}
                        onMouseDown={() => void pickProduct(hit)}
                      >
                        <span className="product-suggest__name">{hit.productName}</span>
                        <span className="product-suggest__meta">
                          {hit.baseBarcode ? `${hit.baseBarcode} · ` : ''}
                          Qty {hit.quantityOnHand}
                          {' · '}
                          MRP ₹
                          {hit.mrpMin === hit.mrpMax
                            ? hit.mrpMin.toFixed(2)
                            : `${hit.mrpMin.toFixed(0)}–${hit.mrpMax.toFixed(0)}`}
                          {' · '}
                          Rate ₹{(hit.saleRate > 0 ? hit.saleRate : hit.mrpMin).toFixed(2)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button type="submit" className="btn btn--primary">
              Add
            </button>
          </form>

          {billing.scanError !== null && <p className="error-banner">{billing.scanError}</p>}

          <div className="item-grid-wrap">
            <table className="item-grid">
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
                {billing.cartItems.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="empty-row">
                      {billing.saleType === SaleType.RETURN
                        ? 'Search invoice, customer, or sold product to build the refund'
                        : 'Scan barcode or type a product name to begin billing'}
                    </td>
                  </tr>
                ) : (
                  billing.cartItems.map((item, index) => (
                    <tr
                      key={item.lineId}
                      className={billing.selectedLineId === item.lineId ? 'cart-row--selected' : undefined}
                      onClick={() => billing.setSelectedLineId(item.lineId)}
                    >
                      <td>{index + 1}</td>
                      <td>{item.barcode || item.productSku}</td>
                      <td>
                        <span
                          className="item-name"
                          onClick={(e) => revealPurchaseCost(e, item.lineId, item.purchaseRate)}
                          onMouseDown={(e) => {
                            if (canSeePurchaseCost && e.detail >= 2) e.preventDefault();
                          }}
                        >
                          {item.productName}
                        </span>
                      </td>
                      <td>{item.company}</td>
                      <td>{item.size}</td>
                      <td>{item.batchNumber}</td>
                      <td>
                        <div
                          className="qty-stepper"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            className="qty-input"
                            type="text"
                            inputMode="numeric"
                            autoComplete="off"
                            value={rateFieldValue(item.lineId, 'qty', item.quantity)}
                            onFocus={() => onRateFieldFocus(item.lineId, 'qty', item.quantity)}
                            onChange={(e) => onQtyFieldChange(item.lineId, e.target.value)}
                            onBlur={() => onQtyFieldBlur(item.lineId)}
                            aria-label="Quantity"
                          />
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            onClick={() => {
                              setRateDraft((cur) =>
                                cur?.key === rateFieldKey(item.lineId, 'qty') ? null : cur,
                              );
                              billing.updateLineQuantity(item.lineId, item.quantity - 1);
                            }}
                          >
                            −
                          </button>
                          <button
                            type="button"
                            aria-label="Increase quantity"
                            onClick={() => {
                              setRateDraft((cur) =>
                                cur?.key === rateFieldKey(item.lineId, 'qty') ? null : cur,
                              );
                              billing.updateLineQuantity(item.lineId, item.quantity + 1);
                            }}
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td>₹{item.mrp.toFixed(2)}</td>
                      <td>
                        <input
                          className="qty-input"
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={rateFieldValue(item.lineId, 'sale', lineSaleRate(item))}
                          onFocus={() => onRateFieldFocus(item.lineId, 'sale', lineSaleRate(item))}
                          onChange={(e) => onRateFieldChange(item.lineId, 'sale', e.target.value)}
                          onBlur={() => onRateFieldBlur(item.lineId, 'sale')}
                          onClick={(e) => e.stopPropagation()}
                          aria-label="Sale rate"
                        />
                      </td>
                      <td>
                        <input
                          className="qty-input"
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={rateFieldValue(item.lineId, 'disc', item.discountPercent)}
                          onFocus={() => onRateFieldFocus(item.lineId, 'disc', item.discountPercent)}
                          onChange={(e) => onRateFieldChange(item.lineId, 'disc', e.target.value)}
                          onBlur={() => onRateFieldBlur(item.lineId, 'disc')}
                          onClick={(e) => e.stopPropagation()}
                          aria-label="Discount percent"
                        />
                      </td>
                      <td>₹{item.discountAmount.toFixed(2)}</td>
                      <td>₹{item.netAmount.toFixed(2)}</td>
                      <td>
                        <button
                          type="button"
                          title={BILLING_BTN_HINT.remove}
                          aria-label={BILLING_BTN_HINT.remove}
                          onClick={() => billing.removeLine(item.lineId)}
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

          <div className="billing-footer">
            <span>
              Customer Previous Due: ₹{(billing.customer?.previousDue ?? 0).toFixed(2)}
            </span>
          </div>
        </div>

        <aside className="billing-right">
          <div className="summary-card">
            {billing.saleType === SaleType.RETURN ? (
              <div className="refund-calc">
                <h3 className="refund-calc__title">Refund calculator</h3>
                <p className="refund-calc__hint">
                  Add sold lines to check the refund before you save the credit note.
                </p>
                <dl className="summary-lines">
                  <div>
                    <dt>Against bill</dt>
                    <dd>
                      {billing.returnOfInvoiceId
                        ? billing.returnOfInvoiceNumber ||
                          billing.returnOfInvoiceId.slice(0, 8)
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Original bill</dt>
                    <dd>
                      {billing.returnOfInvoiceTotal != null
                        ? `₹${billing.returnOfInvoiceTotal.toFixed(2)}`
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Return MRP</dt>
                    <dd>₹{billing.totals.totalMrp.toFixed(2)}</dd>
                  </div>
                  <div>
                    <dt>Less discount</dt>
                    <dd>₹{billing.totals.discountAmount.toFixed(2)}</dd>
                  </div>
                  <div>
                    <dt>Discount %</dt>
                    <dd>{billing.totals.discountPercent.toFixed(2)}%</dd>
                  </div>
                  <div>
                    <dt>Before round off</dt>
                    <dd>₹{billing.totals.totalSale.toFixed(2)}</dd>
                  </div>
                  <div>
                    <dt>Round off</dt>
                    <dd>₹{billing.totals.roundOff.toFixed(2)}</dd>
                  </div>
                  <div className="summary-lines__total summary-lines__total--refund">
                    <dt>Refund due</dt>
                    <dd>₹{billing.totals.netPay.toFixed(2)}</dd>
                  </div>
                </dl>
              </div>
            ) : (
              <dl className="summary-lines">
                <div>
                  <dt>Total MRP</dt>
                  <dd>₹{billing.totals.totalMrp.toFixed(2)}</dd>
                </div>
                <div>
                  <dt>Discount</dt>
                  <dd>₹{billing.totals.discountAmount.toFixed(2)}</dd>
                </div>
                <div>
                  <dt>Discount %</dt>
                  <dd>{billing.totals.discountPercent.toFixed(2)}%</dd>
                </div>
                <div>
                  <dt>Total Sale</dt>
                  <dd>₹{billing.totals.totalSale.toFixed(2)}</dd>
                </div>
                <div>
                  <dt>Round Off</dt>
                  <dd>₹{billing.totals.roundOff.toFixed(2)}</dd>
                </div>
                <div className="summary-lines__total">
                  <dt>Net Payable</dt>
                  <dd>₹{billing.totals.netPay.toFixed(2)}</dd>
                </div>
              </dl>
            )}

            {billing.saleType === SaleType.RETURN ? (
              <p className="pay-label">Refund via</p>
            ) : null}
            <div className="payment-row">
              {[
                PaymentChannel.CASH,
                PaymentChannel.CARD,
                PaymentChannel.UPI,
                PaymentChannel.CREDIT,
              ].map((channel) => (
                <button
                  key={channel}
                  type="button"
                  className={`pay-btn ${billing.paymentChannel === channel ? 'active' : ''}`}
                  onClick={() => billing.setPaymentChannel(channel)}
                >
                  {channel}
                </button>
              ))}
            </div>

            {billing.paymentChannel === PaymentChannel.CASH &&
            billing.saleType !== SaleType.CREDIT_SALE &&
            billing.saleType !== SaleType.RETURN ? (
              <div className="cash-change">
                <label className="cash-change__field">
                  Cash received
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={billing.amountTendered || ''}
                    onChange={(e) => billing.setAmountTendered(Number(e.target.value) || 0)}
                    placeholder={billing.totals.netPay.toFixed(2)}
                    inputMode="decimal"
                  />
                </label>
                <div
                  className={
                    billing.totals.changeDue > 0
                      ? 'cash-change__return cash-change__return--due'
                      : 'cash-change__return'
                  }
                >
                  <span>Return</span>
                  <strong>₹{billing.totals.changeDue.toFixed(2)}</strong>
                </div>
              </div>
            ) : null}

            <div className="pay-actions">
              <button
                type="button"
                className="btn btn--success"
                disabled={billing.processing}
                onClick={() =>
                  void billing.saveInvoice(InvoiceStatus.COMPLETED, {
                    print: !billing.amendingInvoiceId,
                  })
                }
              >
                {billing.amendingInvoiceId ? 'Save amendment' : 'Save & Print'}
                <small>
                  {billing.amendingInvoiceId
                    ? BILLING_BTN_HINT.savePrintAmend
                    : BILLING_BTN_HINT.savePrint}
                </small>
              </button>
              {!billing.amendingInvoiceId ? (
                <button
                  type="button"
                  className="btn btn--secondary"
                  disabled={billing.processing}
                  onClick={() => void billing.saveInvoice(InvoiceStatus.COMPLETED, { print: false })}
                >
                  Save
                  <small>{BILLING_BTN_HINT.save}</small>
                </button>
              ) : null}
            </div>
            {!billing.amendingInvoiceId ? (
              <button
                type="button"
                className="btn btn--secondary btn--block btn--with-shortcut"
                disabled={billing.processing}
                onClick={() => void billing.saveInvoice(InvoiceStatus.DRAFT)}
              >
                {billing.draftId ? 'Update Draft' : 'Save as Draft'}
                <small>{BILLING_BTN_HINT.draft}</small>
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn--ghost btn--block btn--with-shortcut"
              onClick={billing.clearCart}
            >
              {billing.amendingInvoiceId
                ? 'Cancel amend'
                : billing.draftId
                  ? 'Close Draft / New Bill'
                  : 'Clear Bill'}
              <small>{BILLING_BTN_HINT.clear}</small>
            </button>

            {billing.amendingInvoiceId ? (
              <p className="last-invoice">
                Amending {billing.amendingInvoiceNumber} — reason required before save
              </p>
            ) : null}

            {billing.draftId && !billing.amendingInvoiceId ? (
              <p className="last-invoice">Editing draft {billing.draftInvoiceNumber}</p>
            ) : null}

            {billing.lastInvoice !== null && (
              <div className="last-invoice-row">
                <p className="last-invoice">
                  Saved: {billing.lastInvoice.invoiceNumber} — ₹
                  {billing.lastInvoice.finalPayable.toFixed(2)} (
                  {billing.lastInvoice.status})
                </p>
                {billing.lastInvoice.status === InvoiceStatus.COMPLETED ? (
                  <button
                    type="button"
                    className="btn btn--ghost btn--block"
                    disabled={billing.processing}
                    onClick={() =>
                      void window.posApi!.printReceipt(billing.lastInvoice!.id).catch((err: unknown) => {
                        window.alert(err instanceof Error ? err.message : 'Reprint failed');
                      })
                    }
                  >
                    Reprint last bill
                  </button>
                ) : null}
              </div>
            )}
          </div>
        </aside>
      </div>

      {billing.lotSelection !== null && (
        <LotSelectionModal
          productName={billing.lotSelection.resolution.productName}
          candidates={billing.lotSelection.resolution.candidateLots}
          fifoRecommendation={billing.lotSelection.resolution.fifoRecommendation}
          onSelect={(lot: LocalProductLot) => billing.selectLot(lot)}
          onCancel={billing.cancelLotSelection}
        />
      )}

      {customerModal !== null && (
        <CustomerEntryModal
          initialName={customerModal.name}
          initialMobile={customerModal.mobile}
          onCancel={() => setCustomerModal(null)}
          onSave={async (input) => {
            const saved = await billing.saveCustomer(input);
            pickCustomer(saved);
          }}
        />
      )}

      {costTip ? (
        <div
          className="item-cost-tip-fixed"
          role="status"
          style={{ left: costTip.x, top: costTip.y }}
        >
          {costTip.label}
        </div>
      ) : null}
    </div>
  );
}

function looksLikeBarcode(value: string): boolean {
  const trimmed = value.trim();
  if (/^LOT-/i.test(trimmed)) return true;
  if (/^\d{8,14}$/.test(trimmed)) return true;
  if (/^[A-Za-z]{1,4}\d{1,6}$/.test(trimmed) && trimmed.length <= 10) return true;
  return false;
}
