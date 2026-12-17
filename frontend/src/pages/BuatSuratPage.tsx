import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Button,
  Card,
  DocumentEditor,
  Input,
  Label,
  TemplatePickerModal,
} from '@/components';
import { useAuth } from '@/features/auth';
import { createDocument, getMainOrganizationProfile, getTemplate } from '@/services/api';
import { formatApiError } from '@/services/http';
import { OrganizationProfile, TemplateSummary } from '@/types';
import { applyTemplate, buildTemplateContext } from '@/utils/template';

const DOCUMENT_TYPES = [
  { value: 'INCOMING_LETTER', label: 'Surat Masuk' },
  { value: 'OUTGOING_LETTER', label: 'Surat Keluar' },
  { value: 'INTERNAL_LETTER', label: 'Surat Internal' },
  { value: 'OTHER', label: 'Lainnya' },
  { value: 'REPORT', label: 'Laporan' },
  { value: 'ADMINISTRATIVE_DATA', label: 'Data Administratif' },
];

interface FormState {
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
}

const INITIAL_FORM: FormState = {
  documentType: '',
  documentNumber: '',
  title: '',
  subject: '',
  senderName: '',
  recipientName: '',
  documentDate: '',
  receivedDate: '',
  status: 'DRAFT',
  content: '',
};

