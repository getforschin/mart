import { useEffect, useMemo, useRef, useState } from 'react';
import { MartLoader } from '../components/MartLoader';
import { SortableTh, compareSortable, nextSortState, type SortDir } from '../components/SortableTh';
import { useDataPort } from '../context';
import { formatDateDisplay, formatDateTimeDisplay } from '../dateFormat';
import type {
  MartFacility,
  MartLocationStockRow,
  MartStockRow,
  MartStockTransfer,
  MartStocktakeSession,
} from '../types';

type Mode = 'browse' | 'count' | 'transfer' | 'locations';
type CountFilter = 'all' | 'pending' | 'mismatch';
type LocationAction = 'put' | 'return';
type StockSortKey =
  | 'product'
  | 'lot'
  | 'warehouse'
  | 'store'
  | 'total'
  | 'location'
  | 'qty'
  | 'lastSold'
  | 'mrp'
  | 'sale'
  | 'expiry';

interface StockColumnFilters {
  product: string;
  lot: string;
  warehouse: string;
  store: string;
  total: string;
  location: string;
  qty: string;
  lastSold: string;
  mrp: string;
  sale: string;
  expiry: string;
}

const EMPTY_STOCK_FILTERS: StockColumnFilters = {
  product: '',
  lot: '',
  warehouse: '',
  store: '',
  total: '',
  location: '',
  qty: '',
  lastSold: '',
  mrp: '',
  sale: '',
  expiry: '',
};

function sellPrice(mrp: number, saleRate?: number | null): number {
  const sale = Number(saleRate);
  if (Number.isFinite(sale) && sale > 0) return sale;
  return Number(mrp) || 0;
}

function placeLabel(warehouseQty: number, storeQty: number): string {
  const wh = warehouseQty > 0;
  const store = storeQty > 0;
  if (wh && store) return 'Warehouse + Mart';
  if (wh) return 'Warehouse only';
  if (store) return 'Mart only';
  return 'No stock';
}

function formatWhen(value: string): string {
  return formatDateTimeDisplay(value, String(value).slice(0, 19));
}

function formatLastInvoice(value: string | null | undefined): string {
  if (!value) return 'Never billed';
  return formatDateDisplay(value, 'Never billed');
}

function statusLabel(status: string): string {
  if (status === 'IN_PROGRESS') return 'In progress';
  if (status === 'COMMITTED') return 'Saved to stock';
  if (status === 'CANCELLED') return 'Cancelled';
  return status;
}

function statusClass(status: string): string {
  if (status === 'IN_PROGRESS') return 'stock-pill stock-pill--progress';
  if (status === 'COMMITTED') return 'stock-pill stock-pill--done';
  if (status === 'CANCELLED') return 'stock-pill stock-pill--muted';
  return 'stock-pill';
}

