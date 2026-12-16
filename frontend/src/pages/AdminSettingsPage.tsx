import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, ErrorState, Input, Label, LoadingIndicator } from '@/components';
import { buildBrandingUpdate, useAppSettings } from '@/features/settings';
import {
  getAppSettings,
  getDriveMonitoring,
  getStorageSettings,
  updateAppSettings,
  updateStorageSettings,
} from '@/services';
import { formatApiError } from '@/services/http';
import { AppSettings, DriveMonitoringReport, StorageSettings } from '@/types';
import { formatBytes } from '@/utils';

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

const HEALTH_LABELS: Record<string, string> = {
  OK: 'Aman',
  WARNING: 'Peringatan',
  CRITICAL: 'Kritis',
  UNKNOWN: 'Tidak diketahui',
};

export const AdminSettingsPage: React.FC = () => {
  const { refresh } = useAppSettings();
  const [branding, setBranding] = useState<AppSettings | null>(null);
  const [storage, setStorage] = useState<StorageSettings | null>(null);
  const [monitoring, setMonitoring] = useState<DriveMonitoringReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [savingBranding, setSavingBranding] = useState(false);
  const [savingStorage, setSavingStorage] = useState(false);
  const [warning, setWarning] = useState('80');
  const [critical, setCritical] = useState('95');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [app, thresholds, monitor] = await Promise.all([
        getAppSettings(),
        getStorageSettings(),
        getDriveMonitoring().catch(() => null),
      ]);
      setBranding(app);
      setStorage(thresholds);
      setWarning(String(thresholds.warning));
      setCritical(String(thresholds.critical));
      setMonitoring(monitor);
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat pengaturan aplikasi.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onSaveBranding = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!branding) return;
    setSavingBranding(true);
    setNotice(null);
    setError(null);
    try {
      const saved = await updateAppSettings(
        buildBrandingUpdate({
          appName: branding.appName,
          logoUrl: branding.logoUrl,
        }),
      );
      setBranding(saved);
      await refresh();
      setNotice('Informasi aplikasi berhasil diperbarui.');
    } catch (err) {
      setError(formatApiError(err, 'Gagal menyimpan informasi aplikasi.'));
    } finally {
      setSavingBranding(false);
    }
  };

  const onSaveStorage = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingStorage(true);
    setNotice(null);
    setError(null);
    try {
      const saved = await updateStorageSettings({
        warning: Number(warning),
        critical: Number(critical),
      });
      setStorage(saved);
      setNotice('Ambang batas penyimpanan berhasil diperbarui.');
      void load();
    } catch (err) {
      setError(formatApiError(err, 'Gagal menyimpan ambang batas penyimpanan.'));
    } finally {
      setSavingStorage(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <LoadingIndicator />
      </div>
    );
  }

  if (error && !branding) {
    return <ErrorState title="Pengaturan Tidak Tersedia" message={error} retry onRetry={() => void load()} />;
  }

  if (!branding || !storage) return null;

  const usage = monitoring?.usage ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Pengaturan Aplikasi</h1>
        <p className="mt-1 text-sm text-slate-500">
          Kelola identitas aplikasi dan ambang peringatan penyimpanan. Profil organisasi utama
          dikelola dari halaman <Link className="text-emerald-700 hover:underline" to="/pengaturan">Pengaturan</Link>.
        </p>
      </div>

      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</div>
      )}
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      <Card title="Identitas Aplikasi" description="Nama dan logo aplikasi yang ditampilkan kepada pengguna">
        <form onSubmit={onSaveBranding} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="app-name">Nama Aplikasi *</Label>
            <Input id="app-name" required value={branding.appName} onChange={(e) => setBranding({ ...branding, appName: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="app-logo">URL Logo</Label>
            <Input id="app-logo" type="url" placeholder="https://…" value={branding.logoUrl ?? ''} onChange={(e) => setBranding({ ...branding, logoUrl: e.target.value || null })} />
          </div>
          <div className="flex justify-end gap-2 md:col-span-2">
            <Button type="submit" disabled={savingBranding}>
              {savingBranding ? 'Menyimpan...' : 'Simpan Aplikasi'}
            </Button>
          </div>
        </form>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Penyimpanan Google Drive" description="Status kuota dan ambang peringatan">
          {monitoring && monitoring.connected ? (
            <div className="space-y-3 text-sm">
              <div className="flex items-center gap-2">
                <span className="font-medium text-slate-900">{monitoring.connectedEmail || 'Akun terhubung'}</span>
                <Badge variant={usage?.status === 'CRITICAL' ? 'warning' : usage?.status === 'WARNING' ? 'warning' : 'success'}>
                  {HEALTH_LABELS[usage?.status ?? 'UNKNOWN'] ?? usage?.status}
                </Badge>
              </div>
              {usage ? (
                <>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full ${usage.status === 'CRITICAL' ? 'bg-red-500' : usage.status === 'WARNING' ? 'bg-amber-500' : 'bg-emerald-500'}`}
                      style={{ width: `${Math.min(100, usage.usedPercent ?? 0)}%` }}
                    />
                  </div>
                  <p className="text-slate-600">
                    {formatBytes(usage.usedBytes)}
                    {usage.totalBytes ? ` dari ${formatBytes(usage.totalBytes)}` : ''}
                    {usage.usedPercent !== null ? ` (${usage.usedPercent}%)` : ''} · sisa{' '}
                    {formatBytes(usage.remainingBytes)}
                  </p>
                </>
              ) : (
                <p className="text-slate-500">Informasi kuota belum tersedia.</p>
              )}
              <p className="text-xs text-slate-400">
                Sinkronisasi terakhir: {formatDateTime(monitoring.lastSync?.syncedAt)} · Diperiksa{' '}
                {formatDateTime(monitoring.checkedAt)}
              </p>
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              Google Drive belum terhubung. Hubungkan akun dari halaman Pengaturan untuk melihat monitoring kuota.
            </p>
          )}
        </Card>

        <Card title="Ambang Batas Penyimpanan" description="Peringatan saat penggunaan melewati ambang">
          <form onSubmit={onSaveStorage} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="storage-warning">Peringatan (%)</Label>
                <Input id="storage-warning" type="number" min={1} max={100} value={warning} onChange={(e) => setWarning(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="storage-critical">Kritis (%)</Label>
                <Input id="storage-critical" type="number" min={1} max={100} value={critical} onChange={(e) => setCritical(e.target.value)} required />
              </div>
            </div>
            <p className="text-xs text-slate-400">Nilai kritis harus lebih besar dari nilai peringatan. Terakhir diperbarui {formatDateTime(storage.updatedAt)}.</p>
            <div className="flex justify-end">
              <Button type="submit" disabled={savingStorage}>
                {savingStorage ? 'Menyimpan...' : 'Simpan Ambang Batas'}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
};