export const BuatSuratPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [createdTitle, setCreatedTitle] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [orgProfile, setOrgProfile] = useState<OrganizationProfile | null>(null);

  const update = (key: keyof FormState, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const loadProfile = useCallback(async (): Promise<OrganizationProfile | null> => {
    try {
      const profile = await getMainOrganizationProfile();
      setOrgProfile(profile);
      return profile;
    } catch {
      return null;
    }
  }, []);

  const templateContext = (fields: FormState, profile: OrganizationProfile | null) =>
    buildTemplateContext(fields, {
      organizationName: profile?.organizationName,
      address: profile?.address,
      phone: profile?.phone,
      email: profile?.email,
      responsiblePerson: profile?.responsiblePerson,
      username: user?.username,
    });

  const applyTemplateToForm = (template: TemplateSummary, content: string) => {
    setForm((prev) => ({
      ...prev,
      content,
      ...(template.documentType && !prev.documentType
        ? { documentType: template.documentType }
        : {}),
    }));
    setNotice(`Template "${template.name}" diterapkan ke isi dokumen.`);
    setError(null);
  };

  // Deep link from the template page: /buat-surat?templateId=...
  useEffect(() => {
    const templateId = searchParams.get('templateId');
    if (!templateId) return;
    let cancelled = false;
    (async () => {
      try {
        const [template, profile] = await Promise.all([
          getTemplate(templateId),
          loadProfile(),
        ]);
        if (cancelled) return;
        setForm((prev) => {
          const content = applyTemplate(
            template.content,
            buildTemplateContext(prev, {
              organizationName: profile?.organizationName,
              address: profile?.address,
              phone: profile?.phone,
              email: profile?.email,
              responsiblePerson: profile?.responsiblePerson,
              username: user?.username,
            }),
          );
          return {
            ...prev,
            content,
            ...(template.documentType && !prev.documentType
              ? { documentType: template.documentType }
              : {}),
          };
        });
        setNotice(`Template "${template.name}" dimuat. Silakan lengkapi data dokumen.`);
      } catch (err) {
        if (!cancelled) {
          setError(formatApiError(err, 'Gagal memuat template.'));
        }
      } finally {
        if (!cancelled) {
          setSearchParams({}, { replace: true });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams, setSearchParams, loadProfile, user]);

  const openPicker = async () => {
    if (!orgProfile) await loadProfile();
    setPickerOpen(true);
  };

  const validate = (): boolean => {
    const errors: Partial<Record<keyof FormState, string>> = {};
    if (!form.documentType) errors.documentType = 'Jenis dokumen wajib dipilih.';
    if (!form.title.trim()) errors.title = 'Judul wajib diisi.';
    else if (form.title.trim().length > 255) errors.title = 'Judul maksimal 255 karakter.';
    if (form.documentNumber.trim().length > 128) {
      errors.documentNumber = 'Nomor dokumen maksimal 128 karakter.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!validate()) return;

    setSaving(true);
    try {
      const created = await createDocument({
        documentType: form.documentType,
        title: form.title.trim(),
        ...(form.documentNumber.trim()
          ? { documentNumber: form.documentNumber.trim() }
          : {}),
        ...(form.subject.trim() ? { subject: form.subject.trim() } : {}),
        ...(form.senderName.trim() ? { senderName: form.senderName.trim() } : {}),
        ...(form.recipientName.trim() ? { recipientName: form.recipientName.trim() } : {}),
        ...(form.documentDate ? { documentDate: form.documentDate } : {}),
        ...(form.receivedDate ? { receivedDate: form.receivedDate } : {}),
        ...(form.content ? { content: form.content } : {}),
        status: form.status,
      });
      setCreatedTitle(created.title);
      setForm(INITIAL_FORM);
      setNotice(null);
    } catch (err) {
      setError(formatApiError(err, 'Gagal menyimpan dokumen.'));
    } finally {
      setSaving(false);
    }
  };

  if (createdTitle) {
    return (
      <div className="space-y-6">
        <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Buat Surat</h1>
          <p className="mt-2 text-sm text-slate-600">
            Dokumen baru berhasil dibuat dan tersimpan di arsip Anda.
          </p>
        </div>
        <Card title="Berhasil" description="Dokumen telah ditambahkan">
          <p className="text-sm text-slate-600">
            <span className="font-medium text-slate-900">{createdTitle}</span> berhasil disimpan.
          </p>
          <div className="mt-4 flex gap-2">
            <Button onClick={() => navigate('/arsip-surat')}>Lihat di Arsip Surat</Button>
            <Button
              variant="outline"
              onClick={() => {
                setCreatedTitle(null);
                setError(null);
              }}
            >
              Buat Dokumen Lain
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-border-subtle p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Buat Surat</h1>
        <p className="mt-2 text-sm text-slate-600">
          Catat surat baru ke dalam sistem. Dokumen dibuat atas nama Anda sebagai pemilik.
        </p>
      </div>

      <Card title="Dokumen Baru" description="Kolom bertanda * wajib diisi">
        <form onSubmit={onSubmit} className="space-y-4">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              {notice}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="documentType">Jenis Dokumen *</Label>
              <select
                id="documentType"
                value={form.documentType}
                onChange={(e) => update('documentType', e.target.value)}
                className="block w-full rounded-md border border-slate-300 shadow-sm px-3 py-2 text-sm focus:border-champagneGold focus:ring-champagneGold/20 bg-white"
              >
                <option value="">Pilih jenis dokumen</option>
                {DOCUMENT_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
              {fieldErrors.documentType && (
                <p className="text-sm text-red-600">{fieldErrors.documentType}</p>
              )}
            </div>

            <Input
              id="documentNumber"
              label="Nomor Dokumen"
              value={form.documentNumber}
              onChange={(e) => update('documentNumber', e.target.value)}
              placeholder="001/SECRET/2026"
              error={fieldErrors.documentNumber}
            />

            <Input
              id="title"
              label="Judul *"
              value={form.title}
              onChange={(e) => update('title', e.target.value)}
              placeholder="Judul surat"
              error={fieldErrors.title}
            />

            <Input
              id="subject"
              label="Perihal"
              value={form.subject}
              onChange={(e) => update('subject', e.target.value)}
              placeholder="Perihal surat"
            />

            <Input
              id="senderName"
              label="Pengirim"
              value={form.senderName}
              onChange={(e) => update('senderName', e.target.value)}
              placeholder="Nama pengirim"
            />

            <Input
              id="recipientName"
              label="Penerima"
              value={form.recipientName}
              onChange={(e) => update('recipientName', e.target.value)}
              placeholder="Nama penerima"
            />

            <Input
              id="documentDate"
              label="Tanggal Dokumen"
              type="date"
              value={form.documentDate}
              onChange={(e) => update('documentDate', e.target.value)}
            />

            <Input
              id="receivedDate"
              label="Tanggal Diterima"
              type="date"
              value={form.receivedDate}
              onChange={(e) => update('receivedDate', e.target.value)}
            />

            <div className="space-y-1.5">
              <Label htmlFor="status">Status Awal</Label>
              <select
                id="status"
                value={form.status}
                onChange={(e) => update('status', e.target.value)}
                className="block w-full rounded-md border border-slate-300 shadow-sm px-3 py-2 text-sm focus:border-champagneGold focus:ring-champagneGold/20 bg-white"
              >
                <option value="DRAFT">Draf</option>
                <option value="ACTIVE">Aktif</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>Isi Dokumen</Label>
              <Button type="button" variant="outline" size="sm" onClick={openPicker}>
                Gunakan Template
              </Button>
            </div>
            <DocumentEditor
              value={form.content}
              onChange={(html) => update('content', html)}
              placeholder="Tulis isi surat di sini..."
            />
          </div>

          <div className="flex gap-2 pt-2">
            <Button type="submit" disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan Dokumen'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('/arsip-surat')}
              disabled={saving}
            >
              Batal
            </Button>
          </div>
        </form>
      </Card>

      <TemplatePickerModal
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        context={templateContext(form, orgProfile)}
        onApply={applyTemplateToForm}
      />
    </div>
  );
};
