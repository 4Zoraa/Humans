import React from 'react';
import { cn } from '@/utils';

export interface LoadingIndicatorProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const LoadingIndicator: React.FC<LoadingIndicatorProps> = ({
  className,
  size = 'md',
}) => {
  const sizeMap = { sm: 'h-4 w-4', md: 'h-5 w-5', lg: 'h-6 w-6' };

  return (
    <span className={cn('inline-block align-middle', sizeMap[size], className)}>
      <div className="w-full h-full border-2 border-slate-300 rounded-full border-t-champagneGold animate-spin" />
    </span>
  );
};