import React from 'react';
import { Routes, Route } from 'react-router-dom';
import { MainLayout } from '@/layouts';
import { HomePage } from '@/pages';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { PasswordChangePage } from '@/pages/PasswordChangePage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { ArsipSuratPage } from '@/pages/ArsipSuratPage';
import { TemplateSuratPage } from '@/pages/TemplateSuratPage';
import { LaporanEksporPage } from '@/pages/LaporanEksporPage';
import { AdminManageUsersPage } from '@/pages/AdminManageUsersPage';
import { BuatSuratPlaceholder } from '@/pages/BuatSuratPlaceholder';
import { RiwayatDokumenPlaceholder } from '@/pages/RiwayatDokumenPlaceholder';
import { RecycleBinPlaceholder } from '@/pages/RecycleBinPlaceholder';
import { PengaturanPlaceholder } from '@/pages/PengaturanPlaceholder';
import { RequireAuth, RequireRole } from '@/features/auth';

export const AppRoutes: React.FC = () => {
  return (
    <MainLayout>
      <Routes>
        <Route path="/" element={<HomePage />} />

        {/* Authentication Routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/change-password"
          element={
            <RequireAuth>
              <PasswordChangePage />
            </RequireAuth>
          }
        />

        {/* Document Management Routes */}
        <Route
          path="/arsip-surat"
          element={
            <RequireAuth>
              <ArsipSuratPage />
            </RequireAuth>
          }
        />
        <Route
          path="/buat-surat"
          element={
            <RequireAuth>
              <BuatSuratPlaceholder />
            </RequireAuth>
          }
        />
        <Route
          path="/template-surat"
          element={
            <RequireAuth>
              <TemplateSuratPage />
            </RequireAuth>
          }
        />
        <Route
          path="/riwayat-dokumen"
          element={
            <RequireAuth>
              <RiwayatDokumenPlaceholder />
            </RequireAuth>
          }
        />
        <Route
          path="/recycle-bin"
          element={
            <RequireAuth>
              <RecycleBinPlaceholder />
            </RequireAuth>
          }
        />
        <Route
          path="/laporan-ekspor"
          element={
            <RequireAuth>
              <LaporanEksporPage />
            </RequireAuth>
          }
        />
        <Route
          path="/pengaturan"
          element={
            <RequireAuth>
              <PengaturanPlaceholder />
            </RequireAuth>
          }
        />

        {/* Admin-only routes */}
        <Route
          path="/admin/manage-users"
          element={
            <RequireRole role="ADMIN">
              <AdminManageUsersPage />
            </RequireRole>
          }
        />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </MainLayout>
  );
};
