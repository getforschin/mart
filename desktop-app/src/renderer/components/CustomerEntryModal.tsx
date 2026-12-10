import { FormEvent, useEffect, useRef, useState } from 'react';

interface CustomerEntryModalProps {
  initialName: string;
  initialMobile: string;
  onSave: (input: { name: string; mobile: string; whatsappOptIn?: boolean }) => Promise<void>;
  onCancel: () => void;
}

function normalizeIndianMobile(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.length >= 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
}

export function CustomerEntryModal({
  initialName,
  initialMobile,
  onSave,
  onCancel,
}: CustomerEntryModalProps): JSX.Element {
  const [name, setName] = useState(initialName);
  const [mobile, setMobile] = useState(normalizeIndianMobile(initialMobile));
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const mobileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const target = initialName.trim() ? mobileRef.current : nameRef.current;
    target?.focus();
    target?.select();
  }, [initialName]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!saving) onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel, saving]);

  const handleSubmit = (event: FormEvent): void => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedMobile = normalizeIndianMobile(mobile);
    if (!trimmedName) {
      setError('Enter customer name');
      nameRef.current?.focus();
      return;
    }
    if (!/^\d{10}$/.test(trimmedMobile)) {
      setError('Enter a valid 10-digit mobile number');
      mobileRef.current?.focus();
      return;
    }
    setSaving(true);
    setError(null);
    void onSave({ name: trimmedName, mobile: trimmedMobile, whatsappOptIn })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Could not save customer');
      })
      .finally(() => setSaving(false));
  };

  return (
    <div className="modal-overlay cust-sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="cust-modal-title">
      <form className="cust-sheet" onSubmit={handleSubmit}>
        <header className="cust-sheet__head">
          <div className="cust-sheet__badge" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85">
              <circle cx="12" cy="8" r="3.2" />
              <path d="M5 19c1.4-3.5 3.8-5.2 7-5.2s5.6 1.7 7 5.2" strokeLinecap="round" />
            </svg>
          </div>
          <div className="cust-sheet__titles">
            <h2 id="cust-modal-title">New customer</h2>
            <p>No match found. Enter to save · Esc cancel</p>
          </div>
          <button type="button" className="cust-sheet__close" aria-label="Close" onClick={onCancel} disabled={saving}>
            ×
          </button>
        </header>

        <div className="cust-sheet__body">
          <label className="cust-sheet__field">
            <span>Full name</span>
            <input
              ref={nameRef}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Rahul Sharma"
              autoComplete="off"
            />
          </label>
          <label className="cust-sheet__field">
            <span>Mobile number</span>
            <div className="cust-sheet__mobile">
              <span className="cust-sheet__prefix">+91</span>
              <input
                ref={mobileRef}
                value={mobile}
                onChange={(e) => setMobile(normalizeIndianMobile(e.target.value))}
                placeholder="9876543210"
                inputMode="numeric"
                autoComplete="off"
                maxLength={10}
              />
            </div>
            <em className="cust-sheet__hint">10 digits · used for credit dues and WhatsApp bills</em>
          </label>
          <label className="cust-sheet__check">
            <input
              type="checkbox"
              checked={whatsappOptIn}
              onChange={(e) => setWhatsappOptIn(e.target.checked)}
            />
            <span>Send bills &amp; offers on WhatsApp</span>
          </label>
          {error !== null ? <p className="cust-sheet__error">{error}</p> : null}
        </div>

        <footer className="cust-sheet__footer">
          <button type="button" className="cust-sheet__btn cust-sheet__btn--ghost" onClick={onCancel} disabled={saving}>
            Cancel · Esc
          </button>
          <button type="submit" className="cust-sheet__btn cust-sheet__btn--primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save & use · Enter'}
          </button>
        </footer>
      </form>
    </div>
  );
}
