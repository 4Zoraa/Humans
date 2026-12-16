import {
  assertMultipartCeiling,
  MULTIPART_ABSOLUTE_CAP_BYTES,
  MULTIPART_PART_LIMITS,
  resolveMultipartFileSizeLimit,
} from './upload-limits';

describe('multipart upload limits', () => {
  it('keeps the documented default business limit uncapped', () => {
    expect(resolveMultipartFileSizeLimit(26_214_400)).toBe(26_214_400);
  });

  it('never exceeds the absolute ceiling', () => {
    expect(resolveMultipartFileSizeLimit(100 * 1024 * 1024)).toBe(
      MULTIPART_ABSOLUTE_CAP_BYTES,
    );
  });

  it('fails closed for non-positive or non-finite configuration', () => {
    expect(resolveMultipartFileSizeLimit(0)).toBe(0);
    expect(resolveMultipartFileSizeLimit(-1)).toBe(0);
    expect(resolveMultipartFileSizeLimit(Number.NaN)).toBe(0);
  });

  it('rejects business limits above the ceiling at bootstrap', () => {
    expect(() => assertMultipartCeiling(MULTIPART_ABSOLUTE_CAP_BYTES)).not.toThrow();
    expect(() => assertMultipartCeiling(MULTIPART_ABSOLUTE_CAP_BYTES + 1)).toThrow(
      /exceeds the multipart hard cap/,
    );
  });

  it('bounds the number of files, fields and parts', () => {
    expect(MULTIPART_PART_LIMITS).toMatchObject({
      files: 1,
      fields: 5,
      parts: 6,
    });
    expect(MULTIPART_PART_LIMITS.fieldSize).toBeLessThanOrEqual(64 * 1024);
  });
});
