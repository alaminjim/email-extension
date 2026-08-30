import React, { useState } from 'react';
import { EmailItem } from '../types';
import { Copy, Check, Sparkles, Mail } from 'lucide-react';

interface EmailCardProps {
  item: EmailItem;
}

export const EmailCard: React.FC<EmailCardProps> = ({ item }) => {
  const [copiedEmail, setCopiedEmail] = useState(false);

  const isPhoneOnly = item.type === 'phone';

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(item.email);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 1600);
    } catch {
      // Clipboard unavailable — ignore
    }
  };

  return (
    <div className="group flex flex-col gap-2 p-3 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-800/95 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
      {/* Email Address */}
      {!isPhoneOnly && (
        <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 transition-colors">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 mb-0.5">
              <Mail className="w-3 h-3 text-indigo-500 dark:text-indigo-400 shrink-0" />
              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 dark:text-slate-400">Email</span>
            </div>
            <span className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 break-all select-all block">
              {item.email}
            </span>
          </div>

          <button
            onClick={handleCopyEmail}
            className={`shrink-0 p-1.5 rounded-md border transition-colors ${
              copiedEmail
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-600 dark:text-emerald-400'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600'
            }`}
            title="Copy Email"
            type="button"
          >
            {copiedEmail ? <Check className="w-3.5 h-3.5 text-emerald-500 stroke-[2.5]" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>
      )}

      {/* Phone-only items */}
      {isPhoneOnly && (
        <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800/80 group-hover:border-indigo-100/90 dark:group-hover:border-indigo-900/40 transition-colors duration-200">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 mb-0.5">
              <Sparkles className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 dark:text-slate-400">Phone</span>
            </div>
            <span className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 break-all select-all block">
              {item.phone}
            </span>
          </div>
        </div>
      )}

      {/* Teacher / entity name */}
      {!isPhoneOnly && item.name && (
        <div className="flex items-center gap-1.5 px-0.5">
          <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 truncate">
            {item.name}
          </span>
          {item.profileUrl && (
            <a
              href={item.profileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] font-mono text-indigo-500 dark:text-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 hover:underline shrink-0 truncate max-w-[150px] transition-colors"
              title={item.profileUrl}
            >
              {item.profileUrl}
            </a>
          )}
        </div>
      )}

      {/* Source Tag */}
      {item.source && item.source !== 'Network Response' && item.source !== 'Visible Text' && (
        <div className="flex items-center justify-end pt-0.5">
          <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50/80 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 text-[10px] font-mono font-medium border border-indigo-200/60 dark:border-indigo-800/60">
            <Sparkles className="w-2.5 h-2.5 text-indigo-500" />
            <span>{item.source}</span>
          </span>
        </div>
      )}
    </div>
  );
};
