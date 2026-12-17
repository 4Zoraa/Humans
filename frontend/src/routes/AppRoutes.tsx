import React from 'react';
import { Routes, Route } from 'react-router-dom';
import { MainLayout } from '@/layouts';
import { HomePage } from '@/pages';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { PasswordChangePage } from '@/pages/PasswordChangePage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { ArsipSuratPage } from '@/pages/ArsipSuratPage';
import { DocumentDetailPage } from '@/pages/DocumentDetailPage';
import { TemplateSuratPage } from '@/pages/TemplateSuratPage';
import { LaporanEksporPage } from '@/pages/LaporanEksporPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { ImportDataPage } from '@/pages/ImportDataPage';
import { AdminManageUsersPage } from '@/pages/AdminManageUsersPage';
import { BuatSuratPage } from '@/pages/BuatSuratPage';
import { RiwayatDokumenPage } from '@/pages/RiwayatDokumenPage';
import { RecycleBinPage } from '@/pages/RecycleBinPage';
import { PengaturanPage } from '@/pages/PengaturanPage';
import { AdminSettingsPage } from '@/pages/AdminSettingsPage';
import { DispositionsPage } from '@/pages/DispositionsPage';
import { NotificationsPage } from '@/pages/NotificationsPage';
import { RequireAuth, RequireRole } from '@/features/auth';

export const AppRoutes: React.FC = () => {
  return (
    <MainLayout>
      <Routes>
        <Route
          path="/"
          element={
            <RequireAuth>
              <HomePage />
            </RequireAuth>
          }
        />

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
          path="/arsip-surat/:id"
          element={
            <RequireAuth>
              <DocumentDetailPage />
            </RequireAuth>
          }
        />
        <Route
          path="/buat-surat"
          element={
            <RequireAuth>
              <BuatSuratPage />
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
              <RiwayatDokumenPage />
            </RequireAuth>
          }
        />
        <Route
          path="/recycle-bin"
          element={
            <RequireAuth>
              <RecycleBinPage />
            </RequireAuth>
          }
        />
        <Route
          path="/laporan"
          element={
            <RequireAuth>
              <ReportsPage />
            </RequireAuth>
          }
        />
        <Route
          path="/impor-data"
          element={
            <RequireAuth>
              <ImportDataPage />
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
          path="/disposisi"
          element={
            <RequireAuth>
              <DispositionsPage />
            </RequireAuth>
          }
        />
        <Route
          path="/notifikasi"
          element={
            <RequireAuth>
              <NotificationsPage />
            </RequireAuth>
          }
        />
        <Route
          path="/pengaturan"
          element={
            <RequireAuth>
              <PengaturanPage />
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
        <Route
          path="/admin/settings"
          element={
            <RequireRole role="ADMIN">
              <AdminSettingsPage />
            </RequireRole>
          }
        />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </MainLayout>
  );
};
