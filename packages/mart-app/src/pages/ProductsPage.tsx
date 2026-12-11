import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { displayCatalogField, displayProductName, getMartLocale, useTranslation } from '@mart/i18n';
import { humanizeThrownError } from '../apiErrors';
import { MartLoader } from '../components/MartLoader';
import { SortableTh, compareSortable, nextSortState, type SortDir } from '../components/SortableTh';
import { useDataPort } from '../context';
import { formatDateDisplay } from '../dateFormat';
import type { MartProduct, MartProductKind } from '../types';

type ViewMode = 'catalog' | 'form';
type ProdSortKey = 'name' | 'kind' | 'sku' | 'barcode' | 'unit' | 'brand' | 'lastSold';

interface ProductColumnFilters {
  name: string;
  kind: string;
  sku: string;
  barcode: string;
  unit: string;
  brand: string;
  lastSold: string;
}

const EMPTY_PRODUCT_FILTERS: ProductColumnFilters = {
  name: '',
  kind: '',
  sku: '',
  barcode: '',
  unit: '',
  brand: '',
  lastSold: '',
};

function formatLastInvoice(value: string | null | undefined): string {
  if (!value) return 'Never billed';
  return formatDateDisplay(value, 'Never billed');
}

function kindLabel(kind: string | undefined): string {
  if (kind === 'BULK') return 'Bulk';
  if (kind === 'PACK') return 'Pack';
  return 'Standard';
}

