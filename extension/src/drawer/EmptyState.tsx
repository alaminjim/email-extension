import React from 'react';
import { RotateCw } from 'lucide-react';

interface EmptyStateProps {
  onScanAgain: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ onScanAgain }) => {
  return (
    <div className="flex flex-col items-center justify-center py-10 px-4 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">No emails found</h3>
      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-[240px] font-medium leading-relaxed">
        No email addresses were found in any publicly accessible page data —
        DOM, attributes, scripts, JSON, Shadow DOM or network responses.
      </p>
      <button
        onClick={onScanAgain}
        className="mt-4 flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shadow-xs"
        type="button"
      >
        <RotateCw className="w-3.5 h-3.5" />
        <span>Scan Again</span>
      </button>
    </div>
  );
};
