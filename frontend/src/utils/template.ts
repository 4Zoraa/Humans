export type TemplateContext = Record<string, string | null | undefined>;

const PLACEHOLDER_PATTERN = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

/** Formats a yyyy-mm-dd value as a long Indonesian date. */
export function formatDateLong(value: string | undefined): string {
  if (!value) return '';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Replaces {{key}} placeholders with context values.
 * Unknown or empty keys are left intact so the user can fill them manually.
 */
export function applyTemplate(content: string, context: TemplateContext): string {
  return content.replace(PLACEHOLDER_PATTERN, (match, key: string) => {
    const value = context[key];
    return value !== undefined && value !== null && value !== '' ? value : match;
  });
}

export interface DocumentFieldContext {
  title?: string;
  documentNumber?: string;
  subject?: string;
  senderName?: string;
  recipientName?: string;
  documentDate?: string;
  receivedDate?: string;
}

/** Builds a placeholder context from document fields plus extra values (profile, user). */
export function buildTemplateContext(
  fields: DocumentFieldContext,
  extras: TemplateContext = {},
): TemplateContext {
  return {
    title: fields.title,
    documentNumber: fields.documentNumber,
    subject: fields.subject,
    senderName: fields.senderName,
    recipientName: fields.recipientName,
    documentDate: formatDateLong(fields.documentDate),
    receivedDate: formatDateLong(fields.receivedDate),
    today: formatDateLong(new Date().toISOString().slice(0, 10)),
    ...extras,
  };
}
