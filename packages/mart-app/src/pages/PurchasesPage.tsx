import {
  Fragment,
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { humanizeThrownError } from '../apiErrors';
import { MartLoader } from '../components/MartLoader';
import { ProductPicker } from '../components/ProductPicker';
import { ProductPurchaseHistory } from '../components/ProductPurchaseHistory';
import { PurchaseReturnPanel } from '../components/PurchaseReturnPanel';
import { useDataPort } from '../context';
import { formatDateDisplay } from '../dateFormat';
import {
  deleteDraft,
  listDrafts,
  newDraftId,
  saveDraft,
  type DraftLine,
  type PurchaseDraft,
} from '../purchaseDraft';
import {
  buildPickerOptions,
  buildProductPriceIndex,
  lotStockFor,
  money,
  round2,
  toNum,
  todayIso,
  type PickerOption,
} from '../purchaseUtils';
import type {
  MartFacility,
  MartProduct,
  MartPurchase,
  MartPurchaseItemInput,
  MartStockRow,
  MartSupplier,
} from '../types';

type EditableField = 'productName' | 'barcode' | 'quantity' | 'purchaseRate' | 'mrp' | 'saleRate';

/** Tab order of the grid cells. Brand-new items also get name + barcode cells. */
const EXISTING_CELLS: EditableField[] = ['quantity', 'purchaseRate', 'mrp', 'saleRate'];
const NEW_CELLS: EditableField[] = ['barcode', 'productName', 'quantity', 'purchaseRate', 'mrp', 'saleRate'];
const TEXT_CELLS: EditableField[] = ['barcode', 'productName'];

type ViewMode = 'compose' | 'history' | 'return' | 'product';
type HistorySort =
  | 'date:desc'
  | 'date:asc'
  | 'total:desc'
  | 'total:asc'
  | 'invoice:asc'
  | 'invoice:desc'
  | 'due:desc';

const PAYMENT_MODES = ['CASH', 'UPI', 'BANK', 'CHEQUE'];

function facilityLabel(f: MartFacility): string {
  if (f.type === 'WAREHOUSE') return `${f.name} · Warehouse`;
  if (f.type === 'RETAIL_STORE') return `${f.name} · Store`;
  return `${f.name} · ${f.type}`;
}

/** Prefer Mart / retail store for "Receive into"; warehouse stays a manual pick. */
function defaultReceiveFacilityId(facilityRows: MartFacility[]): string {
  if (facilityRows.length === 0) return '';
  const byMartName = facilityRows.find((f) => /mart/i.test(f.name));
  if (byMartName) return byMartName.id;
  const store = facilityRows.find((f) => String(f.type).toUpperCase() === 'RETAIL_STORE');
  return (store ?? facilityRows[0]).id;
}

function lineFromItem(item: MartPurchaseItemInput, index: number): DraftLine {
  return {
    key: `saved-${item.id ?? index}-${index}`,
    productId: item.productId,
    productName: item.productName,
    barcode: item.barcode,
    sku: item.sku,
    isNewProduct: false,
    gstPercent: item.gstPercent,
    quantity: String(item.quantity),
    purchaseRate: String(item.purchaseRate),
    mrp: String(item.mrp),
    saleRate: String(item.saleRate),
  };
}

/** First problem with the draft (whole-number qty > 0, non-negative rates, new items named), or null. */
function draftError(lines: DraftLine[]): string | null {
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const label = line.productName.trim() || `Row ${i + 1}`;
    if (line.isNewProduct && !line.productName.trim()) {
      return `Row ${i + 1}: enter a name for the new item`;
    }
    const qty = toNum(line.quantity);
    if (!Number.isInteger(qty) || qty <= 0) {
      return `${label}: quantity must be a whole number greater than 0`;
    }
    if (toNum(line.purchaseRate) < 0 || toNum(line.mrp) < 0 || toNum(line.saleRate) < 0) {
      return `${label}: rates cannot be negative`;
    }
  }
  return null;
}

function lotBadge(stock: number | null): string {
  return stock == null ? 'new lot' : `lot · stock ${stock}`;
}

