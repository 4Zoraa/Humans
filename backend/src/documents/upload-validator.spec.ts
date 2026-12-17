import { HttpException } from '@nestjs/common';
import {
  DEFAULT_ALLOWED_EXTENSIONS,
  DEFAULT_ALLOWED_MIME_TYPES,
  normalizeExtension,
  normalizeMimeType,
  validateUploadFile,
} from './upload-validator';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('png-data'),
]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const PDF = Buffer.from('%PDF-1.7\nbody', 'ascii');
const GIF = Buffer.from('GIF89a-data', 'ascii');
const WEBP = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x00, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from('data', 'ascii'),
]);
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00]);
const TEXT = Buffer.from('hello world', 'utf8');

function baseInput(overrides: Record<string, unknown> = {}) {
  return {
    buffer: TEXT,
    filename: 'note.txt',
    declaredMimeType: 'text/plain',
    allowedExtensions: [...DEFAULT_ALLOWED_EXTENSIONS],
    allowedMimeTypes: [...DEFAULT_ALLOWED_MIME_TYPES],
    ...overrides,
  };
}

function expectCode(run: () => unknown, code: string, status = 400): void {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(HttpException);
    const exception = error as HttpException;
    expect(exception.getStatus()).toBe(status);
    expect((exception.getResponse() as { code?: string }).code).toBe(code);
    return;
  }
  throw new Error(`Expected ${code} to be thrown`);
}

describe('upload-validator', () => {
  it('normalizes extensions and MIME types', () => {
    expect(normalizeExtension('C:\\docs\\File.PDF')).toBe('pdf');
    expect(normalizeExtension('.env')).toBe('');
    expect(normalizeExtension('noext')).toBe('');
    expect(normalizeMimeType('Text/Plain; charset=utf-8')).toBe('text/plain');
    expect(normalizeMimeType(undefined)).toBe('');
  });

  it('accepts consistent allowed extension, MIME, and content combinations', () => {
    expect(validateUploadFile(baseInput())).toEqual({
      extension: 'txt',
      mimeType: 'text/plain',
    });
    expect(
      validateUploadFile(
        baseInput({ buffer: PDF, filename: 'letter.pdf', declaredMimeType: 'application/pdf' }),
      ),
    ).toEqual({ extension: 'pdf', mimeType: 'application/pdf' });
    expect(
      validateUploadFile(
        baseInput({ buffer: PNG, filename: 'scan.png', declaredMimeType: 'image/png' }),
      ),
    ).toEqual({ extension: 'png', mimeType: 'image/png' });
    expect(
      validateUploadFile(
        baseInput({ buffer: JPEG, filename: 'photo.jpeg', declaredMimeType: 'image/jpeg' }),
      ),
    ).toEqual({ extension: 'jpeg', mimeType: 'image/jpeg' });
    expect(
      validateUploadFile(
        baseInput({ buffer: GIF, filename: 'anim.gif', declaredMimeType: 'image/gif' }),
      ),
    ).toEqual({ extension: 'gif', mimeType: 'image/gif' });
    expect(
      validateUploadFile(
        baseInput({ buffer: WEBP, filename: 'shot.webp', declaredMimeType: 'image/webp' }),
      ),
    ).toEqual({ extension: 'webp', mimeType: 'image/webp' });
    expect(
      validateUploadFile(
        baseInput({
          buffer: ZIP,
          filename: 'report.docx',
          declaredMimeType:
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
      ),
    ).toEqual({
      extension: 'docx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    expect(
      validateUploadFile(
        baseInput({
          buffer: ZIP,
          filename: 'sheet.xlsx',
          declaredMimeType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
      ),
    ).toEqual({
      extension: 'xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    expect(
      validateUploadFile(
        baseInput({ buffer: OLE, filename: 'old.doc', declaredMimeType: 'application/msword' }),
      ),
    ).toEqual({ extension: 'doc', mimeType: 'application/msword' });
    expect(
      validateUploadFile(
        baseInput({
          buffer: Buffer.from('a,b\n1,2', 'utf8'),
          filename: 'data.csv',
          declaredMimeType: 'application/csv',
        }),
      ),
    ).toEqual({ extension: 'csv', mimeType: 'text/csv' });
  });

  it('is case-insensitive for the file extension', () => {
    expect(
      validateUploadFile(
        baseInput({ buffer: PDF, filename: 'LETTER.PDF', declaredMimeType: 'application/pdf' }),
      ),
    ).toEqual({ extension: 'pdf', mimeType: 'application/pdf' });
  });

  it('rejects disallowed extensions', () => {
    expectCode(
      () => validateUploadFile(baseInput({ filename: 'malware.exe' })),
      'INVALID_FILE_TYPE',
    );
    expectCode(
      () => validateUploadFile(baseInput({ filename: 'no-extension' })),
      'INVALID_FILE_TYPE',
    );
  });

  it('rejects extensions not present in the configured allowlist', () => {
    expectCode(
      () =>
        validateUploadFile(
          baseInput({ allowedExtensions: ['txt'], buffer: PDF, filename: 'letter.pdf', declaredMimeType: 'application/pdf' }),
        ),
      'INVALID_FILE_TYPE',
    );
  });

  it('rejects declared MIME types that are not allowlisted', () => {
    expectCode(
      () =>
        validateUploadFile(
          baseInput({ allowedMimeTypes: ['text/plain'], filename: 'scan.png', buffer: PNG, declaredMimeType: 'image/png' }),
        ),
      'INVALID_FILE_TYPE',
    );
  });

  it('rejects MIME spoofing where extension and declared type disagree', () => {
    expectCode(
      () =>
        validateUploadFile(
          baseInput({ buffer: PDF, filename: 'letter.pdf', declaredMimeType: 'text/plain' }),
        ),
      'FILE_TYPE_MISMATCH',
    );
  });

  it('rejects content whose magic bytes do not match the declared type', () => {
    expectCode(
      () =>
        validateUploadFile(
          baseInput({ buffer: Buffer.from('not a png', 'utf8'), filename: 'scan.png', declaredMimeType: 'image/png' }),
        ),
      'INVALID_FILE_CONTENT',
    );
    expectCode(
      () =>
        validateUploadFile(
          baseInput({ buffer: TEXT, filename: 'letter.pdf', declaredMimeType: 'application/pdf' }),
        ),
      'INVALID_FILE_CONTENT',
    );
  });

  it('rejects empty buffers and binary payloads disguised as text', () => {
    expectCode(
      () => validateUploadFile(baseInput({ buffer: Buffer.alloc(0) })),
      'FILE_REQUIRED',
    );
    expectCode(
      () =>
        validateUploadFile(
          baseInput({ buffer: Buffer.from([0x68, 0x00, 0x69]), filename: 'note.txt', declaredMimeType: 'text/plain' }),
        ),
      'INVALID_FILE_CONTENT',
    );
  });
});
