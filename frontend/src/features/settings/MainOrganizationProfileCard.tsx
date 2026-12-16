import React from 'react';
import { Button, EmptyState, LoadingIndicator } from '@/components';
import { OrganizationProfile } from '@/types';
import { canCreateMainProfile } from './main-profile';

export interface MainOrganizationProfileCardProps {
  loading: boolean;
  error: string | null;
  profile: OrganizationProfile | null;
  isAdmin: boolean;
  onCreate: () => void;
  onRetry: () => void;
}

/**
 * Renders the MAIN organization profile area. A 404 is represented by the
 * caller as `profile = null, error = null` (missing state), which is the only
 * state where an ADMIN sees the provisioning action.
 */
export const MainOrganizationProfileCard: React.FC<
  MainOrganizationProfileCardProps
> = ({ loading, error, profile, isAdmin, onCreate, onRetry }) => {
  if (loading) {
    return (
      <div className="h-24 flex items-center justify-center text-slate-400">
        <LoadingIndicator />
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-4">
        <p className="text-sm text-red-600 mb-3">{error}</p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Coba Lagi
        </Button>
      </div>
    );
  }

  if (profile) {
    return (
      <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-2 text-sm">
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <span className="text-slate-600">Nama Organisasi</span>
          <span className="font-medium text-slate-900">{profile.organizationName}</span>
        </div>
        {profile.address && (
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <span className="text-slate-600">Alamat</span>
            <span className="font-medium text-slate-900">{profile.address}</span>
          </div>
        )}
        {profile.phone && (
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <span className="text-slate-600">Telepon</span>
            <span className="font-medium text-slate-900">{profile.phone}</span>
          </div>
        )}
        {profile.email && (
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <span className="text-slate-600">Email</span>
            <span className="font-medium text-slate-900">{profile.email}</span>
          </div>
        )}
        {profile.responsiblePerson && (
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <span className="text-slate-600">Penanggung Jawab</span>
            <span className="font-medium text-slate-900">{profile.responsiblePerson}</span>
          </div>
        )}
        {profile.letterheadInfo && (
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <span className="text-slate-600">Kop Surat</span>
            <span className="font-medium text-slate-900">{profile.letterheadInfo}</span>
          </div>
        )}
      </div>
    );
  }

  const showCreate = canCreateMainProfile(isAdmin, {
    loading,
    error,
    hasProfile: false,
  });

  return (
    <EmptyState
      title="Profil Utama Tidak Ditemukan"
      description="Belum ada profil organisasi utama."
      action={
        showCreate ? (
          <Button size="sm" onClick={onCreate}>
            Buat Profil Utama
          </Button>
        ) : undefined
      }
    />
  );
};
