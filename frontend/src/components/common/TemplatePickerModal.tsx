import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Search } from 'lucide-react';
import { getTemplate, listTemplates } from '@/services/api';
import { formatApiError } from '@/services/http';
import { TemplateSummary } from '@/types';
import { cn } from '@/utils';
import { documentTypeLabel } from '@/utils/document';
import { applyTemplate, TemplateContext } from '@/utils/template';
import { Badge } from './Badge';
import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { LoadingIndicator } from './LoadingIndicator';
import { Modal } from './Modal';

export interface TemplatePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  context: TemplateContext;
  onApply: (template: TemplateSummary, content: string) => void;
}

export const TemplatePickerModal: React.FC<TemplatePickerModalProps> = ({
  isOpen,
  onClose,
  context,
  onApply,
}) => {
  const [items, setItems] = useState<TemplateSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listTemplates({ limit: 50 });
      setItems(result.items);
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat template.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setSearch('');
      load();
    }
  }, [isOpen, load]);

  const onSelect = async (template: TemplateSummary) => {
    setBusyId(template.id);
    setError(null);
    try {
      const detail = await getTemplate(template.id);
      onApply(template, applyTemplate(detail.content, context));
      onClose();
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat isi template.'));
    } finally {
      setBusyId(null);
    }
  };

  const query = search.trim().toLowerCase();
  const filtered = query
    ? items.filter(
        (item) =>
          item.name.toLowerCase().includes(query) ||
          (item.description ?? '').toLowerCase().includes(query),
      )
    : items;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (busyId === null) onClose();
      }}
      title="Gunakan Template"
      className="max-w-lg"
    >
      <div className="space-y-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari template..."
            className="block w-full rounded-md border border-slate-300 shadow-sm pl-9 pr-3 py-2 text-sm focus:border-champagneGold focus:ring-champagneGold/20 bg-white"
          />
        </div>

        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="h-24 flex items-center justify-center text-slate-400">
            <LoadingIndicator />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            title="Tidak Ada Template"
            description="Belum ada template yang cocok dengan pencarian Anda"
            icon={<FileText className="h-6 w-6 text-slate-400 mx-auto" />}
          />
        ) : (
          <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {filtered.map((template) => (
              <li key={template.id}>
                <button
                  type="button"
                  onClick={() => onSelect(template)}
                  disabled={busyId !== null}
                  className={cn(
                    'w-full text-left px-2 py-3 rounded-md hover:bg-slate-50 disabled:opacity-60',
                    busyId === template.id && 'bg-slate-50',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 truncate">
                      {busyId === template.id ? 'Memuat...' : template.name}
                    </span>
                    <div className="flex gap-1.5 shrink-0">
                      <Badge variant={template.isSystemTemplate ? 'info' : 'neutral'}>
                        {template.isSystemTemplate ? 'Sistem' : 'Pribadi'}
                      </Badge>
                      {template.documentType && (
                        <Badge variant="warning">
                          {documentTypeLabel(template.documentType)}
                        </Badge>
                      )}
                    </div>
                  </div>
                  {template.description && (
                    <p className="mt-0.5 text-xs text-slate-500 truncate">
                      {template.description}
                    </p>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex justify-end">
          <Button variant="outline" onClick={onClose} disabled={busyId !== null}>
            Batal
          </Button>
        </div>
      </div>
    </Modal>
  );
};
