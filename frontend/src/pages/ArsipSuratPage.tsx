import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  ListPagination,
  LoadingIndicator,
  Modal,
} from '@/components';
import { deleteDocument, listDocuments } from '@/services/api';
import { formatApiError } from '@/services/http';
import { useClampedPage } from '@/hooks';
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
  const navigate = useNavigate();
  const [data, setData] = useState<Paginated<DocumentSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const reconcilePage = useClampedPage(page, setPage);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DocumentSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listDocuments({ page, limit: 20, search: search || undefined });
      setData(result);
      reconcilePage(result.total, result.limit);
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat daftar dokumen.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, reconcilePage]);

  useEffect(() => {
    load();
  }, [load]);

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteDocument(pendingDelete.id);
      setPendingDelete(null);
      setNotice(`"${pendingDelete.title}" dipindahkan ke Recycle Bin.`);
      await load();
    } catch (err) {
      setDeleteError(formatApiError(err, 'Gagal menghapus dokumen.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Arsip Surat</h1>
            <p className="mt-2 text-sm text-slate-600">
              Daftar dokumen yang dapat Anda akses sesuai hak milik dan disposisi aktif.
            </p>
          </div>
          <Button onClick={() => navigate('/buat-surat')}>Buat Surat</Button>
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

      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 flex items-center justify-between gap-4">
          <span>{notice}</span>
          <Button variant="ghost" size="sm" onClick={() => navigate('/recycle-bin')}>
            Buka Recycle Bin
          </Button>
        </div>
      )}

      <Card title="Dokumen" description={data ? `${data.total} dokumen ditemukan` : undefined}>
        {loading ? (
          <div className="h-40 flex items-center justify-center text-slate-400">
            <LoadingIndicator />
          </div>
        ) : error ? (
          <ErrorState title="Gagal Memuat" message={error} retry onRetry={load} />
        ) : !data || data.total === 0 ? (
          <EmptyState
            title="Belum Ada Dokumen"
            description="Catatan surat belum dimasukkan ke dalam sistem"
            suggestedActions={
              <Button size="sm" onClick={() => navigate('/buat-surat')}>
                Buat Surat Pertama
              </Button>
            }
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
                  <th className="py-2 pr-4 font-medium">Aksi</th>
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
                      <td className="py-3 pr-4">
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate(`/arsip-surat/${doc.id}`)}
                          >
                            Detail
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setDeleteError(null);
                              setPendingDelete(doc);
                            }}
                          >
                            Hapus
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {data.items.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-500">
                Tidak ada dokumen pada halaman ini.
              </p>
            )}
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

      <Modal
        isOpen={pendingDelete !== null}
        onClose={() => {
          if (!deleting) setPendingDelete(null);
        }}
        title="Hapus Dokumen"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Dokumen{' '}
            <span className="font-medium text-slate-900">{pendingDelete?.title}</span> akan
            dipindahkan ke Recycle Bin selama 30 hari dan dapat dipulihkan kembali.
          </p>
          {deleteError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {deleteError}
            </div>
          )}
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => setPendingDelete(null)} disabled={deleting}>
              Batal
            </Button>
            <Button variant="secondary" onClick={confirmDelete} disabled={deleting}>
              {deleting ? 'Menghapus...' : 'Ya, Hapus'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
