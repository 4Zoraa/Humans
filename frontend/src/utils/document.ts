export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  INCOMING_LETTER: 'Surat Masuk',
  OUTGOING_LETTER: 'Surat Keluar',
  INTERNAL_LETTER: 'Surat Internal',
  OTHER: 'Lainnya',
  REPORT: 'Laporan',
  ADMINISTRATIVE_DATA: 'Data Administratif',
};

export function documentTypeLabel(value: string | null | undefined): string {
  if (!value) return '-';
  return DOCUMENT_TYPE_LABELS[value] ?? value;
}
