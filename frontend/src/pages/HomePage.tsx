import React from 'react';
import { CheckCircle2, Shield, Terminal } from 'lucide-react';
import { Card, Badge } from '@/components';
import { useHealthCheck } from '@/hooks';

export const HomePage: React.FC = () => {
  const { data: health, loading, error } = useHealthCheck();

  return (
    <div className="space-y-8">
      {/* Hero / Confirmation Section */}
      <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm">
        <div className="max-w-3xl">
          <Badge variant="success" className="mb-3">
            Phase 1 Initialized
          </Badge>
          <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight sm:text-4xl">
            Humans Application Foundation
          </h1>
          <p className="mt-3 text-base text-slate-600 leading-relaxed">
            Frontend and Backend foundation initialized successfully. This confirms that
            React, Vite, TypeScript, Tailwind CSS, Lucide icons, and routing are operational.
          </p>
        </div>
      </div>

      {/* Grid of Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Frontend Status */}
        <Card title="Frontend Status" description="Vite + React 18 + TypeScript">
          <div className="flex items-center space-x-2 mb-4">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <span className="text-sm font-medium text-slate-700">Client Running</span>
          </div>
          <div className="text-xs text-slate-500 space-y-1">
            <p>&bull; Port: 5173</p>
            <p>&bull; Tailwind CSS: Active</p>
            <p>&bull; Lucide Icons: Ready</p>
          </div>
        </Card>

        {/* Backend API Connectivity */}
        <Card title="Backend API" description="GET /api/v1/health">
          <div className="flex items-center space-x-2 mb-4">
            {loading ? (
              <span className="text-xs text-slate-400">Connecting to API...</span>
            ) : error ? (
              <>
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500"></span>
                <span className="text-xs font-medium text-amber-700">Offline / Standalone mode</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                <span className="text-sm font-medium text-slate-700">
                  {health?.service} ({health?.status})
                </span>
              </>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {error ? error : 'Backend health endpoint responded successfully.'}
          </p>
        </Card>

        {/* Architectural Boundaries */}
        <Card title="Architectural Scope" description="Strict Phase 1 Boundaries">
          <div className="flex items-center space-x-2 mb-4">
            <Shield className="h-5 w-5 text-sky-600" />
            <span className="text-sm font-medium text-slate-700">Scope Guard Active</span>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Phase 1 covers structure, configuration, and health check only. Business logic
            and authentication deferred to subsequent phases.
          </p>
        </Card>
      </div>

      {/* Quick Verification Guide */}
      <div className="bg-slate-900 text-white rounded-xl p-6 shadow-sm">
        <div className="flex items-center space-x-2 mb-4">
          <Terminal className="h-5 w-5 text-emerald-400" />
          <h2 className="text-sm font-semibold tracking-wide uppercase text-slate-200">
            Developer Verification
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono text-slate-300">
          <div className="bg-slate-800/80 p-3 rounded-lg border border-slate-700">
            <span className="text-slate-400"># Frontend Dev</span>
            <p className="text-emerald-400 mt-1">npm run dev:frontend</p>
          </div>
          <div className="bg-slate-800/80 p-3 rounded-lg border border-slate-700">
            <span className="text-slate-400"># Backend Dev</span>
            <p className="text-emerald-400 mt-1">npm run dev:backend</p>
          </div>
        </div>
      </div>
    </div>
  );
};
