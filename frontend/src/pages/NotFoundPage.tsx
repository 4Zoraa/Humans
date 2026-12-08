import React from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { Button } from '@/components';

export const NotFoundPage: React.FC = () => {
  return (
    <div className="text-center py-16">
      <AlertCircle className="mx-auto h-12 w-12 text-slate-400" />
      <h2 className="mt-4 text-2xl font-bold text-slate-900">Page not found</h2>
      <p className="mt-2 text-sm text-slate-500">
        The requested page does not exist in Phase 1.
      </p>
      <div className="mt-6">
        <Link to="/">
          <Button variant="primary" size="md">
            Return to Foundation
          </Button>
        </Link>
      </div>
    </div>
  );
};
