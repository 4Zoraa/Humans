import { DocumentType } from '@prisma/client';
import {
  buildTrendBuckets,
  resolveDashboardRange,
} from './dashboard.util';

describe('dashboard utilities', () => {
  const now = new Date('2026-03-15T12:00:00.000Z');

  it('defaults to the last 30 days with daily granularity', () => {
    const range = resolveDashboardRange({}, now);
    expect(range.to.toISOString()).toBe(now.toISOString());
    expect(range.from.toISOString()).toBe('2026-02-13T00:00:00.000Z');
    expect(range.granularity).toBe('day');
  });

  it('auto-selects weekly and monthly granularity for wider ranges', () => {
    expect(
      resolveDashboardRange(
        { from: '2026-01-01', to: '2026-03-15' },
        now,
      ).granularity,
    ).toBe('week');
    expect(
      resolveDashboardRange(
        { from: '2025-01-01', to: '2026-03-15' },
        now,
      ).granularity,
    ).toBe('month');
  });

  it('rejects invalid ranges', () => {
    expect(() =>
      resolveDashboardRange({ from: '2026-03-15', to: '2026-03-01' }, now),
    ).toThrow('Rentang tanggal tidak valid');
  });

  it('counts incoming and outgoing documents into the right buckets', () => {
    const range = resolveDashboardRange(
      { from: '2026-03-01', to: '2026-03-03', granularity: 'day' },
      now,
    );
    const buckets = buildTrendBuckets(range, [
      {
        createdAt: new Date('2026-03-01T08:00:00.000Z'),
        documentType: DocumentType.INCOMING_LETTER,
      },
      {
        createdAt: new Date('2026-03-02T08:00:00.000Z'),
        documentType: DocumentType.OUTGOING_LETTER,
      },
      {
        createdAt: new Date('2026-03-02T12:00:00.000Z'),
        documentType: DocumentType.OUTGOING_LETTER,
      },
      {
        createdAt: new Date('2026-03-03T23:00:00.000Z'),
        documentType: DocumentType.REPORT,
      },
    ]);
    expect(buckets).toHaveLength(3);
    expect(buckets[0]).toMatchObject({ total: 1, incoming: 1, outgoing: 0 });
    expect(buckets[1]).toMatchObject({ total: 2, incoming: 0, outgoing: 2 });
    expect(buckets[2]).toMatchObject({ total: 1, incoming: 0, outgoing: 0 });
  });
});
