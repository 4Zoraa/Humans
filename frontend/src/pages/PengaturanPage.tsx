import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { HardDrive, RefreshCw, Unlink, UploadCloud } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, Input, Label, LoadingIndicator, Modal } from '@/components';
import { useAuth } from '@/features/auth';
import {
  buildPreferenceUpdate,
  isMissingMainProfileError,
  MainOrganizationProfileCard,
  useTheme,
} from '@/features/settings';
import {
  beginDriveConnect,
  createMainOrganizationProfile,
  createOrganizationProfile,
  deleteOrganizationProfile,
  disconnectDrive,
  getDriveMonitoring,
  getDriveQuota,
  getDriveStatus,
  getMainOrganizationProfile,
  listOrganizationProfiles,
  syncDrive,
  updateOrganizationProfile,
} from '@/services';
import { formatApiError } from '@/services/http';
import {
  CreateOrganizationProfileInput,
  DriveMonitoringReport,
  DriveQuotaReport,
  DriveStatus,
  DriveSyncResult,
  OrganizationProfile,
  Paginated,
  UpdateOrganizationProfileInput,
} from '@/types';
import { formatBytes, nullableText } from '@/utils';

const DRIVE_REASONS: Record<string, string> = {
  state: 'Sesi autentikasi tidak valid atau kedaluwarsa. Silakan mulai ulang.',
  denied: 'Izin akses Google Drive dibatalkan.',
  exchange: 'Pertukaran kode autentikasi dengan Google gagal.',
  folder: 'Gagal menyiapkan folder penyimpanan di Google Drive.',
  refresh: 'Google tidak mengeluarkan refresh token. Coba lagi.',
};

