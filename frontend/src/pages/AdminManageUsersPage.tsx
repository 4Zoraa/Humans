import React, { useCallback, useEffect, useState } from 'react';
import { Card, EmptyState, ErrorState, Input, LoadingIndicator, Badge, Button, ListPagination } from '@/components';
import { listAdminUsers } from '@/services/api';
import { formatApiError } from '@/services/http';
import { AdminUserSummary, Paginated } from '@/types';

const STATUS_LABELS: Record<string, { label: string; variant: 'success' | 'warning' | 'info' | 'neutral' }> = {
  ACTIVE: { label: 'Aktif', variant: 'success' },
  DISABLED: { label: 'Nonaktif', variant: 'warning' },
  DELETED: { label: 'Terhapus', variant: 'neutral' },
};

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const AdminManageUsersPage: React.FC = () => {
  const [data, setData] = useState<Paginated<AdminUserSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listAdminUsers({ page, limit: 20, search: search || undefined });
      setData(result);
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat daftar pengguna.'));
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
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Manajemen Pengguna</h1>
          <p className="mt-2 text-sm text-slate-600">
            Daftar akun sistem. Pengelolaan status akun akan menyusul pada fase berikutnya.
          </p>
        </div>

        <form onSubmit={onSearch} className="mt-4 flex gap-2 max-w-md">
          <Input
            id="search"
            type="search"
            placeholder="Cari username..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full"
          />
          <Button type="submit" variant="secondary" disabled={loading}>
            Cari
          </Button>
        </form>
      </div>

      <Card title="Pengguna" description={data ? `${data.total} pengguna` : undefined}>
        {loading ? (
          <div className="h-40 flex items-center justify-center text-slate-400">
            <LoadingIndicator />
          </div>
        ) : error ? (
          <ErrorState title="Gagal Memuat" message={error} retry onRetry={load} />
        ) : !data || data.items.length === 0 ? (
          <EmptyState title="Tidak Ada Pengguna" description="Tidak ditemukan pengguna yang cocok" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs uppercase text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-4 font-medium">Username</th>
                  <th className="py-2 pr-4 font-medium">Role</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 pr-4 font-medium">Terdaftar</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((u) => {
                  const status = STATUS_LABELS[u.accountStatus] ?? {
                    label: u.accountStatus,
                    variant: 'neutral' as const,
                  };
                  return (
                    <tr key={u.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="py-3 pr-4 font-medium text-slate-900">{u.username}</td>
                      <td className="py-3 pr-4">
                        <Badge variant={u.role === 'ADMIN' ? 'info' : 'neutral'}>
                          {u.role === 'ADMIN' ? 'Administrator' : 'Pengguna'}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4">
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </td>
                      <td className="py-3 pr-4 text-slate-600">{formatDate(u.createdAt)}</td>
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
