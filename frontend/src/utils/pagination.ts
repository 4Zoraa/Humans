/** Number of pages for a paginated response (always at least one). */
export function totalPages(total: number, limit: number): number {
  if (!Number.isFinite(limit) || limit <= 0) return 1;
  if (!Number.isFinite(total) || total <= 0) return 1;
  return Math.max(1, Math.ceil(total / Math.min(limit, 100)));
}

/**
 * Keeps a page index inside the valid range after mutations, filtering or
 * external changes. Returns the input unchanged when it is already valid so
 * callers can avoid an unnecessary refetch.
 */
export function clampPage(page: number, total: number, limit: number): number {
  const pages = totalPages(total, limit);
  if (!Number.isFinite(page)) return 1;
  return Math.min(Math.max(1, Math.trunc(page)), pages);
}
