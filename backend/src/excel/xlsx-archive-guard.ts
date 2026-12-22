import * as zlib from 'zlib';
import { AuthError } from '../common/auth-error';

/**
 * Pre-parse bounds for untrusted .xlsx archives.
 *
 * ExcelJS expands the whole workbook in memory, so a small compressed file can
 * otherwise inflate into gigabytes (a "zip bomb"). A normal document workbook
 * has a few dozen entries and well under a megabyte of XML; these limits leave
 * generous room for a 1,000-row import while bounding worst-case memory.
 */
export const MAX_XLSX_ENTRIES = 512;
export const MAX_XLSX_ENTRY_UNCOMPRESSED_BYTES = 16 * 1024 * 1024;
export const MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES = 32 * 1024 * 1024;
export const MAX_XLSX_COMPRESSION_RATIO = 100;

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const LOCAL_FILE_HEADER_SIGNATURE = 0x04034b50;

const EOCD_SIZE = 22;
const MAX_ZIP_COMMENT_BYTES = 0xffff;
const CENTRAL_DIRECTORY_HEADER_SIZE = 46;
const LOCAL_FILE_HEADER_SIZE = 30;

const ZIP64_MARKER_16 = 0xffff;
const ZIP64_MARKER_32 = 0xffffffff;
const ENCRYPTED_FLAG = 0x1;

const STORED_METHOD = 0;
const DEFLATE_METHOD = 8;

const CRC32_POLYNOMIAL = 0xedb88320;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < table.length; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) !== 0 ? CRC32_POLYNOMIAL ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value;
  }
  return table;
})();

const nativeCrc32 = (zlib as { crc32?: (data: Buffer) => number }).crc32;

/**
 * CRC-32 (IEEE 802.3) as used by ZIP entries. The native implementation is
 * used when the running Node.js provides it (>= 22.2); the plain-JS fallback
 * keeps production behavior identical on older minors.
 */
