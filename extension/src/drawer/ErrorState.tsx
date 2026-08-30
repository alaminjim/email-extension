import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

interface ErrorStateProps {
  onRetry: () => void;
  message?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({ onRetry, message }) => {
  return (
    <div className="flex flex-col items-center justify-center py-10 px-4 text-center rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30">
      <div className="p-2 rounded-full bg-rose-100 dark:bg-rose-900/50 text-rose-600 dark:text-rose-400 mb-2">
        <AlertTriangle className="w-5 h-5" />
      </div>
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Scan couldn't be completed</h3>
      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-[240px] font-medium leading-relaxed">
        {message || 'An error occurred while attempting to inspect the page DOM.'}
      </p>
      <button
        onClick={onRetry}
        className="mt-4 flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 dark:bg-indigo-500 text-white hover:bg-indigo-700 dark:hover:bg-indigo-600 transition-colors shadow-sm"
        type="button"
      >
        <RotateCw className="w-3.5 h-3.5" />
        <span>Try Again</span>
      </button>
    </div>
  );
};
