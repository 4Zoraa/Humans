import React from 'react';
import { cn } from '@/utils';

export interface PrintVisibilityProps {
  children: React.ReactNode;
  className?: string;
}

/** Rendered on screen only; excluded from print/PDF output. */
export const ScreenOnly: React.FC<PrintVisibilityProps> = ({
  children,
  className,
}) => <div className={cn('print:hidden', className)}>{children}</div>;

/** Excluded from the screen; rendered only in print/PDF output. */
export const PrintOnly: React.FC<PrintVisibilityProps> = ({
  children,
  className,
}) => <div className={cn('hidden print:block', className)}>{children}</div>;
