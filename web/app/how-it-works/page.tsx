import React from 'react';
import Link from 'next/link';
import { Terminal, CheckCircle2, ShieldAlert, Cpu, Download } from 'lucide-react';

export default function HowItWorksPage() {
  const installSteps = [
    {
      num: '1',
      title: 'Clone or download the repository',
      code: 'git clone https://github.com/your-username/mailflow.git',
      desc: 'Download the source code or release bundle zip file to your local workspace.',
    },
    {
      num: '2',
      title: 'Build the extension package',
      code: 'cd extension && npm install && npm run build',
      desc: 'Compiles the React drawer, content scripts, and background worker into an optimized dist/ folder.',
    },
    {
      num: '3',
      title: 'Open Chrome Extensions page',
      code: 'chrome://extensions',
      desc: 'Navigate to chrome://extensions in your Chrome address bar.',
    },
    {
      num: '4',
      title: 'Enable Developer mode',
      code: 'Toggle switch in top-right corner',
      desc: 'Turn on the "Developer mode" toggle switch in the top-right corner of the Extensions page.',
    },
    {
      num: '5',
      title: 'Load unpacked extension',
      code: 'Click "Load unpacked" -> Select extension/dist',
      desc: 'Click Load unpacked in the top left and select the dist/ folder created in step 2.',
    },
    {
      num: '6',
      title: 'Pin MailFlow to toolbar',
      code: 'Click Extensions puzzle icon -> Pin MailFlow',
      desc: 'Pin the MailFlow icon to your Chrome address bar for 1-click access on any webpage.',
    },
    {
      num: '7',
      title: 'Backend API Server (Live & Cloud)',
      code: 'https://email-extension.vercel.app',
      desc: 'MailFlow is connected to the cloud API server on Vercel for scan data and analysis.',
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 md:py-16 flex flex-col gap-14">
      {/* Title Header */}
      <div className="flex flex-col items-center text-center gap-4">
        <h1 className="text-4xl sm:text-5xl font-extrabold text-foreground tracking-tight">
          How MailFlow <span className="text-brand">Works</span>
        </h1>
        <p className="text-base sm:text-lg text-foreground-muted leading-relaxed max-w-2xl">
          Learn how MailFlow scans webpage content on-demand and how to install the extension locally in Chrome using Developer Mode.
        </p>
      </div>

      {/* Notice box about Chrome Web Store */}
      <div className="p-4 rounded-xl bg-brand-soft/40 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-brand shrink-0 mt-0.5" />
        <div className="text-sm text-foreground leading-relaxed">
          <span className="font-semibold text-brand">Local Developer Build Notice:</span> MailFlow V1 is distributed as a local developer build via Chrome's <span className="font-mono text-brand">Load unpacked</span> flow. It is not published on the Chrome Web Store.
        </div>
      </div>

      {/* Section A: How Scanning Works */}
      <section className="flex flex-col gap-6">
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <Cpu className="w-5 h-5 text-brand" />
          <h2 className="text-xl font-bold text-foreground">Section A: Scanner Execution Flow</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-border bg-surface flex flex-col gap-2">
            <span className="text-sm font-mono text-brand font-semibold">1. User Trigger</span>
            <p className="text-sm text-foreground-muted leading-relaxed">
              No auto-scanning runs in the background. Clicking "Scan Page" initiates DOM parsing explicitly when desired.
            </p>
          </div>

          <div className="p-4 rounded-xl border border-border bg-surface flex flex-col gap-2">
            <span className="text-sm font-mono text-brand font-semibold">2. DOM Inspection</span>
            <p className="text-sm text-foreground-muted leading-relaxed">
              Reads publicly visible text nodes and mailto: href attributes, ignoring hidden script/style tags.
            </p>
          </div>

          <div className="p-4 rounded-xl border border-border bg-surface flex flex-col gap-2">
            <span className="text-sm font-mono text-brand font-semibold">3. Name Association</span>
            <p className="text-sm text-foreground-muted leading-relaxed">
              Maps nearby anchor or link text to emails when confidence is high. Never invents or hallucinates missing names.
            </p>
          </div>

          <div className="p-4 rounded-xl border border-border bg-surface flex flex-col gap-2">
            <span className="text-sm font-mono text-brand font-semibold">4. Cleaning & Deduplication</span>
            <p className="text-sm text-foreground-muted leading-relaxed">
              Converts emails to lowercase, trims punctuation, removes duplicates, and renders clean results in the drawer.
            </p>
          </div>
        </div>
      </section>

      {/* Section B: Local Installation Guide */}
      <section className="flex flex-col gap-6">
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <Terminal className="w-5 h-5 text-brand" />
          <h2 className="text-xl font-bold text-foreground">Section B: Local Installation Guide (Load Unpacked)</h2>
        </div>

        <div className="flex flex-col gap-4">
          {installSteps.map((step) => (
            <div
              key={step.num}
              className="p-4 rounded-xl border border-border bg-surface flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-brand-soft text-brand font-mono font-bold text-sm flex items-center justify-center shrink-0">
                  {step.num}
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">{step.title}</h3>
                  <p className="text-sm text-foreground-muted mt-0.5">{step.desc}</p>
                </div>
              </div>

              <div className="w-full sm:w-auto px-3 py-2 rounded-lg bg-surface-elevated border border-border font-mono text-xs text-brand font-medium truncate">
                {step.code}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA Box */}
      <div className="p-6 rounded-2xl border border-border bg-surface text-center flex flex-col items-center gap-4">
        <h3 className="text-lg font-bold text-foreground">Ready to install MailFlow?</h3>
        <Link
          href="/download"
          className="px-6 py-3 rounded-xl bg-brand text-white font-semibold text-sm flex items-center gap-2 hover:bg-brand-hover transition-colors shadow-sm"
        >
          <Download className="w-4 h-4" />
          <span>Get Build Files & Requirements</span>
        </Link>
      </div>
    </div>
  );
}
