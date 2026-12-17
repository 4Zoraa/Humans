import { describe, expect, it } from 'vitest';
import { nullableText } from './forms';

describe('nullableText', () => {
  it('keeps non-empty values trimmed', () => {
    expect(nullableText('  Jakarta  ')).toBe('Jakarta');
  });

  it('converts empty or whitespace-only values to null', () => {
    expect(nullableText('')).toBeNull();
    expect(nullableText('   ')).toBeNull();
  });
});
