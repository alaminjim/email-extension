import React from 'react';
import { PipelineNodeState } from '../types';
import { Check, AlertCircle, Loader2, Globe, Search, Filter, UserCheck, Sparkles, CheckCircle2 } from 'lucide-react';

interface WorkflowNodeProps {
  node: PipelineNodeState;
  isLast: boolean;
}

const nodeIcons: Record<string, React.ReactNode> = {
  PAGE: <Globe className="w-3.5 h-3.5" />,
  SCAN: <Search className="w-3.5 h-3.5" />,
  EXTRACT: <Sparkles className="w-3.5 h-3.5" />,
  IDENTIFY: <UserCheck className="w-3.5 h-3.5" />,
  CLEAN: <Filter className="w-3.5 h-3.5" />,
  RESULTS: <CheckCircle2 className="w-3.5 h-3.5" />,
};

export const WorkflowNode: React.FC<WorkflowNodeProps> = ({ node, isLast }) => {
  const { stage, label, status, detail } = node;

  return (
    <div className="relative flex flex-col items-center flex-1 min-w-0">
      {/* Connector Line to Next Node */}
      {!isLast && (
        <div
          className={`absolute top-[15px] left-[50%] w-full h-[1.5px] transition-colors duration-200 ${
            status === 'success' || status === 'running'
              ? 'bg-indigo-300 dark:bg-indigo-700/60'
              : 'bg-slate-200 dark:bg-slate-700/70'
          }`}
        />
      )}

      {/* Node Box */}
      <div
        className={`relative z-10 flex flex-col items-center justify-center w-8 h-8 rounded-lg border transition-colors duration-200 ${
          status === 'running'
            ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-600 text-indigo-600 dark:text-indigo-400'
            : status === 'success'
            ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-700/60 text-indigo-600 dark:text-indigo-400'
            : status === 'error'
            ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-500'
            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700/80 text-slate-400 dark:text-slate-500 hover:border-slate-300 dark:hover:border-slate-600'
        }`}
      >
        {status === 'running' ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
        ) : status === 'success' ? (
          <Check className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 stroke-[2.5]" />
        ) : status === 'error' ? (
          <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
        ) : (
          nodeIcons[stage] || <span className="w-2 h-2 rounded-sm bg-slate-400 dark:bg-slate-600" />
        )}
      </div>

      {/* Node Label & Detail */}
      <div className="mt-1.5 text-center">
        <span
          className={`text-[10px] font-mono block uppercase tracking-wider ${
            status === 'running'
              ? 'text-indigo-600 dark:text-indigo-400 font-bold'
              : status === 'success'
              ? 'text-slate-800 dark:text-slate-200 font-semibold'
              : 'text-slate-500 dark:text-slate-400 font-medium'
          }`}
        >
          {label}
        </span>
        {detail && (
          <span className="text-[9px] text-slate-500 dark:text-slate-400 truncate max-w-[55px] block font-medium" title={detail}>
            {detail}
          </span>
        )}
      </div>
    </div>
  );
};
