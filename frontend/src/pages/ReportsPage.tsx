import React, { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingIndicator,
} from '@/components';
import {
  createExportJob,
  downloadExportJob,
  getReportSummary,
  ReportQuery,
} from '@/services/api';
import { formatApiError } from '@/services/http';
import { ReportSummary } from '@/types';

const TYPE_LABELS: Record<string, string> = {
  INCOMING_LETTER: 'Surat Masuk',
  OUTGOING_LETTER: 'Surat Keluar',
  INTERNAL_LETTER: 'Surat Internal',
  OTHER: 'Lainnya',
  REPORT: 'Laporan',
  ADMINISTRATIVE_DATA: 'Data Administratif',
};

const STATUS_LABELS: Record<string, { label: string; variant: 'success' | 'warning' | 'info' | 'neutral' }> = {
  DRAFT: { label: 'Draft', variant: 'neutral' },
  ACTIVE: { label: 'Aktif', variant: 'success' },
  ARCHIVED: { label: 'Arsip', variant: 'info' },
  DELETED: { label: 'Terhapus', variant: 'warning' },
};

function formatDate(value: string | null): string {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

interface FilterState {
  from: string;
  to: string;
  documentType: string;
  status: string;
  search: string;
}

const EMPTY_FILTERS: FilterState = {
  from: '',
  to: '',
  documentType: '',
  status: '',
  search: '',
};

function toQuery(filters: FilterState): ReportQuery {
  return {
    from: filters.from || undefined,
    to: filters.to || undefined,
    documentType: filters.documentType || undefined,
    status: filters.status || undefined,
    search: filters.search.trim() || undefined,
  };
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export const ReportsPage: React.FC = () => {
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<FilterState>(EMPTY_FILTERS);
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async (state: FilterState) => {
    setLoading(true);
    setError(null);
    try {
      setSummary(await getReportSummary(toQuery(state)));
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat ringkasan laporan.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(applied);
  }, [applied, load]);

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setApplied({ ...filters });
  };

  const onReset = () => {
    setFilters(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
  };

  const onExport = async () => {
    setExporting(true);
    setNotice(null);
    setActionError(null);
    try {
      const job = await createExportJob(toQuery(applied));
      const blob = await downloadExportJob(job.id);
      saveBlob(blob, job.filename || 'dokumen.xlsx');
      setNotice('Ekspor Excel berhasil dibuat dan diunduh.');
    } catch (err) {
      setActionError(formatApiError(err, 'Gagal membuat atau mengunduh ekspor.'));
    } finally {
      setExporting(false);
    }
  };

  const typeEntries = summary
    ? Object.entries(summary.byType).filter(([, count]) => count > 0)
    : [];
  const maxTypeCount = Math.max(1, ...typeEntries.map(([, count]) => count));

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Laporan Dokumen
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Ringkasan dokumen yang dapat Anda akses, termasuk dokumen milik sendiri dan
              disposisi masuk yang masih aktif.
            </p>
          </div>
          <Button variant="secondary" onClick={onExport} disabled={exporting || loading}>
            {exporting ? 'Menyiapkan...' : 'Ekspor Excel'}
          </Button>
        </div>

        <form onSubmit={onSubmit} className="mt-4 grid grid-cols-1 md:grid-cols-5 gap-2">
          <label className="text-xs text-slate-500">
            Dari
            <Input
              id="from"
              type="date"
              value={filters.from}
              onChange={(e) => setFilters((prev) => ({ ...prev, from: e.target.value }))}
            />
          </label>
          <label className="text-xs text-slate-500">
            Sampai
            <Input
              id="to"
              type="date"
              value={filters.to}
              onChange={(e) => setFilters((prev) => ({ ...prev, to: e.target.value }))}
            />
          </label>
          <label className="text-xs text-slate-500">
            Jenis
            <select
              aria-label="Jenis dokumen"
              value={filters.documentType}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, documentType: e.target.value }))
              }
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">Semua jenis</option>
              {Object.entries(TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-500">
            Status
            <select
              aria-label="Status dokumen"
              value={filters.status}
              onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value }))}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">Semua status</option>
              <option value="DRAFT">Draft</option>
              <option value="ACTIVE">Aktif</option>
              <option value="ARCHIVED">Arsip</option>
            </select>
          </label>
          <label className="text-xs text-slate-500">
            Pencarian
            <Input
              id="search"
              type="search"
              placeholder="Judul / nomor"
              value={filters.search}
              onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
            />
          </label>
          <div className="md:col-span-5 flex gap-2">
            <Button type="submit" variant="primary" disabled={loading}>
              Terapkan
            </Button>
            <Button type="button" variant="outline" onClick={onReset} disabled={loading}>
              Reset
            </Button>
          </div>
        </form>
      </div>

      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      )}
      {actionError && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError}
        </div>
      )}

      {loading ? (
        <div className="h-40 flex items-center justify-center text-slate-400">
          <LoadingIndicator />
        </div>
      ) : error ? (
        <ErrorState title="Gagal Memuat" message={error} retry onRetry={() => load(applied)} />
      ) : !summary ? null : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-border-subtle bg-white p-4 shadow-sm">
              <p className="text-xs uppercase tracking-wide text-slate-500">Total Dokumen</p>
              <p className="mt-1 text-3xl font-extrabold text-slate-900">{summary.total}</p>
            </div>
            <div className="rounded-2xl border border-border-subtle bg-white p-4 shadow-sm">
              <p className="text-xs uppercase tracking-wide text-slate-500">Aktif</p>
              <p className="mt-1 text-3xl font-extrabold text-emerald-600">
                {summary.byStatus.ACTIVE ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border border-border-subtle bg-white p-4 shadow-sm">
              <p className="text-xs uppercase tracking-wide text-slate-500">Draft</p>
              <p className="mt-1 text-3xl font-extrabold text-slate-700">
                {summary.byStatus.DRAFT ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border border-border-subtle bg-white p-4 shadow-sm">
              <p className="text-xs uppercase tracking-wide text-slate-500">Arsip</p>
              <p className="mt-1 text-3xl font-extrabold text-sky-600">
                {summary.byStatus.ARCHIVED ?? 0}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <Card title="Distribusi Jenis Dokumen">
              {typeEntries.length === 0 ? (
                <EmptyState
                  title="Belum Ada Data"
                  description="Tidak ada dokumen pada rentang/filter ini"
                />
              ) : (
                <ul className="space-y-3">
                  {typeEntries.map(([type, count]) => (
                    <li key={type}>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-slate-700">{TYPE_LABELS[type] ?? type}</span>
                        <span className="font-medium text-slate-900">{count}</span>
                      </div>
                      <div className="mt-1 h-2 rounded-full bg-slate-100">
                        <div
                          className="h-2 rounded-full bg-champagneGold"
                          style={{ width: `${Math.round((count / maxTypeCount) * 100)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Dokumen Terbaru">
              {summary.recent.length === 0 ? (
                <EmptyState
                  title="Belum Ada Dokumen"
                  description="Tidak ada dokumen yang cocok dengan filter"
                />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {summary.recent.map((doc) => {
                    const status =
                      STATUS_LABELS[doc.status] ?? {
                        label: doc.status,
                        variant: 'neutral' as const,
                      };
                    return (
                      <li key={doc.id} className="py-3 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {doc.title}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {TYPE_LABELS[doc.documentType] ?? doc.documentType}
                            {doc.documentNumber ? ` · ${doc.documentNumber}` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <Badge variant={status.variant}>{status.label}</Badge>
                          <p className="text-xs text-slate-400 mt-1">
                            {formatDate(doc.documentDate ?? doc.createdAt)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>
          <p className="text-xs text-slate-400">
            Dibuat {new Date(summary.generatedAt).toLocaleString('id-ID')}
          </p>
        </>
      )}
    </div>
  );
};
