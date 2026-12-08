import React, { useCallback, useEffect, useState } from 'react';
import { Card, EmptyState, ErrorState, LoadingIndicator, Badge, ListPagination } from '@/components';
import { listTemplates } from '@/services/api';
import { formatApiError } from '@/services/http';
import { Paginated, TemplateSummary } from '@/types';

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const TemplateSuratPage: React.FC = () => {
  const [data, setData] = useState<Paginated<TemplateSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listTemplates({ page, limit: 20 });
      setData(result);
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat daftar template.'));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Template Surat</h1>
        <p className="mt-2 text-sm text-slate-600">
          Template sistem dan template pribadi yang tersedia untuk Anda.
        </p>
      </div>

      <Card title="Template" description={data ? `${data.total} template tersedia` : undefined}>
        {loading ? (
          <div className="h-40 flex items-center justify-center text-slate-400">
            <LoadingIndicator />
          </div>
        ) : error ? (
          <ErrorState title="Gagal Memuat" message={error} retry onRetry={load} />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            title="Belum Ada Template"
            description="Template dokumen belum tersedia"
            suggestedActions={<>Menunggu data...</>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs uppercase text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-4 font-medium">Nama</th>
                  <th className="py-2 pr-4 font-medium">Deskripsi</th>
                  <th className="py-2 pr-4 font-medium">Tipe</th>
                  <th className="py-2 pr-4 font-medium">Dibuat</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((template) => (
                  <tr key={template.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="py-3 pr-4 font-medium text-slate-900">{template.name}</td>
                    <td className="py-3 pr-4 text-slate-600">{template.description || '-'}</td>
                    <td className="py-3 pr-4">
                      <Badge variant={template.isSystemTemplate ? 'info' : 'neutral'}>
                        {template.isSystemTemplate ? 'Sistem' : 'Pribadi'}
                      </Badge>
                    </td>
                    <td className="py-3 pr-4 text-slate-600">{formatDate(template.createdAt)}</td>
                  </tr>
                ))}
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
