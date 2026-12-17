import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Card, EmptyState, ErrorState, Label, ListPagination, LoadingIndicator } from '@/components';
import { listNotifications, markAllNotificationsRead, markNotificationRead } from '@/services/api';
import { formatApiError } from '@/services/http';
import { useClampedPage } from '@/hooks';
import { NotificationItem, Paginated } from '@/types';
import { cn } from '@/utils';

const TYPE_OPTIONS = [
  { value: '', label: 'Semua tipe' },
  { value: 'DISPOSITION_RECEIVED', label: 'Disposisi diterima' },
  { value: 'DISPOSITION_UPDATED', label: 'Disposisi diperbarui' },
  { value: 'DOCUMENT_SHARED', label: 'Dokumen dibagikan' },
  { value: 'SYSTEM_NOTICE', label: 'Sistem' },
  { value: 'ACCOUNT_NOTICE', label: 'Akun' },
];

function target(item: NotificationItem): string {
  if (item.relatedDocumentId) return `/arsip-surat/${item.relatedDocumentId}`;
  if (item.notificationType === 'DISPOSITION_RECEIVED' || item.notificationType === 'DISPOSITION_UPDATED') return '/disposisi';
  return '/notifikasi';
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const NotificationsPage: React.FC = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<Paginated<NotificationItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const reconcilePage = useClampedPage(page, setPage);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [type, setType] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listNotifications({ page, limit: 20, ...(unreadOnly ? { unread: true } : {}), ...(type ? { type } : {}) });
      setData(result);
      reconcilePage(result.total, result.limit);
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat notifikasi.'));
    } finally {
      setLoading(false);
    }
  }, [page, unreadOnly, type, reconcilePage]);

  useEffect(() => { load(); }, [load]);

  const onRead = async (item: NotificationItem) => {
    setBusy(true);
    try { await markNotificationRead(item.id); setNotice('Notifikasi ditandai dibaca.'); await load(); }
    catch (err) { setError(formatApiError(err, 'Gagal menandai notifikasi.')); }
    finally { setBusy(false); }
  };

  const onReadAll = async () => {
    setBusy(true);
    try { await markAllNotificationsRead(); setNotice('Semua notifikasi ditandai dibaca.'); await load(); }
    catch (err) { setError(formatApiError(err, 'Gagal menandai semua notifikasi.')); }
    finally { setBusy(false); }
  };

  const onOpen = async (item: NotificationItem) => {
    const dest = target(item);
    if (item.readAt === null) { try { await markNotificationRead(item.id); } catch { /* best effort */ } }
    navigate(dest);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Notifikasi</h1>
            <p className="mt-2 text-sm text-slate-600">Pusat notifikasi disposisi dan dokumen Anda.</p>
          </div>
          <Button variant="outline" onClick={() => void onReadAll()} disabled={busy || loading}>Tandai semua dibaca</Button>
        </div>
      </div>
      {notice && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</div>}
      <Card title="Daftar Notifikasi" description={data ? `${data.total} notifikasi` : undefined}>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <div className="w-56">
            <Label htmlFor="notif-type">Tipe</Label>
            <select id="notif-type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} className="block w-full rounded-md border border-slate-300 shadow-sm px-3 py-2 text-sm bg-white">
              {TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700 pb-2">
            <input type="checkbox" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(1); }} />
            Belum dibaca saja
          </label>
        </div>
        {loading ? <div className="h-40 flex items-center justify-center text-slate-400"><LoadingIndicator /></div> : error ? <ErrorState title="Gagal Memuat" message={error} retry onRetry={load} /> : !data || data.total === 0 ? <EmptyState title="Belum Ada Notifikasi" description="Notifikasi baru akan muncul di sini." /> : (
          <div className="space-y-2">
            {data.items.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-500">Tidak ada notifikasi pada halaman ini.</p>
            )}
            {data.items.map((item) => {
              const unread = item.readAt === null;
              return (
                <div key={item.id} className={cn('rounded-lg border px-4 py-3 flex items-start justify-between gap-4', unread ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200 bg-white')}>
                  <button type="button" className="text-left min-w-0 flex-1" onClick={() => void onOpen(item)}>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium text-slate-900">{item.title}</p>
                      <Badge variant={unread ? 'info' : 'neutral'}>{TYPE_OPTIONS.find((o) => o.value === item.notificationType)?.label ?? item.notificationType}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{item.message}</p>
                    <p className="mt-1 text-xs text-slate-400">{formatDate(item.createdAt)}{item.relatedDocumentId ? ' ? terkait dokumen' : ''}</p>
                  </button>
                  {unread && <Button size="sm" variant="outline" disabled={busy} onClick={() => void onRead(item)}>Baca</Button>}
                </div>
              );
            })}
            <ListPagination page={data.page} limit={data.limit} total={data.total} onChange={setPage} disabled={loading} />
          </div>
        )}
      </Card>
    </div>
  );
};