export function PurchasesPage(): JSX.Element {
  const port = useDataPort();
  const [view, setView] = useState<ViewMode>('compose');
  const [allRows, setAllRows] = useState<MartPurchase[]>([]);
  const [suppliers, setSuppliers] = useState<MartSupplier[]>([]);
  const [products, setProducts] = useState<MartProduct[]>([]);
  const [facilities, setFacilities] = useState<MartFacility[]>([]);
  const [stockRows, setStockRows] = useState<MartStockRow[]>([]);
  const [receiveFacilityId, setReceiveFacilityId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayIso());
  const [remark, setRemark] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [editing, setEditing] = useState<{ id: string; label: string } | null>(null);
  const [query, setQuery] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [paidAmount, setPaidAmount] = useState('0');
  const [paymentMode, setPaymentMode] = useState('CASH');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState<PurchaseDraft[]>(() => listDrafts());
  const [draftId, setDraftId] = useState<string | null>(null);
  const [showDrafts, setShowDrafts] = useState(false);
  const lineSeq = useRef(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const barcodeRef = useRef<HTMLInputElement>(null);
  const cellRefs = useRef(new Map<string, HTMLInputElement>());
  const [focusReq, setFocusReq] = useState<{ key: string; field: EditableField; n: number } | null>(null);

  const [historyQuery, setHistoryQuery] = useState('');
  const [historySort, setHistorySort] = useState<HistorySort>('date:desc');
  const [historyFacility, setHistoryFacility] = useState('all');
  const [historyStatus, setHistoryStatus] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  /** Real purchase bills; debit notes (RETURNED) and anything else are kept apart. */
  const rows = useMemo(
    () => allRows.filter((r) => String(r.status ?? 'COMPLETED').toUpperCase() === 'COMPLETED'),
    [allRows],
  );
  const returnRows = useMemo(
    () => allRows.filter((r) => String(r.status ?? '').toUpperCase() === 'RETURNED'),
    [allRows],
  );

  /** Lot-level stock (per MRP + cost). Optional — the page works without it. */
  const loadStock = useCallback(async (): Promise<void> => {
    try {
      const data = port.listStockAll ? await port.listStockAll() : await port.listStock();
      setStockRows(data);
    } catch {
      setStockRows([]);
    }
  }, [port]);

  const load = async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const [purchases, supplierRows, productRows, facilityRows] = await Promise.all([
        port.listPurchases(),
        port.listSuppliers(),
        port.listProducts(),
        port.listFacilities?.() ?? Promise.resolve([]),
      ]);
      setAllRows(purchases);
      setSuppliers(supplierRows);
      setProducts(productRows);
      setFacilities(facilityRows);
      if (!supplierId && supplierRows[0]) setSupplierId(supplierRows[0].id);
      if (!receiveFacilityId && facilityRows.length > 0) {
        setReceiveFacilityId(defaultReceiveFacilityId(facilityRows));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Load failed');
    } finally {
      setLoading(false);
    }
  };

  const facilityNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of facilities) {
      map.set(
        f.id,
        f.type === 'WAREHOUSE' ? 'Warehouse' : f.type === 'RETAIL_STORE' ? 'Store' : f.name,
      );
    }
    return map;
  }, [facilities]);

  const supplierNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of suppliers) map.set(s.id, s.name);
    return map;
  }, [suppliers]);

  useEffect(() => {
    void load();
    void loadStock();
  }, [port]);

  const priceIndex = useMemo(
    () => buildProductPriceIndex(products, stockRows),
    [products, stockRows],
  );

  // Focus a grid cell after the row it belongs to has been rendered.
  useEffect(() => {
    if (!focusReq) return;
    const el = cellRefs.current.get(`${focusReq.key}:${focusReq.field}`);
    el?.focus();
    el?.select();
  }, [focusReq]);

  const focusCell = (key: string, field: EditableField): void => setFocusReq({ key, field, n: Date.now() });
  const focusSearch = (): void => {
    window.requestAnimationFrame(() => searchRef.current?.focus());
  };

  const selectedSupplier = suppliers.find((s) => s.id === supplierId);
  const grandTotal = useMemo(
    () => lines.reduce((sum, line) => sum + toNum(line.quantity) * toNum(line.purchaseRate), 0),
    [lines],
  );
  const totalQty = useMemo(() => lines.reduce((sum, line) => sum + toNum(line.quantity), 0), [lines]);
  const paid = Math.min(Math.max(0, toNum(paidAmount)), grandTotal);
  const due = Math.round((grandTotal - paid) * 100) / 100;

  const historyStats = useMemo(() => {
    const total = rows.reduce((s, r) => s + Number(r.grandTotal || 0), 0);
    const unpaid = rows.reduce((s, r) => s + Number(r.dueAmount || 0), 0);
    return { count: rows.length, total, unpaid };
  }, [rows]);

  const historyRows = useMemo(() => {
    const tokens = historyQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let list = rows.filter((row) => {
      if (historyFacility !== 'all' && row.facilityId !== historyFacility) return false;
      const status = String(row.paymentStatus ?? row.status ?? '').toUpperCase();
      if (historyStatus === 'unpaid' && !(Number(row.dueAmount ?? 0) > 0)) return false;
      if (historyStatus === 'paid' && Number(row.dueAmount ?? 0) > 0) return false;
      if (historyStatus === 'pending_sync' && row.isSynced !== 0) return false;
      if (tokens.length === 0) return true;
      const supplier = supplierNameById.get(row.supplierId) ?? '';
      const facility = facilityNameById.get(row.facilityId) ?? '';
      const itemText = (row.items ?? [])
        .map((i) => `${i.productName} ${i.barcode ?? ''} ${i.sku ?? ''}`)
        .join(' ');
      const hay =
        `${row.invoiceNumber ?? ''} ${row.id} ${supplier} ${facility} ${status} ${itemText}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });

    const [field, dir] = historySort.split(':') as [string, 'asc' | 'desc'];
    const mul = dir === 'asc' ? 1 : -1;
    list = [...list].sort((a, b) => {
      if (field === 'total') return (Number(a.grandTotal) - Number(b.grandTotal)) * mul;
      if (field === 'due') return (Number(a.dueAmount ?? 0) - Number(b.dueAmount ?? 0)) * mul;
      if (field === 'invoice') {
        const ai = String(a.invoiceNumber ?? a.id);
        const bi = String(b.invoiceNumber ?? b.id);
        return ai.localeCompare(bi, undefined, { numeric: true }) * mul;
      }
      return String(a.invoiceDate).localeCompare(String(b.invoiceDate)) * mul;
    });
    return list;
  }, [
    rows,
    historyQuery,
    historySort,
    historyFacility,
    historyStatus,
    supplierNameById,
    facilityNameById,
  ]);

  useEffect(() => {
    if (view !== 'history' || !expandedId) return;
    document.getElementById(`purchase-row-${expandedId}`)?.scrollIntoView({ block: 'nearest' });
  }, [view, expandedId, historyRows.length]);

  const nextKey = (prefix: string): string => {
    lineSeq.current += 1;
    return `${prefix}-${Date.now()}-${lineSeq.current}`;
  };

  const updateLine = (key: string, field: EditableField, value: string): void => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, [field]: value } : l)));
    setError(null);
  };

  const removeLine = (key: string): void => {
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  /** Add a catalog product at the given lot rates; the same product + MRP + cost is one lot, so qty adds up. */
  const addProductLine = (
    product: MartProduct,
    rates: { mrp: number; purchaseRate: number; saleRate: number },
  ): void => {
    const sale = rates.saleRate > 0 ? rates.saleRate : rates.mrp;
    const same = lines.find(
      (l) =>
        l.productId === product.id &&
        !l.isNewProduct &&
        toNum(l.mrp) === rates.mrp &&
        toNum(l.purchaseRate) === rates.purchaseRate,
    );
    if (same) {
      setLines((prev) =>
        prev.map((l) => (l.key === same.key ? { ...l, quantity: String(toNum(l.quantity) + 1) } : l)),
      );
      focusCell(same.key, 'quantity');
      return;
    }
    const key = nextKey(product.id);
    setLines((prev) => [
      ...prev,
      {
        key,
        productId: product.id,
        productName: product.name,
        barcode: product.baseBarcode,
        sku: product.sku,
        isNewProduct: false,
        quantity: '1',
        purchaseRate: String(rates.purchaseRate),
        mrp: String(rates.mrp),
        saleRate: String(sale),
      },
    ]);
    focusCell(key, 'quantity');
  };

  /** Blank row for an item that is not in the catalog yet. Returns its key. */
  const addNewLine = (init: Partial<DraftLine> = {}): string => {
    const key = nextKey('new');
    setLines((prev) => [
      ...prev,
      {
        key,
        productName: '',
        isNewProduct: true,
        quantity: '1',
        purchaseRate: '0',
        mrp: '0',
        saleRate: '0',
        ...init,
      },
    ]);
    focusCell(key, init.productName ? 'quantity' : 'productName');
    return key;
  };

  /** Fill a new-item row from a barcode (catalog first, then the lookup service). */
  const lookupRow = async (key: string, rawCode: string): Promise<void> => {
    const code = rawCode.trim();
    if (!code || !port.lookupBarcodeProduct) return;
    try {
      const result = await port.lookupBarcodeProduct(code);
      if (!result.found) {
        setInfo(result.message ?? 'Barcode not found — enter the name and MRP.');
        return;
      }
      const mrpValue = result.mrp != null && result.mrp > 0 ? result.mrp : 0;
      const saleValue = result.saleRate != null && result.saleRate > 0 ? result.saleRate : mrpValue;
      const costValue = result.purchaseRate != null && result.purchaseRate > 0 ? result.purchaseRate : 0;
      const isLocal = result.source === 'local' && Boolean(result.productId);
      setLines((prev) =>
        prev.map((l) => {
          if (l.key !== key) return l;
          return {
            ...l,
            productId: isLocal ? result.productId : l.productId,
            isNewProduct: isLocal ? false : l.isNewProduct,
            productName: l.productName.trim() ? l.productName : (result.name ?? ''),
            sku: l.sku || result.sku || undefined,
            mrp: toNum(l.mrp) > 0 ? l.mrp : String(mrpValue),
            saleRate: toNum(l.saleRate) > 0 ? l.saleRate : String(saleValue),
            purchaseRate: toNum(l.purchaseRate) > 0 ? l.purchaseRate : String(costValue),
          };
        }),
      );
      setInfo(
        isLocal
          ? 'Matched a catalog product.'
          : (result.message ?? `Filled from ${result.source ?? 'lookup'} — confirm MRP and rates.`),
      );
      focusCell(key, 'quantity');
    } catch (err) {
      setInfo(humanizeThrownError(err, 'Barcode lookup failed'));
    }
  };

  const onPickOption = (option: PickerOption): void => {
    setError(null);
    setInfo(null);
    const text = query.trim();
    setQuery('');
    if (option.type === 'new') {
      const isCode = /^\d{8,}$/.test(text);
      const key = addNewLine(isCode ? { barcode: text } : { productName: text });
      if (isCode) void lookupRow(key, text);
      return;
    }
    if (option.product) addProductLine(option.product, option);
  };

  const addByBarcode = (rawCode: string): void => {
    const code = rawCode.trim();
    if (!code) return;
    setError(null);
    setInfo(null);
    const [hit] = buildPickerOptions(products, stockRows, priceIndex, code, {
      combos: true,
      allowNew: false,
      maxProducts: 1,
    });
    setBarcodeInput('');
    if (hit?.product) {
      addProductLine(hit.product, hit);
      return;
    }
    const key = addNewLine({ barcode: code });
    void lookupRow(key, code);
  };

  /** Move between grid cells with the keyboard: Enter → next cell, ↑/↓ → same cell in the next row. */
  const onCellKeyDown = (
    event: ReactKeyboardEvent<HTMLInputElement>,
    line: DraftLine,
    field: EditableField,
  ): void => {
    const order = line.isNewProduct ? NEW_CELLS : EXISTING_CELLS;
    if (event.key === 'Enter') {
      event.preventDefault();
      const next = order[order.indexOf(field) + 1];
      if (next) focusCell(line.key, next);
      else focusSearch();
      return;
    }
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !TEXT_CELLS.includes(field)) {
      const idx = lines.findIndex((l) => l.key === line.key);
      const target = lines[idx + (event.key === 'ArrowDown' ? 1 : -1)];
      if (target) {
        event.preventDefault();
        focusCell(target.key, field);
      }
    }
  };

  const clearEntry = (): void => {
    setQuery('');
    setBarcodeInput('');
  };

  const resetCompose = (): void => {
    setEditing(null);
    setDraftId(null);
    setInvoiceNumber('');
    setInvoiceDate(todayIso());
    setRemark('');
    setLines([]);
    setPaidAmount('0');
    setPaymentMode('CASH');
    setReceiveFacilityId(defaultReceiveFacilityId(facilities));
    clearEntry();
  };

  const startEdit = (purchase: MartPurchase): void => {
    const items = purchase.items ?? [];
    if (items.length === 0) {
      setError('This bill has no line items to edit.');
      return;
    }
    if (lines.length > 0 && !window.confirm('Replace the items on screen with this bill?')) return;
    const label = purchase.invoiceNumber ?? purchase.id.slice(0, 8);
    setEditing({ id: purchase.id, label });
    setDraftId(null);
    setSupplierId(purchase.supplierId);
    if (purchase.facilityId) setReceiveFacilityId(purchase.facilityId);
    setInvoiceNumber(purchase.invoiceNumber ?? '');
    setInvoiceDate(String(purchase.invoiceDate).slice(0, 10) || todayIso());
    setRemark(purchase.remark ?? '');
    setLines(items.map(lineFromItem));
    setPaidAmount(String(Number(purchase.paidAmount ?? 0)));
    const savedMode = String(purchase.paymentMode ?? 'CASH').toUpperCase();
    setPaymentMode(PAYMENT_MODES.includes(savedMode) ? savedMode : 'CASH');
    clearEntry();
    setError(null);
    setInfo(null);
    setShowDrafts(false);
    setView('history');
    window.requestAnimationFrame(() =>
      document.getElementById('purchase-compose')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    );
  };

  const cancelEdit = (): void => {
    resetCompose();
    setError(null);
    setInfo(null);
  };

  const refreshDrafts = (): void => setDrafts(listDrafts());

  const saveAsDraft = (): void => {
    if (editing) return;
    if (lines.length === 0) {
      setError('Add at least one item before saving a draft');
      return;
    }
    const id = draftId ?? newDraftId();
    saveDraft({
      id,
      savedAt: new Date().toISOString(),
      supplierId,
      invoiceNumber,
      invoiceDate,
      remark,
      receiveFacilityId,
      paidAmount,
      paymentMode,
      lines,
    });
    refreshDrafts();
    resetCompose();
    setError(null);
    setInfo('Saved as draft. Stock is not changed until you save the purchase — open it from Draft List.');
  };

  const openDraft = (draft: PurchaseDraft): void => {
    if (lines.length > 0 && !window.confirm('Replace the items on screen with this draft?')) return;
    setEditing(null);
    setDraftId(draft.id);
    if (draft.supplierId) setSupplierId(draft.supplierId);
    if (draft.receiveFacilityId) setReceiveFacilityId(draft.receiveFacilityId);
    setInvoiceNumber(draft.invoiceNumber);
    setInvoiceDate(draft.invoiceDate || todayIso());
    setRemark(draft.remark);
    setPaidAmount(draft.paidAmount);
    setPaymentMode(draft.paymentMode || 'CASH');
    setLines(draft.lines);
    clearEntry();
    setShowDrafts(false);
    setError(null);
    setInfo('Draft opened. Review the rates and save the purchase when the goods have arrived.');
  };

  const removeDraft = (id: string): void => {
    deleteDraft(id);
    if (draftId === id) setDraftId(null);
    refreshDrafts();
  };

  const save = async (): Promise<void> => {
    if (saving) return;
    if (!supplierId || lines.length === 0) {
      setError('Select supplier and add at least one item');
      return;
    }
    const problem = draftError(lines);
    if (problem) {
      setError(problem);
      return;
    }
    const items: MartPurchaseItemInput[] = lines.map((l) => {
      const mrpValue = toNum(l.mrp);
      return {
        productId: l.productId,
        productName: l.productName.trim(),
        barcode: l.barcode?.trim() || undefined,
        sku: l.sku,
        quantity: toNum(l.quantity),
        purchaseRate: toNum(l.purchaseRate),
        mrp: mrpValue,
        saleRate: toNum(l.saleRate) || mrpValue,
        gstPercent: l.gstPercent,
        isNewProduct: l.isNewProduct,
      };
    });
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        if (!port.updatePurchase) throw new Error('Editing purchases is not available here.');
        await port.updatePurchase(editing.id, {
          supplierId,
          invoiceNumber: invoiceNumber.trim() || null,
          invoiceDate,
          remark: remark.trim() || null,
          paidAmount: paid,
          paymentMode: paid > 0 ? paymentMode : undefined,
          facilityId: receiveFacilityId || undefined,
          items,
        });
        setInfo(`Purchase ${editing.label} updated. Stock, supplier due and ledger were adjusted.`);
      } else {
        await port.createPurchase({
          supplierId,
          invoiceNumber: invoiceNumber.trim() || undefined,
          invoiceDate: invoiceDate || todayIso(),
          remark: remark.trim() || undefined,
          paidAmount: paid,
          paymentMode: paid > 0 ? paymentMode : undefined,
          facilityId: receiveFacilityId || undefined,
          items,
        });
        if (draftId) {
          deleteDraft(draftId);
          refreshDrafts();
        }
        setInfo('Purchase saved. Use Stock → Locations to put warehouse qty on the shelf.');
      }
      resetCompose();
      await Promise.all([load(), loadStock()]);
      setView('history');
    } catch (err) {
      setError(humanizeThrownError(err, editing ? 'Update failed' : 'Create failed'));
    } finally {
      setSaving(false);
    }
  };

  // Keyboard shortcuts of the purchase screen: Ctrl+S save, Ctrl+D draft, Ctrl+I new item row, Ctrl+B barcode.
  const shortcutRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  shortcutRef.current = (e: KeyboardEvent): void => {
    if (!(view === 'compose' || (view === 'history' && editing)) || !(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 's') {
      e.preventDefault();
      void save();
    } else if (key === 'd') {
      e.preventDefault();
      saveAsDraft();
    } else if (key === 'i') {
      e.preventDefault();
      addNewLine();
    } else if (key === 'b') {
      e.preventDefault();
      barcodeRef.current?.focus();
    }
  };
  useEffect(() => {
    const handler = (e: KeyboardEvent): void => shortcutRef.current(e);
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const openBill = (purchaseId: string, invoice: string | null): void => {
    setHistoryQuery(invoice ?? purchaseId.slice(0, 8));
    setHistoryFacility('all');
    setHistoryStatus('all');
    setExpandedId(purchaseId);
    setError(null);
    setView('history');
  };

  const onHistorySearch = (e: FormEvent): void => {
    e.preventDefault();
  };

  if (loading && suppliers.length === 0 && allRows.length === 0) {
    return (
      <div className="mart-page purchases-page mart-page--fill">
        <MartLoader label="Loading purchases…" />
      </div>
    );
  }

  const canEditPurchases = typeof port.updatePurchase === 'function';
  const canReturn = typeof port.createPurchaseReturn === 'function';

  const modeButton = (mode: ViewMode, label: string, count?: number): JSX.Element => (
    <label className={`purchases-radio ${view === mode ? 'is-active' : ''}`}>
      <input
        type="radio"
        name="purchase-mode"
        checked={view === mode}
        onChange={() => {
          if (editing && mode !== 'history') {
            if (!window.confirm('Discard the purchase edit in progress?')) return;
            resetCompose();
          }
          setView(mode);
          setError(null);
          if (mode !== 'compose') setShowDrafts(false);
        }}
      />
      <span>{label}</span>
      {count != null ? <em>{count}</em> : null}
    </label>
  );

  const composeBlock = (
      <div className="purchases-compose" id="purchase-compose">
        {editing ? (
          <div className="purchases-edit-banner" role="status">
            <span>
              Editing bill <strong>{editing.label}</strong>. Saving reverses the old stock, supplier due and
              ledger entries and applies the new ones. Units that were already sold or moved cannot be
              removed.
            </span>
            <button type="button" className="mart-btn mart-btn--ghost mart-btn--sm" onClick={cancelEdit}>
              Cancel edit
            </button>
          </div>
        ) : null}

        <section className="purchases-card purchases-card--bill">
          <div className="purchases-grid purchases-grid--header purchases-grid--bill">
            <label className="mart-field purchases-span-2">
              <span className="mart-field__label">
                Supplier
                {selectedSupplier?.outstandingDue ? (
                  <em className="purchases-due"> · owes {money(Number(selectedSupplier.outstandingDue))}</em>
                ) : null}
              </span>
              <select
                className="mart-select"
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
              >
                {suppliers.length === 0 ? (
                  <option value="">No suppliers — add one in Suppliers</option>
                ) : null}
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="mart-field">
              <span className="mart-field__label">Purchase date</span>
              <input
                type="date"
                className="mart-input"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
              />
            </label>
            <label className="mart-field">
              <span className="mart-field__label">Invoice number</span>
              <input
                className="mart-input"
                placeholder="Optional"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
              />
            </label>
            <label className="mart-field">
              <span className="mart-field__label">Receive into</span>
              <select
                className="mart-select"
                value={receiveFacilityId}
                onChange={(e) => setReceiveFacilityId(e.target.value)}
                disabled={facilities.length === 0}
              >
                {facilities.length === 0 ? <option value="">Session facility</option> : null}
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {facilityLabel(f)}
                  </option>
                ))}
              </select>
            </label>
            <label className="mart-field purchases-field--remark">
              <span className="mart-field__label">Remark</span>
              <textarea
                className="mart-input purchases-remark__text"
                rows={2}
                maxLength={500}
                placeholder="Notes for this purchase — bill condition, payment promise, delivery…"
                aria-label="Purchase remark"
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
              />
            </label>
          </div>
        </section>

        {showDrafts ? (
          <section className="purchases-card purchases-drafts">
            <header className="purchases-card__head">
              <h3>Draft list</h3>
              <button
                type="button"
                className="mart-btn mart-btn--ghost mart-btn--sm"
                onClick={() => setShowDrafts(false)}
              >
                Close
              </button>
            </header>
            {drafts.length === 0 ? (
              <p className="purchases-empty">No drafts. Use “Save as Draft” to park a bill.</p>
            ) : (
              <table className="mart-table">
                <thead>
                  <tr>
                    <th>Saved</th>
                    <th>Supplier</th>
                    <th>Invoice</th>
                    <th className="num">Items</th>
                    <th className="num">Amount</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {drafts.map((d) => (
                    <tr key={d.id}>
                      <td>{new Date(d.savedAt).toLocaleString()}</td>
                      <td>{supplierNameById.get(d.supplierId) ?? '—'}</td>
                      <td>{d.invoiceNumber || '—'}</td>
                      <td className="num">{d.lines.length}</td>
                      <td className="num">
                        {money(d.lines.reduce((s, l) => s + toNum(l.quantity) * toNum(l.purchaseRate), 0))}
                      </td>
                      <td className="purchases-drafts__actions">
                        <button type="button" className="mart-btn mart-btn--sm" onClick={() => openDraft(d)}>
                          Open
                        </button>
                        <button
                          type="button"
                          className="mart-btn mart-btn--ghost mart-btn--sm"
                          onClick={() => removeDraft(d.id)}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        ) : null}

        <section className="purchases-card purchases-card--lines">
          <div className="purchases-toolbar-row">
            <div className="purchases-toolbar-row__search">
              <ProductPicker
                id="purchase-product-search"
                products={products}
                stockRows={stockRows}
                priceIndex={priceIndex}
                query={query}
                onQueryChange={setQuery}
                onPick={onPickOption}
                inputRef={searchRef}
                combos
                allowNew
                autoFocus
              />
            </div>
            <input
              ref={barcodeRef}
              className="mart-input purchases-toolbar-row__barcode"
              placeholder="#Barcode ⏎"
              aria-label="Scan or type a barcode"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addByBarcode(barcodeInput);
                }
              }}
            />
            <button type="button" className="mart-btn mart-btn--ghost" onClick={() => addNewLine()}>
              + New item
            </button>
            <span className="purchases-keys" aria-label="Keyboard shortcuts">
              <kbd>Ctrl+I</kbd> new row <kbd>Ctrl+B</kbd> barcode <kbd>Ctrl+D</kbd> draft <kbd>Ctrl+S</kbd> save
            </span>
          </div>

          <div className="mart-table-wrap purchases-lines-wrap purchases-grid-wrap">
            <table className="mart-table purchases-grid-table">
              <thead>
                <tr>
                  <th className="purchases-col-x">#</th>
                  <th>Barcode</th>
                  <th>Item name</th>
                  <th className="num">Qty</th>
                  <th className="num">Purchase rate</th>
                  <th className="num">MRP</th>
                  <th className="num">Sale rate</th>
                  <th className="num">Margin</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {lines.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="purchases-empty">
                      {editing
                        ? 'No lines on this bill.'
                        : 'Search an item (↑ ↓ Enter) or scan a barcode — it lands here with rates filled in.'}
                    </td>
                  </tr>
                ) : (
                  lines.map((line, index) => {
                    const cost = toNum(line.purchaseRate);
                    const sale = toNum(line.saleRate) || toNum(line.mrp);
                    const margin = sale - cost;
                    const marginPct = sale > 0 ? (margin / sale) * 100 : 0;
                    const stock =
                      line.productId && !line.isNewProduct
                        ? lotStockFor(stockRows, line.productId, toNum(line.mrp), cost)
                        : null;
                    const cell = (field: EditableField, mode: 'numeric' | 'decimal' | 'text'): JSX.Element => (
                      <input
                        ref={(el) => {
                          const k = `${line.key}:${field}`;
                          if (el) cellRefs.current.set(k, el);
                          else cellRefs.current.delete(k);
                        }}
                        className={`mart-input purchases-cell-input ${
                          TEXT_CELLS.includes(field) ? 'purchases-cell-input--text' : ''
                        }`}
                        inputMode={mode}
                        aria-label={`${
                          {
                            barcode: 'Barcode',
                            productName: 'Item name',
                            quantity: 'Quantity',
                            purchaseRate: 'Purchase rate',
                            mrp: 'MRP',
                            saleRate: 'Sale rate',
                          }[field] ?? field
                        } for row ${index + 1}`}
                        value={(line[field] as string | undefined) ?? ''}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => updateLine(line.key, field, e.target.value)}
                        onBlur={() => {
                          if (
                            field === 'barcode' &&
                            line.isNewProduct &&
                            !line.productName.trim() &&
                            (line.barcode ?? '').trim().length >= 8
                          ) {
                            void lookupRow(line.key, line.barcode ?? '');
                          }
                        }}
                        onKeyDown={(e) => onCellKeyDown(e, line, field)}
                      />
                    );
                    return (
                      <tr key={line.key}>
                        <td className="purchases-col-x">
                          <button
                            type="button"
                            className="purchases-x"
                            aria-label={`Remove row ${index + 1}`}
                            title="Remove row"
                            onClick={() => removeLine(line.key)}
                          >
                            ×
                          </button>
                        </td>
                        <td>{line.isNewProduct ? cell('barcode', 'text') : (line.barcode ?? '—')}</td>
                        <td>
                          {line.isNewProduct ? (
                            <div className="purchases-line-name">
                              {cell('productName', 'text')}
                              <span>new item</span>
                            </div>
                          ) : (
                            <div className="purchases-line-name">
                              {line.productName}
                              <span>{lotBadge(stock)}</span>
                            </div>
                          )}
                        </td>
                        <td className="num">{cell('quantity', 'numeric')}</td>
                        <td className="num">{cell('purchaseRate', 'decimal')}</td>
                        <td className="num">{cell('mrp', 'decimal')}</td>
                        <td className="num">{cell('saleRate', 'decimal')}</td>
                        <td className={`num ${margin < 0 ? 'purchases-due' : ''}`}>
                          {money(margin)}
                          <small className="purchases-pct"> {round2(marginPct)}%</small>
                        </td>
                        <td className="num">{money(toNum(line.quantity) * cost)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        <div className="purchases-bar">
          <div className="purchases-bar__stats">
            <span>
              No. of items <b>{lines.length}</b>
            </span>
            <span>
              Total qty <b>{totalQty}</b>
            </span>
          </div>
          <div className="purchases-bar__pay">
            <label>
              <span>Paid now</span>
              <input
                className="mart-input"
                inputMode="decimal"
                value={paidAmount}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setPaidAmount(e.target.value)}
              />
            </label>
            <label>
              <span>Mode</span>
              <select
                className="mart-select"
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value)}
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <span className="purchases-bar__due">
              Due <b className={due > 0 ? 'purchases-due' : undefined}>{money(due)}</b>
            </span>
          </div>
          <div className="purchases-bar__actions">
            {!editing ? (
              <>
                <button
                  type="button"
                  className="mart-btn mart-btn--ghost"
                  onClick={() => {
                    refreshDrafts();
                    setShowDrafts((v) => !v);
                  }}
                >
                  Draft List{drafts.length > 0 ? ` (${drafts.length})` : ''}
                </button>
                <button
                  type="button"
                  className="mart-btn mart-btn--ghost"
                  disabled={lines.length === 0}
                  onClick={saveAsDraft}
                >
                  Save as Draft
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="mart-btn purchases-bar__save"
              disabled={saving || lines.length === 0}
              onClick={() => void save()}
            >
              {saving ? 'Saving…' : editing ? 'Update Purchase' : 'Save'}
            </button>
          </div>
          <div className="purchases-bar__total">
            <span>Total purchase value</span>
            <strong>{money(grandTotal)}</strong>
          </div>
        </div>
      </div>
  );

  return (
    <div className="mart-page purchases-page mart-page--fill">
      <div className="purchases-strip">
        <div className="purchases-strip__modes" role="radiogroup" aria-label="Purchases views">
          {modeButton('compose', 'New Purchase')}
          {modeButton('history', 'Purchase Edit', rows.length)}
          {modeButton('return', 'Purchase Return', returnRows.length || undefined)}
          {modeButton('product', 'Product History')}
        </div>
        <span className="purchases-strip__meta">
          {historyStats.count} bills · {money(historyStats.total)}
          {historyStats.unpaid > 0 ? ` · due ${money(historyStats.unpaid)}` : ''}
        </span>
      </div>

      {error ? <p className="mart-error">{error}</p> : null}
      {info ? <p className="purchases-info">{info}</p> : null}

      {view === 'compose' ? (
        composeBlock
      ) : view === 'return' ? (
        canReturn ? (
          <PurchaseReturnPanel
            suppliers={suppliers}
            facilities={facilities}
            products={products}
            stockRows={stockRows}
            returns={returnRows}
            defaultFacilityId={receiveFacilityId}
            supplierNameById={supplierNameById}
            onError={setError}
            onSaved={async (message) => {
              setInfo(message);
              await Promise.all([load(), loadStock()]);
            }}
          />
        ) : (
          <p className="purchases-empty">Purchase return is not available in this app yet.</p>
        )
      ) : view === 'product' ? (
        <ProductPurchaseHistory
          products={products}
          suppliers={suppliers}
          stockRows={stockRows}
          onOpenBill={openBill}
        />
      ) : (
        <>
        <div className="purchases-history purchases-history--split">
          <form className="purchases-toolbar" onSubmit={onHistorySearch}>
            <input
              className="mart-input purchases-toolbar__search"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Search invoice, supplier, product, facility…"
              aria-label="Search purchases"
            />
            <select
              className="mart-select"
              value={historySort}
              aria-label="Sort purchases"
              onChange={(e) => setHistorySort(e.target.value as HistorySort)}
            >
              <option value="date:desc">Newest date</option>
              <option value="date:asc">Oldest date</option>
              <option value="total:desc">Amount ↓</option>
              <option value="total:asc">Amount ↑</option>
              <option value="due:desc">Due ↓</option>
              <option value="invoice:asc">Invoice A–Z</option>
              <option value="invoice:desc">Invoice Z–A</option>
            </select>
            <select
              className="mart-select"
              value={historyFacility}
              aria-label="Filter facility"
              onChange={(e) => setHistoryFacility(e.target.value)}
            >
              <option value="all">All locations</option>
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {facilityLabel(f)}
                </option>
              ))}
            </select>
            <select
              className="mart-select"
              value={historyStatus}
              aria-label="Filter status"
              onChange={(e) => setHistoryStatus(e.target.value)}
            >
              <option value="all">All status</option>
              <option value="paid">Paid</option>
              <option value="unpaid">Has due</option>
              <option value="pending_sync">Sync pending</option>
            </select>
            <button
              type="button"
              className="mart-btn mart-btn--ghost mart-btn--sm"
              onClick={() => void load()}
              disabled={loading}
            >
              {loading ? '…' : 'Refresh'}
            </button>
          </form>

          <p className="purchases-toolbar__meta">
            Showing <strong>{historyRows.length}</strong> of {rows.length}
          </p>

          <div className="mart-table-wrap purchases-history-wrap">
            <table className="mart-table">
              <thead>
                <tr>
                  <th></th>
                  <th>Invoice</th>
                  <th>Supplier</th>
                  <th>Location</th>
                  <th>Date</th>
                <th>Remark</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Paid</th>
                  <th>Due</th>
                  <th>Status</th>
                  <th>Sync</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {historyRows.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="mart-muted">
                      No purchases match this search/filter.
                    </td>
                  </tr>
                ) : (
                  historyRows.map((row) => {
                    const open = expandedId === row.id;
                    const items = row.items ?? [];
                    const editable = canEditPurchases && row.canEdit !== false && items.length > 0;
                    return (
                      <Fragment key={row.id}>
                        <tr
                          id={`purchase-row-${row.id}`}
                          className={open ? 'purchases-row is-open' : 'purchases-row'}
                        >
                          <td>
                            <button
                              type="button"
                              className="mart-btn mart-btn--ghost mart-btn--sm"
                              aria-expanded={open}
                              aria-label={open ? 'Hide bill lines' : 'Show bill lines'}
                              onClick={() => setExpandedId(open ? null : row.id)}
                            >
                              {open ? '▾' : '▸'}
                            </button>
                          </td>
                          <td>
                            {row.invoiceNumber ?? row.id.slice(0, 8)}
                            {row.isEdited ? (
                              <span className="mart-badge purchases-edited" title="Changed after it was first saved">
                                edited
                              </span>
                            ) : null}
                          </td>
                          <td>{supplierNameById.get(row.supplierId) ?? '—'}</td>
                          <td>{facilityNameById.get(row.facilityId) ?? '—'}</td>
                          <td>{formatDateDisplay(row.invoiceDate)}</td>
                        <td className="purchases-remark-cell" title={row.remark ?? undefined}>
                          {row.remark?.trim() || '—'}
                        </td>
                          <td>{items.length || '—'}</td>
                          <td>{money(Number(row.grandTotal))}</td>
                          <td>{money(Number(row.paidAmount ?? 0))}</td>
                          <td className={Number(row.dueAmount ?? 0) > 0 ? 'purchases-due' : undefined}>
                            {money(Number(row.dueAmount ?? 0))}
                          </td>
                          <td>{row.paymentStatus ?? row.status}</td>
                          <td>
                            {row.isSynced === 0 ? (
                              <span className="mart-badge mart-badge--warn">Pending</span>
                            ) : (
                              <span className="mart-badge">Synced</span>
                            )}
                          </td>
                          <td>
                            {canEditPurchases ? (
                              <button
                                type="button"
                                className="mart-btn mart-btn--ghost mart-btn--sm"
                                disabled={!editable}
                                title={
                                  editable
                                    ? 'Edit quantity, rates and payment'
                                    : row.canEdit === false
                                      ? 'Already synced — edit it from the Admin portal'
                                      : 'No line items to edit'
                                }
                                onClick={() => startEdit(row)}
                              >
                                Edit
                              </button>
                            ) : null}
                          </td>
                        </tr>
                        {open ? (
                          <tr className="purchases-subrow">
                            <td colSpan={13}>
                              {row.remark?.trim() ? (
                                <p className="purchases-subremark">
                                  <b>Remark:</b> {row.remark}
                                </p>
                              ) : null}
                              {items.length === 0 ? (
                                <span className="mart-muted">No line items stored for this bill.</span>
                              ) : (
                                <table className="mart-table purchases-subtable">
                                  <thead>
                                    <tr>
                                      <th>Product</th>
                                      <th>Qty</th>
                                      <th>Rate</th>
                                      <th>MRP</th>
                                      <th>Sale rate</th>
                                      <th>Margin</th>
                                      <th>Amount</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {items.map((item, idx) => {
                                      const margin = item.saleRate - item.purchaseRate;
                                      return (
                                        <tr key={item.id ?? `${row.id}-${idx}`}>
                                          <td>{item.productName}</td>
                                          <td>{item.quantity}</td>
                                          <td>{money(item.purchaseRate)}</td>
                                          <td>{money(item.mrp)}</td>
                                          <td>{money(item.saleRate)}</td>
                                          <td className={margin < 0 ? 'purchases-due' : undefined}>
                                            {money(margin)}
                                          </td>
                                          <td>{money(item.quantity * item.purchaseRate)}</td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              )}
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
          {editing ? composeBlock : (
            <p className="purchases-edit-hint">
              Pick a bill above and press Edit — its items open here as a grid you can change.
            </p>
          )}
        </>
      )}
    </div>
  );
}
