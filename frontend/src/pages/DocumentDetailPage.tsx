import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  DocumentActions,
  DocumentContent,
  DocumentEditor,
  DocumentPrintView,
  EmptyState,
  ErrorState,
  Input,
  Label,
  LoadingIndicator,
  Modal,
  ScreenOnly,
  TemplatePickerModal,
} from '@/components';
import { useAuth } from '@/features/auth';
import {
  createTemplate,
  deleteDocument,
  getDocument,
  getMainOrganizationProfile,
  getRevision,
  listDocumentRevisions,
  restoreRevision,
  updateDocument,
} from '@/services/api';
import {
  deleteDocumentFile,
  downloadDocumentFile,
  listDocumentFiles,
  uploadDocumentFile,
} from '@/services';
import { formatApiError } from '@/services/http';
import {
  DocumentDetail,
  DocumentFileItem,
  DocumentRevisionSummary,
  OrganizationProfile,
} from '@/types';
import { formatBytes, isResourceOwner, shouldLoadRevisionHistory } from '@/utils';
import { buildTemplateContext } from '@/utils/template';

const TYPE_LABELS: Record<string, string> = {
  INCOMING_LETTER: 'Surat Masuk',
  OUTGOING_LETTER: 'Surat Keluar',
  INTERNAL_LETTER: 'Surat Internal',
  OTHER: 'Lainnya',
  REPORT: 'Laporan',
  ADMINISTRATIVE_DATA: 'Data Administratif',
};

const STATUS_LABELS: Record<
  string,
  { label: string; variant: 'success' | 'warning' | 'info' | 'neutral' }
> = {
  DRAFT: { label: 'Draf', variant: 'neutral' },
  ACTIVE: { label: 'Aktif', variant: 'success' },
  ARCHIVED: { label: 'Diarsipkan', variant: 'info' },
  DELETED: { label: 'Terhapus', variant: 'warning' },
};

