import React, { useState } from 'react';
import { cn } from '@/utils';
import { Eye, EyeOff } from 'lucide-react';

export interface PasswordInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  disabled?: boolean;
}

export const PasswordInput: React.FC<PasswordInputProps> = ({
  children: _children,
  className,
  label,
  error,
  disabled,
  ...props
}) => {
  const [visible, setVisible] = useState<boolean>(false);

  return (
    <div className={cn('space-y-1.5', error && 'text-sm font-medium text-error')}>
      {label && (
        <label className="block text-sm font-medium text-slate-700 mb-1">
          {label}
        </label>
      )}

      <div className="relative">
        <input
          type={visible ? 'text' : 'password'}
          className={cn(
            'block w-full rounded-md border border-slate-300 shadow-sm pl-10 focus:border-champagneGold focus:ring-champagneGold/20 disabled:cursor-not-allowed disabled:opacity-50',
            'placeholder-slate-400',
            {
              'shadow-sm': !disabled,
            },
            className,
          )}
          {...props}
        />

        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          disabled={disabled}
          aria-label={visible ? 'Sembunyikan password' : 'Tampilkan password'}
          aria-pressed={visible}
          className={cn(
            'absolute right-3 top-1/2 -translate-y-1/2',
            {
              'text-slate-500 hover:text-slate-600': visible,
              'text-slate-400 hover:text-slate-500': !visible,
            },
            disabled && 'pointer-events-none opacity-50',
          )}
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>

      {error && (
        <p className="text-error">{error}</p>
      )}
    </div>
  );
};