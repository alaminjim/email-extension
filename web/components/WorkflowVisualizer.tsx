'use client';

import React, { useState, useEffect } from 'react';
import { Globe, Search, Sparkles, UserCheck, Filter, CheckCircle2, Play, RefreshCw, Check, ArrowRight } from 'lucide-react';

interface PipelineStep {
  id: string;
  name: string;
  desc: string;
  icon: React.ReactNode;
  detail: string;
}

const steps: PipelineStep[] = [
  { id: 'PAGE', name: 'PAGE', desc: 'Tab Metadata', icon: <Globe className="w-4 h-4" />, detail: 'github.com/team' },
  { id: 'SCAN', name: 'SCAN', desc: 'DOM Parsing', icon: <Search className="w-4 h-4" />, detail: '1,420 nodes' },
  { id: 'EXTRACT', name: 'EXTRACT', desc: 'Regex & Hrefs', icon: <Sparkles className="w-4 h-4" />, detail: '14 candidates' },
  { id: 'IDENTIFY', name: 'IDENTIFY', desc: 'Context Names', icon: <UserCheck className="w-4 h-4" />, detail: '4 names mapped' },
  { id: 'CLEAN', name: 'CLEAN', desc: 'Dedupe & Filter', icon: <Filter className="w-4 h-4" />, detail: '8 clean emails' },
  { id: 'RESULTS', name: 'RESULTS', desc: 'Final Output', icon: <CheckCircle2 className="w-4 h-4" />, detail: '8 emails ready' },
];

export function WorkflowVisualizer() {
  const [activeStep, setActiveStep] = useState<number>(5);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);

  const startSimulation = () => {
    if (isSimulating) return;
    setIsSimulating(true);
    setActiveStep(0);
  };

  useEffect(() => {
    if (!isSimulating) return;

    if (activeStep < steps.length - 1) {
      const timer = setTimeout(() => {
        setActiveStep((prev) => prev + 1);
      }, 550);
      return () => clearTimeout(timer);
    } else {
      setIsSimulating(false);
    }
  }, [activeStep, isSimulating]);

  return (
    <div className="w-full p-6 sm:p-8 rounded-3xl bg-surface/90 shadow-lg flex flex-col gap-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-border/40">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-brand animate-pulse" />
            <h3 className="text-base font-bold tracking-tight text-foreground">
              6-Node Execution Pipeline Canvas
            </h3>
          </div>
          <p className="text-xs text-foreground-muted mt-0.5">
            n8n-inspired sequential workflow node architecture
          </p>
        </div>

        <button
          onClick={startSimulation}
          disabled={isSimulating}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
            isSimulating
              ? 'bg-surface-elevated text-foreground-muted cursor-not-allowed'
              : 'bg-brand text-white hover:bg-brand-hover active:scale-[0.98] shadow-md shadow-brand/20'
          }`}
          type="button"
        >
          {isSimulating ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current" />
          )}
          <span>{isSimulating ? 'Simulating Pipeline...' : 'Run Simulation'}</span>
        </button>
      </div>

      {/* Horizontal Workflow Pipeline Nodes with Connectors (NO BORDER BOXES!) */}
      <div className="flex flex-col lg:flex-row items-stretch justify-between gap-3 relative py-2">
        {steps.map((step, idx) => {
          const isDone = idx <= activeStep;
          const isActive = idx === activeStep && isSimulating;
          const isLast = idx === steps.length - 1;

          return (
            <React.Fragment key={step.id}>
              {/* Node Card - Borderless clean glassmorphism pill */}
              <div
                onClick={() => setActiveStep(idx)}
                className={`cursor-pointer flex-1 flex flex-col items-center p-4 rounded-2xl transition-all duration-300 ${
                  isActive
                    ? 'bg-brand text-white shadow-lg shadow-brand/30 scale-105'
                    : isDone
                    ? 'bg-brand-soft/70 text-foreground hover:bg-brand-soft'
                    : 'bg-surface-elevated/50 text-foreground-muted hover:bg-surface-elevated'
                }`}
              >
                {/* Node Icon - Floating (No border) */}
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center mb-2 transition-all ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : isDone
                      ? 'bg-brand/10 text-brand'
                      : 'bg-surface text-foreground-muted'
                  }`}
                >
                  {isDone && !isActive ? <Check className="w-5 h-5 text-brand" /> : step.icon}
                </div>

                <span className="text-xs font-mono font-extrabold tracking-wider uppercase block text-center">
                  {step.name}
                </span>

                <span className={`text-[11px] block text-center mt-0.5 font-medium ${isActive ? 'text-white/80' : 'text-foreground-muted'}`}>
                  {step.desc}
                </span>

                {isDone && (
                  <span className={`text-[10px] font-mono mt-2.5 px-2.5 py-0.5 rounded-full font-bold truncate max-w-full ${
                    isActive ? 'bg-white/20 text-white' : 'bg-brand/10 text-brand'
                  }`}>
                    {step.detail}
                  </span>
                )}
              </div>

              {/* Connector Arrow (Desktop) */}
              {!isLast && (
                <div className="hidden lg:flex items-center justify-center text-foreground-subtle/50 px-0.5">
                  <ArrowRight className={`w-4 h-4 transition-colors ${idx < activeStep ? 'text-brand' : 'text-foreground-subtle/30'}`} />
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* Execution Output Status Card */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-surface-elevated/40 p-4 rounded-2xl">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-500 font-bold text-xs">
            ✓
          </div>
          <div>
            <h4 className="text-xs font-bold text-foreground">Pipeline Output: 8 Emails Discovered</h4>
            <p className="text-[11px] text-foreground-muted">DOM elements parsed, deduplicated, and contextual names associated.</p>
          </div>
        </div>

        <div className="text-[11px] font-mono font-bold text-emerald-500 bg-emerald-500/10 px-3 py-1 rounded-full">
          Status: 200 OK
        </div>
      </div>
    </div>
  );
}
