import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  DocumentContent,
  EmptyState,
  ErrorState,
  ListPagination,
  LoadingIndicator,
  Modal,
} from '@/components';
import {
  getRevision,
  listAllRevisions,
  restoreRevision,
} from '@/services/api';
import { formatApiError } from '@/services/http';
import { useClampedPage } from '@/hooks';
import { DocumentRevisionSummary, Paginated } from '@/types';

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const RiwayatDokumenPage: React.FC = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<Paginated<DocumentRevisionSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const reconcilePage = useClampedPage(page, setPage);
  const [notice, setNotice] = useState<string | null>(null);

  const [preview, setPreview] = useState<DocumentRevisionSummary | null>(null);
  const [previewContent, setPreviewContent] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listAllRevisions({ page, limit: 20 });
      setData(result);
      reconcilePage(result.total, result.limit);
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat riwayat dokumen.'));
    } finally {
      setLoading(false);
    }
  }, [page, reconcilePage]);

  useEffect(() => {
    load();
  }, [load]);

  const openPreview = async (revision: DocumentRevisionSummary) => {
    setPreview(revision);
    setPreviewContent(null);
    setPreviewError(null);
    setRestoreError(null);
    setPreviewLoading(true);
    try {
      const detail = await getRevision(revision.id);
      setPreviewContent(detail.contentSnapshot);
    } catch (err) {
      setPreviewError(formatApiError(err, 'Gagal memuat isi revisi.'));
    } finally {
      setPreviewLoading(false);
    }
  };

  const onRestore = async () => {
    if (!preview) return;
    const revisionNumber = preview.revisionNumber;
    const documentId = preview.documentId;
    setRestoring(true);
    setRestoreError(null);
    try {
      await restoreRevision(documentId, preview.id);
      setPreview(null);
      setNotice(
        `Revisi #${revisionNumber} dipulihkan ke dokumen. Perubahan tercatat sebagai revisi baru.`,
      );
      await load();
    } catch (err) {
      setRestoreError(formatApiError(err, 'Gagal memulihkan revisi.'));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
          Riwayat Dokumen
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Semua revisi isi dari dokumen milik Anda, terbaru lebih dulu.
        </p>
      </div>

      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      <Card title="Riwayat Revisi" description={data ? `${data.total} revisi tersimpan` : undefined}>
        {loading ? (
          <div className="h-40 flex items-center justify-center text-slate-400">
            <LoadingIndicator />
          </div>
        ) : error ? (
          <ErrorState title="Gagal Memuat" message={error} retry onRetry={load} />
        ) : !data || data.total === 0 ? (
          <EmptyState
            title="Belum Ada Revisi"
            description="Revisi tercatat otomatis saat isi dokumen Anda diubah"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs uppercase text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-4 font-medium">Dokumen</th>
                  <th className="py-2 pr-4 font-medium">Revisi</th>
                  <th className="py-2 pr-4 font-medium">Ringkasan</th>
                  <th className="py-2 pr-4 font-medium">Oleh</th>
                  <th className="py-2 pr-4 font-medium">Tanggal</th>
                  <th className="py-2 pr-4 font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((revision) => (
                  <tr key={revision.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="py-3 pr-4">
                      <Link
                        to={`/arsip-surat/${revision.documentId}`}
                        className="font-medium text-slate-900 hover:text-champagneGold"
                      >
                        {revision.documentTitle ?? '-'}
                      </Link>
                    </td>
                    <td className="py-3 pr-4">
                      <Badge variant="info">#{revision.revisionNumber}</Badge>
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      {revision.changeSummary || '-'}
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      {revision.editorUsername ?? '-'}
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      {formatDateTime(revision.createdAt)}
                    </td>
                    <td className="py-3 pr-4">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openPreview(revision)}
                      >
                        Lihat
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.items.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-500">
                Tidak ada revisi pada halaman ini.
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
        isOpen={preview !== null}
        onClose={() => {
          if (!restoring) setPreview(null);
        }}
        title={`Revisi #${preview?.revisionNumber ?? ''}`}
        className="max-w-2xl"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            {preview && (
              <Link
                to={`/arsip-surat/${preview.documentId}`}
                className="font-medium text-slate-700 hover:text-champagneGold"
              >
                {preview.documentTitle ?? 'Dokumen'}
              </Link>
            )}
            {preview && ` · ${formatDateTime(preview.createdAt)}`}
            {preview?.changeSummary ? ` · ${preview.changeSummary}` : ''}
          </p>
          {previewError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {previewError}
            </div>
          )}
          {restoreError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {restoreError}
            </div>
          )}
          <div className="max-h-96 overflow-y-auto rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
            {previewLoading || (previewContent === null && !previewError) ? (
              <div className="h-24 flex items-center justify-center text-slate-400">
                <LoadingIndicator />
              </div>
            ) : (
              <DocumentContent content={previewContent} />
            )}
          </div>
          <div className="flex gap-2 justify-end">
            <Button
              variant="outline"
              onClick={() => setPreview(null)}
              disabled={restoring}
            >
              Tutup
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                if (preview) navigate(`/arsip-surat/${preview.documentId}`);
              }}
              disabled={restoring}
            >
              Buka Dokumen
            </Button>
            <Button
              variant="primary"
              onClick={onRestore}
              disabled={restoring || previewLoading || previewContent === null}
            >
              {restoring ? 'Memulihkan...' : 'Pulihkan Revisi Ini'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
