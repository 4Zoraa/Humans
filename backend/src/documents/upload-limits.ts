/**
 * Multipart upload safety limits.
 *
 * The business limit (`DRIVE_MAX_UPLOAD_BYTES`) is configurable and enforced
 * again in the documents service. Multer needs its own hard limits so a
 * request can never be buffered without bound, and an absolute ceiling keeps a
 * misconfigured business limit from becoming an unbounded memory risk.
 *
 * These values are static on purpose: route decorators are evaluated at module
 * import time, before ConfigModule loads `.env`, so they must never read
 * `process.env` directly.
 */

/** Absolute upper bound for a single buffered attachment (64 MiB). */
export const MULTIPART_ABSOLUTE_CAP_BYTES = 64 * 1024 * 1024;

/** Structural limits for the single-file attachment endpoint. */
export const MULTIPART_PART_LIMITS = {
  files: 1,
  fields: 5,
  fieldSize: 64 * 1024,
  parts: 6,
} as const;

/**
 * Effective Multer file-size limit: the configured business limit, never above
 * the absolute ceiling. A non-positive/misconfigured value fails closed (0).
 */
export function resolveMultipartFileSizeLimit(businessMaxBytes: number): number {
  if (!Number.isFinite(businessMaxBytes) || businessMaxBytes <= 0) return 0;
  return Math.min(businessMaxBytes, MULTIPART_ABSOLUTE_CAP_BYTES);
}

/** Fails fast at bootstrap when the business limit exceeds the hard ceiling. */
export function assertMultipartCeiling(businessMaxBytes: number): void {
  if (businessMaxBytes > MULTIPART_ABSOLUTE_CAP_BYTES) {
    throw new Error(
      `DRIVE_MAX_UPLOAD_BYTES (${businessMaxBytes}) exceeds the multipart hard cap ` +
        `of ${MULTIPART_ABSOLUTE_CAP_BYTES} bytes`,
    );
  }
}
