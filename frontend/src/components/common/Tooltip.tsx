import React from 'react';
import { cn } from '@/utils';

export interface TooltipProps {
  className?: string;
  children?: React.ReactNode;
}

export const Tooltip: React.FC<TooltipProps> = ({
  className,
  children,
}) => {
  return (
    <div className="relative inline-block">
      {children}

      <span className={cn(
        'absolute right-0 top-full mt-2 w-max max-w-xs px-2 py-1.5 text-xs text-slate-900 bg-white rounded-md border border-slate-200 shadow-sm opacity-0 hover:opacity-100 transition-opacity focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-champagneGold/30 focus:ring-offset-2',
        className,
      )}>
        {children}
      </span>
    </div>
  );
};