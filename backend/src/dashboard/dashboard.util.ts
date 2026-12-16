import { DocumentType } from '@prisma/client';
import { AuthError } from '../common/auth-error';

export type DashboardGranularity = 'day' | 'week' | 'month';

export interface DashboardRange {
  from: Date;
  to: Date;
  granularity: DashboardGranularity;
}

export interface DashboardTrendBucket {
  start: string;
  label: string;
  total: number;
  incoming: number;
  outgoing: number;
}

export interface DashboardRangeQuery {
  from?: string;
  to?: string;
  granularity?: DashboardGranularity;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_BUCKETS = 400;
const DEFAULT_RANGE_DAYS = 30;

function isDateOnly(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function startOfUtcDay(date: Date): Date {
  const copy = new Date(date);
  copy.setUTCHours(0, 0, 0, 0);
  return copy;
}

function endOfUtcDay(date: Date): Date {
  const copy = new Date(date);
  copy.setUTCHours(23, 59, 59, 999);
  return copy;
}

function parseFrom(value: string): Date {
  const date = new Date(value);
  return isDateOnly(value) ? startOfUtcDay(date) : date;
}

function parseTo(value: string): Date {
  const date = new Date(value);
  return isDateOnly(value) ? endOfUtcDay(date) : date;
}

function autoGranularity(days: number): DashboardGranularity {
  if (days <= 31) return 'day';
  if (days <= 180) return 'week';
  return 'month';
}

export function resolveDashboardRange(
  query: DashboardRangeQuery,
  now: Date = new Date(),
): DashboardRange {
  const to = query.to ? parseTo(query.to) : new Date(now);
  const from = query.from
    ? parseFrom(query.from)
    : new Date(to.getTime() - DEFAULT_RANGE_DAYS * DAY_MS);
  from.setUTCHours(0, 0, 0, 0);

  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
    throw AuthError.badRequest(
      'REPORT_INVALID_RANGE',
      'Rentang tanggal tidak valid: "from" harus sebelum "to".',
    );
  }

  const days = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / DAY_MS));
  const granularity = query.granularity ?? autoGranularity(days);
  return { from, to, granularity };
}

function weekStart(date: Date): Date {
  const copy = startOfUtcDay(date);
  const day = copy.getUTCDay();
  const diff = (day + 6) % 7;
  copy.setUTCDate(copy.getUTCDate() - diff);
  return copy;
}

function monthStart(date: Date): Date {
  const copy = startOfUtcDay(date);
  copy.setUTCDate(1);
  return copy;
}

function nextBucketStart(
  start: Date,
  granularity: DashboardGranularity,
): Date {
  const next = new Date(start);
  if (granularity === 'day') next.setUTCDate(next.getUTCDate() + 1);
  else if (granularity === 'week') next.setUTCDate(next.getUTCDate() + 7);
  else next.setUTCMonth(next.getUTCMonth() + 1);
  return next;
}

export function buildTrendBuckets(
  range: DashboardRange,
  documents: Array<{ createdAt: Date; documentType: DocumentType }>,
): DashboardTrendBucket[] {
  let cursor =
    range.granularity === 'day'
      ? startOfUtcDay(range.from)
      : range.granularity === 'week'
        ? weekStart(range.from)
        : monthStart(range.from);

  const buckets: DashboardTrendBucket[] = [];
  while (cursor <= range.to) {
    if (buckets.length >= MAX_BUCKETS) {
      throw AuthError.badRequest(
        'REPORT_INVALID_RANGE',
        'Rentang tanggal terlalu besar untuk granularitas yang dipilih.',
      );
    }
    buckets.push({
      start: cursor.toISOString(),
      label: cursor.toISOString().slice(0, 10),
      total: 0,
      incoming: 0,
      outgoing: 0,
    });
    cursor = nextBucketStart(cursor, range.granularity);
  }

  for (const document of documents) {
    const time = document.createdAt.getTime();
    if (time < range.from.getTime() || time > range.to.getTime()) continue;
    let bucketIndex = buckets.length - 1;
    for (let index = 0; index < buckets.length; index += 1) {
      const start = new Date(buckets[index].start).getTime();
      const nextStart =
        index + 1 < buckets.length
          ? new Date(buckets[index + 1].start).getTime()
          : Number.POSITIVE_INFINITY;
      if (time >= start && time < nextStart) {
        bucketIndex = index;
        break;
      }
    }
    const bucket = buckets[bucketIndex];
    if (!bucket) continue;
    bucket.total += 1;
    if (document.documentType === DocumentType.INCOMING_LETTER) {
      bucket.incoming += 1;
    } else if (document.documentType === DocumentType.OUTGOING_LETTER) {
      bucket.outgoing += 1;
    }
  }

  return buckets;
}