export function ProductsPage(): JSX.Element {
  const { t } = useTranslation();
  const locale = getMartLocale();
  const port = useDataPort();
  const [allRows, setAllRows] = useState<MartProduct[]>([]);
  const [view, setView] = useState<ViewMode>('catalog');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | MartProductKind>('all');
  const [columnFilters, setColumnFilters] = useState<ProductColumnFilters>(EMPTY_PRODUCT_FILTERS);
  const [sortKey, setSortKey] = useState<ProdSortKey>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [brand, setBrand] = useState('');
  const [productKind, setProductKind] = useState<MartProductKind>('STANDARD');
  const [unit, setUnit] = useState('PCS');
  const [packInputProductId, setPackInputProductId] = useState('');
  const [packInputQtyPerOutput, setPackInputQtyPerOutput] = useState('');
  const [packWastagePercent, setPackWastagePercent] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupHint, setLookupHint] = useState<string | null>(null);

  const isEditing = editingId != null;

  const bulkOptions = useMemo(
    () =>
      allRows.filter(
        (r) =>
          (r.productKind === 'BULK' || r.productKind === 'STANDARD') &&
          r.id !== editingId,
      ),
    [allRows, editingId],
  );

  const productNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of allRows) map.set(row.id, row.name);
    return map;
  }, [allRows]);

  const load = async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      setAllRows(await port.listProducts(''));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [port]);

  const stats = useMemo(() => {
    const bulk = allRows.filter((r) => r.productKind === 'BULK').length;
    const pack = allRows.filter((r) => r.productKind === 'PACK').length;
    return { total: allRows.length, bulk, pack, standard: allRows.length - bulk - pack };
  }, [allRows]);

  const activeColumnFilters = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(columnFilters).map(([key, value]) => [key, value.trim().toLowerCase()]),
      ) as Record<keyof ProductColumnFilters, string>,
    [columnFilters],
  );
  const hasColumnFilters = Object.values(columnFilters).some((v) => v.trim());

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = allRows.filter((row) => {
      if (kindFilter !== 'all' && (row.productKind ?? 'STANDARD') !== kindFilter) return false;
      const fields = {
        name: `${row.name} ${row.nameHi ?? ''} ${row.category ?? ''} ${row.categoryHi ?? ''} ${row.brand ?? ''} ${row.brandHi ?? ''}`,
        kind: kindLabel(row.productKind),
        sku: row.sku,
        barcode: row.baseBarcode,
        unit: row.unit ?? '',
        brand: row.brand ?? '',
        lastSold: formatLastInvoice(row.lastSoldAt),
      };
      if (q) {
        const hay = Object.values(fields).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      for (const key of Object.keys(activeColumnFilters) as Array<keyof ProductColumnFilters>) {
        const needle = activeColumnFilters[key];
        if (!needle) continue;
        if (!fields[key].toLowerCase().includes(needle)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortKey === 'lastSold') {
        const at = a.lastSoldAt ? new Date(a.lastSoldAt).getTime() : 0;
        const bt = b.lastSoldAt ? new Date(b.lastSoldAt).getTime() : 0;
        return compareSortable(at, bt, sortDir);
      }
      if (sortKey === 'kind') {
        return compareSortable(String(a.productKind ?? 'STANDARD'), String(b.productKind ?? 'STANDARD'), sortDir);
      }
      if (sortKey === 'sku') return compareSortable(a.sku, b.sku, sortDir);
      if (sortKey === 'barcode') return compareSortable(a.baseBarcode, b.baseBarcode, sortDir);
      if (sortKey === 'unit') return compareSortable(a.unit ?? '', b.unit ?? '', sortDir);
      if (sortKey === 'brand') return compareSortable(a.brand ?? '', b.brand ?? '', sortDir);
      return compareSortable(a.name, b.name, sortDir);
    });
  }, [allRows, query, kindFilter, activeColumnFilters, sortKey, sortDir]);

  const toggleSort = (key: string): void => {
    const next = nextSortState(
      sortKey,
      sortDir,
      key as ProdSortKey,
      key === 'lastSold' ? 'desc' : 'asc',
    );
    setSortKey(next.key);
    setSortDir(next.dir);
  };

  const setColumnFilter = <K extends keyof ProductColumnFilters>(key: K, value: string): void => {
    setColumnFilters((prev) => ({ ...prev, [key]: value }));
  };

  const lookupBarcode = useCallback(async (): Promise<void> => {
    const code = barcode.trim();
    if (!code || !port.lookupBarcodeProduct) {
      setLookupHint(null);
      return;
    }
    setLookupBusy(true);
    setLookupHint(null);
    setError(null);
    try {
      const result = await port.lookupBarcodeProduct(code);
      if (!result.found) {
        setLookupHint(result.message ?? 'No match — enter name manually.');
        return;
      }
      if (result.name) setName(result.name);
      if (result.sku) setSku(result.sku);
      if (result.brand) setBrand(result.brand);
      setLookupHint(
        result.source === 'local'
          ? result.message ?? 'Already in catalog — edit fields and Save to update.'
          : result.message ??
              'Filled from public database. Confirm name, then Save. Set MRP on Purchases when stocking.',
      );
    } catch (err) {
      setLookupHint(humanizeThrownError(err, 'Barcode lookup failed'));
    } finally {
      setLookupBusy(false);
    }
  }, [barcode, port]);

  const resetForm = (): void => {
    setEditingId(null);
    setName('');
    setSku('');
    setBarcode('');
    setBrand('');
    setProductKind('STANDARD');
    setUnit('PCS');
    setPackInputProductId('');
    setPackInputQtyPerOutput('');
    setPackWastagePercent('0');
    setLookupHint(null);
  };

  const openAdd = (): void => {
    resetForm();
    setError(null);
    setInfo(null);
    setView('form');
  };

  const openEdit = (row: MartProduct): void => {
    setEditingId(row.id);
    setName(row.name);
    setSku(row.sku);
    setBarcode(row.baseBarcode);
    setBrand(row.brand ?? '');
    setProductKind(row.productKind ?? 'STANDARD');
    setUnit(row.unit ?? (row.productKind === 'BULK' ? 'KG' : 'PCS'));
    setPackInputProductId(row.packInputProductId ?? '');
    setPackInputQtyPerOutput(
      row.packInputQtyPerOutput != null ? String(row.packInputQtyPerOutput) : '',
    );
    setPackWastagePercent(String(row.packWastagePercent ?? 0));
    setLookupHint(null);
    setError(null);
    setInfo(null);
    setView('form');
  };

  const closeForm = (): void => {
    resetForm();
    setView('catalog');
  };

  const onSave = async (e?: FormEvent): Promise<void> => {
    e?.preventDefault();
    if (!name.trim()) {
      setError('Product name is required');
      return;
    }
    if (productKind === 'PACK') {
      if (!packInputProductId) {
        setError('Pack products need a bulk input product');
        return;
      }
      const qty = Number(packInputQtyPerOutput);
      if (!Number.isFinite(qty) || qty <= 0) {
        setError('KG per pack must be greater than 0');
        return;
      }
    }
    setSaving(true);
    setError(null);
    try {
      await port.saveProduct({
        id: editingId ?? undefined,
        name: name.trim(),
        sku: sku || barcode || name.slice(0, 32),
        baseBarcode: barcode || `INT-${Date.now().toString(36)}`,
        brand: brand || undefined,
        unit: productKind === 'BULK' ? unit || 'KG' : unit || 'PCS',
        productKind,
        packInputProductId: productKind === 'PACK' ? packInputProductId || null : null,
        packInputQtyPerOutput:
          productKind === 'PACK' ? Number(packInputQtyPerOutput) || null : null,
        packWastagePercent: productKind === 'PACK' ? Number(packWastagePercent) || 0 : 0,
      });
      setInfo(isEditing ? 'Product updated.' : 'Product saved.');
      resetForm();
      await load();
      setView('catalog');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mart-page mod-page mart-page--fill">
      <div className="mod-head">
        <div className="mod-head__title">
          <h2>{t('products.title')}</h2>
          <span className="mod-pill">
            {stats.total} · {stats.standard} std · {stats.bulk} bulk · {stats.pack} pack
          </span>
        </div>
        <div className="mod-modes" role="tablist" aria-label="Products views">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'catalog'}
            className={`mod-mode ${view === 'catalog' ? 'is-active' : ''}`}
            onClick={() => {
              resetForm();
              setView('catalog');
            }}
          >
            Catalog
            <em>{allRows.length}</em>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'form'}
            className={`mod-mode ${view === 'form' ? 'is-active' : ''}`}
            onClick={() => {
              if (view === 'form' && isEditing) return;
              openAdd();
            }}
          >
            {isEditing ? 'Edit product' : 'Add product'}
          </button>
        </div>
      </div>

      {error ? <p className="mart-error">{error}</p> : null}
      {info ? <p className="mod-info">{info}</p> : null}

      {view === 'form' ? (
        <form className="mod-compose" onSubmit={(e) => void onSave(e)}>
          <section className="mod-card">
            <header className="mod-card__head">
              <h3>{isEditing ? 'Edit product' : 'Product details'}</h3>
              <div className="mod-seg" role="group" aria-label="Product kind">
                {(['STANDARD', 'BULK', 'PACK'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={productKind === k ? 'is-active' : ''}
                    onClick={() => {
                      setProductKind(k);
                      if (k === 'BULK') setUnit('KG');
                      if (k === 'PACK' || k === 'STANDARD') setUnit('PCS');
                    }}
                  >
                    {kindLabel(k)}
                  </button>
                ))}
              </div>
            </header>
            <div className="mod-grid mod-grid--4">
              <label className="mart-field mod-span-2">
                <span className="mart-field__label">Name</span>
                <input
                  className="mart-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Product name"
                  required
                />
              </label>
              <label className="mart-field">
                <span className="mart-field__label">SKU</span>
                <input
                  className="mart-input"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="Auto if empty"
                />
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Unit</span>
                <input className="mart-input" value={unit} onChange={(e) => setUnit(e.target.value)} />
              </label>
              <label className="mart-field mod-span-2">
                <span className="mart-field__label">Barcode</span>
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  <input
                    className="mart-input"
                    style={{ flex: 1, minWidth: 0 }}
                    value={barcode}
                    onChange={(e) => {
                      setBarcode(e.target.value);
                      setLookupHint(null);
                    }}
                    onBlur={() => {
                      if (barcode.trim().length >= 8) void lookupBarcode();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void lookupBarcode();
                      }
                    }}
                    placeholder="Scan / type"
                  />
                  <button
                    type="button"
                    className="mart-btn mart-btn--ghost mart-btn--sm"
                    disabled={lookupBusy || !barcode.trim() || !port.lookupBarcodeProduct}
                    onClick={() => void lookupBarcode()}
                  >
                    {lookupBusy ? '…' : 'Lookup'}
                  </button>
                </div>
              </label>
              <label className="mart-field">
                <span className="mart-field__label">Brand</span>
                <input
                  className="mart-input"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="Optional"
                />
              </label>
            </div>
            {lookupHint ? <p className="mart-muted">{lookupHint}</p> : null}
            {productKind === 'PACK' ? (
              <div className="mod-grid mod-grid--3">
                <label className="mart-field mod-span-2">
                  <span className="mart-field__label">Bulk input</span>
                  <select
                    className="mart-select"
                    value={packInputProductId}
                    onChange={(e) => setPackInputProductId(e.target.value)}
                    required
                  >
                    <option value="">Select bulk product…</option>
                    {bulkOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.sku}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="mart-field">
                  <span className="mart-field__label">KG per pack</span>
                  <input
                    className="mart-input"
                    value={packInputQtyPerOutput}
                    onChange={(e) => setPackInputQtyPerOutput(e.target.value)}
                    inputMode="decimal"
                    placeholder="0.5"
                    required
                  />
                </label>
                <label className="mart-field">
                  <span className="mart-field__label">Wastage %</span>
                  <input
                    className="mart-input"
                    value={packWastagePercent}
                    onChange={(e) => setPackWastagePercent(e.target.value)}
                    inputMode="decimal"
                  />
                </label>
              </div>
            ) : null}
            <p className="mod-hint">
              Bulk = warehouse raw (KG). Pack = sellable barcode packs with a recipe from bulk.
              {isEditing
                ? ' Switch Kind to Pack to attach a bulk recipe on an existing item.'
                : null}
            </p>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              <button type="submit" className="mart-btn" disabled={saving}>
                {saving ? 'Saving…' : isEditing ? 'Update product' : 'Save product'}
              </button>
              <button type="button" className="mart-btn mart-btn--ghost" onClick={closeForm}>
                Cancel
              </button>
            </div>
          </section>
        </form>
      ) : (
        <div className="purchases-history" style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', minHeight: 0, flex: 1 }}>
          <div className="mod-toolbar">
            <input
              className="mart-input mod-toolbar__search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('stock.searchPlaceholder')}
              aria-label="Search products"
            />
            <select
              className="mart-select"
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as 'all' | MartProductKind)}
              aria-label="Filter kind"
            >
              <option value="all">All kinds</option>
              <option value="STANDARD">Standard</option>
              <option value="BULK">Bulk</option>
              <option value="PACK">Pack</option>
            </select>
            {(query.trim() || hasColumnFilters || kindFilter !== 'all') && (
              <button
                type="button"
                className="mart-btn mart-btn--ghost mart-btn--sm"
                onClick={() => {
                  setQuery('');
                  setKindFilter('all');
                  setColumnFilters(EMPTY_PRODUCT_FILTERS);
                }}
              >
                Clear filters
              </button>
            )}
            <button
              type="button"
              className="mart-btn mart-btn--ghost mart-btn--sm"
              onClick={() => void load()}
              disabled={loading}
            >
              {loading ? '…' : 'Refresh'}
            </button>
          </div>
          <p className="mod-toolbar__meta">
            Showing <strong>{rows.length}</strong> of {allRows.length}
          </p>
          {loading && allRows.length === 0 ? (
            <MartLoader label="Loading products…" />
          ) : (
            <div className="mart-table-wrap mod-table-wrap">
              <table className="mart-table">
                <thead>
                  <tr>
                    <SortableTh label="Name" sortKey="name" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="Kind" sortKey="kind" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="SKU" sortKey="sku" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="Barcode" sortKey="barcode" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh label="Unit" sortKey="unit" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <th>Recipe</th>
                    <SortableTh label="Brand" sortKey="brand" activeKey={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableTh
                      label="Last invoice"
                      sortKey="lastSold"
                      activeKey={sortKey}
                      dir={sortDir}
                      onSort={toggleSort}
                    />
                    <th>Actions</th>
                  </tr>
                  <tr className="mart-col-filters">
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter name"
                        value={columnFilters.name}
                        onChange={(e) => setColumnFilter('name', e.target.value)}
                        aria-label="Filter by name"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter kind"
                        value={columnFilters.kind}
                        onChange={(e) => setColumnFilter('kind', e.target.value)}
                        aria-label="Filter by kind"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter SKU"
                        value={columnFilters.sku}
                        onChange={(e) => setColumnFilter('sku', e.target.value)}
                        aria-label="Filter by SKU"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter barcode"
                        value={columnFilters.barcode}
                        onChange={(e) => setColumnFilter('barcode', e.target.value)}
                        aria-label="Filter by barcode"
                      />
                    </th>
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter unit"
                        value={columnFilters.unit}
                        onChange={(e) => setColumnFilter('unit', e.target.value)}
                        aria-label="Filter by unit"
                      />
                    </th>
                    <th aria-hidden />
                    <th>
                      <input
                        className="mart-input mart-col-filter"
                        placeholder="Filter brand"
                        value={columnFilters.brand}
                        onChange={(e) => setColumnFilter('brand', e.target.value)}
                        aria-label="Filter by brand"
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
                    <th aria-hidden />
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="mart-muted">
                        No products match. Add one or clear filters.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => (
                      <tr key={row.id}>
                        <td data-label="Name" data-span="">
                          {displayProductName(row, locale)}
                        </td>
                        <td data-label="Kind">{kindLabel(row.productKind)}</td>
                        <td data-label="SKU">{row.sku}</td>
                        <td data-label="Barcode">{row.baseBarcode}</td>
                        <td data-label="Unit">
                          {displayCatalogField(row.unit, row.unitHi, locale) || '—'}
                        </td>
                        <td data-label="Recipe">
                          {row.productKind === 'PACK'
                            ? `${
                                row.packInputProductId
                                  ? productNameById.get(row.packInputProductId) ?? 'Bulk'
                                  : 'Bulk'
                              } · ${row.packInputQtyPerOutput ?? '?'} kg +${row.packWastagePercent ?? 0}%`
                            : '—'}
                        </td>
                        <td data-label="Brand">
                          {displayCatalogField(row.brand, row.brandHi, locale) || '—'}
                        </td>
                        <td data-label="Last invoice" className={!row.lastSoldAt ? 'mart-muted' : undefined}>
                          {formatLastInvoice(row.lastSoldAt)}
                        </td>
                        <td data-label="Actions">
                          <button
                            type="button"
                            className="mart-btn mart-btn--ghost mart-btn--sm"
                            onClick={() => openEdit(row)}
                          >
                            Edit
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
      )}
    </div>
  );
}
