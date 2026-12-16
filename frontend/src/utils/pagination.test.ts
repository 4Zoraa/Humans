import { describe, expect, it } from 'vitest';
import { clampPage, totalPages } from './pagination';

describe('totalPages', () => {
  it('is at least one and rounds up', () => {
    expect(totalPages(0, 20)).toBe(1);
    expect(totalPages(1, 20)).toBe(1);
    expect(totalPages(20, 20)).toBe(1);
    expect(totalPages(21, 20)).toBe(2);
    expect(totalPages(41, 20)).toBe(3);
  });

  it('handles invalid limits defensively', () => {
    expect(totalPages(10, 0)).toBe(1);
    expect(totalPages(10, -5)).toBe(1);
  });
});

describe('clampPage', () => {
  it('keeps a valid page unchanged', () => {
    expect(clampPage(2, 41, 20)).toBe(2);
  });

  it('clamps a page beyond the last page', () => {
    expect(clampPage(5, 41, 20)).toBe(3);
  });

  it('returns to page one when nothing remains', () => {
    expect(clampPage(3, 0, 20)).toBe(1);
    expect(clampPage(0, 41, 20)).toBe(1);
    expect(clampPage(-2, 41, 20)).toBe(1);
    expect(clampPage(Number.NaN, 41, 20)).toBe(1);
  });
});
