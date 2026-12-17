/**
 * Request timeout budgets and AbortSignal composition for the HTTP layer.
 *
 * Budgets (overridable via VITE_*_TIMEOUT_MS, invalid/non-positive values fall
 * back to the defaults): standard API 30s, upload 120s, download 120s,
 * health 10s.
 */
export type TimeoutKind = 'api' | 'upload' | 'download' | 'health';

export const DEFAULT_TIMEOUTS_MS: Record<TimeoutKind, number> = {
  api: 30_000,
  upload: 120_000,
  download: 120_000,
  health: 10_000,
};

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function envOverride(kind: TimeoutKind): string | undefined {
  switch (kind) {
    case 'api':
      return import.meta.env.VITE_API_TIMEOUT_MS;
    case 'upload':
      return import.meta.env.VITE_UPLOAD_TIMEOUT_MS;
    case 'download':
      return import.meta.env.VITE_DOWNLOAD_TIMEOUT_MS;
    case 'health':
      return import.meta.env.VITE_HEALTH_TIMEOUT_MS;
    default:
      return undefined;
  }
}

/** Resolves the effective timeout: explicit positive value, else env, else default. */
export function resolveTimeoutMs(kind: TimeoutKind, explicitMs?: number): number {
  const configured = positiveInt(envOverride(kind), DEFAULT_TIMEOUTS_MS[kind]);
  if (explicitMs === undefined) return configured;
  return Number.isFinite(explicitMs) && explicitMs > 0
    ? Math.floor(explicitMs)
    : configured;
}

export interface TimedSignal {
  signal: AbortSignal;
  /** True when the internal timeout fired. */
  timedOut: () => boolean;
  /** True when the caller's AbortSignal fired. */
  cancelled: () => boolean;
  /** Clears the timer and removes the caller listener; idempotent. */
  cleanup: () => void;
}

/**
 * Combines a caller-provided AbortSignal with an internal timeout without
 * relying on AbortSignal.any (not available in all supported browsers).
 * `cleanup` must be called in a finally block.
 */
export function createTimedSignal(
  timeoutMs: number,
  external?: AbortSignal,
): TimedSignal {
  const controller = new AbortController();
  let timedOut = false;
  let cancelled = false;
  let cleaned = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function onExternalAbort(): void {
    if (cleaned || cancelled) return;
    cancelled = true;
    if (timer !== undefined) clearTimeout(timer);
    controller.abort();
  }

  const cleanup = (): void => {
    if (cleaned) return;
    cleaned = true;
    if (timer !== undefined) clearTimeout(timer);
    external?.removeEventListener('abort', onExternalAbort);
  };

  if (external?.aborted) {
    cancelled = true;
    controller.abort();
    return {
      signal: controller.signal,
      timedOut: () => false,
      cancelled: () => true,
      cleanup,
    };
  }

  external?.addEventListener('abort', onExternalAbort, { once: true });

  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      if (cleaned || controller.signal.aborted) return;
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }

  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    cancelled: () => cancelled,
    cleanup,
  };
}
