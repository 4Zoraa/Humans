import React from 'react';
import { AlertCircle } from 'lucide-react';

export interface ErrorStateProps {
  title?: string;
  message: string;
  retry?: boolean;
  onRetry?: () => void;
  reset?: boolean;
  onReset?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title,
  message,
  retry = false,
  onRetry,
  reset = false,
  onReset,
}) => {
  return (
    <div className="text-center py-12">
      <AlertCircle className="mx-auto h-12 w-12 text-amber-500 mb-4" />

      {title && <h3 className="text-xl font-semibold text-slate-900 mb-1">{title}</h3>}

      <p className="text-slate-500 mb-6">{message}</p>

      {retry && onRetry && (
        <button onClick={onRetry} className="text-slate-400 hover:text-slate-600">
          {onRetry.name || 'Retry'}
        </button>
      )}

      {reset && onReset && (
        <button onClick={onReset} className="text-slate-400 hover:text-slate-600">
          {onReset.name || 'Reset'}
        </button>
      )}
    </div>
  );
};