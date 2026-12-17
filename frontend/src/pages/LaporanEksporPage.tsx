import React, { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  ListPagination,
  LoadingIndicator,
  Modal,
} from '@/components';
import {
  deleteExportJob,
  deleteImportJob,
  downloadExportJob,
  listExportJobs,
  listImportJobs,
} from '@/services/api';
import { formatApiError } from '@/services/http';
import { useClampedPage } from '@/hooks';
import { JobSummary, Paginated } from '@/types';

const STATUS_LABELS: Record<string, { label: string; variant: 'success' | 'warning' | 'info' | 'neutral' }> = {
  PENDING: { label: 'Menunggu', variant: 'neutral' },
  PROCESSING: { label: 'Diproses', variant: 'info' },
  COMPLETED: { label: 'Selesai', variant: 'success' },
  FAILED: { label: 'Gagal', variant: 'warning' },
};

function formatDate(value: string): string {
  return new Date(value).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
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

interface JobTableProps {
  title: string;
  description?: string;
  data: Paginated<JobSummary> | null;
  loading: boolean;
  error: string | null;
  onPageChange: (page: number) => void;
  onRetry: () => void;
  emptyDescription: string;
  onDelete?: (job: JobSummary) => void;
  onDownload?: (job: JobSummary) => void;
  busyId?: string | null;
  downloadingId?: string | null;
}

const JobTable: React.FC<JobTableProps> = ({
  title,
  description,
  data,
  loading,
  error,
  onPageChange,
  onRetry,
  emptyDescription,
  onDelete,
  onDownload,
  busyId,
  downloadingId,
}) => (
  <Card title={title} description={description}>
    {loading ? (
      <div className="h-40 flex items-center justify-center text-slate-400">
        <LoadingIndicator />
      </div>
    ) : error ? (
      <ErrorState title="Gagal Memuat" message={error} retry onRetry={onRetry} />
    ) : !data || data.total === 0 ? (
      <EmptyState title="Belum Ada Job" description={emptyDescription} />
    ) : (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs uppercase text-slate-500 border-b border-slate-200">
              <th className="py-2 pr-4 font-medium">File</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              <th className="py-2 pr-4 font-medium">Dibuat</th>
              {(onDelete || onDownload) && <th className="py-2 pr-4 font-medium">Aksi</th>}
            </tr>
          </thead>
          <tbody>
            {data.items.map((job) => {
              const status = STATUS_LABELS[job.status] ?? { label: job.status, variant: 'neutral' as const };
              return (
                <tr key={job.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="py-3 pr-4 text-slate-900">{job.filename || '-'}</td>
                  <td className="py-3 pr-4">
                    <Badge variant={status.variant}>{status.label}</Badge>
                  </td>
                  <td className="py-3 pr-4 text-slate-600">{formatDate(job.createdAt)}</td>
                  {(onDelete || onDownload) && (
                    <td className="py-3 pr-4">
                      <div className="flex gap-2">
                        {onDownload && job.status === 'COMPLETED' && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={downloadingId === job.id}
                            onClick={() => onDownload(job)}
                          >
                            {downloadingId === job.id ? 'Mengunduh...' : 'Unduh'}
                          </Button>
                        )}
                        {onDelete && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busyId === job.id}
                            onClick={() => onDelete(job)}
                          >
                            {busyId === job.id ? 'Menghapus...' : 'Hapus'}
                          </Button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {data.items.length === 0 && (
          <p className="py-6 text-center text-sm text-slate-500">
            Tidak ada job pada halaman ini.
          </p>
        )}
        <ListPagination
          page={data.page}
          limit={data.limit}
          total={data.total}
          onChange={onPageChange}
          disabled={loading}
        />
      </div>
    )}
  </Card>
);

export const LaporanEksporPage: React.FC = () => {
  const [importData, setImportData] = useState<Paginated<JobSummary> | null>(null);
  const [exportData, setExportData] = useState<Paginated<JobSummary> | null>(null);
  const [importLoading, setImportLoading] = useState(true);
  const [exportLoading, setExportLoading] = useState(true);
  const [importError, setImportError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [importPage, setImportPage] = useState(1);
  const [exportPage, setExportPage] = useState(1);
  const reconcileImportPage = useClampedPage(importPage, setImportPage);
  const reconcileExportPage = useClampedPage(exportPage, setExportPage);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    job: JobSummary;
    kind: 'import' | 'export';
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadImport = useCallback(async () => {
    setImportLoading(true);
    setImportError(null);
    try {
      const result = await listImportJobs({ page: importPage, limit: 10 });
      setImportData(result);
      reconcileImportPage(result.total, result.limit);
    } catch (err) {
      setImportError(formatApiError(err, 'Gagal memuat job impor.'));
    } finally {
      setImportLoading(false);
    }
  }, [importPage, reconcileImportPage]);

  const loadExport = useCallback(async () => {
    setExportLoading(true);
    setExportError(null);
    try {
      const result = await listExportJobs({ page: exportPage, limit: 10 });
      setExportData(result);
      reconcileExportPage(result.total, result.limit);
    } catch (err) {
      setExportError(formatApiError(err, 'Gagal memuat job ekspor.'));
    } finally {
      setExportLoading(false);
    }
  }, [exportPage, reconcileExportPage]);

  useEffect(() => {
    loadImport();
  }, [loadImport]);

  useEffect(() => {
    loadExport();
  }, [loadExport]);

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setActionError(null);
    try {
      if (pendingDelete.kind === 'import') {
        await deleteImportJob(pendingDelete.job.id);
        await loadImport();
      } else {
        await deleteExportJob(pendingDelete.job.id);
        await loadExport();
      }
      setNotice(`Job "${pendingDelete.job.filename || pendingDelete.job.id}" dihapus.`);
      setPendingDelete(null);
    } catch (err) {
      setActionError(formatApiError(err, 'Gagal menghapus job.'));
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const download = async (job: JobSummary) => {
    setDownloadingId(job.id);
    setActionError(null);
    try {
      const blob = await downloadExportJob(job.id);
      saveBlob(blob, job.filename || 'dokumen.xlsx');
      setNotice(`Ekspor "${job.filename || job.id}" diunduh.`);
    } catch (err) {
      setActionError(formatApiError(err, 'Gagal mengunduh file ekspor.'));
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Laporan & Ekspor</h1>
        <p className="mt-2 text-sm text-slate-600">
          Riwayat proses impor dan ekspor Excel Anda. Buat ekspor baru dari halaman Laporan,
          atau impor data dari halaman Impor Data. File Excel dibuat saat diunduh.
        </p>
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

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <JobTable
          title="Job Impor"
          description={importData ? `${importData.total} job` : undefined}
          data={importData}
          loading={importLoading}
          error={importError}
          onPageChange={setImportPage}
          onRetry={loadImport}
          emptyDescription="Belum ada proses impor Excel"
          busyId={pendingDelete?.kind === 'import' ? pendingDelete.job.id : null}
          onDelete={(job) => {
            setActionError(null);
            setPendingDelete({ job, kind: 'import' });
          }}
        />
        <JobTable
          title="Job Ekspor"
          description={exportData ? `${exportData.total} job (file dibuat saat diunduh)` : undefined}
          data={exportData}
          loading={exportLoading}
          error={exportError}
          onPageChange={setExportPage}
          onRetry={loadExport}
          emptyDescription="Belum ada proses ekspor"
          busyId={pendingDelete?.kind === 'export' ? pendingDelete.job.id : null}
          downloadingId={downloadingId}
          onDownload={download}
          onDelete={(job) => {
            setActionError(null);
            setPendingDelete({ job, kind: 'export' });
          }}
        />
      </div>

      <Modal
        isOpen={pendingDelete !== null}
        onClose={() => {
          if (!deleting) setPendingDelete(null);
        }}
        title="Hapus Job"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Job{' '}
            <span className="font-medium text-slate-900">
              {pendingDelete?.job.filename || pendingDelete?.job.id}
            </span>{' '}
            akan dihapus dari riwayat Anda.
          </p>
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
