import React from 'react';
import { Search } from 'lucide-react';

export interface EmptyStateProps {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  actionLabel?: string;
  suggestedActions?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  action,
  icon: customIcon,
  actionLabel = 'Try again',
  suggestedActions,
}) => {
  const iconNode = customIcon ?? <Search className="h-6 w-6 text-slate-400" />;

  return (
    <div className="text-center py-12">
      <div className="mx-auto h-12 w-12 text-slate-300 mb-4 flex items-center justify-center">
        {iconNode}
      </div>

      {title && <h3 className="text-xl font-semibold text-slate-900 mb-2">{title}</h3>}

      {description && (
        <p className="text-slate-500 mb-6 leading-relaxed">
          {description}
        </p>
      )}

      {suggestedActions && <div className="mb-4">{suggestedActions}</div>}

      {action && (
        <div className="flex justify-center pt-4">
          {typeof action === 'string' ? (
            <button className="text-slate-400 hover:text-slate-600">{action}</button>
          ) : (
            action
          )}
        </div>
      )}

      {actionLabel && (
        <button className="mt-4 text-slate-400 hover:text-slate-600 text-sm">{actionLabel}</button>
      )}
    </div>
  );
};