function crc32(buffer: Buffer): number {
  if (typeof nativeCrc32 === 'function') {
    return nativeCrc32(buffer) >>> 0;
  }
  let crc = 0xffffffff;
  for (let index = 0; index < buffer.length; index += 1) {
    crc = CRC32_TABLE[(crc ^ buffer[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function rejectArchive(): never {
  throw AuthError.badRequest(
    'IMPORT_INVALID_FILE',
    'File Excel tidak valid atau berisi data yang terlalu besar untuk diproses.',
  );
}

/**
 * Inflates one entry, aborting as soon as the stream produces more bytes than
 * the central directory declared. `maxOutputLength` makes zlib stop growing the
 * output buffer at the cap, so a lying uncompressed size cannot expand into an
 * unbounded allocation.
 */
function inflateBounded(data: Buffer, declaredSize: number): Buffer {
  try {
    return zlib.inflateRawSync(data, { maxOutputLength: declaredSize + 1 });
  } catch {
    return rejectArchive();
  }
}

interface CentralDirectoryEntry {
  nameStart: number;
  nameLength: number;
  method: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

interface LocalEntry extends CentralDirectoryEntry {
  dataStart: number;
  dataEnd: number;
}

/**
 * Validates the ZIP container of an .xlsx buffer from its central directory
 * before ExcelJS is allowed to parse it.
 *
 * Rejects malformed or multi-disk archives, ZIP64/encrypted entries, entries
 * whose declared sizes exceed the configured bounds, overlapping entries, and
 * archives whose declared compression ratio is implausible. Every entry is then
 * inflated under a hard output cap to prove that its actual content matches the
 * declared size, CRC, and compression method.
 */
export function assertSafeXlsxArchive(buffer: Buffer): void {
  if (buffer.length < EOCD_SIZE) {
    rejectArchive();
  }

  // The End Of Central Directory record is the last structure in the file,
  // optionally followed by a comment of at most 64 KiB.
  let eocdOffset = -1;
  const lowestEocdOffset = Math.max(0, buffer.length - EOCD_SIZE - MAX_ZIP_COMMENT_BYTES);
  for (let offset = buffer.length - EOCD_SIZE; offset >= lowestEocdOffset; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) {
      eocdOffset = offset;
      break;
    }
  }
  if (eocdOffset === -1) {
    rejectArchive();
  }

  const diskNumber = buffer.readUInt16LE(eocdOffset + 4);
  const centralDirectoryDisk = buffer.readUInt16LE(eocdOffset + 6);
  const entriesOnDisk = buffer.readUInt16LE(eocdOffset + 8);
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirectorySize = buffer.readUInt32LE(eocdOffset + 12);
  const centralDirectoryOffset = buffer.readUInt32LE(eocdOffset + 16);
  const commentLength = buffer.readUInt16LE(eocdOffset + 20);

  if (diskNumber !== 0 || centralDirectoryDisk !== 0 || entriesOnDisk !== totalEntries) {
    rejectArchive();
  }
  // ZIP64 archives are not legitimate for an upload capped at 10 MB.
  if (
    totalEntries === ZIP64_MARKER_16 ||
    centralDirectorySize === ZIP64_MARKER_32 ||
    centralDirectoryOffset === ZIP64_MARKER_32
  ) {
    rejectArchive();
  }
  if (eocdOffset + EOCD_SIZE + commentLength !== buffer.length) {
    rejectArchive();
  }
  if (
    totalEntries === 0 ||
    totalEntries > MAX_XLSX_ENTRIES ||
    centralDirectoryOffset + centralDirectorySize !== eocdOffset
  ) {
    rejectArchive();
  }

  const entries: CentralDirectoryEntry[] = [];
  let offset = centralDirectoryOffset;
  let totalCompressed = 0;
  let totalUncompressed = 0;

  for (let index = 0; index < totalEntries; index += 1) {
    if (
      offset + CENTRAL_DIRECTORY_HEADER_SIZE > eocdOffset ||
      buffer.readUInt32LE(offset) !== CENTRAL_DIRECTORY_SIGNATURE
    ) {
      rejectArchive();
    }

    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const entryCrc32 = buffer.readUInt32LE(offset + 16);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const entryCommentLength = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);

    if ((flags & ENCRYPTED_FLAG) !== 0) {
      rejectArchive();
    }
    if (compressedSize === ZIP64_MARKER_32 || uncompressedSize === ZIP64_MARKER_32) {
      rejectArchive();
    }
    if (method !== STORED_METHOD && method !== DEFLATE_METHOD) {
      rejectArchive();
    }
    if (uncompressedSize > MAX_XLSX_ENTRY_UNCOMPRESSED_BYTES) {
      rejectArchive();
    }
    if (uncompressedSize > 0 && compressedSize === 0) {
      rejectArchive();
    }

    entries.push({
      nameStart: offset + CENTRAL_DIRECTORY_HEADER_SIZE,
      nameLength,
      method,
      crc32: entryCrc32,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });

    totalCompressed += compressedSize;
    totalUncompressed += uncompressedSize;

    offset += CENTRAL_DIRECTORY_HEADER_SIZE + nameLength + extraLength + entryCommentLength;
    if (offset > eocdOffset) {
      rejectArchive();
    }
  }

  if (offset !== eocdOffset) {
    rejectArchive();
  }
  if (totalUncompressed > MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES) {
    rejectArchive();
  }
  if (
    totalUncompressed > 0 &&
    (totalCompressed === 0 || totalUncompressed / totalCompressed > MAX_XLSX_COMPRESSION_RATIO)
  ) {
    rejectArchive();
  }

  // The local headers are what JSZip follows to locate entry data, so they must
  // describe the same entries as the central directory and stay before it.
  const locals: LocalEntry[] = entries.map((entry) => {
    const localHeaderOffset = entry.localHeaderOffset;
    if (
      localHeaderOffset + LOCAL_FILE_HEADER_SIZE > centralDirectoryOffset ||
      buffer.readUInt32LE(localHeaderOffset) !== LOCAL_FILE_HEADER_SIGNATURE
    ) {
      rejectArchive();
    }

    const localNameLength = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart =
      localHeaderOffset + LOCAL_FILE_HEADER_SIZE + localNameLength + localExtraLength;
    const dataEnd = dataStart + entry.compressedSize;

    if (dataStart > centralDirectoryOffset || dataEnd > centralDirectoryOffset) {
      rejectArchive();
    }

    if (localNameLength !== entry.nameLength) {
      rejectArchive();
    }
    const localName = buffer.subarray(
      localHeaderOffset + LOCAL_FILE_HEADER_SIZE,
      localHeaderOffset + LOCAL_FILE_HEADER_SIZE + localNameLength,
    );
    const centralName = buffer.subarray(entry.nameStart, entry.nameStart + entry.nameLength);
    if (Buffer.compare(localName, centralName) !== 0) {
      rejectArchive();
    }

    return { ...entry, dataStart, dataEnd };
  });

  // Overlapping or duplicated local entries let one region masquerade as
  // several entries; reject them before any entry is inflated.
  const intervals = locals
    .map((entry) => ({ start: entry.localHeaderOffset, end: entry.dataEnd }))
    .sort((left, right) => left.start - right.start || left.end - right.end);
  for (let index = 1; index < intervals.length; index += 1) {
    const previous = intervals[index - 1];
    const current = intervals[index];
    if (current.start === previous.start || current.start < previous.end) {
      rejectArchive();
    }
  }

  // Inflate entries one at a time and keep only the length; nothing from the
  // decompressed archive is retained after its entry has been validated.
  let actualTotal = 0;
  for (const entry of locals) {
    const compressed = buffer.subarray(entry.dataStart, entry.dataEnd);
    let output: Buffer;
    if (entry.method === STORED_METHOD) {
      if (entry.compressedSize !== entry.uncompressedSize) {
        rejectArchive();
      }
      output = compressed;
    } else {
      output = inflateBounded(compressed, entry.uncompressedSize);
      if (output.length !== entry.uncompressedSize) {
        rejectArchive();
      }
    }

    if (crc32(output) !== entry.crc32) {
      rejectArchive();
    }
    actualTotal += output.length;
  }

  if (actualTotal > MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES) {
    rejectArchive();
  }
  if (
    actualTotal > 0 &&
    (totalCompressed === 0 || actualTotal / totalCompressed > MAX_XLSX_COMPRESSION_RATIO)
  ) {
    rejectArchive();
  }
}
