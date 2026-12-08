import React from 'react';
import { Card, EmptyState, LoadingIndicator } from '@/components';
import { X } from 'lucide-react';

export const RiwayatDokumenPlaceholder: React.FC = () => {
  return (
    <div className="p-6 bg-white rounded-xl border border-border-subtle shadow-sm">
      <h2 className="text-xl font-semibold text-slate-900 mb-4">Riwayat Dokumen</h2>

      <Card title="Fase Deposit" description="Fitur riwayat dokumen akan tersedia di fase berikutnya">
        <div className="h-24 flex items-center justify-center text-slate-400">
          <LoadingIndicator />
        </div>
      </Card>

      <EmptyState
        title="Fitur Belum Tersedia"
        description="Riwayat dokumen dan versi akan hadir di update selanjutnya"
        icon={<X className="h-6 w-6 text-slate-400 mx-auto" />}
      />
    </div>
  );
};