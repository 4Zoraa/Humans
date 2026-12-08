import React, { useRef, useCallback, useEffect } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/utils';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  destroyOnClose?: boolean;
  className?: string;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  className,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);

  const handleKeydown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    },
    [onClose],
  );

  useEffect(() => {
    document.addEventListener('keydown', handleKeydown);
    return () => document.removeEventListener('keydown', handleKeydown);
  }, [handleKeydown]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      ref={mountRef}
      className={cn(
        'fixed inset-0 z-50 transition-opacity',
        'bg-black/50 backdrop-blur-sm',
        {
          'overflow-y-auto': true,
        },
        className,
      )}
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          'flex items-center justify-center min-h-screen pt-4 px-4 sm:p-8',
          'sm:block',
          'overflow-y-auto',
          'sm:pt-0',
          'bg-white',
          {
            'shadow-lg': true,
            'max-w-md w-full': true,
          },
          'rounded-lg',
          'animate-fade-in',
          className,
        )}
      >
        <div className="flex items-start justify-center flex-col">
          {title && (
            <div className="flex items-center justify-between px-5 pb-5 border-b border-slate-200">
              <h3 className="text-xl font-semibold text-slate-900">{title}</h3>
              <button
                onClick={onClose}
                type="button"
                className="rounded-md p-1.5 hover:bg-slate-100"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="flex-1 px-5 pb-6">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};