import React from 'react';
import { cn } from '@/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input: React.FC<InputProps> = ({
  children: _children,
  className,
  type = 'text',
  label,
  error,
  disabled,
  ...props
}) => {
  return (
    <div className={cn('space-y-1.5', error && 'text-sm font-medium text-error')}>

      {label && (
        <label className="block text-sm font-medium text-slate-700 mb-1">
          {label}
        </label>
      )}

      <input
        type={type}
        className={cn(
          'block w-full rounded-md border border-slate-300 shadow-sm focus:border-champagneGold focus:ring-champagneGold/20 disabled:cursor-not-allowed disabled:opacity-50',
          'placeholder-slate-400',
          {
            'shadow-sm': !disabled,
          },
          className,
        )}
        disabled={disabled}
        {...props}
      />

      {error && (
        <p className="text-error">{error}</p>
      )}
    </div>
  );
};