function formatDate(value: string | null): string {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function toDateInput(value: string | null): string {
  if (!value) return '';
  return value.slice(0, 10);
}

interface EditFormState {
  documentType: string;
  documentNumber: string;
  title: string;
  subject: string;
  senderName: string;
  recipientName: string;
  documentDate: string;
  receivedDate: string;
  status: string;
  content: string;
  changeSummary: string;
}

function toEditForm(document: DocumentDetail): EditFormState {
  return {
    documentType: document.documentType,
    documentNumber: document.documentNumber ?? '',
    title: document.title,
    subject: document.subject ?? '',
    senderName: document.senderName ?? '',
    recipientName: document.recipientName ?? '',
    documentDate: toDateInput(document.documentDate),
    receivedDate: toDateInput(document.receivedDate),
    status: document.status,
    content: document.content ?? '',
    changeSummary: '',
  };
}

const FILE_STATUS_LABELS: Record<
  string,
  { label: string; variant: 'success' | 'warning' | 'info' | 'neutral' }
> = {
  UPLOADED: { label: 'Tersimpan', variant: 'success' },
  PENDING: { label: 'Menunggu', variant: 'warning' },
  FAILED: { label: 'Gagal', variant: 'warning' },
  DELETED: { label: 'Terhapus', variant: 'neutral' },
};

interface DocumentAttachmentsProps {
  documentId: string;
  isOwner: boolean;
}

const DocumentAttachments: React.FC<DocumentAttachmentsProps> = ({ documentId, isOwner }) => {
  const { isAdmin } = useAuth();
  const [files, setFiles] = useState<DocumentFileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentFileItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listDocumentFiles(documentId);
      setFiles(result.items);
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat lampiran.'));
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    load();
  }, [load]);

  const onUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setActionError(null);
    setNotice(null);
    setUploading(true);
    try {
      await uploadDocumentFile(documentId, file);
      setNotice(`File "${file.name}" berhasil diunggah.`);
      await load();
    } catch (err) {
      setActionError(formatApiError(err, 'Gagal mengunggah file.'));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const onDownload = async (file: DocumentFileItem) => {
    setBusyFileId(file.id);
    setActionError(null);
    setNotice(null);
    try {
      await downloadDocumentFile(file.id, file.originalFilename);
    } catch (err) {
      setActionError(formatApiError(err, 'Gagal mengunduh file.'));
    } finally {
      setBusyFileId(null);
    }
  };

  const onDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteDocumentFile(deleteTarget.id);
      setNotice(`Lampiran "${deleteTarget.originalFilename}" dihapus.`);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setDeleteError(formatApiError(err, 'Gagal menghapus file.'));
    } finally {
      setDeleting(false);
    }
  };

  const needsDriveConnect =
    actionError !== null && actionError.includes('Google Drive belum terhubung');

  return (
    <Card
      title="Lampiran"
      description="File pendukung yang tersimpan pada Google Drive"
    >
      {notice && (
        <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      )}
      {actionError && (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError}
          {needsDriveConnect && isAdmin && (
            <Link to="/pengaturan" className="ml-1 underline font-medium">
              Buka Pengaturan
            </Link>
          )}
        </div>
      )}

      {loading ? (
        <div className="h-24 flex items-center justify-center text-slate-400">
          <LoadingIndicator />
        </div>
      ) : error ? (
        <ErrorState message={error} retry onRetry={load} />
      ) : files.length === 0 ? (
        <EmptyState
          title="Belum Ada Lampiran"
          description={
            isOwner
              ? 'Unggah file pendukung untuk dokumen ini'
              : 'Dokumen ini tidak memiliki lampiran'
          }
        />
      ) : (
        <ul className="divide-y divide-slate-100">
          {files.map((file) => {
            const status =
              FILE_STATUS_LABELS[file.uploadStatus] ?? {
                label: file.uploadStatus,
                variant: 'neutral' as const,
              };
            return (
              <li
                key={file.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {file.originalFilename}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatBytes(file.fileSize)} · {file.mimeType} ·{' '}
                    {formatDate(file.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={status.variant}>{status.label}</Badge>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onDownload(file)}
                    disabled={busyFileId === file.id}
                  >
                    {busyFileId === file.id ? 'Mengunduh...' : 'Unduh'}
                  </Button>
                  {isOwner && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setDeleteTarget(file);
                        setDeleteError(null);
                      }}
                      disabled={busyFileId === file.id}
                    >
                      Hapus
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {isOwner && (
        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={onUpload}
            disabled={uploading}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? 'Mengunggah...' : 'Pilih File'}
          </Button>
          <p className="text-xs text-slate-500">
            File dikirim ke Google Drive manajer dan tercatat sebagai lampiran dokumen.
          </p>
        </div>
      )}

      <Modal
        isOpen={deleteTarget !== null}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title="Hapus Lampiran"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Lampiran{' '}
            <span className="font-medium text-slate-900">
              {deleteTarget?.originalFilename}
            </span>{' '}
            akan dihapus dari dokumen. File di Google Drive dipindahkan ke sampah.
          </p>
          {deleteError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {deleteError}
            </div>
          )}
          <div className="flex gap-2 justify-end">
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Batal
            </Button>
            <Button variant="secondary" onClick={onDelete} disabled={deleting}>
              {deleting ? 'Menghapus...' : 'Ya, Hapus'}
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
};

export const DocumentDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [document, setDocument] = useState<DocumentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<EditFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof EditFormState, string>>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [orgProfile, setOrgProfile] = useState<OrganizationProfile | null>(null);
  const [revisions, setRevisions] = useState<DocumentRevisionSummary[]>([]);
  const [revisionsLoading, setRevisionsLoading] = useState(false);
  const [revisionsError, setRevisionsError] = useState<string | null>(null);
  const [previewRevision, setPreviewRevision] = useState<DocumentRevisionSummary | null>(null);
  const [previewContent, setPreviewContent] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplDescription, setTplDescription] = useState('');
  const [tplSaving, setTplSaving] = useState(false);
  const [tplError, setTplError] = useState<string | null>(null);

  // Ownership is the only criterion for management actions; the role never
  // bypasses document ownership (matching the backend policy).
  const isOwner = isResourceOwner(document, user);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const result = await getDocument(id);
      setDocument(result);
      setForm(toEditForm(result));
    } catch (err) {
      setError(formatApiError(err, 'Gagal memuat dokumen.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    getMainOrganizationProfile()
      .then(setOrgProfile)
      .catch(() => setOrgProfile(null));
  }, []);

  const loadRevisions = useCallback(async () => {
    if (!id) return;
    setRevisionsLoading(true);
    setRevisionsError(null);
    try {
      const result = await listDocumentRevisions(id, { limit: 20 });
      setRevisions(result.items);
    } catch (err) {
      setRevisionsError(formatApiError(err, 'Gagal memuat riwayat revisi.'));
    } finally {
      setRevisionsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (shouldLoadRevisionHistory(isOwner, editing)) loadRevisions();
  }, [isOwner, editing, loadRevisions]);

  const update = (key: keyof EditFormState, value: string) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const startEdit = () => {
    if (!document) return;
    setForm(toEditForm(document));
    setSaveError(null);
    setNotice(null);
    setEditing(true);
  };

  const cancelEdit = () => {
    if (!document) return;
    setForm(toEditForm(document));
    setFieldErrors({});
    setSaveError(null);
    setEditing(false);
  };

  const onSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!id || !form) return;
    setSaveError(null);

    const errors: Partial<Record<keyof EditFormState, string>> = {};
    if (!form.title.trim()) errors.title = 'Judul wajib diisi.';
    if (!form.documentType) errors.documentType = 'Jenis dokumen wajib dipilih.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const contentChanged = (document?.content ?? '') !== form.content;

    setSaving(true);
    try {
      const updated = await updateDocument(id, {
        documentType: form.documentType,
        title: form.title.trim(),
        documentNumber: form.documentNumber.trim() || null,
        subject: form.subject.trim() || null,
        senderName: form.senderName.trim() || null,
        recipientName: form.recipientName.trim() || null,
        documentDate: form.documentDate || null,
        receivedDate: form.receivedDate || null,
        status: form.status,
        content: form.content,
        ...(contentChanged && form.changeSummary.trim()
          ? { changeSummary: form.changeSummary.trim() }
          : {}),
      });
      setDocument(updated);
      setForm(toEditForm(updated));
      setEditing(false);
      setNotice(
        contentChanged
          ? 'Dokumen tersimpan. Perubahan isi dicatat sebagai revisi baru.'
          : 'Dokumen berhasil diperbarui.',
      );
    } catch (err) {
      setSaveError(formatApiError(err, 'Gagal menyimpan perubahan.'));
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!id) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteDocument(id);
      navigate('/arsip-surat', { replace: true });
    } catch (err) {
      setDeleteError(formatApiError(err, 'Gagal menghapus dokumen.'));
      setDeleting(false);
    }
  };

  const openRevisionPreview = async (revision: DocumentRevisionSummary) => {
    setPreviewRevision(revision);
    setPreviewContent(null);
    setPreviewError(null);
    setRestoreError(null);
    setPreviewLoading(true);
    try {
      const detail = await getRevision(revision.id);
      setPreviewContent(detail.contentSnapshot);
    } catch (err) {
      setPreviewError(formatApiError(err, 'Gagal memuat isi revisi.'));
    } finally {
      setPreviewLoading(false);
    }
  };

  const onRestoreRevision = async () => {
    if (!id || !previewRevision) return;
    const revisionNumber = previewRevision.revisionNumber;
    setRestoring(true);
    setRestoreError(null);
    try {
      const updated = await restoreRevision(id, previewRevision.id);
      setDocument(updated);
      setForm(toEditForm(updated));
      setPreviewRevision(null);
      setNotice(
        `Revisi #${revisionNumber} dipulihkan. Perubahan tercatat sebagai revisi baru.`,
      );
      await loadRevisions();
    } catch (err) {
      setRestoreError(formatApiError(err, 'Gagal memulihkan revisi.'));
    } finally {
      setRestoring(false);
    }
  };

  const openSaveTemplate = () => {
    setTplName(document?.title ?? '');
    setTplDescription('');
    setTplError(null);
    setSaveTemplateOpen(true);
  };

  const onSaveAsTemplate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!document) return;
    if (!tplName.trim()) {
      setTplError('Nama template wajib diisi.');
      return;
    }
    setTplSaving(true);
    setTplError(null);
    try {
      await createTemplate({
        name: tplName.trim(),
        ...(tplDescription.trim() ? { description: tplDescription.trim() } : {}),
        content: document.content ?? '',
        documentType: document.documentType,
      });
      setSaveTemplateOpen(false);
      setNotice(`Template "${tplName.trim()}" berhasil disimpan.`);
    } catch (err) {
      setTplError(formatApiError(err, 'Gagal menyimpan template.'));
    } finally {
      setTplSaving(false);
    }
  };

  const applyTemplateToEditor = (
    _template: { id: string; name: string },
    content: string,
  ) => {
    update('content', content);
    setPickerOpen(false);
  };

  if (loading) {
    return (
      <div className="h-60 flex items-center justify-center text-slate-400">
        <LoadingIndicator />
      </div>
    );
  }

  if (error || !document) {
    return (
      <div className="space-y-4">
        <ErrorState
          title="Gagal Memuat"
          message={error ?? 'Dokumen tidak ditemukan.'}
          retry
          onRetry={load}
        />
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => navigate('/arsip-surat')}>
            Kembali ke Arsip
          </Button>
        </div>
      </div>
    );
  }

  const status = STATUS_LABELS[document.status] ?? {
    label: document.status,
    variant: 'neutral' as const,
  };

  return (
    <div className="space-y-6">
      <ScreenOnly className="space-y-6">
      <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
                {document.title}
              </h1>
              <Badge variant={status.variant}>{status.label}</Badge>
            </div>
            <p className="mt-2 text-sm text-slate-600">
              {TYPE_LABELS[document.documentType] ?? document.documentType}
              {document.documentNumber ? ` · ${document.documentNumber}` : ''}
            </p>
          </div>
          <DocumentActions
            isOwner={isOwner}
            editing={editing}
            onEdit={startEdit}
            onDelete={() => setConfirmDelete(true)}
            onSaveTemplate={openSaveTemplate}
            onPrint={() => window.print()}
            onBack={() => navigate('/arsip-surat')}
          />
        </div>

        {notice && !editing && (
          <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {notice}
          </div>
        )}
      </div>

      {editing && form ? (
        <Card title="Edit Dokumen" description="Kolom bertanda * wajib diisi">
          <form onSubmit={onSave} className="space-y-4">
            {saveError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {saveError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="edit-documentType">Jenis Dokumen *</Label>
                <select
                  id="edit-documentType"
                  value={form.documentType}
                  onChange={(e) => update('documentType', e.target.value)}
                  className="block w-full rounded-md border border-slate-300 shadow-sm px-3 py-2 text-sm focus:border-champagneGold focus:ring-champagneGold/20 bg-white"
                >
                  <option value="INCOMING_LETTER">Surat Masuk</option>
                  <option value="OUTGOING_LETTER">Surat Keluar</option>
                  <option value="INTERNAL_LETTER">Surat Internal</option>
                  <option value="OTHER">Lainnya</option>
                  <option value="REPORT">Laporan</option>
                  <option value="ADMINISTRATIVE_DATA">Data Administratif</option>
                </select>
                {fieldErrors.documentType && (
                  <p className="text-sm text-red-600">{fieldErrors.documentType}</p>
                )}
              </div>

              <Input
                id="edit-documentNumber"
                label="Nomor Dokumen"
                value={form.documentNumber}
                onChange={(e) => update('documentNumber', e.target.value)}
              />

              <Input
                id="edit-title"
                label="Judul *"
                value={form.title}
                onChange={(e) => update('title', e.target.value)}
                error={fieldErrors.title}
              />

              <Input
                id="edit-subject"
                label="Perihal"
                value={form.subject}
                onChange={(e) => update('subject', e.target.value)}
              />

              <Input
                id="edit-senderName"
                label="Pengirim"
                value={form.senderName}
                onChange={(e) => update('senderName', e.target.value)}
              />

              <Input
                id="edit-recipientName"
                label="Penerima"
                value={form.recipientName}
                onChange={(e) => update('recipientName', e.target.value)}
              />

              <Input
                id="edit-documentDate"
                label="Tanggal Dokumen"
                type="date"
                value={form.documentDate}
                onChange={(e) => update('documentDate', e.target.value)}
              />

              <Input
                id="edit-receivedDate"
                label="Tanggal Diterima"
                type="date"
                value={form.receivedDate}
                onChange={(e) => update('receivedDate', e.target.value)}
              />

              <div className="space-y-1.5">
                <Label htmlFor="edit-status">Status</Label>
                <select
                  id="edit-status"
                  value={form.status}
                  onChange={(e) => update('status', e.target.value)}
                  className="block w-full rounded-md border border-slate-300 shadow-sm px-3 py-2 text-sm focus:border-champagneGold focus:ring-champagneGold/20 bg-white"
                >
                  <option value="DRAFT">Draf</option>
                  <option value="ACTIVE">Aktif</option>
                  <option value="ARCHIVED">Diarsipkan</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>Isi Dokumen</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPickerOpen(true)}
                  disabled={saving}
                >
                  Gunakan Template
                </Button>
              </div>
              <DocumentEditor
                value={form.content}
                onChange={(html) => update('content', html)}
                placeholder="Tulis isi dokumen..."
              />
            </div>

            <Input
              id="edit-changeSummary"
              label="Ringkasan Perubahan (opsional)"
              value={form.changeSummary}
              onChange={(e) => update('changeSummary', e.target.value)}
              placeholder="Diisi jika isi dokumen berubah"
            />

            <div className="flex gap-2 pt-2">
              <Button type="submit" disabled={saving}>
                {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </Button>
              <Button type="button" variant="outline" onClick={cancelEdit} disabled={saving}>
                Batal
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        <Card title="Detail Dokumen">
          <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 text-sm">
            <div>
              <dt className="text-slate-500">Nomor Dokumen</dt>
              <dd className="mt-1 text-slate-900 font-medium">
                {document.documentNumber || '-'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Perihal</dt>
              <dd className="mt-1 text-slate-900">{document.subject || '-'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Pengirim</dt>
              <dd className="mt-1 text-slate-900">{document.senderName || '-'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Penerima</dt>
              <dd className="mt-1 text-slate-900">{document.recipientName || '-'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Tanggal Dokumen</dt>
              <dd className="mt-1 text-slate-900">{formatDate(document.documentDate)}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Tanggal Diterima</dt>
              <dd className="mt-1 text-slate-900">{formatDate(document.receivedDate)}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Dibuat</dt>
              <dd className="mt-1 text-slate-900">{formatDate(document.createdAt)}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Terakhir Diubah</dt>
              <dd className="mt-1 text-slate-900">{formatDate(document.updatedAt)}</dd>
            </div>
          </dl>

          <div className="mt-6">
            <h4 className="text-sm font-medium text-slate-700 mb-2">Isi Dokumen</h4>
            <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
              <DocumentContent content={document.content} />
            </div>
          </div>
        </Card>
      )}

      {!editing && id && (
        <DocumentAttachments
          documentId={id}
          isOwner={isOwner}
        />
      )}

      {!editing && isOwner && (
        <Card
          title="Riwayat Revisi"
          description="Versi isi dokumen yang tersimpan otomatis setiap kali isi berubah"
        >
          {revisionsError && (
            <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {revisionsError}
            </div>
          )}
          {revisionsLoading ? (
            <div className="h-24 flex items-center justify-center text-slate-400">
              <LoadingIndicator />
            </div>
          ) : revisions.length === 0 ? (
            <EmptyState
              title="Belum Ada Revisi"
              description="Revisi baru tercatat otomatis saat isi dokumen diubah"
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {revisions.map((revision) => (
                <li
                  key={revision.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">
                      Revisi #{revision.revisionNumber}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatDate(revision.createdAt)} ·{' '}
                      {revision.changeSummary || 'Tanpa ringkasan perubahan'}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openRevisionPreview(revision)}
                  >
                    Lihat
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Modal
        isOpen={confirmDelete}
        onClose={() => {
          if (!deleting) setConfirmDelete(false);
        }}
        title="Hapus Dokumen"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Dokumen <span className="font-medium text-slate-900">{document.title}</span> akan
            dipindahkan ke Recycle Bin selama 30 hari dan dapat dipulihkan kembali.
          </p>
          {deleteError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {deleteError}
            </div>
          )}
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => setConfirmDelete(false)} disabled={deleting}>
              Batal
            </Button>
            <Button variant="secondary" onClick={onDelete} disabled={deleting}>
              {deleting ? 'Menghapus...' : 'Ya, Hapus'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={previewRevision !== null}
        onClose={() => {
          if (!restoring) setPreviewRevision(null);
        }}
        title={`Revisi #${previewRevision?.revisionNumber ?? ''}`}
        className="max-w-2xl"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            {previewRevision && formatDate(previewRevision.createdAt)}
            {previewRevision?.changeSummary
              ? ` · ${previewRevision.changeSummary}`
              : ' · Tanpa ringkasan perubahan'}
          </p>
          {previewError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {previewError}
            </div>
          )}
          {restoreError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {restoreError}
            </div>
          )}
          <div className="max-h-96 overflow-y-auto rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
            {previewLoading ? (
              <div className="h-24 flex items-center justify-center text-slate-400">
                <LoadingIndicator />
              </div>
            ) : previewContent !== null ? (
              <DocumentContent content={previewContent} />
            ) : (
              !previewError && (
                <div className="h-24 flex items-center justify-center text-slate-400">
                  <LoadingIndicator />
                </div>
              )
            )}
          </div>
          <div className="flex gap-2 justify-end">
            <Button
              variant="outline"
              onClick={() => setPreviewRevision(null)}
              disabled={restoring}
            >
              Tutup
            </Button>
            {isOwner && (
              <Button
                variant="secondary"
                onClick={onRestoreRevision}
                disabled={restoring || previewLoading || previewContent === null}
              >
                {restoring ? 'Memulihkan...' : 'Pulihkan Revisi Ini'}
              </Button>
            )}
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={saveTemplateOpen}
        onClose={() => {
          if (!tplSaving) setSaveTemplateOpen(false);
        }}
        title="Simpan sebagai Template"
      >
        <form onSubmit={onSaveAsTemplate} className="space-y-4">
          <p className="text-sm text-slate-600">
            Isi dokumen saat ini akan disimpan sebagai template pribadi Anda.
          </p>
          {tplError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {tplError}
            </div>
          )}
          <Input
            id="tpl-name"
            label="Nama Template *"
            value={tplName}
            onChange={(e) => setTplName(e.target.value)}
            placeholder="Nama template"
          />
          <Input
            id="tpl-description"
            label="Deskripsi"
            value={tplDescription}
            onChange={(e) => setTplDescription(e.target.value)}
            placeholder="Deskripsi singkat (opsional)"
          />
          <div className="flex gap-2 justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setSaveTemplateOpen(false)}
              disabled={tplSaving}
            >
              Batal
            </Button>
            <Button type="submit" disabled={tplSaving}>
              {tplSaving ? 'Menyimpan...' : 'Simpan Template'}
            </Button>
          </div>
        </form>
      </Modal>

      <TemplatePickerModal
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        context={buildTemplateContext(form ?? {}, {
          organizationName: orgProfile?.organizationName,
          address: orgProfile?.address,
          phone: orgProfile?.phone,
          email: orgProfile?.email,
          responsiblePerson: orgProfile?.responsiblePerson,
          username: user?.username,
        })}
        onApply={applyTemplateToEditor}
      />

      </ScreenOnly>

      <DocumentPrintView document={document} profile={orgProfile} />
    </div>
  );
};
