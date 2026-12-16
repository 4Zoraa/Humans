import React, { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Input,
  Label,
  ListPagination,
  LoadingIndicator,
} from '@/components';
import { useAuth } from '@/features/auth';
import { createDisposition, listDocuments, searchUserDirectory } from '@/services/api';
import { formatApiError } from '@/services/http';
import { DocumentSummary, Paginated, UserDirectoryItem } from '@/types';
import { documentTypeLabel } from '@/utils';
import {
  addRecipient,
  buildDispositionPayload,
  removeRecipient,
  selectableDocuments,
  validateDispositionSelection,
} from './selection';

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;

export interface DispositionComposerProps {
  onCreated: () => void;
  onCancel: () => void;
}

/**
 * Disposition creation flow: pick an owned document, pick eligible recipients,
 * review, then submit with the existing UUID-based API contract.
 */
export const DispositionComposer: React.FC<DispositionComposerProps> = ({
  onCreated,
  onCancel,
}) => {
  const { user } = useAuth();

  const [documentSearch, setDocumentSearch] = useState('');
  const [documentPage, setDocumentPage] = useState(1);
  const [documents, setDocuments] = useState<Paginated<DocumentSummary> | null>(null);
  const [documentsLoading, setDocumentsLoading] = useState(true);
  const [documentsError, setDocumentsError] = useState<string | null>(null);
  const [selectedDocument, setSelectedDocument] = useState<DocumentSummary | null>(null);

  const [recipientSearch, setRecipientSearch] = useState('');
  const [recipientResults, setRecipientResults] = useState<UserDirectoryItem[]>([]);
  const [recipientsLoading, setRecipientsLoading] = useState(false);
  const [recipientsError, setRecipientsError] = useState<string | null>(null);
  const [recipients, setRecipients] = useState<UserDirectoryItem[]>([]);

  const [dispositionType, setDispositionType] = useState<'FORWARD' | 'NOTE'>('FORWARD');
  const [instruction, setInstruction] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const loadDocuments = useCallback(async () => {
    setDocumentsLoading(true);
    setDocumentsError(null);
    try {
      const trimmed = documentSearch.trim();
      const result = await listDocuments({
        page: documentPage,
        limit: PAGE_SIZE,
        ...(trimmed ? { search: trimmed } : {}),
      });
      setDocuments(result);
    } catch (err) {
      setDocumentsError(formatApiError(err, 'Gagal memuat dokumen.'));
    } finally {
      setDocumentsLoading(false);
    }
  }, [documentPage, documentSearch]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDocuments();
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [loadDocuments]);

  useEffect(() => {
    const term = recipientSearch.trim();
    if (term.length < 2) {
      setRecipientResults([]);
      setRecipientsError(null);
      setRecipientsLoading(false);
      return;
    }
    let cancelled = false;
    setRecipientsLoading(true);
    setRecipientsError(null);
    const timer = setTimeout(async () => {
      try {
        const result = await searchUserDirectory(term);
        if (!cancelled) setRecipientResults(result.items);
      } catch (err) {
        if (!cancelled) setRecipientsError(formatApiError(err, 'Gagal mencari penerima.'));
      } finally {
        if (!cancelled) setRecipientsLoading(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [recipientSearch]);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const selection = {
      documentId: selectedDocument?.id ?? '',
      recipients,
      dispositionType,
      instruction,
    };
    const validation = validateDispositionSelection(selection);
    if (validation) {
      setSaveError(validation);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await createDisposition(buildDispositionPayload(selection));
      onCreated();
    } catch (err) {
      setSaveError(formatApiError(err, 'Gagal membuat disposisi.'));
    } finally {
      setSaving(false);
    }
  };

  const ownedDocuments = selectableDocuments(documents?.items ?? [], user?.id);
  const recipientTerm = recipientSearch.trim();

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {saveError && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {saveError}
        </div>
      )}

      <section className="space-y-2">
        <Label htmlFor="disp-doc-search">Dokumen *</Label>
        <Input
          id="disp-doc-search"
          value={documentSearch}
          onChange={(event) => {
            setDocumentSearch(event.target.value);
            setDocumentPage(1);
          }}
          placeholder="Cari judul atau nomor dokumen"
        />
        <p className="text-xs text-slate-500">
          Hanya dokumen milik Anda yang dapat didisposisikan.
        </p>

        {documentsLoading ? (
          <div className="h-20 flex items-center justify-center text-slate-400">
            <LoadingIndicator />
          </div>
        ) : documentsError ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {documentsError}
            <Button type="button" variant="ghost" size="sm" onClick={() => void loadDocuments()}>
              Coba lagi
            </Button>
          </div>
        ) : ownedDocuments.length === 0 ? (
          <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">
            Tidak ada dokumen milik Anda yang cocok.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {ownedDocuments.map((item) => {
              const selected = selectedDocument?.id === item.id;
              return (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-500">
                      {documentTypeLabel(item.documentType)}
                      {item.documentNumber ? ` · ${item.documentNumber}` : ''}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={selected ? 'secondary' : 'outline'}
                    onClick={() => setSelectedDocument(selected ? null : item)}
                  >
                    {selected ? 'Dipilih' : 'Pilih'}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {documents && documents.total > documents.limit && (
          <ListPagination
            page={documents.page}
            limit={documents.limit}
            total={documents.total}
            onChange={setDocumentPage}
            disabled={documentsLoading}
          />
        )}
      </section>

      <section className="space-y-2">
        <Label htmlFor="disp-recipient-search">
          Penerima {dispositionType === 'FORWARD' ? '*' : '(opsional)'}
        </Label>
        <Input
          id="disp-recipient-search"
          value={recipientSearch}
          onChange={(event) => setRecipientSearch(event.target.value)}
          placeholder="Cari nama pengguna (min. 2 huruf)"
        />

        {recipients.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {recipients.map((recipient) => (
              <span
                key={recipient.id}
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700"
              >
                {recipient.username}
                <button
                  type="button"
                  aria-label={`Hapus ${recipient.username}`}
                  className="text-slate-500 hover:text-slate-900"
                  onClick={() => setRecipients((current) => removeRecipient(current, recipient.id))}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        {recipientTerm.length < 2 ? (
          <p className="text-xs text-slate-500">
            Ketik minimal 2 huruf untuk mencari penerima.
          </p>
        ) : recipientsLoading ? (
          <div className="h-12 flex items-center text-slate-400">
            <LoadingIndicator />
          </div>
        ) : recipientsError ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {recipientsError}
          </div>
        ) : recipientResults.length === 0 ? (
          <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">
            Tidak ada pengguna aktif yang cocok.
          </p>
        ) : (
          <ul className="max-h-40 overflow-y-auto divide-y divide-slate-100 rounded-md border border-slate-200">
            {recipientResults.map((candidate) => {
              const selected = recipients.some((item) => item.id === candidate.id);
              return (
                <li
                  key={candidate.id}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <span className="text-sm text-slate-900">{candidate.username}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={selected}
                    onClick={() =>
                      setRecipients((current) =>
                        addRecipient(current, candidate, user?.id),
                      )
                    }
                  >
                    {selected ? 'Terpilih' : 'Tambah'}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="disp-type-form">Tipe</Label>
          <select
            id="disp-type-form"
            value={dispositionType}
            onChange={(event) => setDispositionType(event.target.value as 'FORWARD' | 'NOTE')}
            className="block w-full rounded-md border border-slate-300 shadow-sm px-3 py-2 text-sm bg-white"
          >
            <option value="FORWARD">Teruskan</option>
            <option value="NOTE">Catatan</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="disp-instruction">Instruksi *</Label>
          <Input
            id="disp-instruction"
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
            placeholder="Instruksi disposisi"
          />
        </div>
      </section>

      <section className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
        <p className="font-medium text-slate-900">Tinjau sebelum membuat</p>
        <dl className="mt-2 space-y-1">
          <div className="flex gap-2">
            <dt className="text-slate-500">Dokumen:</dt>
            <dd>{selectedDocument?.title ?? 'Belum dipilih'}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-slate-500">Penerima:</dt>
            <dd>
              {recipients.length > 0
                ? recipients.map((recipient) => recipient.username).join(', ')
                : 'Tidak ada'}
            </dd>
          </div>
          <div className="flex items-center gap-2">
            <dt className="text-slate-500">Tipe:</dt>
            <dd>
              <Badge variant={dispositionType === 'FORWARD' ? 'info' : 'neutral'}>
                {dispositionType === 'FORWARD' ? 'Teruskan' : 'Catatan'}
              </Badge>
            </dd>
          </div>
        </dl>
        {dispositionType === 'NOTE' && recipients.length > 1 && (
          <p className="mt-2 text-xs text-slate-500">
            Catatan hanya dikirim ke penerima pertama.
          </p>
        )}
      </section>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
          Batal
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? 'Menyimpan...' : 'Buat Disposisi'}
        </Button>
      </div>
    </form>
  );
};
