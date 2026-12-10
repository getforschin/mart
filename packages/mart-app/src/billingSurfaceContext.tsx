import { createContext, useContext, type ReactNode } from 'react';

/** Whether the billing register UI is the active surface (fullscreen overlay open). */
const BillingSurfaceActiveContext = createContext(true);

export function BillingSurfaceActiveProvider({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}): JSX.Element {
  return (
    <BillingSurfaceActiveContext.Provider value={active}>{children}</BillingSurfaceActiveContext.Provider>
  );
}

export function useBillingSurfaceActive(): boolean {
  return useContext(BillingSurfaceActiveContext);
}
