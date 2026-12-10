import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

export interface BillingAmendSession {
  invoiceId: string;
  invoiceNumber: string | null;
}

export interface BillingReturnSession {
  invoiceId: string;
  invoiceNumber: string | null;
}

interface BillingAmendContextValue {
  amend: BillingAmendSession | null;
  remark: string;
  setRemark: (value: string) => void;
  startAmend: (input: { invoiceId: string; invoiceNumber?: string | null }) => void;
  clearAmend: () => void;
  returnSession: BillingReturnSession | null;
  startReturn: (input: { invoiceId: string; invoiceNumber?: string | null }) => void;
  clearReturn: () => void;
}

const BillingAmendContext = createContext<BillingAmendContextValue | null>(null);

export function BillingAmendProvider({
  children,
  onStartAmend,
  onStartReturn,
}: {
  children: ReactNode;
  /** Called after amend session is set (e.g. switch to Billing module). */
  onStartAmend?: () => void;
  /** Called after return session is set (e.g. switch to Billing module). */
  onStartReturn?: () => void;
}): JSX.Element {
  const [amend, setAmend] = useState<BillingAmendSession | null>(null);
  const [returnSession, setReturnSession] = useState<BillingReturnSession | null>(null);
  const [remark, setRemark] = useState('');

  const clearAmend = useCallback(() => {
    setAmend(null);
    setRemark('');
  }, []);

  const clearReturn = useCallback(() => {
    setReturnSession(null);
  }, []);

  const startAmend = useCallback(
    (input: { invoiceId: string; invoiceNumber?: string | null }) => {
      setReturnSession(null);
      setAmend({
        invoiceId: input.invoiceId,
        invoiceNumber: input.invoiceNumber ?? null,
      });
      setRemark('');
      onStartAmend?.();
    },
    [onStartAmend],
  );

  const startReturn = useCallback(
    (input: { invoiceId: string; invoiceNumber?: string | null }) => {
      setAmend(null);
      setRemark('');
      setReturnSession({
        invoiceId: input.invoiceId,
        invoiceNumber: input.invoiceNumber ?? null,
      });
      onStartReturn?.();
    },
    [onStartReturn],
  );

  const value = useMemo(
    () => ({
      amend,
      remark,
      setRemark,
      startAmend,
      clearAmend,
      returnSession,
      startReturn,
      clearReturn,
    }),
    [amend, remark, startAmend, clearAmend, returnSession, startReturn, clearReturn],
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
