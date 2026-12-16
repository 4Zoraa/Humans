import { computeStorageUsage } from './storage-monitoring.util';

const thresholds = { warning: 80, critical: 95 };

describe('storage monitoring utilities', () => {
  it('returns UNKNOWN when quota information is incomplete', () => {
    expect(computeStorageUsage({ limit: '100', usage: undefined }, thresholds)).toMatchObject({
      remainingBytes: null,
      usedPercent: null,
      status: 'UNKNOWN',
    });
    expect(computeStorageUsage({ limit: undefined, usage: '10' }, thresholds).status).toBe(
      'UNKNOWN',
    );
  });

  it('computes remaining bytes, percentage, and OK status', () => {
    expect(computeStorageUsage({ limit: '1000', usage: '250' }, thresholds)).toEqual({
      totalBytes: '1000',
      usedBytes: '250',
      remainingBytes: '750',
      usedPercent: 25,
      status: 'OK',
    });
  });

  it('flags warning and critical thresholds', () => {
    expect(computeStorageUsage({ limit: '1000', usage: '850' }, thresholds).status).toBe(
      'WARNING',
    );
    expect(computeStorageUsage({ limit: '1000', usage: '950' }, thresholds).status).toBe(
      'CRITICAL',
    );
  });

  it('never reports negative remaining space', () => {
    const result = computeStorageUsage({ limit: '100', usage: '140' }, thresholds);
    expect(result.remainingBytes).toBe('0');
    expect(result.usedPercent).toBe(140);
    expect(result.status).toBe('CRITICAL');
  });
});
