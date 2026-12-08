import React, { useCallback, useEffect, useState } from 'react';
import { Card, EmptyState, ErrorState, LoadingIndicator, Badge, ListPagination } from '@/components';
import { listExportJobs, listImportJobs } from '@/services/api';
import { formatApiError } from '@/services/http';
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

interface JobTableProps {
  title: string;
  description?: string;
  data: Paginated<JobSummary> | null;
  loading: boolean;
  error: string | null;
  onPageChange: (page: number) => void;
  onRetry: () => void;
  emptyDescription: string;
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
}) => (
  <Card title={title} description={description}>
    {loading ? (
      <div className="h-40 flex items-center justify-center text-slate-400">
        <LoadingIndicator />
      </div>
    ) : error ? (
      <ErrorState title="Gagal Memuat" message={error} retry onRetry={onRetry} />
    ) : !data || data.items.length === 0 ? (
      <EmptyState title="Belum Ada Job" description={emptyDescription} />
    ) : (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs uppercase text-slate-500 border-b border-slate-200">
              <th className="py-2 pr-4 font-medium">File</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              <th className="py-2 pr-4 font-medium">Dibuat</th>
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
                </tr>
              );
            })}
          </tbody>
        </table>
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

  const loadImport = useCallback(async () => {
    setImportLoading(true);
    setImportError(null);
    try {
      setImportData(await listImportJobs({ page: importPage, limit: 10 }));
    } catch (err) {
      setImportError(formatApiError(err, 'Gagal memuat job impor.'));
    } finally {
      setImportLoading(false);
    }
  }, [importPage]);

  const loadExport = useCallback(async () => {
    setExportLoading(true);
    setExportError(null);
    try {
      setExportData(await listExportJobs({ page: exportPage, limit: 10 }));
    } catch (err) {
      setExportError(formatApiError(err, 'Gagal memuat job ekspor.'));
    } finally {
      setExportLoading(false);
    }
  }, [exportPage]);

  useEffect(() => {
    loadImport();
  }, [loadImport]);

  useEffect(() => {
    loadExport();
  }, [loadExport]);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Laporan & Ekspor</h1>
        <p className="mt-2 text-sm text-slate-600">
          Riwayat job impor dan ekspor data Anda. Pembuatan job baru akan tersedia pada fase
          berikutnya.
        </p>
      </div>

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
        />
        <JobTable
          title="Job Ekspor"
          description={exportData ? `${exportData.total} job` : undefined}
          data={exportData}
          loading={exportLoading}
          error={exportError}
          onPageChange={setExportPage}
          onRetry={loadExport}
          emptyDescription="Belum ada proses ekspor"
        />
      </div>
    </div>
  );
};
