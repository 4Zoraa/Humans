import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingIndicator,
} from '@/components';
import { commitImportJob, previewImportFile } from '@/services/api';
import { formatApiError } from '@/services/http';
import { ImportCommitResult, ImportPreviewResult } from '@/types';

const TYPE_LABELS: Record<string, string> = {
  INCOMING_LETTER: 'Surat Masuk',
  OUTGOING_LETTER: 'Surat Keluar',
  INTERNAL_LETTER: 'Surat Internal',
  OTHER: 'Lainnya',
  REPORT: 'Laporan',
  ADMINISTRATIVE_DATA: 'Data Administratif',
};

const ROW_STATUS: Record<
  string,
  { label: string; variant: 'success' | 'warning' | 'info' | 'neutral' }
> = {
  VALID: { label: 'Siap Impor', variant: 'success' },
  DUPLICATE: { label: 'Duplikat', variant: 'warning' },
  ERROR: { label: 'Error', variant: 'info' },
};

function formatDate(value?: string | null): string {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const ImportDataPage: React.FC = () => {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [result, setResult] = useState<ImportCommitResult | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setFile(null);
    setPreview(null);
    setResult(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const onFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    setPreview(null);
    setResult(null);
    setError(null);
    if (selected && !selected.name.toLowerCase().endsWith('.xlsx')) {
      setError('Format file harus .xlsx (Excel).');
      setFile(null);
      return;
    }
    setFile(selected);
  };

  const onPreview = async () => {
    if (!file) {
      setError('Pilih file Excel terlebih dahulu.');
      return;
    }
    setPreviewing(true);
    setError(null);
    setResult(null);
    try {
      setPreview(await previewImportFile(file));
    } catch (err) {
      setError(formatApiError(err, 'Gagal membaca file Excel.'));
    } finally {
      setPreviewing(false);
    }
  };

  const onCommit = async () => {
    if (!preview) return;
    setCommitting(true);
    setError(null);
    try {
      setResult(await commitImportJob(preview.jobId));
      setPreview(null);
    } catch (err) {
      setError(formatApiError(err, 'Gagal menyimpan hasil impor.'));
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Impor Data Excel</h1>
        <p className="mt-2 text-sm text-slate-600">
          Unggah file Excel untuk menambahkan banyak dokumen sekaligus. Pratinjau akan
          menampilkan baris valid, duplikat, dan error sebelum data disimpan.
        </p>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-500 mb-1" htmlFor="file">
              File Excel (.xlsx)
            </label>
            <input
              id="file"
              ref={inputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={onFileChange}
              className="block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={onPreview}
                disabled={previewing || !file}
              >
                {previewing ? 'Membaca...' : 'Pratinjau'}
              </Button>
              <Button variant="outline" onClick={reset} disabled={previewing || committing}>
                Reset
              </Button>
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600">
            <p className="font-semibold text-slate-700 mb-1">Kolom yang didukung</p>
            <p>
              Jenis Dokumen, Nomor Dokumen, Judul, Perihal, Deskripsi, Isi, Pengirim, Penerima,
              Tanggal Dokumen, Tanggal Diterima, Status.
            </p>
            <p className="mt-2">
              Kolom <span className="font-medium">Judul</span> dan{' '}
              <span className="font-medium">Jenis Dokumen</span> wajib diisi. Duplikat dideteksi
              dari nomor dokumen atau kombinasi jenis, judul, dan tanggal dokumen.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {result && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <p className="font-medium">
            Impor selesai: {result.imported} dokumen ditambahkan
            {result.duplicatesSkipped > 0
              ? `, ${result.duplicatesSkipped} duplikat dilewati`
              : ''}
            .
          </p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => navigate('/arsip-surat')}>
              Lihat Arsip Surat
            </Button>
            <Button size="sm" variant="outline" onClick={reset}>
              Impor Lagi
            </Button>
          </div>
        </div>
      )}

      {previewing ? (
        <div className="h-40 flex items-center justify-center text-slate-400">
          <LoadingIndicator />
        </div>
      ) : preview ? (
        <Card
          title="Pratinjau Impor"
          description={`${preview.filename} · ${preview.totalRows} baris`}
        >
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Total Baris</p>
              <p className="text-2xl font-bold text-slate-900">{preview.totalRows}</p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
              <p className="text-xs text-emerald-700">Siap Impor</p>
              <p className="text-2xl font-bold text-emerald-700">{preview.validRows}</p>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p className="text-xs text-amber-700">Duplikat</p>
              <p className="text-2xl font-bold text-amber-700">{preview.duplicateRows}</p>
            </div>
            <div className="rounded-lg border border-red-200 bg-red-50 p-3">
              <p className="text-xs text-red-700">Error</p>
              <p className="text-2xl font-bold text-red-700">{preview.errorRows}</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs uppercase text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-3 font-medium">Baris</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium">Judul</th>
                  <th className="py-2 pr-3 font-medium">Jenis</th>
                  <th className="py-2 pr-3 font-medium">Nomor</th>
                  <th className="py-2 pr-3 font-medium">Tanggal</th>
                  <th className="py-2 pr-3 font-medium">Catatan</th>
                </tr>
              </thead>
              <tbody>
                {preview.preview.map((row) => {
                  const status = ROW_STATUS[row.status] ?? {
                    label: row.status,
                    variant: 'neutral' as const,
                  };
                  return (
                    <tr key={row.rowNumber} className="border-b border-slate-100">
                      <td className="py-2 pr-3 text-slate-500">{row.rowNumber}</td>
                      <td className="py-2 pr-3">
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </td>
                      <td className="py-2 pr-3 text-slate-900">
                        {row.data?.title || <span className="text-slate-400">-</span>}
                      </td>
                      <td className="py-2 pr-3 text-slate-600">
                        {row.data?.documentType
                          ? TYPE_LABELS[row.data.documentType] ?? row.data.documentType
                          : '-'}
                      </td>
                      <td className="py-2 pr-3 text-slate-600">
                        {row.data?.documentNumber || '-'}
                      </td>
                      <td className="py-2 pr-3 text-slate-600">
                        {formatDate(row.data?.documentDate)}
                      </td>
                      <td className="py-2 pr-3 text-xs text-slate-500">
                        {row.reason || '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex justify-end">
            <Button
              variant="primary"
              onClick={onCommit}
              disabled={committing || preview.validRows === 0}
            >
              {committing
                ? 'Menyimpan...'
                : `Simpan ${preview.validRows} Dokumen`}
            </Button>
          </div>
        </Card>
      ) : (
        !result && (
          <Card>
            <EmptyState
              title="Belum Ada Pratinjau"
              description="Pilih file Excel lalu tekan Pratinjau untuk memeriksa data sebelum diimpor."
            />
          </Card>
        )
      )}
    </div>
  );
};
