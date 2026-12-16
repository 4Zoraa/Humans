import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingIndicator } from '@/components';
import { useAuth } from '@/features/auth';
import { getDashboardSummary } from '@/services';
import { formatApiError } from '@/services/http';
import { DashboardSummary } from '@/types';
import { formatBytes } from '@/utils';

const TYPE_LABELS: Record<string, string> = {
  INCOMING_LETTER: 'Surat Masuk',
  OUTGOING_LETTER: 'Surat Keluar',
  INTERNAL_LETTER: 'Surat Internal',
  OTHER: 'Lainnya',
  REPORT: 'Laporan',
  ADMINISTRATIVE_DATA: 'Data Administratif',
};

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Draf',
  ACTIVE: 'Aktif',
  ARCHIVED: 'Diarsipkan',
  DELETED: 'Terhapus',
  PENDING: 'Menunggu',
  IN_PROGRESS: 'Diproses',
  COMPLETED: 'Selesai',
};

function formatDate(value: string | null | undefined): string {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '-';
  return new Date(value).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function BarRow({
  label,
  value,
  max,
  color = 'bg-emerald-500',
}: {
  label: string;
  value: number;
  max: number;
  color?: string;
}) {
  const percent = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-36 shrink-0 text-slate-600">{label}</span>
      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${percent}%` }} />
      </div>
      <span className="w-10 shrink-0 text-right font-medium text-slate-900">{value}</span>
    </div>
  );
}

function toDateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export const HomePage: React.FC = () => {
  const { user } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const today = new Date();
  const thirtyDaysAgo = new Date(today.getTime() - 29 * 24 * 60 * 60 * 1000);
  const [from, setFrom] = useState(toDateInput(thirtyDaysAgo));
  const [to, setTo] = useState(toDateInput(today));
  const [granularity, setGranularity] = useState<'auto' | 'day' | 'week' | 'month'>('auto');

  const load = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const result = await getDashboardSummary({
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
          granularity,
        });
        setSummary(result);
      } catch (err) {
        setError(formatApiError(err, 'Gagal memuat dashboard.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [from, to, granularity],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => void load(true), 60_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const applyPreset = (preset: '30d' | '90d' | 'year') => {
    const end = new Date();
    const start = new Date(end);
    if (preset === '30d') start.setDate(end.getDate() - 29);
    if (preset === '90d') start.setDate(end.getDate() - 89);
    if (preset === 'year') start.setMonth(0, 1);
    setFrom(toDateInput(start));
    setTo(toDateInput(end));
  };

  if (loading && !summary) {
    return (
      <div className="flex h-64 items-center justify-center">
        <LoadingIndicator />
      </div>
    );
  }

  if (error && !summary) {
    return <ErrorState title="Dashboard Tidak Tersedia" message={error} retry onRetry={() => void load()} />;
  }

  if (!summary) return null;

  const maxTrend = Math.max(1, ...summary.trends.map((bucket) => bucket.total));
  const maxType = Math.max(1, ...Object.values(summary.summary.byType));
  const maxStatus = Math.max(1, ...Object.values(summary.summary.byStatus));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="mt-1 text-sm text-slate-500">
            Selamat datang, {user?.username ?? 'Pengguna'}. Statistik diperbarui{' '}
            {formatDateTime(summary.generatedAt)}.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load(true)} disabled={refreshing}>
          <RefreshCw className={`mr-1.5 h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          Muat Ulang
        </Button>
      </div>

      <Card title="Filter Tren" description="Periode untuk grafik tren dokumen">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500" htmlFor="dash-from">Dari</label>
            <input
              id="dash-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500" htmlFor="dash-to">Sampai</label>
            <input
              id="dash-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500" htmlFor="dash-gran">Granularitas</label>
            <select
              id="dash-gran"
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as typeof granularity)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="auto">Otomatis</option>
              <option value="day">Harian</option>
              <option value="week">Mingguan</option>
              <option value="month">Bulanan</option>
            </select>
          </div>
          <Button size="sm" onClick={() => applyPreset('30d')} variant="outline">30 hari</Button>
          <Button size="sm" onClick={() => applyPreset('90d')} variant="outline">90 hari</Button>
          <Button size="sm" onClick={() => applyPreset('year')} variant="outline">Tahun ini</Button>
        </div>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Total Dokumen', value: summary.summary.total },
          { label: 'Surat Masuk', value: summary.summary.incoming.total },
          { label: 'Surat Keluar', value: summary.summary.outgoing.total },
          {
            label: 'Disposisi Menunggu',
            value: summary.dispositions.received.byStatus.PENDING ?? 0,
          },
        ].map((item) => (
          <Card key={item.label}>
            <p className="text-sm text-slate-500">{item.label}</p>
            <p className="mt-1 text-3xl font-bold text-slate-900">{item.value}</p>
          </Card>
        ))}
      </div>

      <Card title="Tren Dokumen" description={`Berdasarkan tanggal pembuatan (${summary.range.granularity})`}>
        {summary.trends.length === 0 ? (
          <EmptyState title="Tidak Ada Data Tren" description="Belum ada dokumen pada periode yang dipilih." />
        ) : (
          <div className="flex h-48 items-end gap-1.5 overflow-x-auto pb-1">
            {summary.trends.map((bucket) => (
              <div key={bucket.start} className="flex min-w-[28px] flex-1 flex-col items-center gap-1" title={`${formatDate(bucket.start)}: ${bucket.total} dokumen`}>
                <span className="text-[11px] font-medium text-slate-600">{bucket.total > 0 ? bucket.total : ''}</span>
                <div
                  className="w-full rounded-t bg-emerald-500"
                  style={{ height: `${Math.max(3, Math.round((bucket.total / maxTrend) * 140))}px` }}
                />
                <span className="text-[10px] text-slate-400">
                  {new Date(bucket.start).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Dokumen per Kategori">
          <div className="space-y-2.5">
            {Object.entries(summary.summary.byType).map(([type, value]) => (
              <BarRow key={type} label={TYPE_LABELS[type] ?? type} value={value} max={maxType} />
            ))}
          </div>
        </Card>
        <Card title="Dokumen per Status">
          <div className="space-y-2.5">
            {Object.entries(summary.summary.byStatus).map(([status, value]) => (
              <BarRow key={status} label={STATUS_LABELS[status] ?? status} value={value} max={maxStatus} color="bg-sky-500" />
            ))}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Ringkasan Surat">
          <div className="space-y-4 text-sm">
            {(['incoming', 'outgoing'] as const).map((kind) => (
              <div key={kind}>
                <p className="mb-1 font-medium text-slate-900">
                  {kind === 'incoming' ? 'Surat Masuk' : 'Surat Keluar'} — {summary.summary[kind].total} dokumen
                </p>
                <p className="text-slate-500">
                  {Object.entries(summary.summary[kind].byStatus)
                    .map(([status, value]) => `${STATUS_LABELS[status] ?? status}: ${value}`)
                    .join(' · ')}
                </p>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Disposisi">
          <div className="space-y-2 text-sm text-slate-600">
            <p>
              Diterima: {summary.dispositions.received.total} (
              {Object.entries(summary.dispositions.received.byStatus)
                .map(([status, value]) => `${STATUS_LABELS[status] ?? status}: ${value}`)
                .join(' · ')}
              )
            </p>
            <p>
              Terkirim: {summary.dispositions.sent.total} (
              {Object.entries(summary.dispositions.sent.byStatus)
                .map(([status, value]) => `${STATUS_LABELS[status] ?? status}: ${value}`)
                .join(' · ')}
              )
            </p>
            {summary.dispositions.pendingReceived.length > 0 && (
              <div className="pt-2">
                <p className="mb-2 font-medium text-slate-900">Menunggu tindak lanjut</p>
                <ul className="space-y-2">
                  {summary.dispositions.pendingReceived.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 rounded-md border border-slate-200 px-3 py-2">
                      <span className="truncate">
                        <Link className="font-medium text-emerald-700 hover:underline" to={`/arsip-surat/${item.document.id}`}>
                          {item.document.title}
                        </Link>{' '}
                        <span className="text-slate-400">dari {item.sender.username}</span>
                      </span>
                      <Badge variant="warning">Menunggu</Badge>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Dokumen Terbaru">
          {summary.recentDocuments.length === 0 ? (
            <EmptyState title="Belum Ada Dokumen" description="Dokumen yang Anda buat atau terima akan muncul di sini." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {summary.recentDocuments.map((document) => (
                <li key={document.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <Link className="font-medium text-slate-900 hover:text-emerald-700" to={`/arsip-surat/${document.id}`}>
                      {document.title}
                    </Link>
                    <p className="truncate text-xs text-slate-400">
                      {TYPE_LABELS[document.documentType] ?? document.documentType}
                      {document.documentNumber ? ` · ${document.documentNumber}` : ''} · {formatDate(document.createdAt)}
                    </p>
                  </div>
                  <Badge variant="neutral">{STATUS_LABELS[document.status] ?? document.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Aktivitas Terakhir Anda">
          {summary.recentActivity.length === 0 ? (
            <EmptyState title="Belum Ada Aktivitas" description="Aktivitas akun Anda akan muncul di sini." />
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {summary.recentActivity.map((activity) => (
                <li key={activity.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="font-medium text-slate-700">{activity.action}</span>
                  <span className="text-xs text-slate-400">{formatDateTime(activity.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {summary.admin && (
        <Card title="Ringkasan Administrator" description="Data agregat sistem (tanpa isi dokumen pengguna)">
          <div className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
            <div><p className="text-slate-500">Total Pengguna</p><p className="text-xl font-bold text-slate-900">{summary.admin.users.total}</p></div>
            <div><p className="text-slate-500">Aktif</p><p className="text-xl font-bold text-slate-900">{summary.admin.users.active}</p></div>
            <div><p className="text-slate-500">Nonaktif</p><p className="text-xl font-bold text-slate-900">{summary.admin.users.disabled}</p></div>
            <div><p className="text-slate-500">Terhapus</p><p className="text-xl font-bold text-slate-900">{summary.admin.users.deleted}</p></div>
            <div><p className="text-slate-500">Dokumen Aktif</p><p className="text-xl font-bold text-slate-900">{summary.admin.storage.documents.active}</p></div>
            <div><p className="text-slate-500">File Lampiran</p><p className="text-xl font-bold text-slate-900">{summary.admin.storage.files.active}</p></div>
            <div><p className="text-slate-500">Ukuran Lampiran</p><p className="text-xl font-bold text-slate-900">{formatBytes(summary.admin.storage.files.totalBytes)}</p></div>
            <div><p className="text-slate-500">Gagal Unggah</p><p className="text-xl font-bold text-slate-900">{summary.admin.storage.files.failedUploads}</p></div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/admin/manage-users"><Button size="sm" variant="outline">Kelola Pengguna</Button></Link>
            <Link to="/admin/settings"><Button size="sm" variant="outline">Pengaturan Aplikasi</Button></Link>
          </div>
        </Card>
      )}
    </div>
  );
};
