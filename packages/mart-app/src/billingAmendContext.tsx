import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

export interface BillingAmendSession {
  invoiceId: string;
  invoiceNumber: string | null;
}

interface BillingAmendContextValue {
  amend: BillingAmendSession | null;
  remark: string;
  setRemark: (value: string) => void;
  startAmend: (input: { invoiceId: string; invoiceNumber?: string | null }) => void;
  clearAmend: () => void;
}

const BillingAmendContext = createContext<BillingAmendContextValue | null>(null);

export function BillingAmendProvider({
  children,
  onStartAmend,
}: {
  children: ReactNode;
  /** Called after amend session is set (e.g. switch to Billing module). */
  onStartAmend?: () => void;
}): JSX.Element {
  const [amend, setAmend] = useState<BillingAmendSession | null>(null);
  const [remark, setRemark] = useState('');

  const startAmend = useCallback(
    (input: { invoiceId: string; invoiceNumber?: string | null }) => {
      setAmend({
        invoiceId: input.invoiceId,
        invoiceNumber: input.invoiceNumber ?? null,
      });
      setRemark('');
      onStartAmend?.();
    },
    [onStartAmend],
  );

  const clearAmend = useCallback(() => {
    setAmend(null);
    setRemark('');
  }, []);

  const value = useMemo(
    () => ({ amend, remark, setRemark, startAmend, clearAmend }),
    [amend, remark, startAmend, clearAmend],
  );

  return <BillingAmendContext.Provider value={value}>{children}</BillingAmendContext.Provider>;
}

export function useBillingAmend(): BillingAmendContextValue {
  const ctx = useContext(BillingAmendContext);
  if (!ctx) {
    throw new Error('useBillingAmend must be used inside BillingAmendProvider');
  }
  return ctx;
}

/** Safe hook when provider may be absent (optional consumers). */
export function useBillingAmendOptional(): BillingAmendContextValue | null {
  return useContext(BillingAmendContext);
}
