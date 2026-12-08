import React, { HTMLAttributes } from 'react';
import { cn } from '@/utils';

export interface LabelProps extends HTMLAttributes<HTMLLabelElement> {
  htmlFor?: string;
}

export const Label: React.FC<LabelProps> = ({
  children,
  className,
  htmlFor,
  ...props
}) => {
  return (
    <label htmlFor={htmlFor} className={cn('block text-sm font-medium text-slate-700', className)} {...props}>
      {children}
    </label>
  );
};