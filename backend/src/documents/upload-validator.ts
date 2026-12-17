import { AuthError } from '../common/auth-error';

export interface UploadValidationInput {
  buffer: Buffer;
  filename?: string;
  declaredMimeType?: string;
  allowedExtensions: readonly string[];
  allowedMimeTypes: readonly string[];
}

export interface UploadValidationResult {
  extension: string;
  mimeType: string;
}

interface FileTypeRule {
  readonly extensions: readonly string[];
  readonly mimeTypes: readonly string[];
  readonly canonicalMimeType: string;
  readonly matches: (buffer: Buffer) => boolean;
}

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function startsWithBytes(buffer: Buffer, bytes: readonly number[]): boolean {
  if (buffer.length < bytes.length) return false;
  for (let i = 0; i < bytes.length; i += 1) {
    if (buffer[i] !== bytes[i]) return false;
  }
  return true;
}

function isAsciiText(buffer: Buffer): boolean {
  for (let i = 0; i < buffer.length; i += 1) {
    const byte = buffer[i];
    if (byte === 0x00) return false;
    if (byte < 0x09) return false;
    if (byte > 0x0d && byte < 0x20) return false;
  }
  return true;
}

function isZip(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07)
  );
}

function isOle(buffer: Buffer): boolean {
  return startsWithBytes(buffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
}

function isWebp(buffer: Buffer): boolean {
  return (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  );
}

const FILE_TYPE_RULES: readonly FileTypeRule[] = [
  {
    extensions: ['pdf'],
    mimeTypes: ['application/pdf'],
    canonicalMimeType: 'application/pdf',
    matches: (buffer) => startsWithBytes(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d]),
  },
  {
    extensions: ['png'],
    mimeTypes: ['image/png'],
    canonicalMimeType: 'image/png',
    matches: (buffer) =>
      startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  {
    extensions: ['jpg', 'jpeg'],
    mimeTypes: ['image/jpeg'],
    canonicalMimeType: 'image/jpeg',
    matches: (buffer) => startsWithBytes(buffer, [0xff, 0xd8, 0xff]),
  },
  {
    extensions: ['gif'],
    mimeTypes: ['image/gif'],
    canonicalMimeType: 'image/gif',
    matches: (buffer) =>
      buffer.length >= 6 &&
      (buffer.toString('ascii', 0, 6) === 'GIF87a' ||
        buffer.toString('ascii', 0, 6) === 'GIF89a'),
  },
  {
    extensions: ['webp'],
    mimeTypes: ['image/webp'],
    canonicalMimeType: 'image/webp',
    matches: isWebp,
  },
  {
    extensions: ['docx'],
    mimeTypes: [DOCX_MIME],
    canonicalMimeType: DOCX_MIME,
    matches: isZip,
  },
  {
    extensions: ['xlsx'],
    mimeTypes: [XLSX_MIME],
    canonicalMimeType: XLSX_MIME,
    matches: isZip,
  },
  {
    extensions: ['doc'],
    mimeTypes: ['application/msword'],
    canonicalMimeType: 'application/msword',
    matches: isOle,
  },
  {
    extensions: ['xls'],
    mimeTypes: ['application/vnd.ms-excel'],
    canonicalMimeType: 'application/vnd.ms-excel',
    matches: isOle,
  },
  {
    extensions: ['txt'],
    mimeTypes: ['text/plain'],
    canonicalMimeType: 'text/plain',
    matches: isAsciiText,
  },
  {
    extensions: ['csv'],
    mimeTypes: ['text/csv', 'application/csv'],
    canonicalMimeType: 'text/csv',
    matches: isAsciiText,
  },
];

export const DEFAULT_ALLOWED_EXTENSIONS: readonly string[] = FILE_TYPE_RULES.flatMap(
  (rule) => rule.extensions,
);

export const DEFAULT_ALLOWED_MIME_TYPES: readonly string[] = [
  ...new Set(FILE_TYPE_RULES.flatMap((rule) => rule.mimeTypes)),
];

export function normalizeExtension(filename: string | undefined): string {
  const base = (filename ?? '').split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

export function normalizeMimeType(mimeType: string | undefined): string {
  return (mimeType ?? '').split(';')[0].trim().toLowerCase();
}

function normalizeAllowed(values: readonly string[]): Set<string> {
  return new Set(values.map((value) => value.trim().toLowerCase()).filter(Boolean));
}

/**
 * Validates an upload by cross-checking its extension, declared MIME type, and
 * detected file signature (magic bytes). Throws consistent AuthError responses.
 */
export function validateUploadFile(
  input: UploadValidationInput,
): UploadValidationResult {
  if (!input.buffer || input.buffer.length === 0) {
    throw AuthError.badRequest('FILE_REQUIRED', 'A file is required');
  }

  const extension = normalizeExtension(input.filename);
  if (!extension) {
    throw AuthError.badRequest('INVALID_FILE_TYPE', 'File must have an allowed extension');
  }

  const allowedExtensions = normalizeAllowed(input.allowedExtensions);
  if (!allowedExtensions.has(extension)) {
    throw AuthError.badRequest(
      'INVALID_FILE_TYPE',
      `File extension .${extension} is not allowed`,
    );
  }

  const rule = FILE_TYPE_RULES.find((candidate) =>
    candidate.extensions.includes(extension),
  );
  if (!rule) {
    throw AuthError.badRequest(
      'INVALID_FILE_TYPE',
      `File extension .${extension} is not supported`,
    );
  }

  const declaredMimeType = normalizeMimeType(input.declaredMimeType);
  if (!declaredMimeType) {
    throw AuthError.badRequest('INVALID_FILE_TYPE', 'A declared file type is required');
  }

  const allowedMimeTypes = normalizeAllowed(input.allowedMimeTypes);
  if (!allowedMimeTypes.has(declaredMimeType)) {
    throw AuthError.badRequest(
      'INVALID_FILE_TYPE',
      `Declared file type ${declaredMimeType} is not allowed`,
    );
  }

  if (!rule.mimeTypes.includes(declaredMimeType)) {
    throw AuthError.badRequest(
      'FILE_TYPE_MISMATCH',
      'File extension and declared MIME type do not match',
    );
  }

  if (!rule.matches(input.buffer)) {
    throw AuthError.badRequest(
      'INVALID_FILE_CONTENT',
      'File content does not match its declared type',
    );
  }

  return { extension, mimeType: rule.canonicalMimeType };
}
