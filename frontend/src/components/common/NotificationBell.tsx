import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { listNotifications, markAllNotificationsRead, markNotificationRead } from '@/services/api';
import { formatApiError } from '@/services/http';
import { NotificationItem } from '@/types';
import { cn } from '@/utils';

function timeAgo(value: string): string {
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'Baru saja';
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  return `${days} hari lalu`;
}

function notificationTarget(item: NotificationItem): string {
  if (item.relatedDocumentId) return `/arsip-surat/${item.relatedDocumentId}`;
  if (item.notificationType === 'DISPOSITION_RECEIVED' || item.notificationType === 'DISPOSITION_UPDATED') return '/disposisi';
  return '/notifikasi';
}

const TYPE_LABELS: Record<string, string> = {
  DISPOSITION_RECEIVED: 'Disposisi',
  DISPOSITION_UPDATED: 'Disposisi',
  DOCUMENT_SHARED: 'Dokumen',
  SYSTEM_NOTICE: 'Sistem',
  ACCOUNT_NOTICE: 'Akun',
};

export const NotificationBell: React.FC = () => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    try {
      const [unreadPage, recent] = await Promise.all([
        listNotifications({ unread: true, limit: 1 }),
        listNotifications({ limit: 8 }),
      ]);
      setUnread(unreadPage.total);
      setItems(recent.items);
    } catch {
      // The bell is non-critical; keep the previous state on failure.
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const onToggle = () => {
    setOpen((prev) => {
      if (!prev) {
        setLoading(true);
        setError(null);
        refresh()
          .catch(() => undefined)
          .finally(() => setLoading(false));
      }
      return !prev;
    });
  };

  const onMarkRead = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await markNotificationRead(id);
      await refresh();
    } catch (err) {
      setError(formatApiError(err, 'Gagal menandai notifikasi.'));
    } finally {
      setBusy(false);
    }
  };

  const onOpenItem = async (item: NotificationItem) => {
    const target = notificationTarget(item);
    setOpen(false);
    if (item.readAt === null) {
      try { await markNotificationRead(item.id); } catch { /* best effort */ }
      void refresh();
    }
    navigate(target);
  };

  const onMarkAllRead = async () => {
    setBusy(true);
    setError(null);
    try {
      await markAllNotificationsRead();
      await refresh();
    } catch (err) {
      setError(formatApiError(err, 'Gagal menandai semua notifikasi.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={onToggle}
        className="relative rounded-md p-1.5 hover:bg-slate-100 transition-colors"
        aria-label={unread > 0 ? `Notifikasi (${unread} belum dibaca)` : 'Notifikasi'}
        aria-expanded={open}
      >
        <Bell className="h-4 w-4 text-slate-500" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-semibold flex items-center justify-center">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-lg border border-slate-200 bg-white shadow-lg z-50">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">Notifikasi</h3>
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => { setOpen(false); navigate('/notifikasi'); }} className="text-xs text-slate-600 hover:text-slate-800">Lihat semua</button>
              <button
                type="button"
                onClick={onMarkAllRead}
                disabled={busy || unread === 0}
                className="text-xs text-emerald-700 hover:text-emerald-800 disabled:opacity-40"
              >
                Tandai semua dibaca
              </button>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto">
            {loading ? (
              <p className="px-4 py-6 text-sm text-slate-500 text-center">Memuat notifikasi...</p>
            ) : error ? (
              <p className="px-4 py-6 text-sm text-red-600 text-center">{error}</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-slate-500 text-center">
                Belum ada notifikasi
              </p>
            ) : (
              <ul>
                {items.map((item) => {
                  const isUnread = item.readAt === null;
                  return (
                    <li
                      key={item.id}
                      className={cn(
                        'px-4 py-3 border-b border-slate-50 last:border-b-0 cursor-pointer hover:bg-slate-50',
                        isUnread && 'bg-emerald-50/40',
                      )}
                      onClick={() => void onOpenItem(item)}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium text-slate-900 truncate">{item.title}</p>
                            <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">{TYPE_LABELS[item.notificationType] ?? item.notificationType}</span>
                          </div>
                          <p className="text-xs text-slate-600 line-clamp-2">{item.message}</p>
                          <p className="mt-1 text-[11px] text-slate-400">{timeAgo(item.createdAt)}</p>
                        </div>
                        {isUnread && (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); void onMarkRead(item.id); }}
                            disabled={busy}
                            className="shrink-0 text-[11px] text-emerald-700 hover:text-emerald-800 disabled:opacity-40"
                          >
                            Baca
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
