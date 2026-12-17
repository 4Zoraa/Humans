import React, { useCallback, useEffect, useState } from 'react';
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
import { useAuth } from '@/features/auth';
import {
  deleteAdminUser,
  listAdminUserActivity,
  listAdminUsers,
  updateAdminUserStatus,
} from '@/services/api';
import { formatApiError } from '@/services/http';
import { useClampedPage } from '@/hooks';
import { AccountActivityItem, AdminUserSummary, Paginated } from '@/types';

const STATUS_LABELS: Record<
  string,
  { label: string; variant: 'success' | 'warning' | 'info' | 'neutral' }
> = {
  ACTIVE: { label: 'Aktif', variant: 'success' },
  DISABLED: { label: 'Nonaktif', variant: 'warning' },
  DELETED: { label: 'Terhapus', variant: 'neutral' },
};

const ACTIVITY_LABELS: Record<string, string> = {
  ACCOUNT_DISABLED: 'Akun dinonaktifkan',
  ACCOUNT_REACTIVATED: 'Akun diaktifkan kembali',
  ACCOUNT_SOFT_DELETED: 'Akun dihapus (ditahan 30 hari)',
  ACCOUNT_PURGED: 'Akun dihapus permanen',
};

function formatDate(value: string | null): string {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AdminManageUsersPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const [data, setData] = useState<Paginated<AdminUserSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const reconcilePage = useClampedPage(page, setPage);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');

  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingStatus, setPendingStatus] = useState<{
    user: AdminUserSummary;
    next: 'ACTIVE' | 'DISABLED';
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AdminUserSummary | null>(null);
  const [confirming, setConfirming] = useState(false);

  const [activityUser, setActivityUser] = useState<AdminUserSummary | null>(null);
  const [activityData, setActivityData] = useState<Paginated<AccountActivityItem> | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [activityPage, setActivityPage] = useState(1);
  const reconcileActivityPage = useClampedPage(activityPage, setActivityPage);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listAdminUsers({
        page,
        limit: 20,
        search: search || undefined,
        role: role || undefined,
        accountStatus: status || undefined,
      });
      setData(result);
      reconcilePage(result.total, result.limit);
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat daftar pengguna.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, role, status, reconcilePage]);

  useEffect(() => {
    load();
  }, [load]);

  const loadActivity = useCallback(async (user: AdminUserSummary, targetPage: number) => {
    setActivityLoading(true);
    setActivityError(null);
    try {
      const result = await listAdminUserActivity(user.id, { page: targetPage, limit: 10 });
      setActivityData(result);
      reconcileActivityPage(result.total, result.limit);
    } catch (err) {
      setActivityError(formatApiError(err, 'Gagal memuat aktivitas akun.'));
    } finally {
      setActivityLoading(false);
    }
  }, [reconcileActivityPage]);

  useEffect(() => {
    if (activityUser) {
      loadActivity(activityUser, activityPage);
    }
  }, [activityUser, activityPage, loadActivity]);

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const onFilter = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(1);
  };

  const confirmStatusChange = async () => {
    if (!pendingStatus) return;
    setConfirming(true);
    setActionError(null);
    try {
      await updateAdminUserStatus(pendingStatus.user.id, pendingStatus.next);
      setNotice(
        `Akun "${pendingStatus.user.username}" ${
          pendingStatus.next === 'DISABLED' ? 'dinonaktifkan' : 'diaktifkan kembali'
        }.`,
      );
      setPendingStatus(null);
      await load();
    } catch (err) {
      setActionError(formatApiError(err, 'Gagal mengubah status akun.'));
      setPendingStatus(null);
    } finally {
      setConfirming(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setConfirming(true);
    setActionError(null);
    try {
      const result = await deleteAdminUser(pendingDelete.id);
      setNotice(
        `Akun "${pendingDelete.username}" dihapus. Data ditahan ${result.retentionDays} hari sebelum dihapus permanen.`,
      );
      setPendingDelete(null);
      await load();
    } catch (err) {
      setActionError(formatApiError(err, 'Gagal menghapus akun.'));
      setPendingDelete(null);
    } finally {
      setConfirming(false);
    }
  };

  const openActivity = (user: AdminUserSummary) => {
    setActivityData(null);
    setActivityPage(1);
    setActivityUser(user);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Manajemen Pengguna</h1>
          <p className="mt-2 text-sm text-slate-600">
            Kelola status akun. Akun yang dihapus ditahan selama 30 hari sebelum dihapus permanen
            oleh proses retensi otomatis.
          </p>
        </div>

        <form onSubmit={onSearch} className="mt-4 flex flex-wrap gap-2">
          <Input
            id="search"
            type="search"
            placeholder="Cari username..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full max-w-xs"
          />
          <select
            aria-label="Filter role"
            value={role}
            onChange={(e) => onFilter(setRole)(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">Semua role</option>
            <option value="ADMIN">Administrator</option>
            <option value="USER">Pengguna</option>
          </select>
          <select
            aria-label="Filter status"
            value={status}
            onChange={(e) => onFilter(setStatus)(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">Semua status</option>
            <option value="ACTIVE">Aktif</option>
            <option value="DISABLED">Nonaktif</option>
            <option value="DELETED">Terhapus</option>
          </select>
          <Button type="submit" variant="secondary" disabled={loading}>
            Cari
          </Button>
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

      <Card title="Pengguna" description={data ? `${data.total} pengguna` : undefined}>
        {loading ? (
          <div className="h-40 flex items-center justify-center text-slate-400">
            <LoadingIndicator />
          </div>
        ) : error ? (
          <ErrorState title="Gagal Memuat" message={error} retry onRetry={load} />
        ) : !data || data.total === 0 ? (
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
                  <th className="py-2 pr-4 font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((u) => {
                  const statusMeta = STATUS_LABELS[u.accountStatus] ?? {
                    label: u.accountStatus,
                    variant: 'neutral' as const,
                  };
                  const isSelf = currentUser?.id === u.id;
                  const isDeleted = u.accountStatus === 'DELETED';
                  return (
                    <tr key={u.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="py-3 pr-4 font-medium text-slate-900">
                        {u.username}
                        {isSelf && <span className="ml-2 text-xs text-slate-400">(Anda)</span>}
                      </td>
                      <td className="py-3 pr-4">
                        <Badge variant={u.role === 'ADMIN' ? 'info' : 'neutral'}>
                          {u.role === 'ADMIN' ? 'Administrator' : 'Pengguna'}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4">
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                      </td>
                      <td className="py-3 pr-4 text-slate-600">{formatDate(u.createdAt)}</td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" variant="outline" onClick={() => openActivity(u)}>
                            Aktivitas
                          </Button>
                          {!isDeleted && !isSelf && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={confirming}
                              onClick={() => {
                                setActionError(null);
                                setPendingStatus({
                                  user: u,
                                  next: u.accountStatus === 'ACTIVE' ? 'DISABLED' : 'ACTIVE',
                                });
                              }}
                            >
                              {u.accountStatus === 'ACTIVE' ? 'Nonaktifkan' : 'Aktifkan'}
                            </Button>
                          )}
                          {!isDeleted && !isSelf && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={confirming}
                              onClick={() => {
                                setActionError(null);
                                setPendingDelete(u);
                              }}
                            >
                              Hapus
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {data.items.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-500">
                Tidak ada pengguna pada halaman ini.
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
        isOpen={pendingStatus !== null}
        onClose={() => {
          if (!confirming) setPendingStatus(null);
        }}
        title={pendingStatus?.next === 'DISABLED' ? 'Nonaktifkan Akun' : 'Aktifkan Akun'}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            {pendingStatus?.next === 'DISABLED'
              ? `Akun "${pendingStatus?.user.username}" akan dinonaktifkan dan semua sesinya dicabut.`
              : `Akun "${pendingStatus?.user.username}" akan diaktifkan kembali.`}
          </p>
          <div className="flex gap-2 justify-end">
            <Button
              variant="outline"
              onClick={() => setPendingStatus(null)}
              disabled={confirming}
            >
              Batal
            </Button>
            <Button variant="secondary" onClick={confirmStatusChange} disabled={confirming}>
              {confirming ? 'Memproses...' : 'Ya, Lanjutkan'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={pendingDelete !== null}
        onClose={() => {
          if (!confirming) setPendingDelete(null);
        }}
        title="Hapus Akun"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Akun <span className="font-medium text-slate-900">{pendingDelete?.username}</span> akan
            dihapus. Dokumen dan data terkait ditahan selama 30 hari sebelum dihapus permanen.
          </p>
          <div className="flex gap-2 justify-end">
            <Button
              variant="outline"
              onClick={() => setPendingDelete(null)}
              disabled={confirming}
            >
              Batal
            </Button>
            <Button variant="secondary" onClick={confirmDelete} disabled={confirming}>
              {confirming ? 'Menghapus...' : 'Ya, Hapus'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={activityUser !== null}
        onClose={() => setActivityUser(null)}
        title={`Aktivitas Akun: ${activityUser?.username ?? ''}`}
      >
        <div className="space-y-3">
          {activityLoading ? (
            <div className="h-32 flex items-center justify-center text-slate-400">
              <LoadingIndicator />
            </div>
          ) : activityError ? (
            <ErrorState
              title="Gagal Memuat Aktivitas"
              message={activityError}
              retry
              onRetry={() => activityUser && loadActivity(activityUser, activityPage)}
            />
          ) : !activityData || activityData.total === 0 ? (
            <EmptyState title="Belum Ada Aktivitas" description="Tidak ada catatan untuk akun ini" />
          ) : (
            <>
              {activityData.items.length === 0 && (
                <p className="py-4 text-center text-sm text-slate-500">
                  Tidak ada aktivitas pada halaman ini.
                </p>
              )}
              <ul className="divide-y divide-slate-100">
                {activityData.items.map((item) => (
                  <li key={item.id} className="py-2">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-medium text-slate-800">
                        {ACTIVITY_LABELS[item.action] ?? item.action}
                      </span>
                      <span className="text-xs text-slate-500">{formatDateTime(item.createdAt)}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {item.actor?.username ? `oleh ${item.actor.username}` : 'sistem'}
                    </div>
                  </li>
                ))}
              </ul>
              <ListPagination
                page={activityData.page}
                limit={activityData.limit}
                total={activityData.total}
                onChange={setActivityPage}
                disabled={activityLoading}
              />
            </>
          )}
        </div>
      </Modal>
    </div>
  );
};
