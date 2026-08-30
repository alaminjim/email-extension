'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Download, Github, BookOpen, CheckCircle2, ShieldCheck, HardDrive, Cpu, Check, FolderArchive, ArrowRight } from 'lucide-react';

export default function DownloadPage() {
  const [downloadStarted, setDownloadStarted] = useState(false);

  const handleDownload = () => {
    setDownloadStarted(true);
    setTimeout(() => {
      setDownloadStarted(false);
    }, 3000);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 md:py-16 flex flex-col gap-12">
      {/* Header */}
      <div className="flex flex-col items-center text-center gap-4">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brand-soft/60 text-brand text-sm font-semibold">
          <ShieldCheck className="w-4 h-4" />
          <span>Local Developer Distribution Only</span>
        </div>
        <h1 className="text-4xl sm:text-5xl font-extrabold text-foreground tracking-tight">
          Install <span className="text-brand">MailFlow Extension</span>
        </h1>
        <p className="text-base sm:text-lg text-foreground-muted leading-relaxed max-w-xl">
          Add real-time webpage email discovery and workflow extraction to your Chrome browser in minutes.
        </p>
      </div>

      {/* Main Interactive Download Card */}
      <div className="p-8 sm:p-10 rounded-2xl border border-border bg-surface flex flex-col items-center text-center gap-8 shadow-md">
        <div className="flex flex-col gap-2 items-center">
          <span className="text-sm font-mono text-brand font-semibold uppercase tracking-wider">Step 1: Download</span>
          <h2 className="text-2xl sm:text-3xl font-bold text-foreground">Get the latest version of MailFlow</h2>
          <p className="text-sm text-foreground-muted max-w-md">
            Download the pre-compiled Extension release package below.
          </p>
        </div>

        {/* Download Action Area */}
        <div className="flex flex-col items-center gap-4 w-full max-w-md">
          <a
            href="/downloads/mailflow-extension-v1.0.0.zip"
            download="mailflow-extension-v1.0.0.zip"
            onClick={handleDownload}
            className={`w-full px-8 py-4 rounded-2xl font-bold text-base flex items-center justify-between transition-all shadow-lg ${
              downloadStarted
                ? 'bg-emerald-500/10 border-2 border-emerald-500/40 text-emerald-400'
                : 'bg-brand hover:bg-brand-hover text-white active:scale-[0.98]'
            }`}
          >
            <div className="flex items-center gap-3">
              {downloadStarted ? (
                <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400">
                  <Check className="w-5 h-5" />
                </div>
              ) : (
                <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center text-white">
                  <Download className="w-5 h-5" />
                </div>
              )}
              <div className="flex flex-col items-start text-left">
                <span>{downloadStarted ? 'Downloaded!' : 'Download Extension (.zip)'}</span>
                <span className="text-xs font-mono opacity-80 font-normal">v1.0.0 • 56.9 KB • Manifest V3</span>
              </div>
            </div>

            <Download className="w-5 h-5 opacity-70" />
          </a>

          {downloadStarted && (
            <div className="flex items-center gap-2 text-xs font-mono text-emerald-400 font-semibold animate-pulse">
              <CheckCircle2 className="w-4 h-4" />
              <span>Download started! Check your browser downloads.</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2 pt-2 text-[11px] font-mono text-foreground-subtle">
            <span>Requires:</span>
            <span className="px-2 py-0.5 rounded bg-surface-elevated border border-border">Chrome 109+</span>
            <span className="px-2 py-0.5 rounded bg-surface-elevated border border-border">storage</span>
            <span className="px-2 py-0.5 rounded bg-surface-elevated border border-border">activeTab</span>
            <span className="px-2 py-0.5 rounded bg-surface-elevated border border-border">scripting</span>
          </div>
        </div>
      </div>

      {/* Setup Guide Cards (Step 2 & Step 3) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-6 rounded-2xl border border-border bg-surface flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-brand-soft flex items-center justify-center text-brand font-mono font-bold text-sm">
              02
            </div>
            <h3 className="text-base font-bold text-foreground">Step 2: Extract ZIP File</h3>
          </div>
          <p className="text-sm text-foreground-muted leading-relaxed">
            Locate <span className="font-mono text-brand font-semibold">mailflow-extension-v1.0.0.zip</span> in your downloads folder. Right-click and select <span className="font-semibold text-foreground">Extract All</span> to uncompress the extension folder.
          </p>
        </div>

        <div className="p-6 rounded-2xl border border-border bg-surface flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-brand-soft flex items-center justify-center text-brand font-mono font-bold text-sm">
              03
            </div>
            <h3 className="text-base font-bold text-foreground">Step 3: Load into Chrome</h3>
          </div>
          <p className="text-sm text-foreground-muted leading-relaxed">
            Open <span className="font-mono text-brand font-semibold">chrome://extensions</span> in Chrome, toggle <span className="font-semibold text-foreground">Developer mode</span> (top-right), click <span className="font-semibold text-foreground">Load unpacked</span>, and select the extracted folder.
          </p>
        </div>
      </div>

      {/* Full Guide Link */}
      <div className="p-6 rounded-2xl border border-border bg-surface-elevated/40 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-foreground">Need step-by-step instructions with screenshots?</h3>
          <p className="text-xs text-foreground-muted mt-0.5">Read our full Load Unpacked developer setup guide.</p>
        </div>
        <Link
          href="/how-it-works"
          className="px-5 py-2.5 rounded-xl bg-brand text-white text-xs font-semibold flex items-center gap-2 hover:bg-brand-hover transition-colors shrink-0 shadow-sm"
        >
          <span>Full Setup Guide</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}
