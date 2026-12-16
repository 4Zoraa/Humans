import React from 'react';
import { cn } from '@/utils';
import { looksLikeHtml, sanitizeHtml } from '@/utils/content';

export interface DocumentContentProps {
  content: string | null | undefined;
  className?: string;
}

/** Renders document content: sanitized HTML for rich text, preserved whitespace for legacy text. */
export const DocumentContent: React.FC<DocumentContentProps> = ({
  content,
  className,
}) => {
  const value = content ?? '';

  if (!value.trim()) {
    return <div className={cn('text-slate-400', className)}>(kosong)</div>;
  }

  if (looksLikeHtml(value)) {
    return (
      <div
        className={cn('document-content', className)}
        dangerouslySetInnerHTML={{ __html: sanitizeHtml(value) }}
      />
    );
  }

  return (
    <div className={cn('whitespace-pre-wrap', className)}>{value}</div>
  );
};
