import React from 'react';
import { cn } from '@/utils';

export interface AvatarProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  children?: React.ReactNode;
}

export const Avatar: React.FC<AvatarProps> = ({
  className,
  size = 'md',
  children,
  ...props
}) => {
  const sizeMap = { sm: 'h-8 w-8', md: 'h-10 w-10', lg: 'h-12 w-12' };

  return (
    <svg
      className={cn(
        `rounded-full ${sizeMap[size]}`,
        className,
      )}
      {...props}
    >
      {children}
    </svg>
  );
};