import { FormEvent, useRef, useState } from 'react';
import { useCart } from '../hooks/useCart';
import { checkoutCart } from '../services/storefront';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const;

function formatDateDisplay(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  return `${day} ${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
}

export function StorefrontPage(): JSX.Element {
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

  const [barcodeInput, setBarcodeInput] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutMessage, setCheckoutMessage] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleScanSubmit = (event: FormEvent): void => {
    event.preventDefault();
    if (barcodeInput.trim().length === 0) return;
    void scanBarcode(barcodeInput.trim());
    setBarcodeInput('');
    inputRef.current?.focus();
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

  return (
    <div className="storefront">
      <header className="storefront__header">
        <h1>Mart Storefront</h1>
        <p>Scan products and checkout to the central store</p>
      </header>

      <section className="scan-section">
        <form onSubmit={handleScanSubmit}>
          <input
            ref={inputRef}
            type="text"
            value={barcodeInput}
            onChange={(e) => setBarcodeInput(e.target.value)}
            placeholder="Scan or enter barcode…"
            autoFocus
          />
          <button type="submit">Add to Cart</button>
        </form>
        {scanError !== null && <p className="error">{scanError}</p>}
      </section>

      {lotSelection !== null && (
        <div className="lot-modal-overlay">
          <div className="lot-modal">
            <h2>Select Price — {lotSelection.productName}</h2>
            <p>Multiple MRP lots available. Choose based on FIFO recommendation or customer preference.</p>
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
        <h2>Your Cart ({items.length})</h2>
        {items.length === 0 ? (
          <p className="empty">Scan a product to begin shopping.</p>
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
    </div>
  );
}
