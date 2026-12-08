import React from 'react';
import { Card, LoadingIndicator, EmptyState, ErrorState } from '@/components';
import { X } from 'lucide-react';
import { useHealthCheck } from '@/hooks';

export const DashboardPlaceholder: React.FC = () => {
  const { loading, error } = useHealthCheck();

  return (
    <div className="space-y-8">
      {/* Welcome Section */}
      <div className="bg-white rounded-2xl border border-border-subtle p-8 shadow-sm">
        <div className="max-w-2xl mx-auto">
          <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">
            Dashboard
          </h1>
          <p className="mt-3 text-base text-slate-600 leading-relaxed">
            Selamat datang di dashboard Humans. Fitur lengkap akan tersedia di fase selanjutnya.
          </p>
        </div>
      </div>

      {/* Status Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <Card
          title="Backend API"
          description="GET /api/v1/health"
        >
          {loading ? (
            <div className="h-24 flex items-center justify-center text-slate-400">
              <LoadingIndicator />
            </div>
          ) : error ? (
            <ErrorState
              title="API Tidak Tersedia"
              message="Backend belum terhubung"
              onRetry={() => {}}
            />
          ) : (
            <div className="flex items-center space-x-2">
              <div className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              <span className="text-sm font-medium text-slate-700">API Tersedia</span>
            </div>
          )}
        </Card>

        <Card title="Navigasi" description="Akses modul melalui sidebar">
          <EmptyState
            title="Belum Ada Statistik"
            description="Statistik dokumen dan aktivitas akan muncul setelah data dimasukkan"
            suggestedActions={<>Menunggu data...</>}
          />
        </Card>

        <Card title="Laporan" description="Laporan & ekspor data">
          <EmptyState
            title="Fase Deposit"
            description="Fitur laporan dan ekspor akan tersedia di fase berikutnya"
            icon={<X className="h-6 w-6 text-slate-400 mx-auto" />}
          />
        </Card>
      </div>
    </div>
  );
};