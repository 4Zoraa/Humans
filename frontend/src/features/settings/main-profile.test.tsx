import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ApiError } from '@/services/http';
import { OrganizationProfile } from '@/types';
import { canCreateMainProfile, isMissingMainProfileError } from './main-profile';
import { MainOrganizationProfileCard } from './MainOrganizationProfileCard';

const profile: OrganizationProfile = {
  id: 'main-1',
  ownerId: null,
  profileType: 'MAIN',
  mainProfileKey: 'MAIN',
  organizationName: 'PT Contoh',
  logoReference: null,
  address: 'Jl. Contoh 1',
  phone: null,
  email: null,
  responsiblePerson: null,
  letterheadInfo: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function render(
  overrides: Partial<React.ComponentProps<typeof MainOrganizationProfileCard>> = {},
): string {
  return renderToStaticMarkup(
    <MainOrganizationProfileCard
      loading={false}
      error={null}
      profile={null}
      isAdmin
      onCreate={vi.fn()}
      onRetry={vi.fn()}
      {...overrides}
    />,
  );
}

describe('isMissingMainProfileError', () => {
  it('treats only HTTP 404 as a missing profile', () => {
    expect(isMissingMainProfileError(new ApiError(404, 'NOT_FOUND', 'Data tidak ditemukan.'))).toBe(
      true,
    );
  });

  it('does not treat server, network, or generic errors as missing', () => {
    expect(isMissingMainProfileError(new ApiError(500, 'INTERNAL_ERROR', 'boom'))).toBe(false);
    expect(isMissingMainProfileError(new ApiError(0, 'NETWORK_ERROR', 'offline'))).toBe(false);
    expect(isMissingMainProfileError(new ApiError(403, 'FORBIDDEN', 'no'))).toBe(false);
    expect(isMissingMainProfileError(new Error('boom'))).toBe(false);
    expect(isMissingMainProfileError(null)).toBe(false);
  });
});

describe('canCreateMainProfile', () => {
  it('allows an admin only for a confirmed missing profile', () => {
    expect(canCreateMainProfile(true, { loading: false, error: null, hasProfile: false })).toBe(
      true,
    );
    expect(canCreateMainProfile(false, { loading: false, error: null, hasProfile: false })).toBe(
      false,
    );
    expect(canCreateMainProfile(true, { loading: true, error: null, hasProfile: false })).toBe(
      false,
    );
    expect(canCreateMainProfile(true, { loading: false, error: 'boom', hasProfile: false })).toBe(
      false,
    );
    expect(canCreateMainProfile(true, { loading: false, error: null, hasProfile: true })).toBe(
      false,
    );
  });
});

describe('MainOrganizationProfileCard', () => {
  it('shows the ADMIN creation action (and no error) when MAIN is missing (404 state)', () => {
    const html = render();
    expect(html).toContain('Profil Utama Tidak Ditemukan');
    expect(html).toContain('Buat Profil Utama');
    expect(html).not.toContain('Coba Lagi');
  });

  it('never shows the creation action to a USER, even when MAIN is missing', () => {
    const html = render({ isAdmin: false });
    expect(html).toContain('Profil Utama Tidak Ditemukan');
    expect(html).not.toContain('Buat Profil Utama');
  });

  it('renders an existing MAIN profile without the creation action', () => {
    const html = render({ profile });
    expect(html).toContain('PT Contoh');
    expect(html).toContain('Jl. Contoh 1');
    expect(html).not.toContain('Buat Profil Utama');
  });

  it('shows a server error and hides the creation action', () => {
    const html = render({ error: 'Gagal memuat profil organisasi utama.' });
    expect(html).toContain('Gagal memuat profil organisasi utama.');
    expect(html).toContain('Coba Lagi');
    expect(html).not.toContain('Buat Profil Utama');
  });

  it('shows a network error and hides the creation action', () => {
    const html = render({ error: 'Tidak dapat terhubung ke server. Periksa koneksi Anda.' });
    expect(html).toContain('Tidak dapat terhubung ke server');
    expect(html).not.toContain('Buat Profil Utama');
  });

  it('shows neither the action nor an error while loading', () => {
    const html = render({ loading: true });
    expect(html).not.toContain('Buat Profil Utama');
    expect(html).not.toContain('Coba Lagi');
  });
});
