import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  DocumentEditor,
  EmptyState,
  ErrorState,
  Input,
  Label,
  ListPagination,
  LoadingIndicator,
  Modal,
} from '@/components';
import { useAuth } from '@/features/auth';
import {
  createTemplate,
  deleteTemplate,
  getTemplate,
  listTemplates,
  updateTemplate,
} from '@/services/api';
import { formatApiError } from '@/services/http';
import { useClampedPage } from '@/hooks';
import { Paginated, TemplateSummary } from '@/types';
import { DOCUMENT_TYPE_LABELS, documentTypeLabel } from '@/utils/document';
import { hasVisibleContent } from '@/utils/content';

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

interface TemplateFormState {
  name: string;
  description: string;
  content: string;
  documentType: string;
}

const EMPTY_FORM: TemplateFormState = {
  name: '',
  description: '',
  content: '',
  documentType: '',
};

export const TemplateSuratPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<Paginated<TemplateSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const reconcilePage = useClampedPage(page, setPage);
  const [notice, setNotice] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<TemplateFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof TemplateFormState, string>>>(
    {},
  );

  const [pendingDelete, setPendingDelete] = useState<TemplateSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listTemplates({
        page,
        limit: 20,
        ...(search ? { search } : {}),
        ...(typeFilter ? { documentType: typeFilter } : {}),
      });
      setData(result);
      reconcilePage(result.total, result.limit);
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat daftar template.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, typeFilter, reconcilePage]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setSaveError(null);
    setFormOpen(true);
  };

  const openEdit = async (template: TemplateSummary) => {
    setEditingId(template.id);
    setFieldErrors({});
    setSaveError(null);
    setForm({
      name: template.name,
      description: template.description ?? '',
      content: '',
      documentType: template.documentType ?? '',
    });
    setFormOpen(true);
    try {
      const detail = await listTemplateContent(template.id);
      setForm((prev) => ({ ...prev, content: detail }));
    } catch (err) {
      setSaveError(formatApiError(err, 'Gagal memuat isi template.'));
    }
  };

  const onSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaveError(null);

    const errors: Partial<Record<keyof TemplateFormState, string>> = {};
    if (!form.name.trim()) errors.name = 'Nama template wajib diisi.';
    if (!hasVisibleContent(form.content)) errors.content = 'Isi template wajib diisi.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    try {
      if (editingId) {
        await updateTemplate(editingId, {
          name: form.name.trim(),
          description: form.description.trim() || null,
          content: form.content,
          documentType: form.documentType || null,
        });
        setNotice('Template berhasil diperbarui.');
      } else {
        await createTemplate({
          name: form.name.trim(),
          ...(form.description.trim() ? { description: form.description.trim() } : {}),
          content: form.content,
          ...(form.documentType ? { documentType: form.documentType } : {}),
        });
        setNotice('Template baru berhasil dibuat.');
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      setSaveError(formatApiError(err, 'Gagal menyimpan template.'));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteTemplate(pendingDelete.id);
      setPendingDelete(null);
      setNotice(`Template "${pendingDelete.name}" dihapus.`);
      await load();
    } catch (err) {
      setDeleteError(formatApiError(err, 'Gagal menghapus template.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Template Surat</h1>
            <p className="mt-2 text-sm text-slate-600">
              Template sistem dan template pribadi yang tersedia untuk Anda.
            </p>
          </div>
          <Button onClick={openCreate}>Buat Template</Button>
        </div>
      </div>

      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      <Card title="Template" description={data ? `${data.total} template tersedia` : undefined}>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-48">
            <Label htmlFor="template-search">Cari</Label>
            <Input
              id="template-search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari nama atau deskripsi..."
            />
          </div>
          <div className="w-56">
            <Label htmlFor="template-type-filter">Jenis Dokumen</Label>
            <select
              id="template-type-filter"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="block w-full rounded-md border border-slate-300 shadow-sm px-3 py-2 text-sm focus:border-champagneGold focus:ring-champagneGold/20 bg-white"
            >
              <option value="">Semua Jenis</option>
              {Object.entries(DOCUMENT_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        {loading ? (
          <div className="h-40 flex items-center justify-center text-slate-400">
            <LoadingIndicator />
          </div>
        ) : error ? (
          <ErrorState title="Gagal Memuat" message={error} retry onRetry={load} />
        ) : !data || data.total === 0 ? (
          <EmptyState
            title="Belum Ada Template"
            description="Template dokumen belum tersedia"
            action={
              <Button size="sm" onClick={openCreate}>
                Buat Template
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs uppercase text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-4 font-medium">Nama</th>
                  <th className="py-2 pr-4 font-medium">Deskripsi</th>
                  <th className="py-2 pr-4 font-medium">Tipe</th>
                  <th className="py-2 pr-4 font-medium">Jenis</th>
                  <th className="py-2 pr-4 font-medium">Dibuat</th>
                  <th className="py-2 pr-4 font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((template) => {
                  const owned =
                    !template.isSystemTemplate && template.ownerId !== null && template.ownerId === user?.id;
                  return (
                    <tr key={template.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="py-3 pr-4 font-medium text-slate-900">{template.name}</td>
                      <td className="py-3 pr-4 text-slate-600">{template.description || '-'}</td>
                      <td className="py-3 pr-4">
                        <Badge variant={template.isSystemTemplate ? 'info' : 'neutral'}>
                          {template.isSystemTemplate ? 'Sistem' : 'Pribadi'}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {template.documentType
                          ? documentTypeLabel(template.documentType)
                          : '-'}
                      </td>
                      <td className="py-3 pr-4 text-slate-600">{formatDate(template.createdAt)}</td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => navigate(`/buat-surat?templateId=${template.id}`)}
                          >
                            Gunakan
                          </Button>
                          {owned ? (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openEdit(template)}
                              >
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setDeleteError(null);
                                  setPendingDelete(template);
                                }}
                              >
                                Hapus
                              </Button>
                            </>
                          ) : (
                            <span className="self-center text-xs text-slate-400">Hanya baca</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {data.items.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-500">
                Tidak ada template pada halaman ini.
              </p>
            )}
            <ListPagination
              page={data.page}
              limit={data.limit}
              total={data.total}
              onChange={setPage}
              disabled={loading}
            />
          </div>
        )}
      </Card>

      <Modal
        isOpen={formOpen}
        onClose={() => {
          if (!saving) setFormOpen(false);
        }}
        title={editingId ? 'Edit Template' : 'Buat Template'}
        className="max-w-2xl"
      >
        <form onSubmit={onSave} className="space-y-4">
          {saveError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {saveError}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="template-name">Nama *</Label>
            <Input
              id="template-name"
              value={form.name}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, name: e.target.value }));
                setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }}
              placeholder="Nama template"
              error={fieldErrors.name}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="template-description">Deskripsi</Label>
            <Input
              id="template-description"
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Deskripsi singkat"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="template-documentType">Jenis Dokumen</Label>
            <select
              id="template-documentType"
              value={form.documentType}
              onChange={(e) => setForm((prev) => ({ ...prev, documentType: e.target.value }))}
              className="block w-full rounded-md border border-slate-300 shadow-sm px-3 py-2 text-sm focus:border-champagneGold focus:ring-champagneGold/20 bg-white"
            >
              <option value="">Tidak Ditetapkan</option>
              {Object.entries(DOCUMENT_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="template-content">Isi Template *</Label>
            <DocumentEditor
              value={form.content}
              onChange={(html) => {
                setForm((prev) => ({ ...prev, content: html }));
                setFieldErrors((prev) => ({ ...prev, content: undefined }));
              }}
              placeholder="Tulis isi template di sini..."
            />
            {fieldErrors.content && (
              <p className="text-sm text-red-600">{fieldErrors.content}</p>
            )}
          </div>

          <div className="flex gap-2 justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setFormOpen(false)}
              disabled={saving}
            >
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan Template'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={pendingDelete !== null}
        onClose={() => {
          if (!deleting) setPendingDelete(null);
        }}
        title="Hapus Template"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Template <span className="font-medium text-slate-900">{pendingDelete?.name}</span>{' '}
            akan dihapus permanen.
          </p>
          {deleteError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {deleteError}
            </div>
          )}
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => setPendingDelete(null)} disabled={deleting}>
              Batal
            </Button>
            <Button variant="secondary" onClick={confirmDelete} disabled={deleting}>
              {deleting ? 'Menghapus...' : 'Ya, Hapus'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

async function listTemplateContent(id: string): Promise<string> {
  const detail = await getTemplate(id);
  return detail.content;
}
