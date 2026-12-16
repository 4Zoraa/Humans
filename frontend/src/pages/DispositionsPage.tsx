import React, { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, EmptyState, ErrorState, Label, ListPagination, LoadingIndicator, Modal } from '@/components';
import { useAuth } from '@/features/auth';
import { DispositionComposer } from '@/features/dispositions';
import { listDispositions, revokeDisposition, updateDisposition } from '@/services/api';
import { formatApiError } from '@/services/http';
import { useClampedPage } from '@/hooks';
import { DispositionItem, Paginated } from '@/types';

const STATUS_LABELS: Record<string, string> = { PENDING: 'Menunggu', IN_PROGRESS: 'Diproses', COMPLETED: 'Selesai' };
const TYPE_LABELS: Record<string, string> = { NOTE: 'Catatan', FORWARD: 'Teruskan' };

function formatDate(value: string): string {
  return new Date(value).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const DispositionsPage: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<Paginated<DispositionItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const reconcilePage = useClampedPage(page, setPage);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listDispositions({ page, limit: 20, ...(statusFilter ? { status: statusFilter } : {}), ...(typeFilter ? { dispositionType: typeFilter } : {}) });
      setData(result);
      reconcilePage(result.total, result.limit);
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat disposisi.'));
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, typeFilter, reconcilePage]);

  useEffect(() => { load(); }, [load]);

  const onStatus = async (item: DispositionItem, status: 'IN_PROGRESS' | 'COMPLETED') => {
    try {
      await updateDisposition(item.id, { status });
      setNotice('Status disposisi diperbarui.');
      await load();
    } catch (err) {
      setError(formatApiError(err, 'Gagal memperbarui status.'));
    }
  };

  const onRevoke = async (item: DispositionItem) => {
    try {
      await revokeDisposition(item.id);
      setNotice('Disposisi dicabut.');
      await load();
    } catch (err) {
      setError(formatApiError(err, 'Gagal mencabut disposisi.'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Disposisi</h1>
            <p className="mt-2 text-sm text-slate-600">Kirim, terima, dan kelola disposisi dokumen.</p>
          </div>
          <Button onClick={() => setCreateOpen(true)}>Buat Disposisi</Button>
        </div>
      </div>
      {notice && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</div>}
      <Card title="Riwayat Disposisi" description={data ? `${data.total} disposisi` : undefined}>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <div className="w-48">
            <Label htmlFor="disp-status">Status</Label>
            <select id="disp-status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="block w-full rounded-md border border-slate-300 shadow-sm px-3 py-2 text-sm bg-white">
              <option value="">Semua</option>
              <option value="PENDING">Menunggu</option>
              <option value="IN_PROGRESS">Diproses</option>
              <option value="COMPLETED">Selesai</option>
            </select>
          </div>
          <div className="w-48">
            <Label htmlFor="disp-type">Tipe</Label>
            <select id="disp-type" value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }} className="block w-full rounded-md border border-slate-300 shadow-sm px-3 py-2 text-sm bg-white">
              <option value="">Semua</option>
              <option value="FORWARD">Teruskan</option>
              <option value="NOTE">Catatan</option>
            </select>
          </div>
        </div>
        {loading ? <div className="h-40 flex items-center justify-center text-slate-400"><LoadingIndicator /></div> : error ? <ErrorState title="Gagal Memuat" message={error} retry onRetry={load} /> : !data || data.total === 0 ? <EmptyState title="Belum Ada Disposisi" description="Disposisi masuk atau keluar akan muncul di sini." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="text-xs uppercase text-slate-500 border-b border-slate-200"><th className="py-2 pr-4 font-medium">Dokumen</th><th className="py-2 pr-4 font-medium">Tipe</th><th className="py-2 pr-4 font-medium">Status</th><th className="py-2 pr-4 font-medium">Penerima</th><th className="py-2 pr-4 font-medium">Instruksi</th><th className="py-2 pr-4 font-medium">Dibuat</th><th className="py-2 pr-4 font-medium">Aksi</th></tr></thead>
              <tbody>
                {data.items.map((item) => {
                  const isSender = item.senderId === user?.id;
                  const isRecipient = item.recipientId === user?.id;
                  return (
                    <tr key={item.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="py-3 pr-4 font-medium text-slate-900">{item.document?.title ?? '-'}</td>
                      <td className="py-3 pr-4"><Badge variant={item.dispositionType === 'FORWARD' ? 'info' : 'neutral'}>{TYPE_LABELS[item.dispositionType] ?? item.dispositionType}</Badge></td>
                      <td className="py-3 pr-4"><Badge variant={item.revokedAt ? 'neutral' : item.status === 'COMPLETED' ? 'success' : item.status === 'IN_PROGRESS' ? 'warning' : 'neutral'}>{item.revokedAt ? 'Dicabut' : STATUS_LABELS[item.status] ?? item.status}</Badge></td>
                      <td className="py-3 pr-4 text-slate-600">{item.recipient?.username ?? '-'}</td>
                      <td className="py-3 pr-4 text-slate-600 max-w-[260px] truncate">{item.instruction || '-'}</td>
                      <td className="py-3 pr-4 text-slate-600">{formatDate(item.createdAt)}</td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap gap-2">
                          {isRecipient && !item.revokedAt && item.status === 'PENDING' && <Button size="sm" variant="outline" onClick={() => onStatus(item, 'IN_PROGRESS')}>Proses</Button>}
                          {isRecipient && !item.revokedAt && item.status === 'IN_PROGRESS' && <Button size="sm" variant="secondary" onClick={() => onStatus(item, 'COMPLETED')}>Selesai</Button>}
                          {isSender && !item.revokedAt && <Button size="sm" variant="ghost" onClick={() => onRevoke(item)}>Cabut</Button>}
                          {!isSender && !isRecipient && <span className="text-xs text-slate-400">-</span>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {data.items.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-500">
                Tidak ada disposisi pada halaman ini.
              </p>
            )}
            <ListPagination page={data.page} limit={data.limit} total={data.total} onChange={setPage} disabled={loading} />
          </div>
        )}
      </Card>

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Buat Disposisi">
        <DispositionComposer
          onCancel={() => setCreateOpen(false)}
          onCreated={() => {
            setCreateOpen(false);
            setNotice('Disposisi berhasil dibuat.');
            void load();
          }}
        />
      </Modal>
    </div>
  );
};