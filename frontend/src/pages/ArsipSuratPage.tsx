import React, { useCallback, useEffect, useState } from 'react';
import { Card, EmptyState, ErrorState, Input, LoadingIndicator, Badge, Button, ListPagination } from '@/components';
import { listDocuments } from '@/services/api';
import { formatApiError } from '@/services/http';
import { DocumentSummary, Paginated } from '@/types';

const TYPE_LABELS: Record<string, string> = {
  INCOMING_LETTER: 'Surat Masuk',
  OUTGOING_LETTER: 'Surat Keluar',
  INTERNAL_LETTER: 'Surat Internal',
  OTHER: 'Lainnya',
  REPORT: 'Laporan',
  ADMINISTRATIVE_DATA: 'Data Administratif',
};

const STATUS_LABELS: Record<string, { label: string; variant: 'success' | 'warning' | 'info' | 'neutral' }> = {
  DRAFT: { label: 'Draf', variant: 'neutral' },
  ACTIVE: { label: 'Aktif', variant: 'success' },
  ARCHIVED: { label: 'Diarsipkan', variant: 'info' },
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

export const ArsipSuratPage: React.FC = () => {
  const [data, setData] = useState<Paginated<DocumentSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listDocuments({ page, limit: 20, search: search || undefined });
      setData(result);
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat daftar dokumen.'));
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    load();
  }, [load]);

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Arsip Surat</h1>
          <p className="mt-2 text-sm text-slate-600">
            Daftar dokumen yang dapat Anda akses sesuai hak milik dan disposisi aktif.
          </p>
        </div>

        <form onSubmit={onSearch} className="mt-4 flex gap-2 max-w-md">
          <Input
            id="search"
            type="search"
            placeholder="Cari nomor atau judul dokumen..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full"
          />
          <Button type="submit" variant="secondary" disabled={loading}>
            Cari
          </Button>
        </form>
      </div>

      <Card title="Dokumen" description={data ? `${data.total} dokumen ditemukan` : undefined}>
        {loading ? (
          <div className="h-40 flex items-center justify-center text-slate-400">
            <LoadingIndicator />
          </div>
        ) : error ? (
          <ErrorState title="Gagal Memuat" message={error} retry onRetry={load} />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            title="Belum Ada Dokumen"
            description="Catatan surat belum dimasukkan ke dalam sistem"
            suggestedActions={<>Menunggu data...</>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs uppercase text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-4 font-medium">No. Dokumen</th>
                  <th className="py-2 pr-4 font-medium">Judul</th>
                  <th className="py-2 pr-4 font-medium">Jenis</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 pr-4 font-medium">Tanggal</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((doc) => {
                  const status = STATUS_LABELS[doc.status] ?? { label: doc.status, variant: 'neutral' as const };
                  return (
                    <tr key={doc.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="py-3 pr-4 font-mono text-xs text-slate-600">
                        {doc.documentNumber || '-'}
                      </td>
                      <td className="py-3 pr-4 text-slate-900">
                        <span className="font-medium">{doc.title}</span>
                        {doc.subject && (
                          <span className="block text-xs text-slate-500">{doc.subject}</span>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {TYPE_LABELS[doc.documentType] ?? doc.documentType}
                      </td>
                      <td className="py-3 pr-4">
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </td>
                      <td className="py-3 pr-4 text-slate-600">{formatDate(doc.documentDate)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <ListPagination
              page={data.page}
              limit={data.limit}
              total={data.total}
              onChange={setPage}
              disabled={loading}
            />
          </div>
        )}
      </Card>
    </div>
  );
};