export function StockPage(): JSX.Element {
  const port = useDataPort();
  const canCount = Boolean(port.startStocktake);
  const canTransfer = Boolean(port.createTransfer && port.listFacilities);
  const canLocations = Boolean(port.listLocationStock && port.createTransfer);

  const [mode, setMode] = useState<Mode>('browse');
  const [rows, setRows] = useState<MartStockRow[]>([]);
  const [query, setQuery] = useState('');
  const [columnFilters, setColumnFilters] = useState<StockColumnFilters>(EMPTY_STOCK_FILTERS);
  const [sortKey, setSortKey] = useState<StockSortKey>('product');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [countQuery, setCountQuery] = useState('');
  const [countFilter, setCountFilter] = useState<CountFilter>('all');
  const [selected, setSelected] = useState<MartStockRow | null>(null);
  const [qty, setQty] = useState('1');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [stocktake, setStocktake] = useState<MartStocktakeSession | null>(null);
  const [sessions, setSessions] = useState<MartStocktakeSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [facilities, setFacilities] = useState<MartFacility[]>([]);
  const [transfers, setTransfers] = useState<MartStockTransfer[]>([]);
  const [fromFacilityId, setFromFacilityId] = useState('');
  const [toFacilityId, setToFacilityId] = useState('');
  const [transferStock, setTransferStock] = useState<MartStockRow[]>([]);
  const [transferLotId, setTransferLotId] = useState('');
  const [transferQty, setTransferQty] = useState('1');
  const [transferRemark, setTransferRemark] = useState('');

  const [locationRows, setLocationRows] = useState<MartLocationStockRow[]>([]);
  const [locationQuery, setLocationQuery] = useState('');
  const [locationAction, setLocationAction] = useState<{
    row: MartLocationStockRow;
    action: LocationAction;
  } | null>(null);
  const [locationQty, setLocationQty] = useState('1');

  const load = async (search = query, forceRefresh = false): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      // Browse without a query: force network so qty/location stay accurate.
      // Typed search: use in-memory catalog for instant filtering.
      const refresh = forceRefresh || !search.trim();
      const stockPromise =
        canLocations && port.listStockAll
          ? port.listStockAll(search, { forceRefresh: refresh })
          : port.listStock(search, { forceRefresh: refresh });
      setRows(await stockPromise);
      if (port.listStocktakes) {
        setSessions(await port.listStocktakes());
      }
      if (port.listLocationStock) {
        setLocationRows(await port.listLocationStock(search || undefined));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load stock');
    } finally {
      setLoading(false);
    }
  };

  const loadLocations = async (search = locationQuery): Promise<void> => {
    if (!port.listLocationStock) return;
    setLoading(true);
    setError(null);
    try {
      setLocationRows(await port.listLocationStock(search || undefined));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load locations');
    } finally {
      setLoading(false);
    }
  };

  const skipBrowseDebounce = useRef(true);

  useEffect(() => {
    void load();
  }, [port]);

  useEffect(() => {
    if (mode !== 'browse' && mode !== 'locations') return;
    if (skipBrowseDebounce.current) {
      skipBrowseDebounce.current = false;
      return;
    }
    const handle = window.setTimeout(() => {
      if (canLocations) {
        void loadLocations(mode === 'locations' ? locationQuery : query);
        if (mode === 'browse') void load(query);
      } else if (mode === 'browse') {
        void load(query);
      }
    }, 280);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, locationQuery, mode]);

  useEffect(() => {
    if (!canCount && mode === 'count') setMode('browse');
    if (!canTransfer && mode === 'transfer') setMode('browse');
    if (!canLocations && mode === 'locations') setMode('browse');
  }, [canCount, canTransfer, canLocations, mode]);

  useEffect(() => {
    if ((!canTransfer && !canLocations) || !port.listFacilities) return;
    void (async () => {
      try {
        const facs = await port.listFacilities!();
        setFacilities(facs);
        const warehouse = facs.find((f) => f.type === 'WAREHOUSE');
        const store = facs.find((f) => f.type === 'RETAIL_STORE');
        if (warehouse && !fromFacilityId) setFromFacilityId(warehouse.id);
        if (store && !toFacilityId) setToFacilityId(store.id);
        if (port.listTransfers) setTransfers(await port.listTransfers());
      } catch {
        /* transfer UI optional */
      }
    })();
  }, [canTransfer, canLocations, port]);

  useEffect(() => {
    if (mode !== 'transfer' || !fromFacilityId || !port.listStockAtFacility) return;
    void (async () => {
      try {
        const stock = await port.listStockAtFacility!(fromFacilityId, undefined, {
          forceRefresh: true,
        });
        setTransferStock(stock.filter((s) => s.quantityOnHand > 0));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load source stock');
      }
    })();
  }, [mode, fromFacilityId, port]);

  const transferLot = useMemo(
    () => transferStock.find((s) => s.lotId === transferLotId) ?? null,
    [transferStock, transferLotId],
  );

  const submitTransfer = async (): Promise<void> => {
    if (!port.createTransfer || !transferLot) return;
    const quantity = Number(transferQty);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setError('Enter a transfer quantity greater than 0');
      return;
    }
    if (!fromFacilityId || !toFacilityId || fromFacilityId === toFacilityId) {
      setError('Choose different from/to facilities');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await port.createTransfer({
        fromFacilityId,
        toFacilityId,
        productId: transferLot.productId,
        lotId: transferLot.lotId,
        quantity,
        remark: transferRemark.trim() || undefined,
      });
      setInfo(`Transferred ${quantity} of ${transferLot.productName} to store.`);
      setTransferLotId('');
      setTransferQty('1');
      setTransferRemark('');
      if (port.listTransfers) setTransfers(await port.listTransfers());
      const stock = await port.listStockAtFacility?.(fromFacilityId);
      if (stock) setTransferStock(stock.filter((s) => s.quantityOnHand > 0));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transfer failed');
    } finally {
      setBusy(false);
    }
  };

  const openLocationAction = (row: MartLocationStockRow, action: LocationAction): void => {
    const max = action === 'put' ? row.warehouseQty : row.storeQty;
    if (max <= 0) {
      setError(
        action === 'put'
          ? 'No warehouse qty to put on shelf'
          : 'No store qty to return to warehouse',
      );
      return;
    }
    setLocationAction({ row, action });
    setLocationQty(String(Math.min(max, max >= 20 ? 20 : max)));
    setError(null);
    setInfo(null);
  };

  const submitLocationAction = async (): Promise<void> => {
    if (!port.createTransfer || !locationAction) return;
    const { row, action } = locationAction;
    const quantity = Number(locationQty);
    const max = action === 'put' ? row.warehouseQty : row.storeQty;
    const fromId =
      action === 'put' ? row.warehouseFacilityId : row.storeFacilityId;
    const toId = action === 'put' ? row.storeFacilityId : row.warehouseFacilityId;
    if (!fromId || !toId) {
      setError('Warehouse and store facilities are required');
      return;
    }
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > max) {
      setError(`Enter a quantity between 1 and ${max}`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await port.createTransfer({
        fromFacilityId: fromId,
        toFacilityId: toId,
        productId: row.productId,
        lotId: row.lotId,
        quantity,
        remark: action === 'put' ? 'Put on shelf' : 'Return to warehouse',
      });
      setInfo(
        action === 'put'
          ? `Put ${quantity} of ${row.productName} on store shelf (WH ${row.warehouseQty - quantity} · Store ${row.storeQty + quantity}).`
          : `Returned ${quantity} of ${row.productName} to warehouse (WH ${row.warehouseQty + quantity} · Store ${row.storeQty - quantity}).`,
      );
      setLocationAction(null);
      if (port.listTransfers) setTransfers(await port.listTransfers());
      await loadLocations();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Location move failed');
    } finally {
      setBusy(false);
    }
  };

  const activeColumnFilters = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(columnFilters).map(([key, value]) => [key, value.trim().toLowerCase()]),
      ) as Record<keyof StockColumnFilters, string>,
    [columnFilters],
  );
  const hasColumnFilters = Object.values(columnFilters).some((v) => v.trim());
  const liveQuery = (mode === 'locations' ? locationQuery : query).trim().toLowerCase();

  const locationBrowseRows = useMemo(() => {
    const filtered = locationRows.filter((row) => {
      const sale = sellPrice(row.mrp, row.saleRate);
      const fields = {
        product: `${row.productName} ${row.sku}`,
        lot: `${row.lotBarcode} ${row.batchNumber}`,
        warehouse: String(row.warehouseQty),
        store: String(row.storeQty),
        total: String(row.totalQty),
        location: placeLabel(row.warehouseQty, row.storeQty),
        qty: String(row.totalQty),
        lastSold: formatLastInvoice(row.lastSoldAt),
        mrp: String(row.mrp),
        sale: String(sale),
        expiry: row.expiryDate ? String(row.expiryDate).slice(0, 10) : '',
      };
      if (liveQuery) {
        const hay = Object.values(fields).join(' ').toLowerCase();
        if (!hay.includes(liveQuery)) return false;
      }
      for (const key of Object.keys(activeColumnFilters) as Array<keyof StockColumnFilters>) {
        const needle = activeColumnFilters[key];
        if (!needle) continue;
        if (!String(fields[key] ?? '').toLowerCase().includes(needle)) return false;
      }
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sortKey === 'warehouse') return compareSortable(a.warehouseQty, b.warehouseQty, sortDir);
      if (sortKey === 'store') return compareSortable(a.storeQty, b.storeQty, sortDir);
      if (sortKey === 'total' || sortKey === 'qty') return compareSortable(a.totalQty, b.totalQty, sortDir);
      if (sortKey === 'mrp') return compareSortable(a.mrp, b.mrp, sortDir);
      if (sortKey === 'sale') {
        return compareSortable(sellPrice(a.mrp, a.saleRate), sellPrice(b.mrp, b.saleRate), sortDir);
      }
      if (sortKey === 'lastSold') {
        const at = a.lastSoldAt ? new Date(a.lastSoldAt).getTime() : 0;
        const bt = b.lastSoldAt ? new Date(b.lastSoldAt).getTime() : 0;
        return compareSortable(at, bt, sortDir);
      }
      if (sortKey === 'expiry') {
        return compareSortable(
          a.expiryDate ? String(a.expiryDate).slice(0, 10) : '',
          b.expiryDate ? String(b.expiryDate).slice(0, 10) : '',
          sortDir,
        );
      }
      if (sortKey === 'lot') {
        return compareSortable(a.lotBarcode || a.batchNumber || '', b.lotBarcode || b.batchNumber || '', sortDir);
      }
      if (sortKey === 'location') {
        return compareSortable(placeLabel(a.warehouseQty, a.storeQty), placeLabel(b.warehouseQty, b.storeQty), sortDir);
      }
      return compareSortable(a.productName, b.productName, sortDir);
    });
  }, [locationRows, liveQuery, activeColumnFilters, sortKey, sortDir]);

  const browseRows = useMemo(() => {
    const filtered = rows.filter((row) => {
      const sale = sellPrice(row.mrp, row.saleRate);
      const fields = {
        product: `${row.productName} ${row.sku}`,
        lot: `${row.lotBarcode} ${row.batchNumber}`,
        warehouse: '',
        store: '',
        total: String(row.quantityOnHand),
        location: row.aisleShelfLocation?.trim() || '',
        qty: String(row.quantityOnHand),
        lastSold: formatLastInvoice(row.lastSoldAt),
        mrp: String(row.mrp),
        sale: String(sale),
        expiry: String(row.expiryDate).slice(0, 10),
      };
      if (liveQuery) {
        const hay = Object.values(fields).join(' ').toLowerCase();
        if (!hay.includes(liveQuery)) return false;
      }
      for (const key of Object.keys(activeColumnFilters) as Array<keyof StockColumnFilters>) {
        const needle = activeColumnFilters[key];
        if (!needle) continue;
        if (!String(fields[key] ?? '').toLowerCase().includes(needle)) return false;
      }
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sortKey === 'qty' || sortKey === 'total') {
        return compareSortable(a.quantityOnHand, b.quantityOnHand, sortDir);
      }
      if (sortKey === 'mrp') return compareSortable(a.mrp, b.mrp, sortDir);
      if (sortKey === 'sale') {
        return compareSortable(sellPrice(a.mrp, a.saleRate), sellPrice(b.mrp, b.saleRate), sortDir);
      }
      if (sortKey === 'lastSold') {
        const at = a.lastSoldAt ? new Date(a.lastSoldAt).getTime() : 0;
        const bt = b.lastSoldAt ? new Date(b.lastSoldAt).getTime() : 0;
        return compareSortable(at, bt, sortDir);
      }
      if (sortKey === 'expiry') {
        return compareSortable(String(a.expiryDate).slice(0, 10), String(b.expiryDate).slice(0, 10), sortDir);
      }
      if (sortKey === 'lot') {
        return compareSortable(a.lotBarcode || a.batchNumber || '', b.lotBarcode || b.batchNumber || '', sortDir);
      }
      if (sortKey === 'location') {
        return compareSortable(a.aisleShelfLocation ?? '', b.aisleShelfLocation ?? '', sortDir);
      }
      return compareSortable(a.productName, b.productName, sortDir);
    });
  }, [rows, liveQuery, activeColumnFilters, sortKey, sortDir]);

  const toggleSort = (key: string): void => {
    const next = nextSortState(
      sortKey,
      sortDir,
      key as StockSortKey,
      key === 'qty' ||
        key === 'total' ||
        key === 'warehouse' ||
        key === 'store' ||
        key === 'mrp' ||
        key === 'sale' ||
        key === 'lastSold'
        ? 'desc'
        : 'asc',
    );
    setSortKey(next.key);
    setSortDir(next.dir);
  };

  const setColumnFilter = <K extends keyof StockColumnFilters>(key: K, value: string): void => {
    setColumnFilters((prev) => ({ ...prev, [key]: value }));
  };

  const openFixFromLocation = (row: MartLocationStockRow): void => {
    const match =
      rows.find((r) => r.lotId === row.lotId && row.storeFacilityId && r.facilityId === row.storeFacilityId) ||
      rows.find((r) => r.lotId === row.lotId && row.warehouseFacilityId && r.facilityId === row.warehouseFacilityId) ||
      rows.find((r) => r.lotId === row.lotId);
    if (!match) {
      setError('Refresh stock, then try Fix qty again for this lot');
      return;
    }
    setSelected(match);
    setQty(String(match.quantityOnHand));
    setInfo(
      `Fixing ${match.facilityId === row.storeFacilityId ? 'Mart' : match.facilityId === row.warehouseFacilityId ? 'Warehouse' : 'facility'} qty (system ${match.quantityOnHand}).`,
    );
    setLocationAction(null);
  };

  const openCounts = useMemo(
    () => sessions.filter((s) => s.status === 'IN_PROGRESS'),
    [sessions],
  );

  const countStats = useMemo(() => {
    if (!stocktake) return { total: 0, counted: 0, mismatch: 0, pending: 0 };
    let counted = 0;
    let mismatch = 0;
    for (const line of stocktake.lines) {
      if (line.countedQty == null) continue;
      counted += 1;
      if (line.countedQty !== line.expectedQty) mismatch += 1;
    }
    return {
      total: stocktake.lines.length,
      counted,
      mismatch,
      pending: stocktake.lines.length - counted,
    };
  }, [stocktake]);

  const visibleLines = useMemo(() => {
    if (!stocktake) return [];
    const q = countQuery.trim().toLowerCase();
    return stocktake.lines.filter((line) => {
      if (countFilter === 'pending' && line.countedQty != null) return false;
      if (
        countFilter === 'mismatch' &&
        !(line.countedQty != null && line.countedQty !== line.expectedQty)
      ) {
        return false;
      }
      if (!q) return true;
      const hay = `${line.productName ?? ''} ${line.batchNumber ?? ''} ${line.productId}`.toLowerCase();
      return hay.includes(q);
    });
  }, [stocktake, countQuery, countFilter]);

  const startStocktake = async (): Promise<void> => {
    if (!port.startStocktake) {
      setError('Physical count is not available on this connection');
      return;
    }
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const session = await port.startStocktake('Physical count');
      setStocktake(session);
      setSessions(await (port.listStocktakes?.() ?? Promise.resolve([])));
      setMode('count');
      setCountFilter('all');
      setCountQuery('');
      setInfo('Count started. Enter the quantity you see on the shelf for each item.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start physical count');
    } finally {
      setBusy(false);
    }
  };

  const openStocktake = async (sessionId: string): Promise<void> => {
    if (!port.getStocktake) return;
    setBusy(true);
    setError(null);
    try {
      const session = await port.getStocktake(sessionId);
      setStocktake(session);
      setMode('count');
      setInfo(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open physical count');
    } finally {
      setBusy(false);
    }
  };

  const saveCount = async (lotId: string, countedQty: number): Promise<void> => {
    if (!port.updateStocktakeCount || !stocktake) return;
    try {
      setStocktake(
        await port.updateStocktakeCount({
          sessionId: stocktake.id,
          lotId,
          countedQty,
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save shelf count');
    }
  };

  const commit = async (): Promise<void> => {
    if (!port.commitStocktake || !stocktake) return;
    if (countStats.pending > 0) {
      const ok = window.confirm(
        `${countStats.pending} item(s) still have no shelf count.\n\nSave counted items only? Uncounted items will keep their current system quantity.`,
      );
      if (!ok) return;
    } else {
      const ok = window.confirm(
        countStats.mismatch > 0
          ? `Update stock for ${countStats.mismatch} item(s) where shelf count differs from system qty?`
          : 'All counts match system qty. Mark this count as saved?',
      );
      if (!ok) return;
    }
    setBusy(true);
    setError(null);
    try {
      const done = await port.commitStocktake(stocktake.id);
      setStocktake(done);
      setInfo('Physical count saved. Stock quantities are updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save counts to stock');
    } finally {
      setBusy(false);
    }
  };

  const cancelCount = async (): Promise<void> => {
    if (!port.cancelStocktake || !stocktake) return;
    const ok = window.confirm(
      'Cancel this physical count? Entered shelf counts will be discarded and stock will not change.',
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const cancelled = await port.cancelStocktake(stocktake.id);
      setStocktake(cancelled);
      setInfo('Physical count cancelled. Stock was not changed.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel count');
    } finally {
      setBusy(false);
    }
  };

  const dumpStock = async (): Promise<void> => {
    if (!selected) return;
    const quantity = Number(qty) || 1;
    const ok = window.confirm(
      `Remove ${quantity} unit(s) of "${selected.productName}" from stock?\n\nUse this for damaged / expired / dumped goods.`,
    );
    if (!ok) return;
    try {
      await port.dumpStock({
        productId: selected.productId,
        lotId: selected.lotId,
        quantity,
      });
      setSelected(null);
      setInfo(`Removed ${quantity} from ${selected.productName}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove stock');
    }
  };

  const setExactQty = async (): Promise<void> => {
    if (!selected) return;
    const newQuantity = Number(qty);
    if (!Number.isFinite(newQuantity) || newQuantity < 0) {
      setError('Enter a valid quantity (0 or more)');
      return;
    }
    const ok = window.confirm(
      `Set "${selected.productName}" stock to exactly ${newQuantity}?\n\nCurrent system qty: ${selected.quantityOnHand}`,
    );
    if (!ok) return;
    try {
      await port.correctStock({
        productId: selected.productId,
        lotId: selected.lotId,
        newQuantity,
      });
      setSelected(null);
      setInfo(`Set ${selected.productName} to ${newQuantity}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set quantity');
    }
  };

  return (
    <div className="mart-page stock-page mart-page--fill">
      <div className="mart-page-head stock-head">
        <h2>Stock</h2>
        <div className="stock-search">
          {mode === 'browse' || mode === 'locations' ? (
            <>
              <input
                className="mart-input"
                value={mode === 'locations' ? locationQuery : query}
                onChange={(e) =>
                  mode === 'locations' ? setLocationQuery(e.target.value) : setQuery(e.target.value)
                }
                placeholder="Search as you type — product, barcode, lot"
                aria-label="Search stock"
              />
              {(mode === 'browse' ? query.trim() || hasColumnFilters : locationQuery.trim()) ? (
                <button
                  type="button"
                  className="mart-btn mart-btn--ghost mart-btn--sm"
                  onClick={() => {
                    if (mode === 'locations') {
                      setLocationQuery('');
                      void loadLocations('');
                    } else {
                      setQuery('');
                      setColumnFilters(EMPTY_STOCK_FILTERS);
                    }
                  }}
                >
                  Clear
                </button>
              ) : null}
            </>
          ) : null}
          <button
            type="button"
            className="mart-btn mart-btn--ghost mart-btn--sm"
            disabled={loading}
            onClick={() => {
              if (mode === 'locations') void loadLocations(locationQuery);
              else void load(query, true);
            }}
          >
            {loading ? '…' : 'Refresh'}
          </button>
        </div>
      </div>

      <div className="stock-modes" role="tablist" aria-label="Stock views">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'browse'}
          className={`stock-mode ${mode === 'browse' ? 'is-active' : ''}`}
          onClick={() => {
            setMode('browse');
            setInfo(null);
            setLocationAction(null);
            if (canLocations) void loadLocations(query);
          }}
        >
          <span>View stock</span>
          <strong>{canLocations ? locationRows.length : rows.length}</strong>
          <em>{canLocations ? 'Warehouse + Mart qty · sort & filter' : 'Browse lots · fix one item'}</em>
        </button>
        {canLocations ? (
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'locations'}
            className={`stock-mode ${mode === 'locations' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('locations');
              setSelected(null);
              setInfo(null);
              void loadLocations();
            }}
          >
            <span>Move stock</span>
            <strong>{locationRows.length}</strong>
            <em>Put on shelf · return to warehouse</em>
          </button>
        ) : null}
        {canCount ? (
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'count'}
            className={`stock-mode ${mode === 'count' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('count');
              setSelected(null);
              setInfo(null);
              setLocationAction(null);
            }}
          >
            <span>Physical count</span>
            <strong>{openCounts.length}</strong>
            <em>Count shelves · update many items</em>
          </button>
        ) : null}
        {canTransfer ? (
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'transfer'}
            className={`stock-mode ${mode === 'transfer' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('transfer');
              setSelected(null);
              setInfo(null);
              setLocationAction(null);
            }}
          >
            <span>Transfer</span>
            <strong>{transfers.length}</strong>
            <em>Warehouse → store packs</em>
          </button>
        ) : null}
      </div>

      {error ? <p className="mart-error">{error}</p> : null}
      {info ? <p className="stock-info">{info}</p> : null}

      {mode === 'locations' || (mode === 'browse' && canLocations) ? (
        <div className="stock-panel">
          <p className="stock-hint stock-hint--block">
            Each lot can sit in <strong>Warehouse</strong> (back stock) and <strong>Mart</strong> (shelf /
            POS). Qty below is split so you always see how much is where — and the true total.
          </p>

          {locationAction ? (
            <div className="stock-adjust" role="region" aria-label="Move between locations">
              <div className="stock-adjust__copy">
                <strong>
                  {locationAction.action === 'put' ? 'Put on shelf' : 'Return to warehouse'} —{' '}
                  {locationAction.row.productName}
                </strong>
                <span className="mart-muted">
                  Warehouse {locationAction.row.warehouseQty} · Mart {locationAction.row.storeQty} · Lot{' '}
                  {locationAction.row.lotBarcode || locationAction.row.batchNumber}
                </span>
              </div>
              <label className="stock-adjust__qty">
                Quantity
                <input
                  className="mart-input"
                  value={locationQty}
                  onChange={(e) => setLocationQty(e.target.value)}
                  inputMode="numeric"
                  type="number"
                  min={1}
                  max={
                    locationAction.action === 'put'
                      ? locationAction.row.warehouseQty
                      : locationAction.row.storeQty
                  }
                />
              </label>
              <div className="stock-adjust__actions">
                <button
                  type="button"
                  className="mart-btn"
                  disabled={busy}
                  onClick={() => void submitLocationAction()}
                >
                  {busy
                    ? 'Moving…'
                    : locationAction.action === 'put'
                      ? 'Confirm put on shelf'
                      : 'Confirm return to warehouse'}
                </button>
                <button
                  type="button"
                  className="mart-btn mart-btn--ghost"
                  onClick={() => setLocationAction(null)}
                >
                  Close
                </button>
              </div>
            </div>
          ) : null}

          {selected && mode === 'browse' ? (
            <div className="stock-adjust" role="region" aria-label="Adjust quantity">
              <div className="stock-adjust__copy">
                <strong>{selected.productName}</strong>
                <span className="mart-muted">
                  Current system qty {selected.quantityOnHand}
                  {selected.lotBarcode || selected.batchNumber
                    ? ` · ${selected.lotBarcode || selected.batchNumber}`
                    : ''}
                  {` · MRP ₹${selected.mrp.toFixed(2)} · Sell ₹${sellPrice(selected.mrp, selected.saleRate).toFixed(2)}`}
                </span>
              </div>
              <label className="stock-adjust__qty">
                Quantity
                <input
                  className="mart-input"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  inputMode="numeric"
                  min={0}
                  type="number"
                />
              </label>
              <div className="stock-adjust__actions">
                <button type="button" className="mart-btn mart-btn--danger" onClick={() => void dumpStock()}>
                  Remove / dump qty
                </button>
                <button type="button" className="mart-btn" onClick={() => void setExactQty()}>
                  Set exact qty
                </button>
                <button type="button" className="mart-btn mart-btn--ghost" onClick={() => setSelected(null)}>
                  Close
                </button>
              </div>
            </div>
          ) : null}

          {loading && locationRows.length === 0 ? (
            <MartLoader label="Loading stock locations…" />
          ) : (
            <div className="mart-table-wrap stock-table-wrap">
              <table className="mart-table stock-loc-table">
                <thead>
                  <tr>
                    <SortableTh label="Product" sortKey="product" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="Lot" sortKey="lot" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="Place" sortKey="location" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="Warehouse" sortKey="warehouse" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="Mart" sortKey="store" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="Total" sortKey="total" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="MRP" sortKey="mrp" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="Sell" sortKey="sale" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <th>Actions</th>
                  </tr>
                  <tr className="mart-col-filters">
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter product"
                        value={columnFilters.product}
                        onChange={(e) => setColumnFilter('product', e.target.value)}
                        aria-label="Filter by product"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter lot"
                        value={columnFilters.lot}
                        onChange={(e) => setColumnFilter('lot', e.target.value)}
                        aria-label="Filter by lot"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="warehouse / mart"
                        value={columnFilters.location}
                        onChange={(e) => setColumnFilter('location', e.target.value)}
                        aria-label="Filter by place"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter WH qty"
                        value={columnFilters.warehouse}
                        onChange={(e) => setColumnFilter('warehouse', e.target.value)}
                        aria-label="Filter warehouse qty"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter mart qty"
                        value={columnFilters.store}
                        onChange={(e) => setColumnFilter('store', e.target.value)}
                        aria-label="Filter mart qty"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter total"
                        value={columnFilters.total}
                        onChange={(e) => setColumnFilter('total', e.target.value)}
                        aria-label="Filter total qty"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter MRP"
                        value={columnFilters.mrp}
                        onChange={(e) => setColumnFilter('mrp', e.target.value)}
                        aria-label="Filter MRP"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter sell"
                        value={columnFilters.sale}
                        onChange={(e) => setColumnFilter('sale', e.target.value)}
                        aria-label="Filter sell price"
                      />
                    </th>
                    <th aria-hidden />
                  </tr>
                </thead>
                <tbody>
                  {locationBrowseRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="mart-muted">
                        {liveQuery || hasColumnFilters
                          ? 'No stock matches this search'
                          : 'No stock across warehouse/mart. Receive purchases into Warehouse first.'}
                      </td>
                    </tr>
                  ) : (
                    locationBrowseRows.map((row) => {
                      const place = placeLabel(row.warehouseQty, row.storeQty);
                      const whShare =
                        row.totalQty > 0 ? Math.round((row.warehouseQty / row.totalQty) * 100) : 0;
                      const sale = sellPrice(row.mrp, row.saleRate);
                      return (
                        <tr key={row.lotId}>
                          <td data-label="Product">
                            <div className="stock-name">
                              {row.productName}
                              {row.sku ? <span>{row.sku}</span> : null}
                            </div>
                          </td>
                          <td data-label="Lot">{row.lotBarcode || row.batchNumber || '—'}</td>
                          <td data-label="Place">
                            <span
                              className={`stock-place ${
                                row.warehouseQty > 0 && row.storeQty > 0
                                  ? 'stock-place--both'
                                  : row.warehouseQty > 0
                                    ? 'stock-place--wh'
                                    : 'stock-place--mart'
                              }`}
                            >
                              {place}
                            </span>
                          </td>
                          <td data-label="Warehouse">
                            <div className="stock-qtycell">
                              <strong className={row.warehouseQty > 0 ? undefined : 'mart-muted'}>
                                {row.warehouseQty}
                              </strong>
                              <span className="mart-muted">back stock</span>
                            </div>
                          </td>
                          <td data-label="Mart">
                            <div className="stock-qtycell">
                              <strong className={row.storeQty > 0 ? undefined : 'mart-muted'}>
                                {row.storeQty}
                              </strong>
                              <span className="mart-muted">
                                {row.aisleShelfLocation?.trim() || 'shelf / POS'}
                              </span>
                            </div>
                          </td>
                          <td data-label="Total">
                            <div className="stock-total">
                              <strong>{row.totalQty}</strong>
                              {row.totalQty > 0 ? (
                                <div className="stock-splitbar" title={`Warehouse ${whShare}% · Mart ${100 - whShare}%`}>
                                  <span style={{ width: `${whShare}%` }} />
                                  <span style={{ width: `${100 - whShare}%` }} />
                                </div>
                              ) : null}
                            </div>
                          </td>
                          <td data-label="MRP">₹{Number(row.mrp || 0).toFixed(2)}</td>
                          <td data-label="Sell">₹{sale.toFixed(2)}</td>
                          <td data-label="Actions">
                            <div className="stock-row-actions">
                              <button
                                type="button"
                                className="mart-btn mart-btn--sm"
                                disabled={row.warehouseQty <= 0 || busy}
                                onClick={() => openLocationAction(row, 'put')}
                              >
                                Put on shelf
                              </button>
                              <button
                                type="button"
                                className="mart-btn mart-btn--ghost mart-btn--sm"
                                disabled={row.storeQty <= 0 || busy}
                                onClick={() => openLocationAction(row, 'return')}
                              >
                                Return to WH
                              </button>
                              {mode === 'browse' ? (
                                <button
                                  type="button"
                                  className="mart-btn mart-btn--ghost mart-btn--sm"
                                  onClick={() => openFixFromLocation(row)}
                                >
                                  Fix qty
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : mode === 'transfer' ? (
        <div className="stock-panel stock-panel--scroll" style={{ display: 'grid', gap: 12, maxWidth: 720 }}>
          <p className="stock-hint stock-hint--block">
            Move packed lots from warehouse to retail store. Same barcode/lot — stock location changes.
          </p>
          <label>
            From facility
            <select
              className="mart-input"
              value={fromFacilityId}
              onChange={(e) => {
                setFromFacilityId(e.target.value);
                setTransferLotId('');
              }}
            >
              <option value="">Select…</option>
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.type})
                </option>
              ))}
            </select>
          </label>
          <label>
            To facility
            <select
              className="mart-input"
              value={toFacilityId}
              onChange={(e) => setToFacilityId(e.target.value)}
            >
              <option value="">Select…</option>
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.type})
                </option>
              ))}
            </select>
          </label>
          <label>
            Lot to transfer
            <select
              className="mart-input"
              value={transferLotId}
              onChange={(e) => {
                setTransferLotId(e.target.value);
                const lot = transferStock.find((s) => s.lotId === e.target.value);
                if (lot) setTransferQty(String(Math.min(lot.quantityOnHand, Number(transferQty) || 1)));
              }}
            >
              <option value="">Select lot…</option>
              {transferStock.map((s) => (
                <option key={s.lotId} value={s.lotId}>
                  {s.productName} · {s.lotBarcode} · qty {s.quantityOnHand}
                  {s.productKind ? ` · ${s.productKind}` : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            Quantity
            <input
              className="mart-input"
              type="number"
              min={0}
              step="any"
              value={transferQty}
              onChange={(e) => setTransferQty(e.target.value)}
            />
          </label>
          <label>
            Remark
            <input
              className="mart-input"
              value={transferRemark}
              onChange={(e) => setTransferRemark(e.target.value)}
              placeholder="Optional"
            />
          </label>
          <button
            type="button"
            className="mart-btn"
            disabled={busy || !transferLot}
            onClick={() => void submitTransfer()}
          >
            {busy ? 'Transferring…' : 'Transfer stock'}
          </button>

          <h3>Recent transfers</h3>
          {transfers.length === 0 ? (
            <p className="mart-muted">No transfers yet.</p>
          ) : (
            <div className="mart-table-wrap">
              <table className="mart-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Qty</th>
                    <th>Status</th>
                    <th>Remark</th>
                  </tr>
                </thead>
                <tbody>
                  {transfers.slice(0, 30).map((t) => (
                    <tr key={t.id}>
                      <td>{formatWhen(t.createdAt)}</td>
                      <td>{t.quantity}</td>
                      <td>{t.status}</td>
                      <td>{t.remark ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : mode === 'browse' ? (
        <div className="stock-panel">
          {selected ? (
            <div className="stock-adjust" role="region" aria-label="Fix one item">
              <div className="stock-adjust__copy">
                <strong>{selected.productName}</strong>
                <span className="mart-muted">
                  Lot {selected.lotBarcode || selected.batchNumber || '—'} · System qty{' '}
                  {selected.quantityOnHand}
                  {' · MRP ₹'}
                  {selected.mrp.toFixed(2)}
                  {' · Sell ₹'}
                  {sellPrice(selected.mrp, selected.saleRate).toFixed(2)}
                  {' · Where seen '}
                  {selected.aisleShelfLocation?.trim() ? selected.aisleShelfLocation : '—'}
                  {' · Last invoice '}
                  {formatLastInvoice(selected.lastSoldAt)}
                </span>
              </div>
              <label className="stock-adjust__qty">
                Quantity
                <input
                  className="mart-input"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  inputMode="numeric"
                  min={0}
                  type="number"
                />
              </label>
              <div className="stock-adjust__actions">
                <button type="button" className="mart-btn mart-btn--danger" onClick={() => void dumpStock()}>
                  Remove / dump qty
                </button>
                <button type="button" className="mart-btn" onClick={() => void setExactQty()}>
                  Set exact qty
                </button>
                <button
                  type="button"
                  className="mart-btn mart-btn--ghost"
                  onClick={() => setSelected(null)}
                >
                  Close
                </button>
              </div>
              <p className="stock-hint">
                <strong>Remove / dump</strong> subtracts the number you enter (damage, expiry).{' '}
                <strong>Set exact qty</strong> replaces system qty with the number you enter. For a full
                shelf check of many items, use Physical count.
              </p>
            </div>
          ) : null}

          {loading && rows.length === 0 ? (
            <MartLoader label="Loading stock…" />
          ) : (
            <div className="mart-table-wrap stock-table-wrap">
              <table className="mart-table">
                <thead>
                  <tr>
                    <SortableTh label="Product" sortKey="product" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="Lot / batch" sortKey="lot" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="Where seen" sortKey="location" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="System qty" sortKey="qty" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="Last invoice" sortKey="lastSold" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="MRP" sortKey="mrp" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="Sell" sortKey="sale" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="Expiry" sortKey="expiry" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <th></th>
                  </tr>
                  <tr className="mart-col-filters">
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter product"
                        value={columnFilters.product}
                        onChange={(e) => setColumnFilter('product', e.target.value)}
                        aria-label="Filter by product"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter lot"
                        value={columnFilters.lot}
                        onChange={(e) => setColumnFilter('lot', e.target.value)}
                        aria-label="Filter by lot"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter location"
                        value={columnFilters.location}
                        onChange={(e) => setColumnFilter('location', e.target.value)}
                        aria-label="Filter by location"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter qty"
                        value={columnFilters.qty}
                        onChange={(e) => setColumnFilter('qty', e.target.value)}
                        aria-label="Filter by qty"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter last sold"
                        value={columnFilters.lastSold}
                        onChange={(e) => setColumnFilter('lastSold', e.target.value)}
                        aria-label="Filter by last invoice"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter MRP"
                        value={columnFilters.mrp}
                        onChange={(e) => setColumnFilter('mrp', e.target.value)}
                        aria-label="Filter by MRP"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter sell"
                        value={columnFilters.sale}
                        onChange={(e) => setColumnFilter('sale', e.target.value)}
                        aria-label="Filter by sell price"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter expiry"
                        value={columnFilters.expiry}
                        onChange={(e) => setColumnFilter('expiry', e.target.value)}
                        aria-label="Filter by expiry"
                      />
                    </th>
                    <th aria-hidden />
                  </tr>
                </thead>
                <tbody>
                  {browseRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="mart-muted">
                        {query.trim() || hasColumnFilters ? 'No stock rows match this search' : 'No stock rows found.'}
                      </td>
                    </tr>
                  ) : (
                    browseRows.map((row) => (
                      <tr key={`${row.lotId}-${row.facilityId}`}>
                        <td>
                          <div className="stock-name">
                            {row.productName}
                            {row.sku ? <span>{row.sku}</span> : null}
                          </div>
                        </td>
                        <td>{row.lotBarcode || row.batchNumber || '—'}</td>
                        <td>{row.aisleShelfLocation?.trim() ? row.aisleShelfLocation : '—'}</td>
                        <td>{row.quantityOnHand}</td>
                        <td className={!row.lastSoldAt ? 'mart-muted' : undefined}>
                          {formatLastInvoice(row.lastSoldAt)}
                        </td>
                        <td>₹{row.mrp.toFixed(2)}</td>
                        <td>₹{sellPrice(row.mrp, row.saleRate).toFixed(2)}</td>
                        <td>{formatDateDisplay(row.expiryDate)}</td>
                        <td>
                          <button
                            type="button"
                            className="mart-btn mart-btn--ghost mart-btn--sm"
                            onClick={() => {
                              setSelected(row);
                              setQty(String(row.quantityOnHand));
                              setInfo(null);
                            }}
                          >
                            Fix qty
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="stock-panel">
          <div className="stock-count-bar">
            <div className="stock-count-bar__actions">
              <button
                type="button"
                className="mart-btn"
                onClick={() => void startStocktake()}
                disabled={busy}
              >
                Start new count
              </button>
              {sessions.length > 0 ? (
                <label className="stock-count-open">
                  Open saved count
                  <select
                    className="mart-select"
                    value={stocktake?.id ?? ''}
                    onChange={(e) => {
                      const id = e.target.value;
                      if (id) void openStocktake(id);
                      else setStocktake(null);
                    }}
                  >
                    <option value="">Choose…</option>
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {statusLabel(s.status)} · {formatWhen(s.createdAt)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>

            {stocktake ? (
              <div className="stock-count-status">
                <span className={statusClass(stocktake.status)}>{statusLabel(stocktake.status)}</span>
                <span className="stock-count-progress">
                  Counted {countStats.counted}/{countStats.total}
                  {countStats.mismatch > 0 ? ` · ${countStats.mismatch} differ` : ''}
                </span>
                {stocktake.status === 'IN_PROGRESS' ? (
                  <div className="stock-count-status__btns">
                    <button
                      type="button"
                      className="mart-btn"
                      onClick={() => void commit()}
                      disabled={busy || countStats.counted === 0}
                    >
                      Save counts to stock
                    </button>
                    {port.cancelStocktake ? (
                      <button
                        type="button"
                        className="mart-btn mart-btn--ghost"
                        onClick={() => void cancelCount()}
                        disabled={busy}
                      >
                        Cancel count
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="stock-hint stock-hint--block">
                Physical count = walk the shelves and type what you see. System qty is frozen when you
                start. After you finish, tap <strong>Save counts to stock</strong> to update inventory.
              </p>
            )}
          </div>

          {stocktake ? (
            <>
              <div className="mart-toolbar stock-count-filters">
                <input
                  className="mart-input"
                  value={countQuery}
                  onChange={(e) => setCountQuery(e.target.value)}
                  placeholder="Filter by product or batch"
                  aria-label="Filter count lines"
                />
                <div className="stock-filter-pills" role="group" aria-label="Count filters">
                  {(
                    [
                      ['all', 'All'],
                      ['pending', `Not counted (${countStats.pending})`],
                      ['mismatch', `Differ (${countStats.mismatch})`],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`stock-filter ${countFilter === id ? 'is-active' : ''}`}
                      onClick={() => setCountFilter(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mart-table-wrap stock-table-wrap">
                <table className="mart-table stock-count-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Batch</th>
                      <th>System qty</th>
                      <th>Shelf count</th>
                      <th>Difference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleLines.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="mart-muted">
                          No items match this filter.
                        </td>
                      </tr>
                    ) : (
                      visibleLines.map((line) => {
                        const counted = line.countedQty;
                        const variance = counted == null ? null : counted - line.expectedQty;
                        const rowClass =
                          counted == null
                            ? 'stock-row--pending'
                            : variance !== 0
                              ? 'stock-row--diff'
                              : 'stock-row--ok';
                        return (
                          <tr key={line.id} className={rowClass}>
                            <td>{line.productName ?? line.productId}</td>
                            <td>{line.batchNumber ?? '—'}</td>
                            <td>{line.expectedQty}</td>
                            <td>
                              {stocktake.status === 'IN_PROGRESS' ? (
                                <input
                                  key={`${line.id}-${counted ?? 'empty'}`}
                                  className="mart-input stock-count-input"
                                  type="number"
                                  min={0}
                                  inputMode="numeric"
                                  defaultValue={counted ?? ''}
                                  placeholder="Type count"
                                  aria-label={`Shelf count for ${line.productName ?? line.productId}`}
                                  onBlur={(e) => {
                                    const value = Number(e.target.value);
                                    if (!Number.isFinite(value) || value < 0) return;
                                    if (counted != null && value === counted) return;
                                    void saveCount(line.lotId, value);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      (e.target as HTMLInputElement).blur();
                                    }
                                  }}
                                />
                              ) : (
                                counted ?? '—'
                              )}
                            </td>
                            <td>
                              {variance == null ? (
                                <span className="mart-muted">—</span>
                              ) : variance === 0 ? (
                                <span className="stock-diff stock-diff--ok">Match</span>
                              ) : (
                                <span
                                  className={`stock-diff ${variance > 0 ? 'stock-diff--up' : 'stock-diff--down'}`}
                                >
                                  {variance > 0 ? `+${variance}` : variance}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : loading ? (
            <MartLoader label="Loading counts…" />
          ) : null}
        </div>
      )}
    </div>
  );
}