function formatDateTime(value: string | null): string {
  if (!value) return '-';
  return new Date(value).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const PengaturanPage: React.FC = () => {
  const { isAdmin } = useAuth();
  const { preferences, savePreferences } = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<'tampilan' | 'organisasi' | 'penyimpanan'>('tampilan');
  const [prefTheme, setPrefTheme] = useState(preferences.theme);
  const [prefInApp, setPrefInApp] = useState(preferences.inAppNotifications);
  const [prefReceived, setPrefReceived] = useState(preferences.notifyDispositionReceived);
  const [prefUpdated, setPrefUpdated] = useState(preferences.notifyDispositionUpdated);
  const [prefShared, setPrefShared] = useState(preferences.notifyDocumentShared);
  const [prefSystem, setPrefSystem] = useState(preferences.notifySystemNotice);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefNotice, setPrefNotice] = useState<string | null>(null);
  const [prefError, setPrefError] = useState<string | null>(null);
  const [monitoring, setMonitoring] = useState<DriveMonitoringReport | null>(null);

  useEffect(() => {
    setPrefTheme(preferences.theme);
    setPrefInApp(preferences.inAppNotifications);
    setPrefReceived(preferences.notifyDispositionReceived);
    setPrefUpdated(preferences.notifyDispositionUpdated);
    setPrefShared(preferences.notifyDocumentShared);
    setPrefSystem(preferences.notifySystemNotice);
  }, [preferences]);

  const onSavePreferences = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingPrefs(true);
    setPrefError(null);
    try {
      await savePreferences(
        buildPreferenceUpdate({
          theme: prefTheme,
          inAppNotifications: prefInApp,
          notifyDispositionReceived: prefReceived,
          notifyDispositionUpdated: prefUpdated,
          notifyDocumentShared: prefShared,
          notifySystemNotice: prefSystem,
        }),
      );
      setPrefNotice('Preferensi tampilan dan notifikasi berhasil disimpan.');
    } catch (err) {
      setPrefError(formatApiError(err, 'Gagal menyimpan preferensi.'));
    } finally {
      setSavingPrefs(false);
    }
  };

  const [status, setStatus] = useState<DriveStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<'connect' | 'disconnect' | 'sync' | 'quota' | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const [quota, setQuota] = useState<DriveQuotaReport | null>(null);
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<DriveSyncResult | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isAdmin) {
      setStatus(null);
      setQuota(null);
      setMonitoring(null);
      setSyncResult(null);
      setLoadError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const result = await getDriveStatus();
      setStatus(result);
      if (result.connected) {
        try {
          setQuota(await getDriveQuota());
          setQuotaError(null);
        } catch (err) {
          setQuota(null);
          setQuotaError(formatApiError(err, 'Gagal memuat kuota penyimpanan.'));
        }
        try {
          setMonitoring(await getDriveMonitoring());
        } catch {
          setMonitoring(null);
        }
      } else {
        setQuota(null);
        setSyncResult(null);
        setMonitoring(null);
      }
    } catch (err) {
      setLoadError(formatApiError(err, 'Gagal memuat status Google Drive.'));
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (!isAdmin && activeTab === 'penyimpanan') {
      setActiveTab('tampilan');
    }
  }, [isAdmin, activeTab]);

  // Consume the OAuth callback query parameters exactly once.
  useEffect(() => {
    const drive = searchParams.get('drive');
    if (!drive) return;
    if (!isAdmin) {
      setSearchParams({}, { replace: true });
      return;
    }
    if (drive === 'connected') {
      setNotice('Google Drive berhasil terhubung.');
      setActionError(null);
      loadStatus();
    } else if (drive === 'error') {
      const reason = searchParams.get('reason') ?? '';
      setActionError(DRIVE_REASONS[reason] ?? 'Terjadi kesalahan saat menghubungkan Google Drive.');
      setNotice(null);
    }
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams, loadStatus, isAdmin]);

  const onConnect = async () => {
    setBusy('connect');
    setActionError(null);
    setNotice(null);
    try {
      const url = await beginDriveConnect();
      window.location.assign(url);
    } catch (err) {
      setActionError(formatApiError(err, 'Gagal memulai autentikasi Google.'));
      setBusy(null);
    }
  };

  const onDisconnect = async () => {
    setBusy('disconnect');
    setActionError(null);
    try {
      await disconnectDrive();
      setNotice('Google Drive telah diputuskan. File yang sudah tersimpan tidak dihapus.');
      setConfirmDisconnect(false);
      await loadStatus();
    } catch (err) {
      setActionError(formatApiError(err, 'Gagal memutuskan Google Drive.'));
      setConfirmDisconnect(false);
    } finally {
      setBusy(null);
    }
  };

  const onSync = async () => {
    setBusy('sync');
    setActionError(null);
    setNotice(null);
    try {
      setSyncResult(await syncDrive());
      setQuota(await getDriveQuota());
      setQuotaError(null);
      try {
        setMonitoring(await getDriveMonitoring());
      } catch {
        setMonitoring(null);
      }
    } catch (err) {
      setActionError(formatApiError(err, 'Gagal menyinkronkan metadata.'));
    } finally {
      setBusy(null);
    }
  };

  const onRefreshQuota = async () => {
    setBusy('quota');
    setQuotaError(null);
    try {
      setQuota(await getDriveQuota());
    } catch (err) {
      setQuotaError(formatApiError(err, 'Gagal memuat kuota penyimpanan.'));
    } finally {
      setBusy(null);
    }
  };

  const [mainProfile, setMainProfile] = useState<OrganizationProfile | null>(null);
  const [mainLoading, setMainLoading] = useState(true);
  const [mainError, setMainError] = useState<string | null>(null);

  const [orgProfiles, setOrgProfiles] = useState<Paginated<OrganizationProfile> | null>(null);
  const [orgLoading, setOrgLoading] = useState(true);
  const [orgError, setOrgError] = useState<string | null>(null);

  const [profileFormOpen, setProfileFormOpen] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [isMainEdit, setIsMainEdit] = useState(false);
  const [creatingMain, setCreatingMain] = useState(false);
  const [profileForm, setProfileForm] = useState({
    organizationName: '',
    address: '',
    phone: '',
    email: '',
    responsiblePerson: '',
    letterheadInfo: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<OrganizationProfile | null>(null);
  const [deletingProfile, setDeletingProfile] = useState(false);
  const [deleteProfileError, setDeleteProfileError] = useState<string | null>(null);

  const loadMain = useCallback(async () => {
    setMainLoading(true);
    setMainError(null);
    try {
      setMainProfile(await getMainOrganizationProfile());
    } catch (err) {
      if (isMissingMainProfileError(err)) {
        // 404 means MAIN has not been provisioned: an empty state, not a failure.
        setMainProfile(null);
      } else {
        setMainError(formatApiError(err, 'Gagal memuat profil organisasi utama.'));
      }
    } finally {
      setMainLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMain();
  }, [loadMain]);

  const loadProfiles = useCallback(async () => {
    setOrgLoading(true);
    setOrgError(null);
    try {
      const result = await listOrganizationProfiles({ limit: 20 });
      setOrgProfiles(result);
    } catch (err) {
      setOrgError(formatApiError(err, 'Gagal memuat profil organisasi.'));
    } finally {
      setOrgLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  const openCreateProfile = () => {
    setEditingProfileId(null);
    setIsMainEdit(false);
    setCreatingMain(false);
    setProfileForm({
      organizationName: '',
      address: '',
      phone: '',
      email: '',
      responsiblePerson: '',
      letterheadInfo: '',
    });
    setProfileSaveError(null);
    setProfileFormOpen(true);
  };

  const openCreateMainProfile = () => {
    setEditingProfileId(null);
    setIsMainEdit(true);
    setCreatingMain(true);
    setProfileForm({
      organizationName: '',
      address: '',
      phone: '',
      email: '',
      responsiblePerson: '',
      letterheadInfo: '',
    });
    setProfileSaveError(null);
    setProfileFormOpen(true);
  };

  const openEditProfile = async (profile: OrganizationProfile) => {
    setEditingProfileId(profile.id);
    setIsMainEdit(profile.profileType === 'MAIN');
    setCreatingMain(false);
    setProfileForm({
      organizationName: profile.organizationName,
      address: profile.address ?? '',
      phone: profile.phone ?? '',
      email: profile.email ?? '',
      responsiblePerson: profile.responsiblePerson ?? '',
      letterheadInfo: profile.letterheadInfo ?? '',
    });
    setProfileSaveError(null);
    setProfileFormOpen(true);
  };

  const onSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    const organizationName = profileForm.organizationName.trim();
    if (!organizationName) {
      setProfileSaveError('Nama organisasi wajib diisi.');
      return;
    }
    setSavingProfile(true);
    setProfileSaveError(null);
    const input: CreateOrganizationProfileInput = {
      organizationName,
      address: profileForm.address.trim() || undefined,
      phone: profileForm.phone.trim() || undefined,
      email: profileForm.email.trim() || undefined,
      responsiblePerson: profileForm.responsiblePerson.trim() || undefined,
      letterheadInfo: profileForm.letterheadInfo.trim() || undefined,
    };
    const updateInput: UpdateOrganizationProfileInput = {
      organizationName,
      // null clears a stored value; undefined would be dropped by JSON and
      // silently keep the old value.
      address: nullableText(profileForm.address),
      phone: nullableText(profileForm.phone),
      email: nullableText(profileForm.email),
      responsiblePerson: nullableText(profileForm.responsiblePerson),
      letterheadInfo: nullableText(profileForm.letterheadInfo),
    };
    try {
      if (creatingMain) {
        await createMainOrganizationProfile(input);
        setNotice('Profil organisasi utama berhasil dibuat.');
      } else if (editingProfileId) {
        await updateOrganizationProfile(editingProfileId, updateInput);
        setNotice(isMainEdit ? 'Profil organisasi utama diperbarui.' : 'Profil organisasi diperbarui.');
      } else {
        await createOrganizationProfile(input);
        setNotice('Profil organisasi baru berhasil dibuat.');
      }
      setProfileFormOpen(false);
      await loadMain();
      await loadProfiles();
    } catch (err) {
      setProfileSaveError(formatApiError(err, 'Gagal menyimpan profil organisasi.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const onDeleteProfile = async () => {
    if (!deleteTarget) return;
    setDeletingProfile(true);
    setDeleteProfileError(null);
    try {
      await deleteOrganizationProfile(deleteTarget.id);
      setDeleteTarget(null);
      setNotice('Profil organisasi berhasil dihapus.');
      await loadProfiles();
    } catch (err) {
      setDeleteProfileError(formatApiError(err, 'Gagal menghapus profil organisasi.'));
    } finally {
      setDeletingProfile(false);
    }
  };

  const usage = quota ? Number(quota.drive.usage ?? NaN) : NaN;
  const limit = quota ? Number(quota.drive.limit ?? NaN) : NaN;
  const percent =
    Number.isFinite(usage) && Number.isFinite(limit) && limit > 0
      ? Math.min(100, Math.round((usage / limit) * 100))
      : null;

  const allTabs: Array<{
    key: 'tampilan' | 'organisasi' | 'penyimpanan';
    label: string;
  }> = [
    { key: 'tampilan', label: 'Tampilan & Notifikasi' },
    { key: 'organisasi', label: 'Organisasi & Profil' },
    { key: 'penyimpanan', label: 'Penyimpanan' },
  ];
  const tabs = allTabs.filter((tab) => tab.key !== 'penyimpanan' || isAdmin);

  return (
    <div className="p-6 bg-white rounded-xl border border-border-subtle shadow-sm">
      <h2 className="text-xl font-semibold text-slate-900 mb-4">Pengaturan</h2>

      <div className="mb-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist" aria-label="Bagian pengaturan">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            role="tab"
            aria-selected={activeTab === tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`rounded-md px-3 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.key
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'tampilan' && (
        <Card title="Tampilan & Notifikasi" description="Preferensi pribadi Anda. Perubahan tema diterapkan setelah disimpan.">
          {prefNotice && (
            <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{prefNotice}</div>
          )}
          {prefError && (
            <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{prefError}</div>
          )}
          <form onSubmit={onSavePreferences} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-1">
              <div className="space-y-1.5">
                <Label htmlFor="pref-theme">Tema</Label>
                <select id="pref-theme" className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" value={prefTheme} onChange={(e) => setPrefTheme(e.target.value as typeof prefTheme)}>
                  <option value="light">Terang</option>
                  <option value="dark">Gelap</option>
                  <option value="system">Sistem</option>
                </select>
              </div>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-slate-900">Notifikasi dalam aplikasi</legend>
              {[
                { label: 'Aktifkan notifikasi', value: prefInApp, set: setPrefInApp },
                { label: 'Disposisi diterima', value: prefReceived, set: setPrefReceived },
                { label: 'Disposisi diperbarui', value: prefUpdated, set: setPrefUpdated },
                { label: 'Dokumen dibagikan', value: prefShared, set: setPrefShared },
                { label: 'Pengumuman sistem', value: prefSystem, set: setPrefSystem },
              ].map((item) => (
                <label key={item.label} className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={item.value} onChange={(e) => item.set(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
                  {item.label}
                </label>
              ))}
              <p className="text-xs text-slate-400">Notifikasi keamanan akun tetap dikirim meskipun preferensi dimatikan.</p>
            </fieldset>
            <div className="flex justify-end">
              <Button type="submit" disabled={savingPrefs}>{savingPrefs ? 'Menyimpan...' : 'Simpan Preferensi'}</Button>
            </div>
          </form>
        </Card>
      )}

      {activeTab === 'penyimpanan' && (
      <Card
        title="Google Drive"
        description="Penyimpanan lampiran dokumen pada akun Google Drive manajer"
      >
        {notice && (
          <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {notice}
          </div>
        )}
        {actionError && (
          <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {actionError}
          </div>
        )}

        {loading ? (
          <div className="h-24 flex items-center justify-center text-slate-400">
            <LoadingIndicator />
          </div>
        ) : loadError ? (
          <div className="text-center py-6">
            <p className="text-sm text-red-600 mb-3">{loadError}</p>
            <Button variant="outline" onClick={loadStatus}>
              Coba Lagi
            </Button>
          </div>
        ) : status && !status.configured ? (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Integrasi Google Drive belum dikonfigurasi di server. Hubungi administrator.
          </div>
        ) : status?.connected ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50">
                  <HardDrive className="h-5 w-5 text-emerald-600" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-900">
                      {status.connectedEmail || 'Akun terhubung'}
                    </span>
                    <Badge variant="success">Terhubung</Badge>
                  </div>
                  <p className="text-xs text-slate-500">
                    Sejak {formatDateTime(status.connectedAt)}
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onRefreshQuota}
                  disabled={busy !== null}
                >
                  <RefreshCw
                    className={`h-4 w-4 mr-1.5 ${busy === 'quota' ? 'animate-spin' : ''}`}
                  />
                  Muat Ulang Kuota
                </Button>
                {isAdmin && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={onSync}
                      disabled={busy !== null}
                    >
                      <UploadCloud className="h-4 w-4 mr-1.5" />
                      {busy === 'sync' ? 'Menyinkronkan...' : 'Sinkronkan Metadata'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmDisconnect(true)}
                      disabled={busy !== null}
                    >
                      <Unlink className="h-4 w-4 mr-1.5" />
                      Putuskan
                    </Button>
                  </>
                )}
              </div>
            </div>

            {quotaError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {quotaError}
              </div>
            )}

            {quota && (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-600">Kuota Google Drive</span>
                  <span className="font-medium text-slate-900">
                    {formatBytes(quota.drive.usage)}
                    {Number.isFinite(limit) ? ` / ${formatBytes(quota.drive.limit)}` : ''}
                    {percent !== null ? ` (${percent}%)` : ''}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      percent !== null && percent >= 90 ? 'bg-red-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${percent ?? 0}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs text-slate-600">
                  <div>
                    <p className="text-slate-400">File Tersimpan</p>
                    <p className="font-medium text-slate-900 text-sm">{quota.files.count}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Total Ukuran</p>
                    <p className="font-medium text-slate-900 text-sm">
                      {formatBytes(quota.files.totalBytes)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Sampah Drive</p>
                    <p className="font-medium text-slate-900 text-sm">
                      {formatBytes(quota.drive.usageInDriveTrash)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Diperiksa</p>
                    <p className="font-medium text-slate-900 text-sm">
                      {formatDateTime(quota.checkedAt)}
                    </p>
                  </div>
                </div>
                {Object.keys(quota.files.byStatus).length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {Object.entries(quota.files.byStatus).map(([key, value]) => (
                      <Badge key={key} variant="neutral">
                        {key}: {value}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            )}

            {monitoring && (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 space-y-1">
                <p>
                  <span className="text-slate-400">Sisa kuota: </span>
                  <span className="font-medium text-slate-900">{formatBytes(monitoring.usage?.remainingBytes)}</span>
                  {monitoring.usage?.usedPercent !== null && monitoring.usage?.usedPercent !== undefined
                    ? ` (${monitoring.usage.usedPercent}% terpakai)`
                    : ''}
                </p>
                <p>
                  <span className="text-slate-400">Status: </span>
                  <span className="font-medium text-slate-900">
                    {monitoring.usage?.status === 'WARNING'
                      ? `Peringatan (≥${monitoring.thresholds.warning}%)`
                      : monitoring.usage?.status === 'CRITICAL'
                        ? `Kritis (≥${monitoring.thresholds.critical}%)`
                        : monitoring.usage?.status === 'OK'
                          ? 'Aman'
                          : 'Tidak diketahui'}
                  </span>
                </p>
                <p>
                  <span className="text-slate-400">Sinkronisasi terakhir: </span>
                  {formatDateTime(monitoring.lastSync?.syncedAt ?? null)}
                  {monitoring.lastSync ? ` · ${monitoring.lastSync.compared} file diperiksa` : ''}
                </p>
                {isAdmin && (
                  <a href="/admin/settings" className="inline-block pt-1 text-emerald-700 hover:underline">
                    Kelola ambang batas penyimpanan
                  </a>
                )}
              </div>
            )}

            {syncResult && (
              <div className="rounded-md border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
                Sinkronisasi selesai: {syncResult.compared} file diperiksa ·{' '}
                {syncResult.updated} diperbarui · {syncResult.missingInDrive} hilang di Drive ·{' '}
                {syncResult.orphanedInDrive} tanpa data · {syncResult.stalePending} tertunda
                ditandai gagal.
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900">Belum terhubung</p>
              <p className="text-sm text-slate-500 mt-1">
                {isAdmin
                  ? 'Hubungkan akun Google Drive manajer untuk menyimpan lampiran dokumen.'
                  : 'Hanya administrator yang dapat menghubungkan akun Google Drive.'}
              </p>
            </div>
            {isAdmin && (
              <Button onClick={onConnect} disabled={busy === 'connect'}>
                {busy === 'connect' ? 'Mengalihkan...' : 'Hubungkan Akun Google'}
              </Button>
            )}
          </div>
        )}
      </Card>
      )}

      {activeTab === 'organisasi' && (
      <Card
        title="Akun & Profil"
        description="Kelola organisasi untuk penulisan dokumen"
      >
        <div className="space-y-6">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Profil Organisasi Utama</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Profil utama digunakan pada kop surat dan lencana dokumen.
                </p>
              </div>
              {isAdmin && mainProfile && (
                <Button size="sm" variant="outline" onClick={() => openEditProfile(mainProfile)}>
                  Edit
                </Button>
              )}
            </div>
            <MainOrganizationProfileCard
              loading={mainLoading}
              error={mainError}
              profile={mainProfile}
              isAdmin={isAdmin}
              onCreate={openCreateMainProfile}
              onRetry={loadMain}
            />
          </div>

          <div className="border-t border-slate-200 pt-6">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Profil Organisasi Pribadi</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Buat dan kelola profil organisasi pribadi untuk penulisan dokumen.
                </p>
              </div>
              <Button size="sm" onClick={openCreateProfile}>
                Tambah Profil
              </Button>
            </div>

            {orgLoading ? (
              <div className="h-24 flex items-center justify-center text-slate-400">
                <LoadingIndicator />
              </div>
            ) : orgError ? (
              <ErrorState title="Gagal Memuat" message={orgError} retry onRetry={loadProfiles} />
            ) : !orgProfiles || orgProfiles.items.length === 0 ? (
              <EmptyState
                title="Belum Ada Profil Organisasi"
                description="Buat profil organisasi pribadi Anda untuk digunakan saat menulis dokumen."
                action={
                  <Button size="sm" onClick={openCreateProfile}>
                    Tambah Profil
                  </Button>
                }
                actionLabel="Tambah Profil"
              />
            ) : (
              <div className="space-y-3">
                {orgProfiles.items.map((profile) => (
                  <div key={profile.id} className="rounded-md border border-slate-200 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-slate-900">{profile.organizationName}</p>
                          <Badge variant={profile.profileType === 'MAIN' ? 'info' : 'neutral'}>
                            {profile.profileType === 'MAIN' ? 'Utama' : 'Pribadi'}
                          </Badge>
                        </div>
                        <div className="mt-1 space-y-0.5 text-sm text-slate-600">
                          {profile.address && <p>{profile.address}</p>}
                          {profile.phone && <p>{profile.phone}</p>}
                          {profile.email && <p>{profile.email}</p>}
                          {profile.responsiblePerson && <p>{profile.responsiblePerson}</p>}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" onClick={() => openEditProfile(profile)}>
                          Edit
                        </Button>
                        {profile.profileType !== 'MAIN' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setDeleteProfileError(null);
                              setDeleteTarget(profile);
                            }}
                          >
                            Hapus
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Card>
      )}

      <Modal
        isOpen={confirmDisconnect}
        onClose={() => {
          if (busy === null) setConfirmDisconnect(false);
        }}
        title="Putuskan Google Drive"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Koneksi ke Google Drive akan dihapus. Lampiran yang sudah tersimpan tidak dihapus,
            tetapi tidak dapat diunduh sampai akun dihubungkan kembali.
          </p>
          <div className="flex gap-2 justify-end">
            <Button
              variant="outline"
              onClick={() => setConfirmDisconnect(false)}
              disabled={busy !== null}
            >
              Batal
            </Button>
            <Button variant="secondary" onClick={onDisconnect} disabled={busy !== null}>
              {busy === 'disconnect' ? 'Memutuskan...' : 'Ya, Putuskan'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={profileFormOpen}
        onClose={() => {
          if (!savingProfile) setProfileFormOpen(false);
        }}
        title={creatingMain ? 'Buat Profil Organisasi Utama' : editingProfileId && isMainEdit ? 'Edit Profil Organisasi Utama' : 'Tambah Profil Organisasi'}
      >
        <form onSubmit={onSaveProfile} className="space-y-4">
          {profileSaveError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {profileSaveError}
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="org-name">Nama Organisasi *</Label>
            <Input
              id="org-name"
              value={profileForm.organizationName}
              onChange={(e) => setProfileForm((prev) => ({ ...prev, organizationName: e.target.value }))}
              placeholder="Nama organisasi"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="org-address">Alamat</Label>
            <Input
              id="org-address"
              value={profileForm.address}
              onChange={(e) => setProfileForm((prev) => ({ ...prev, address: e.target.value }))}
              placeholder="Alamat"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="org-phone">Telepon</Label>
              <Input
                id="org-phone"
                value={profileForm.phone}
                onChange={(e) => setProfileForm((prev) => ({ ...prev, phone: e.target.value }))}
                placeholder="Telepon"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-email">Email</Label>
              <Input
                id="org-email"
                type="email"
                value={profileForm.email}
                onChange={(e) => setProfileForm((prev) => ({ ...prev, email: e.target.value }))}
                placeholder="Email"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="org-responsible">Penanggung Jawab</Label>
            <Input
              id="org-responsible"
              value={profileForm.responsiblePerson}
              onChange={(e) => setProfileForm((prev) => ({ ...prev, responsiblePerson: e.target.value }))}
              placeholder="Penanggung jawab"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="org-letterhead">Kop Surat</Label>
            <Input
              id="org-letterhead"
              value={profileForm.letterheadInfo}
              onChange={(e) => setProfileForm((prev) => ({ ...prev, letterheadInfo: e.target.value }))}
              placeholder="Kop surat (opsional)"
            />
          </div>
          <div className="flex gap-2 justify-end">
            <Button type="button" variant="outline" onClick={() => setProfileFormOpen(false)} disabled={savingProfile}>
              Batal
            </Button>
            <Button type="submit" disabled={savingProfile}>
              {savingProfile ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={deleteTarget !== null}
        onClose={() => {
          if (!deletingProfile) setDeleteTarget(null);
        }}
        title="Hapus Profil Organisasi"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Profil organisasi{' '}
            <span className="font-medium text-slate-900">{deleteTarget?.organizationName}</span>{' '}
            akan dihapus permanen.
          </p>
          {deleteProfileError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {deleteProfileError}
            </div>
          )}
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deletingProfile}>
              Batal
            </Button>
            <Button variant="secondary" onClick={onDeleteProfile} disabled={deletingProfile}>
              {deletingProfile ? 'Menghapus...' : 'Ya, Hapus'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
