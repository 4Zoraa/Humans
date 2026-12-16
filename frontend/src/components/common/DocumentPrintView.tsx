import React from 'react';
import { DocumentDetail, OrganizationProfile } from '@/types';
import { DocumentContent } from './DocumentContent';

export interface DocumentPrintViewProps {
  document: DocumentDetail;
  profile: OrganizationProfile | null;
}

function formatDate(value: string | null): string {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function isHttpUrl(value: string | null | undefined): value is string {
  return !!value && (value.startsWith('http://') || value.startsWith('https://'));
}

/**
 * Print-only rendering of a document with organization letterhead.
 * Hidden on screen; visible in print media (window.print / Save as PDF).
 */
export const DocumentPrintView: React.FC<DocumentPrintViewProps> = ({
  document,
  profile,
}) => (
  <div className="hidden print:block text-black text-sm leading-relaxed">
    {profile && (
      <header className="mb-6 pb-3 border-b-[3px] border-black">
        <div className="flex items-center gap-4">
          {isHttpUrl(profile.logoReference) && (
            <img
              src={profile.logoReference}
              alt=""
              className="h-16 w-16 object-contain"
            />
          )}
          <div className="flex-1 text-center">
            <h1 className="text-lg font-bold uppercase tracking-wide">
              {profile.organizationName}
            </h1>
            {profile.address && (
              <p className="text-xs">{profile.address}</p>
            )}
            <p className="text-xs">
              {[
                profile.phone && `Telp: ${profile.phone}`,
                profile.email,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {profile.letterheadInfo && (
              <p className="text-[11px] italic mt-0.5">{profile.letterheadInfo}</p>
            )}
          </div>
          <div className="h-16 w-16 shrink-0" aria-hidden />
        </div>
      </header>
    )}

    <section className="mb-4">
      <h2 className="text-base font-bold uppercase mb-2">{document.title}</h2>
      <table className="w-full text-sm">
        <tbody>
          <tr>
            <td className="w-32 py-0.5 align-top">Nomor</td>
            <td className="py-0.5 align-top">: {document.documentNumber || '-'}</td>
          </tr>
          <tr>
            <td className="py-0.5 align-top">Perihal</td>
            <td className="py-0.5 align-top">: {document.subject || '-'}</td>
          </tr>
          <tr>
            <td className="py-0.5 align-top">Tanggal</td>
            <td className="py-0.5 align-top">: {formatDate(document.documentDate)}</td>
          </tr>
          {document.senderName && (
            <tr>
              <td className="py-0.5 align-top">Pengirim</td>
              <td className="py-0.5 align-top">: {document.senderName}</td>
            </tr>
          )}
          {document.recipientName && (
            <tr>
              <td className="py-0.5 align-top">Penerima</td>
              <td className="py-0.5 align-top">: {document.recipientName}</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>

    <DocumentContent content={document.content} className="text-sm" />

    {profile?.responsiblePerson && (
      <section className="mt-10 flex justify-end">
        <div className="text-center text-sm">
          <p>{profile.organizationName}</p>
          <div className="h-16" />
          <p className="font-medium underline">{profile.responsiblePerson}</p>
        </div>
      </section>
    )}
  </div>
);
