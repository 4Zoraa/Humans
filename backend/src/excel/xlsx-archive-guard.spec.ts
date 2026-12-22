import { HttpException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import * as ExcelJS from 'exceljs';
import * as zlib from 'zlib';
import {
  MAX_XLSX_ENTRIES,
  MAX_XLSX_ENTRY_UNCOMPRESSED_BYTES,
  MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES,
  assertSafeXlsxArchive,
} from './xlsx-archive-guard';

interface ZipEntry {
  name: string;
  localName?: string;
  content?: Buffer;
  data?: Buffer;
  method?: number;
  flags?: number;
  compressedSize?: number;
  uncompressedSize?: number;
  crc32?: number;
  localExtra?: Buffer;
  centralExtra?: Buffer;
  localHeaderOffset?: number;
  dataDescriptor?: boolean;
}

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

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let index = 0; index < buffer.length; index += 1) {
    crc = CRC32_TABLE[(crc ^ buffer[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Builds a ZIP archive. Entry fields default to a consistent, valid entry so
 * tests can override exactly one aspect (declared size, method, offsets, ...).
 */
function buildZip(entries: ZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const method = entry.method ?? 0;
    const content = entry.content ?? entry.data ?? Buffer.alloc(0);
    const data = entry.data ?? (method === 8 ? zlib.deflateRawSync(content) : content);
    const compressedSize = entry.compressedSize ?? data.length;
    const uncompressedSize = entry.uncompressedSize ?? content.length;
    const entryCrc32 = entry.crc32 ?? crc32(content);
    const flags = entry.flags ?? 0;
    const localName = Buffer.from(entry.localName ?? entry.name);
    const centralName = Buffer.from(entry.name);
    const localExtra = entry.localExtra ?? Buffer.alloc(0);
    const centralExtra = entry.centralExtra ?? Buffer.alloc(0);
    const dataDescriptor = entry.dataDescriptor ?? false;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    if (!dataDescriptor) {
      local.writeUInt32LE(entryCrc32, 14);
      local.writeUInt32LE(compressedSize, 18);
      local.writeUInt32LE(uncompressedSize, 22);
    }
    local.writeUInt16LE(localName.length, 26);
    local.writeUInt16LE(localExtra.length, 28);
    localParts.push(local, localName, localExtra, data);

    if (dataDescriptor) {
      const descriptor = Buffer.alloc(16);
      descriptor.writeUInt32LE(0x08074b50, 0);
      descriptor.writeUInt32LE(entryCrc32, 4);
      descriptor.writeUInt32LE(compressedSize, 8);
      descriptor.writeUInt32LE(uncompressedSize, 12);
      localParts.push(descriptor);
    }

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(entryCrc32, 16);
    central.writeUInt32LE(compressedSize, 20);
    central.writeUInt32LE(uncompressedSize, 24);
    central.writeUInt16LE(centralName.length, 28);
    central.writeUInt16LE(centralExtra.length, 30);
    central.writeUInt32LE(entry.localHeaderOffset ?? offset, 42);
    centralParts.push(central, centralName, centralExtra);

    offset +=
      local.length + localName.length + localExtra.length + data.length + (dataDescriptor ? 16 : 0);
  }

  const central = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, central, eocd]);
}

function expectRejected(buffer: Buffer): void {
  let error: HttpException | undefined;
  try {
    assertSafeXlsxArchive(buffer);
  } catch (caught) {
    error = caught as HttpException;
  }
  expect(error?.getStatus()).toBe(400);
  expect(error?.getResponse()).toMatchObject({ code: 'IMPORT_INVALID_FILE' });
}

describe('assertSafeXlsxArchive', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('accepts a normal multi-entry archive', () => {
    const buffer = buildZip([
      { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
      { name: 'xl/workbook.xml', data: Buffer.from('<workbook/>') },
      { name: 'xl/worksheets/sheet1.xml', data: Buffer.from('<worksheet/>') },
    ]);
    expect(() => assertSafeXlsxArchive(buffer)).not.toThrow();
  });

  it('accepts a valid data-descriptor entry', () => {
    const content = Buffer.from('data descriptor entry');
    const buffer = buildZip([
      {
        name: 'xl/workbook.xml',
        method: 8,
        content,
        flags: 0x8,
        dataDescriptor: true,
      },
    ]);
    expect(() => assertSafeXlsxArchive(buffer)).not.toThrow();
  });

  it('accepts an ExcelJS-generated workbook', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Data');
    sheet.addRow(['Jenis Dokumen', 'Judul', 'Tanggal Dokumen']);
    for (let index = 0; index < 1000; index += 1) {
      sheet.addRow(['SURAT_MASUK', `Row ${index}`, '2026-01-01']);
    }
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    expect(() => assertSafeXlsxArchive(buffer)).not.toThrow();
  });

  it('rejects a lying uncompressed size and caps zlib output', () => {
    const content = Buffer.alloc(1024 * 1024);
    const data = zlib.deflateRawSync(content);
    const buffer = buildZip([
      {
        name: 'xl/worksheets/sheet1.xml',
        method: 8,
        content,
        data,
        uncompressedSize: 1,
      },
    ]);
    const inflateSpy = jest.spyOn(zlib, 'inflateRawSync');

    expectRejected(buffer);

    expect(inflateSpy).toHaveBeenCalledTimes(1);
    expect(inflateSpy.mock.calls[0][1]).toMatchObject({ maxOutputLength: 2 });
  });

  it('rejects an entry whose actual output exceeds the declared size', () => {
    const content = randomBytes(1024 * 1024);
    expectRejected(
      buildZip([
        {
          name: 'xl/sharedStrings.xml',
          method: 8,
          content,
          uncompressedSize: 512 * 1024,
        },
      ]),
    );
  });

  it('rejects an entry whose actual output exceeds the per-entry limit', () => {
    const content = randomBytes(MAX_XLSX_ENTRY_UNCOMPRESSED_BYTES + 2);
    expectRejected(
      buildZip([
        {
          name: 'xl/sharedStrings.xml',
          method: 8,
          content,
          uncompressedSize: MAX_XLSX_ENTRY_UNCOMPRESSED_BYTES,
        },
      ]),
    );
  });

  it('stops inflating when the running total would exceed the total limit', () => {
    const first = randomBytes(MAX_XLSX_ENTRY_UNCOMPRESSED_BYTES);
    const second = randomBytes(MAX_XLSX_ENTRY_UNCOMPRESSED_BYTES + 2);
    const inflateSpy = jest.spyOn(zlib, 'inflateRawSync');

    expectRejected(
      buildZip([
        { name: 'a.xml', method: 8, content: first },
        {
          name: 'b.xml',
          method: 8,
          content: second,
          uncompressedSize: MAX_XLSX_ENTRY_UNCOMPRESSED_BYTES,
        },
      ]),
    );

    expect(inflateSpy).toHaveBeenCalledTimes(2);
    expect(inflateSpy.mock.calls[1][1]).toMatchObject({
      maxOutputLength: MAX_XLSX_ENTRY_UNCOMPRESSED_BYTES + 1,
    });
  });

  it('accepts an entry exactly at the per-entry limit', () => {
    const content = randomBytes(MAX_XLSX_ENTRY_UNCOMPRESSED_BYTES);
    expect(() =>
      assertSafeXlsxArchive(
        buildZip([{ name: 'xl/sharedStrings.xml', method: 8, content }]),
      ),
    ).not.toThrow();
  });

  it('rejects an entry one byte above its declared limit', () => {
    const content = randomBytes(MAX_XLSX_ENTRY_UNCOMPRESSED_BYTES);
    expectRejected(
      buildZip([
        {
          name: 'xl/sharedStrings.xml',
          method: 8,
          content,
          uncompressedSize: MAX_XLSX_ENTRY_UNCOMPRESSED_BYTES - 1,
        },
      ]),
    );
  });

  it('rejects an archive whose declared total uncompressed size is excessive', () => {
    const chunk = Math.floor(MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES / 3) + 1;
    expect(chunk).toBeLessThan(MAX_XLSX_ENTRY_UNCOMPRESSED_BYTES);
    expectRejected(
      buildZip(
        ['xl/worksheets/sheet1.xml', 'xl/sharedStrings.xml', 'xl/styles.xml'].map((name) => ({
          name,
          data: Buffer.from('a'),
          compressedSize: 1,
          uncompressedSize: chunk,
        })),
      ),
    );
  });

  it('rejects an archive with an excessive single entry', () => {
    expectRejected(
      buildZip([
        {
          name: 'xl/sharedStrings.xml',
          data: Buffer.from('a'),
          compressedSize: 1,
          uncompressedSize: MAX_XLSX_ENTRY_UNCOMPRESSED_BYTES + 1,
        },
      ]),
    );
  });

  it('rejects an archive with too many entries', () => {
    const entries = Array.from({ length: MAX_XLSX_ENTRIES + 1 }, (_, index) => ({
      name: `entry-${index}.xml`,
    }));
    expectRejected(buildZip(entries));
  });

  it('rejects an implausible compression ratio', () => {
    expectRejected(
      buildZip([
        {
          name: 'xl/worksheets/sheet1.xml',
          data: Buffer.alloc(1000),
          compressedSize: 1000,
          uncompressedSize: 1_000_000,
        },
      ]),
    );
  });

  it('rejects encrypted entries', () => {
    expectRejected(
      buildZip([{ name: 'xl/workbook.xml', data: Buffer.from('x'), flags: 0x1 }]),
    );
  });

  it('rejects an unsupported compression method', () => {
    expectRejected(
      buildZip([{ name: 'xl/workbook.xml', data: Buffer.from('x'), method: 12 }]),
    );
  });

  it('rejects ZIP64 markers', () => {
    const buffer = buildZip([{ name: 'xl/workbook.xml', data: Buffer.from('x') }]);
    buffer.writeUInt32LE(0xffffffff, buffer.length - 22 + 12);
    expectRejected(buffer);
  });

  it('rejects multi-disk archives', () => {
    const buffer = buildZip([{ name: 'xl/workbook.xml', data: Buffer.from('x') }]);
    buffer.writeUInt16LE(1, buffer.length - 22 + 4);
    expectRejected(buffer);
  });

  it('rejects truncated or malformed archives', () => {
    expectRejected(Buffer.alloc(0));
    expectRejected(Buffer.from('not a zip file'));
    const valid = buildZip([{ name: 'xl/workbook.xml', data: Buffer.from('x') }]);
    expectRejected(valid.subarray(0, valid.length - 10));
  });

  it('rejects a corrupted central-directory signature', () => {
    const buffer = buildZip([{ name: 'xl/workbook.xml', data: Buffer.from('x') }]);
    const centralOffset = buffer.length - 22 - (46 + 'xl/workbook.xml'.length);
    buffer.writeUInt32LE(0xdeadbeef, centralOffset);
    expectRejected(buffer);
  });

  it('rejects a local header offset outside the pre-central area', () => {
    const buffer = buildZip([{ name: 'xl/workbook.xml', data: Buffer.from('x') }]);
    const centralOffset = buffer.length - 22 - (46 + 'xl/workbook.xml'.length);
    buffer.writeUInt32LE(buffer.length, centralOffset + 42);
    expectRejected(buffer);
  });

  it('rejects a malformed deflate stream', () => {
    expectRejected(
      buildZip([
        {
          name: 'xl/worksheets/sheet1.xml',
          method: 8,
          data: Buffer.from('definitely not a deflate stream'),
          compressedSize: 30,
          uncompressedSize: 30,
        },
      ]),
    );
  });

  it('rejects truncated compressed data', () => {
    const content = randomBytes(1024 * 1024);
    const data = zlib.deflateRawSync(content).subarray(0, 100);
    expectRejected(
      buildZip([
        {
          name: 'xl/worksheets/sheet1.xml',
          method: 8,
          data,
          compressedSize: data.length,
          uncompressedSize: content.length,
        },
      ]),
    );
  });

  it('rejects an invalid CRC32', () => {
    expectRejected(
      buildZip([{ name: 'xl/workbook.xml', data: Buffer.from('x'), crc32: 0 }]),
    );
  });

  it('rejects a stored entry whose sizes disagree', () => {
    expectRejected(
      buildZip([
        {
          name: 'xl/workbook.xml',
          data: Buffer.alloc(10),
          compressedSize: 10,
          uncompressedSize: 5,
        },
      ]),
    );
  });

  it('rejects a local filename that disagrees with the central directory', () => {
    expectRejected(
      buildZip([
        { name: 'bb.xml', localName: 'aa.xml', data: Buffer.from('x') },
      ]),
    );
  });

  it('rejects data that ends beyond the central directory', () => {
    expectRejected(
      buildZip([
        {
          name: 'xl/workbook.xml',
          data: Buffer.from('x'),
          compressedSize: 1000,
          uncompressedSize: 1,
        },
      ]),
    );
  });

  it('rejects overlapping local entry intervals', () => {
    const nested = Buffer.alloc(30 + 1 + 10);
    nested.writeUInt32LE(0x04034b50, 0);
    nested.writeUInt16LE(20, 4);
    nested.writeUInt16LE(0, 8);
    nested.writeUInt32LE(10, 18);
    nested.writeUInt32LE(10, 22);
    nested.writeUInt16LE(1, 26);
    nested.writeUInt16LE(0, 28);
    nested.write('b', 30);
    const outerData = Buffer.concat([nested, Buffer.alloc(100 - nested.length)]);

    expectRejected(
      buildZip([
        { name: 'a', data: outerData },
        { name: 'b', data: Buffer.alloc(10), localHeaderOffset: 31 },
      ]),
    );
  });

  it('rejects duplicate local header offsets', () => {
    expectRejected(
      buildZip([
        { name: 'a', data: Buffer.from('x') },
        { name: 'a', data: Buffer.from('y'), localHeaderOffset: 0 },
      ]),
    );
  });
});
