import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DocumentDetail, OrganizationProfile } from '@/types';
import { DocumentPrintView } from './DocumentPrintView';

const document: DocumentDetail = {
  id: 'doc-1',
  ownerId: 'user-1',
  documentType: 'INCOMING_LETTER',
  documentNumber: '001/PRINT/2026',
  title: 'Surat Undangan Rapat',
  subject: 'Undangan',
  senderName: 'Kantor Pusat',
  recipientName: 'Cabang',
  documentDate: '2026-02-01T00:00:00.000Z',
  receivedDate: null,
  status: 'ACTIVE',
  createdAt: '2026-02-01T00:00:00.000Z',
  updatedAt: '2026-02-01T00:00:00.000Z',
  description: null,
  content: '<p>Isi surat yang dicetak.</p>',
  deletedAt: null,
};

const profile: OrganizationProfile = {
  id: 'org-1',
  ownerId: null,
  profileType: 'MAIN',
  mainProfileKey: 'MAIN',
  organizationName: 'PT Contoh',
  logoReference: null,
  address: 'Jl. Contoh 1',
  phone: '021-123',
  email: 'org@example.com',
  responsiblePerson: 'Direktur',
  letterheadInfo: 'KOP SURAT',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('DocumentPrintView', () => {
  it('is print-only', () => {
    const html = renderToStaticMarkup(
      <DocumentPrintView document={document} profile={profile} />,
    );
    expect(html).toContain('hidden print:block');
  });

  it('prints the letterhead, metadata, and document content', () => {
    const html = renderToStaticMarkup(
      <DocumentPrintView document={document} profile={profile} />,
    );
    expect(html).toContain('PT Contoh');
    expect(html).toContain('Jl. Contoh 1');
    expect(html).toContain('Surat Undangan Rapat');
    expect(html).toContain('001/PRINT/2026');
    expect(html).toContain('Isi surat yang dicetak.');
    expect(html).toContain('Direktur');
  });

  it('omits the letterhead when no organization profile is available', () => {
    const html = renderToStaticMarkup(
      <DocumentPrintView document={document} profile={null} />,
    );
    expect(html).not.toContain('PT Contoh');
    expect(html).toContain('Surat Undangan Rapat');
  });
});
