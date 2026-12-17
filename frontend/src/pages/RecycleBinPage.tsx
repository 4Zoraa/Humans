import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  ListPagination,
  LoadingIndicator,
} from '@/components';
import { listDeletedDocuments, restoreDocument } from '@/services/api';
import { formatApiError } from '@/services/http';
import { useClampedPage } from '@/hooks';
import { DeletedDocumentSummary, Paginated } from '@/types';

const TYPE_LABELS: Record<string, string> = {
  INCOMING_LETTER: 'Surat Masuk',
  OUTGOING_LETTER: 'Surat Keluar',
  INTERNAL_LETTER: 'Surat Internal',
  OTHER: 'Lainnya',
  REPORT: 'Laporan',
  ADMINISTRATIVE_DATA: 'Data Administratif',
};

function formatDate(value: string | null): string {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function ExpiryCell({
  expiresAt,
  daysRemaining,
}: {
  expiresAt?: string | null;
  daysRemaining?: number | null;
}) {
  if (!expiresAt) return <span className="text-slate-400">-</span>;
  const urgent = typeof daysRemaining === 'number' && daysRemaining <= 7;
  const label =
    typeof daysRemaining === 'number'
      ? daysRemaining <= 0
        ? 'Segera dihapus'
        : `${daysRemaining} hari lagi`
      : undefined;
  return (
    <div className="flex flex-col gap-1">
      <Badge variant={urgent ? 'warning' : 'info'}>{formatDate(expiresAt)}</Badge>
      {label && (
        <span className={urgent ? 'text-xs text-red-600' : 'text-xs text-slate-500'}>
          {label}
        </span>
      )}
    </div>
  );
}

export const RecycleBinPage: React.FC = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<Paginated<DeletedDocumentSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const reconcilePage = useClampedPage(page, setPage);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listDeletedDocuments({ page, limit: 20 });
      setData(result);
      reconcilePage(result.total, result.limit);
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat recycle bin.'));
    } finally {
      setLoading(false);
    }
  }, [page, reconcilePage]);

  useEffect(() => {
    load();
  }, [load]);

  const onRestore = async (document: DeletedDocumentSummary) => {
    setBusyId(document.id);
    setActionError(null);
    try {
      await restoreDocument(document.id);
      setNotice(`"${document.title}" dipulihkan sebagai draf. Disposisi lama yang sudah dicabut tidak aktif kembali.`);
      await load();
    } catch (err) {
      setActionError(formatApiError(err, 'Gagal memulihkan dokumen.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Recycle Bin</h1>
        <p className="mt-2 text-sm text-slate-600">
          Dokumen yang dihapus disimpan selama 30 hari sebelum dihapus permanen. Pulihkan
          dokumen untuk mengembalikannya ke arsip sebagai draf.
        </p>
      </div>

      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 flex items-center justify-between gap-4">
          <span>{notice}</span>
          <Button variant="ghost" size="sm" onClick={() => navigate('/arsip-surat')}>
            Buka Arsip
          </Button>
        </div>
      )}

      {actionError && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError}
        </div>
      )}

      <Card
        title="Dokumen Terhapus"
        description={data ? `${data.total} dokumen menunggu pemulihan` : undefined}
      >
        {loading ? (
          <div className="h-40 flex items-center justify-center text-slate-400">
            <LoadingIndicator />
          </div>
        ) : error ? (
          <ErrorState title="Gagal Memuat" message={error} retry onRetry={load} />
        ) : !data || data.total === 0 ? (
          <EmptyState
            title="Recycle Bin Kosong"
            description="Belum ada dokumen yang dihapus"
            icon={<Trash2 className="h-6 w-6 text-slate-400 mx-auto" />}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs uppercase text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-4 font-medium">No. Dokumen</th>
                  <th className="py-2 pr-4 font-medium">Judul</th>
                  <th className="py-2 pr-4 font-medium">Jenis</th>
                  <th className="py-2 pr-4 font-medium">Dihapus</th>
                  <th className="py-2 pr-4 font-medium">Kedaluwarsa</th>
                  <th className="py-2 pr-4 font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((doc) => (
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
                      <Badge variant="warning">{formatDate(doc.deletedAt)}</Badge>
                    </td>
                    <td className="py-3 pr-4">
                      <ExpiryCell
                        expiresAt={doc.expiresAt}
                        daysRemaining={doc.daysRemaining}
                      />
                    </td>
                    <td className="py-3 pr-4">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === doc.id}
                        onClick={() => onRestore(doc)}
                      >
                        {busyId === doc.id ? 'Memulihkan...' : 'Pulihkan'}
                      </Button>
                    </td>
                  </tr>
                ))}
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
    </div>
  );
};
