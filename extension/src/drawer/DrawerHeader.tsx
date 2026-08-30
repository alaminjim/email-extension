import React from 'react';
import { X, Sun, Moon } from 'lucide-react';

interface DrawerHeaderProps {
  onClose: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export const DrawerHeader: React.FC<DrawerHeaderProps> = ({ onClose, theme, onToggleTheme }) => {
  const isDark = theme === 'dark';

  return (
    <div
      className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 select-none shadow-xs"
      style={{
        backgroundColor: isDark ? '#0f172a' : '#ffffff',
        borderColor: isDark ? '#1e293b' : '#e2e8f0',
      }}
    >
      <div>
        <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100 tracking-tight leading-tight">
          MailFlow
        </h1>
        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Webpage Email Discovery</p>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          onClick={onToggleTheme}
          title={`Switch to ${isDark ? 'light' : 'dark'} mode`}
          className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
          type="button"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
        </button>

        <button
          onClick={onClose}
          title="Close drawer"
          className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
          type="button"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
