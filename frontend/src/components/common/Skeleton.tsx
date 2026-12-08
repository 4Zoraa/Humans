import React from 'react';
import { cn } from '@/utils';

export interface SkeletonProps {
  className?: string;
  line?: boolean;
  paragraphs?: number;
  rows?: number;
  animate?: boolean;
}

export const Skeleton: React.FC<SkeletonProps> = ({
  className,
  line = false,
  paragraphs = 0,
  rows = 0,
  animate = true,
}) => {
  const baseClasses = cn(
    'bg-slate-100/50 rounded',
    animate && 'animate-pulse',
  );

  if (line) {
    return (
      <div
        className={cn(
          'h-1 rounded',
          baseClasses,
          {
            'h-px': !line,
            'h-full': line,
          },
          className,
        )}
      />
    );
  }

  if (paragraphs > 0) {
    const headers = Array.from({ length: paragraphs }).map(() => (
      <div key={Math.random()} className={cn('mb-2', baseClasses, 'h-6')} />
    ));
    return <div className={cn('space-y-2', className)}>{headers}</div>;
  }

  if (rows > 0) {
    const headers = Array.from({ length: rows }).map(() => (
      <div key={Math.random()} className={cn(baseClasses, 'h-5 mb-2')} />
    ));
    return <div className={cn('space-y-2', className)}>{headers}</div>;
  }

  return null;
};