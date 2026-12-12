import { useEffect, useState } from 'react';
import { humanizeThrownError } from './apiErrors';
import { useDataPort } from './context';
import type { MartProductHistoryFilters, MartProductPurchaseHistoryRow } from './types';

/** Loads every purchase line of one product; re-fetches when the product or filters change. */
export function useProductPurchaseHistory(
  productId: string | undefined,
  filters: MartProductHistoryFilters = {},
  reloadKey = 0,
): { rows: MartProductPurchaseHistoryRow[]; loading: boolean; error: string | null; supported: boolean } {
  const port = useDataPort();
  const [rows, setRows] = useState<MartProductPurchaseHistoryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const supported = typeof port.getProductPurchaseHistory === 'function';
  const { from, to, supplierId, facilityId } = filters;

  useEffect(() => {
    if (!productId || !port.getProductPurchaseHistory) {
      setRows([]);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    port
      .getProductPurchaseHistory(productId, { from, to, supplierId, facilityId })
      .then((data) => {
        if (!cancelled) setRows(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setRows([]);
          setError(humanizeThrownError(err, 'Could not load purchase history'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [port, productId, from, to, supplierId, facilityId, reloadKey]);

  return { rows, loading, error, supported };
}
