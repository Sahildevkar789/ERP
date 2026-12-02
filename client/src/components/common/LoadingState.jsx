import { Loader2 } from 'lucide-react';

export function LoadingState({ label = 'Loading data...', rows = 3 }) {
  return (
    <div className="space-y-3 py-4" role="status" aria-busy="true">
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-slate-700" />
        <span>{label}</span>
      </div>
      <div className="space-y-2">
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={index}
            className="h-9 w-full animate-pulse rounded-lg bg-slate-100"
          />
        ))}
      </div>
    </div>
  );
}
