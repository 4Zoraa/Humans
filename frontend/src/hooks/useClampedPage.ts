import { useCallback } from 'react';
import { clampPage } from '@/utils/pagination';

/**
 * Reconciles a page index with the latest paginated response. Returns the
 * effective page so callers can render consistently; `setPage` is only called
 * when the index is actually invalid, which triggers exactly one corrective
 * request instead of a fetch loop.
 */
export function useClampedPage(
  page: number,
  setPage: (page: number) => void,
): (total: number, limit: number) => number {
  return useCallback(
    (total: number, limit: number) => {
      const clamped = clampPage(page, total, limit);
      if (clamped !== page) setPage(clamped);
      return clamped;
    },
    [page, setPage],
  );
}
