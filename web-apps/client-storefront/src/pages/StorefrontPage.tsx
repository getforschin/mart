import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  LanguageSwitcher,
  displayCatalogField,
  displayProductName,
  getMartLocale,
  useTranslation,
  writeCachedLocale,
} from '@mart/i18n';
import { useCart } from '../hooks/useCart';
import {
  checkoutCart,
  searchProductsByName,
  type StorefrontProduct,
} from '../services/storefront';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const;

function formatDateDisplay(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  return `${day} ${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
}

function packLabel(p: StorefrontProduct, locale: 'en' | 'hi'): string {
  const bits = [
    displayCatalogField(p.size, p.sizeHi, locale),
    displayCatalogField(p.unit, p.unitHi, locale),
  ].filter(Boolean);
  return bits.length ? bits.join(' ') : '';
}

function categoryTint(category: string | null): string {
  if (!category) return 'tint-default';
  const key = category.toLowerCase();
  if (key.includes('rice') || key.includes('grain') || key.includes('atta')) return 'tint-grain';
  if (key.includes('oil') || key.includes('ghee')) return 'tint-oil';
  if (key.includes('snack') || key.includes('biscuit')) return 'tint-snack';
  if (key.includes('dairy') || key.includes('milk')) return 'tint-dairy';
  if (key.includes('personal') || key.includes('care')) return 'tint-care';
  return 'tint-default';
}

export function StorefrontPage(): JSX.Element {
  const { t } = useTranslation();
  const locale = getMartLocale();
  const {
    items,
    totals,
    scanError,
    lotSelection,
    scanBarcode,
    selectLot,
    cancelLotSelection,
    removeItem,
    clearCart,
  } = useCart();

  const [searchQuery, setSearchQuery] = useState('');
  const [, setLocaleTick] = useState(0);
  const [searchResults, setSearchResults] = useState<StorefrontProduct[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutMessage, setCheckoutMessage] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const barcodeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    setSearchError(null);
    const timer = window.setTimeout(() => {
      void searchProductsByName(q)
        .then((rows) => {
          if (!cancelled) setSearchResults(rows);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setSearchResults([]);
            setSearchError(err instanceof Error ? err.message : 'Search failed');
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  const handleScanSubmit = (event: FormEvent): void => {
    event.preventDefault();
    if (barcodeInput.trim().length === 0) return;
    void scanBarcode(barcodeInput.trim());
    setBarcodeInput('');
    barcodeRef.current?.focus();
  };

  const handleAddProduct = async (product: StorefrontProduct): Promise<void> => {
    setAddingId(product.id);
    setSearchError(null);
    try {
      await scanBarcode(product.baseBarcode);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Could not add item');
    } finally {
      setAddingId(null);
    }
  };

  const handleCheckout = async (): Promise<void> => {
    setCheckoutError(null);
    setCheckoutMessage(null);
    setCheckingOut(true);
    try {
      const result = await checkoutCart(items, {
        name: customerName.trim() || 'Web customer',
        mobile: customerMobile.trim(),
      });
      clearCart();
      setCheckoutMessage(
        `Order placed ${result.invoiceNumber ?? result.id.slice(0, 8)} · ₹${result.finalPayable.toFixed(2)}`,
      );
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'Checkout failed');
    } finally {
      setCheckingOut(false);
    }
  };

  const cartQty = items.reduce((n, i) => n + i.quantity, 0);

  return (
    <div className="storefront">
      <header className="storefront__header">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <p className="brand">CNP Mart</p>
            <h1>{t('storefront.shop')}</h1>
            <p>{t('storefront.searchProducts')}</p>
          </div>
          <LanguageSwitcher
            compact
            onLocaleChange={async (next) => {
              writeCachedLocale(next);
              setLocaleTick((n) => n + 1);
            }}
          />
        </div>
      </header>

      <div className="sticky-search">
        <label className="sr-only" htmlFor="product-search">
          {t('storefront.searchProducts')}
        </label>
        <input
          id="product-search"
          ref={searchRef}
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t('storefront.searchProducts')}
          autoComplete="off"
          autoFocus
        />
        {searching ? (
          <span className="search-hint">{t('common.loading')}</span>
        ) : null}
      </div>

      {(searchError || scanError) && (
        <p className="error">{searchError ?? scanError}</p>
      )}

      {searchQuery.trim().length >= 2 && (
        <section className="results-section" aria-live="polite">
          {!searching && searchResults.length === 0 && !searchError ? (
            <p className="empty">{t('storefront.noMatch', { query: searchQuery.trim() })}</p>
          ) : (
            <div className="product-grid">
              {searchResults.map((product) => {
                const pack = packLabel(product, locale);
                const categoryLabel = displayCatalogField(product.category, product.categoryHi, locale);
                const tint = categoryTint(product.category);
                const title = displayProductName(product, locale);
                const brandLabel = displayCatalogField(product.brand, product.brandHi, locale);
                return (
                  <article key={product.id} className={`product-card ${tint}`}>
                    {product.imageUrl ? (
                      <img
                        src={product.imageUrl}
                        alt=""
                        className="product-card__img"
                        loading="lazy"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div className="product-card__typo" aria-hidden>
                        <span>{categoryLabel || 'CNP'}</span>
                      </div>
                    )}
                    <div className="product-card__body">
                      <h3>{title}</h3>
                      {brandLabel ? <p className="meta">{brandLabel}</p> : null}
                      {pack ? <p className="meta">{pack}</p> : null}
                      <div className="product-card__row">
                        <div className="price">
                          <strong>₹{product.saleRate.toFixed(0)}</strong>
                          {product.mrp > product.saleRate ? (
                            <span className="mrp">₹{product.mrp.toFixed(0)}</span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          className="add-btn"
                          disabled={addingId === product.id || product.inStock === false}
                          onClick={() => void handleAddProduct(product)}
                        >
                          {product.inStock === false
                            ? t('storefront.outOfStock')
                            : addingId === product.id
                              ? '…'
                              : t('storefront.addToCart')}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {searchQuery.trim().length < 2 && (
        <p className="empty hint">{t('storefront.typeHint')}</p>
      )}

      <details className="barcode-details">
        <summary>{t('storefront.haveBarcode')}</summary>
        <form className="scan-section" onSubmit={handleScanSubmit}>
          <input
            ref={barcodeRef}
            type="text"
            value={barcodeInput}
            onChange={(e) => setBarcodeInput(e.target.value)}
            placeholder={t('storefront.barcodePlaceholder')}
          />
          <button type="submit">{t('storefront.add')}</button>
        </form>
      </details>

      {lotSelection !== null && (
        <div className="lot-modal-overlay">
          <div className="lot-modal">
            <h2>Select Price — {lotSelection.productName}</h2>
            <p>Multiple MRP lots available. Choose based on FIFO recommendation or preference.</p>
            <div className="lot-grid">
              {lotSelection.candidates.map((lot, index) => (
                <button
                  key={lot.id}
                  type="button"
                  className="lot-option"
                  onClick={() => selectLot(lot)}
                >
                  {index === 0 && <span className="fifo-badge">FIFO Recommended</span>}
                  <span className="lot-mrp">₹{lot.mrp.toFixed(2)}</span>
                  <span className="lot-expiry">Exp: {formatDateDisplay(lot.expiryDate)}</span>
                  <span className="lot-qty">Qty: {lot.quantityOnHand}</span>
                </button>
              ))}
            </div>
            <button type="button" className="cancel-btn" onClick={cancelLotSelection}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <section className="cart-section">
        <h2>Your Cart ({cartQty})</h2>
        {items.length === 0 ? (
          <p className="empty">Search a product and tap ADD to begin.</p>
        ) : (
          <>
            <ul className="cart-list">
              {items.map((item) => (
                <li key={item.lotId} className="cart-item">
                  <div>
                    <strong>{item.name}</strong>
                    <span className="sku">{item.sku}</span>
                  </div>
                  <div className="cart-item__pricing">
                    <span>×{item.quantity}</span>
                    <span>₹{(item.unitPrice * item.quantity).toFixed(2)}</span>
                    <button type="button" onClick={() => removeItem(item.lotId)}>
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="cart-totals">
              <div>
                <span>Subtotal</span>
                <span>₹{totals.subtotal.toFixed(2)}</span>
              </div>
              {totals.taxTotal > 0 ? (
                <div>
                  <span>Tax</span>
                  <span>₹{totals.taxTotal.toFixed(2)}</span>
                </div>
              ) : null}
              <div className="total-row">
                <span>Total</span>
                <span>₹{totals.finalPayable.toFixed(2)}</span>
              </div>
            </div>
            <div className="checkout-fields">
              <input
                type="text"
                placeholder="Your name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
              <input
                type="tel"
                placeholder="Mobile (optional)"
                value={customerMobile}
                onChange={(e) => setCustomerMobile(e.target.value)}
              />
            </div>
            <div className="cart-actions">
              <button type="button" onClick={clearCart}>
                Clear Cart
              </button>
              <button
                type="button"
                className="checkout-btn"
                disabled={checkingOut}
                onClick={() => void handleCheckout()}
              >
                {checkingOut ? 'Placing order…' : 'Proceed to Checkout'}
              </button>
            </div>
          </>
        )}
        {checkoutError ? <p className="error">{checkoutError}</p> : null}
        {checkoutMessage ? <p className="success">{checkoutMessage}</p> : null}
      </section>

      {cartQty > 0 ? (
        <div className="floating-cart" aria-hidden>
          View Cart · {cartQty} Items · ₹{totals.finalPayable.toFixed(0)}
        </div>
      ) : null}
    </div>
  );
}
