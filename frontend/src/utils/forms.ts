/**
 * Trims text for partial updates: an empty value becomes an explicit `null`
 * (clear the stored field) while a non-empty value is sent as-is. Omitting the
 * property entirely remains the way to leave a field unchanged.
 */
export function nullableText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
