import { StorageThresholds } from '../settings/settings.constants';

export type StorageHealth = 'OK' | 'WARNING' | 'CRITICAL' | 'UNKNOWN';

export interface StorageUsageSummary {
  totalBytes: string | null;
  usedBytes: string | null;
  remainingBytes: string | null;
  usedPercent: number | null;
  status: StorageHealth;
}

function parseBytes(value?: string | null): bigint | null {
  if (value === undefined || value === null || value === '') return null;
  try {
    return BigInt(value);
  } catch {
    return null;
  }
}

export function computeStorageUsage(
  quota: { limit?: string | null; usage?: string | null },
  thresholds: Pick<StorageThresholds, 'warning' | 'critical'>,
): StorageUsageSummary {
  const total = parseBytes(quota.limit);
  const used = parseBytes(quota.usage);
  if (total === null || used === null || total <= BigInt(0)) {
    return {
      totalBytes: total?.toString() ?? null,
      usedBytes: used?.toString() ?? null,
      remainingBytes: null,
      usedPercent: null,
      status: 'UNKNOWN',
    };
  }

  const remaining = total > used ? total - used : BigInt(0);
  const basisPoints = (used * BigInt(10000)) / total;
  const usedPercent = Number(basisPoints) / 100;
  let status: StorageHealth = 'OK';
  if (usedPercent >= thresholds.critical) status = 'CRITICAL';
  else if (usedPercent >= thresholds.warning) status = 'WARNING';

  return {
    totalBytes: total.toString(),
    usedBytes: used.toString(),
    remainingBytes: remaining.toString(),
    usedPercent,
    status,
  };
}
