import { Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { AuthError } from '../common/auth-error';
import { assertSafeXlsxArchive } from './xlsx-archive-guard';

export type ImportField =
  | 'documentType'
  | 'documentNumber'
  | 'title'
  | 'subject'
  | 'description'
  | 'content'
  | 'senderName'
  | 'recipientName'
  | 'documentDate'
  | 'receivedDate'
  | 'status';

export interface RawImportRow {
  rowNumber: number;
  values: Partial<Record<ImportField, string>>;
}

export interface ImportParseResult {
  totalRows: number;
  rows: RawImportRow[];
}

export interface ExportDocumentRow {
  documentType: string;
  documentNumber: string | null;
  title: string;
  subject: string | null;
  description: string | null;
  content: string | null;
  senderName: string | null;
  recipientName: string | null;
  documentDate: Date | null;
  receivedDate: Date | null;
  status: string;
}

const COLUMNS: Array<{ header: string; field: ImportField | 'skip'; width: number }> = [
  { header: 'Jenis Dokumen', field: 'documentType', width: 22 },
  { header: 'Nomor Dokumen', field: 'documentNumber', width: 24 },
  { header: 'Judul', field: 'title', width: 34 },
  { header: 'Perihal', field: 'subject', width: 30 },
  { header: 'Deskripsi', field: 'description', width: 30 },
  { header: 'Isi', field: 'content', width: 40 },
  { header: 'Pengirim', field: 'senderName', width: 24 },
  { header: 'Penerima', field: 'recipientName', width: 24 },
  { header: 'Tanggal Dokumen', field: 'documentDate', width: 18 },
  { header: 'Tanggal Diterima', field: 'receivedDate', width: 18 },
  { header: 'Status', field: 'status', width: 16 },
];

const HEADER_ALIASES: Record<string, ImportField> = {
  jenisdokumen: 'documentType',
  jenis: 'documentType',
  tipe: 'documentType',
  tipedokumen: 'documentType',
  documenttype: 'documentType',
  nomordokumen: 'documentNumber',
  nomor: 'documentNumber',
  documentnumber: 'documentNumber',
  judul: 'title',
  title: 'title',
  perihal: 'subject',
  subject: 'subject',
  deskripsi: 'description',
  description: 'description',
  isi: 'content',
  isidokumen: 'content',
  content: 'content',
  pengirim: 'senderName',
  sendername: 'senderName',
  namapengirim: 'senderName',
  penerima: 'recipientName',
  recipientname: 'recipientName',
  namapenerima: 'recipientName',
  tanggaldokumen: 'documentDate',
  documentdate: 'documentDate',
  tanggal: 'documentDate',
  tanggalditerima: 'receivedDate',
  receiveddate: 'receivedDate',
  status: 'status',
};

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatDateOnly(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function cellToText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return formatDateOnly(value);
  if (typeof value === 'object') {
    const rich = value as { text?: string; result?: unknown; richText?: Array<{ text: string }> };
    if (Array.isArray(rich.richText)) {
      return rich.richText.map((part) => part.text).join('');
    }
    if (rich.text !== undefined) return String(rich.text);
    if (rich.result !== undefined) return cellToText(rich.result as ExcelJS.CellValue);
    return '';
  }
  return String(value).trim();
}

@Injectable()
export class ExcelService {
  async buildDocumentWorkbook(documents: ExportDocumentRow[]): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Humans';
    workbook.created = new Date();
    const sheet = workbook.addWorksheet('Dokumen');

    sheet.columns = COLUMNS.map((column) => ({
      header: column.header,
      key: column.field,
      width: column.width,
    }));
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).alignment = { vertical: 'middle' };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: COLUMNS.length },
    };

    for (const document of documents) {
      sheet.addRow({
        documentType: document.documentType,
        documentNumber: document.documentNumber ?? '',
        title: document.title,
        subject: document.subject ?? '',
        description: document.description ?? '',
        content: document.content ?? '',
        senderName: document.senderName ?? '',
        recipientName: document.recipientName ?? '',
        documentDate: document.documentDate ? formatDateOnly(document.documentDate) : '',
        receivedDate: document.receivedDate ? formatDateOnly(document.receivedDate) : '',
        status: document.status,
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  async parseDocumentWorkbook(buffer: Buffer): Promise<ImportParseResult> {
    // Bound the archive before ExcelJS expands every worksheet in memory.
    assertSafeXlsxArchive(buffer);

    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    } catch {
      throw AuthError.badRequest(
        'IMPORT_INVALID_FILE',
        'File tidak dapat dibaca. Pastikan file berformat Excel (.xlsx) yang valid.',
      );
    }

    const sheet = workbook.worksheets[0];
    if (!sheet) {
      throw AuthError.badRequest('IMPORT_INVALID_FILE', 'File Excel tidak memiliki lembar kerja.');
    }

    let headerRowNumber = 0;
    let fieldByColumn = new Map<number, ImportField>();
    sheet.eachRow((row, rowNumber) => {
      if (headerRowNumber > 0) return;
      const mapping = new Map<number, ImportField>();
      row.eachCell({ includeEmpty: false }, (cell, columnNumber) => {
        const field = HEADER_ALIASES[normalizeHeader(cellToText(cell.value))];
        if (field) mapping.set(columnNumber, field);
      });
      if (mapping.size > 0) {
        headerRowNumber = rowNumber;
        fieldByColumn = mapping;
      }
    });

    if (headerRowNumber === 0 || fieldByColumn.size === 0) {
      throw AuthError.badRequest(
        'IMPORT_INVALID_FILE',
        'Header tidak dikenali. Gunakan kolom seperti "Jenis Dokumen", "Judul", dan "Tanggal Dokumen".',
      );
    }

    const rows: RawImportRow[] = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber <= headerRowNumber) return;
      const values: Partial<Record<ImportField, string>> = {};
      let hasValue = false;
      fieldByColumn.forEach((field, columnNumber) => {
        const text = cellToText(row.getCell(columnNumber).value);
        if (text) {
          values[field] = text;
          hasValue = true;
        }
      });
      if (hasValue) {
        rows.push({ rowNumber, values });
      }
    });

    return { totalRows: rows.length, rows };
  }
}
