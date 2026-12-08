import React, { useState, useRef } from 'react';
import { cn } from '@/utils';
import { ChevronDown, ChevronUp } from 'lucide-react';

export interface DropdownProps {
  className?: string;
  children: React.ReactNode;
  disabled?: boolean;
}

export const Dropdown: React.FC<DropdownProps> = ({
  className,
  children,
  disabled,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  return (
    <div
      ref={ref}
      className={cn(
        'relative inline-block',
        {
          'disabled:pointer-events-none disabled:opacity-50': disabled,
        },
        className,
      )}
    >
      <div className="relative flex items-center">
        {children}

        <button
          onClick={() => setIsOpen(!isOpen)}
          className={cn(
            'rounded-md p-1 text-slate-500 hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-champagneGold/30 focus:ring-offset-2',
            {
              'rotate-180': isOpen,
            },
          )}
        >
          {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {isOpen && (
        <div
          className={cn(
            'absolute right-0 mt-2 w-40 rounded-md bg-white p-1 border border-slate-200 shadow-md z-10',
            {
              'dropdown-arrow': isOpen,
            },
            className,
          )}
        >
          {children}
        </div>
      )}
    </div>
  );
};