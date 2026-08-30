import React from 'react';
import Link from 'next/link';
import { Download, Github, BookOpen, ShieldCheck, Cpu, Layers, Copy, ArrowRight, Zap, Database, CheckCircle2, Shield, Search, Globe, Lock } from 'lucide-react';

export default function HomePage() {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 md:py-8 flex flex-col gap-10">
      {/* SECTION 1: HERO BANNER */}
      <section className="flex flex-col lg:flex-row items-center gap-10 lg:gap-16 w-full mt-[60px]">
        {/* LEFT: Text Content */}
        <div className="flex flex-col gap-6 flex-1 text-center lg:text-left items-center lg:items-start">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brand-soft text-brand text-sm font-semibold">
            <ShieldCheck className="w-4 h-4" />
            <span>Local Developer Build • V1.0 Release</span>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-5xl font-extrabold tracking-tight text-foreground leading-[1.15]">
            Webpage Email Discovery via <span className="text-brand">Workflow Pipelines</span>
          </h1>

          <p className="text-base sm:text-lg text-foreground-muted leading-relaxed max-w-xl">
            Inspect publicly visible webpage content, extract clean email addresses, link associated contact names with contextual precision, and export CSV lists directly from an isolated drawer UI.
          </p>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3">
            <Link
              href="/download"
              className="px-6 py-3.5 rounded-xl bg-brand hover:bg-brand-hover text-white font-semibold text-base flex items-center gap-2 shadow-sm transition-all active:scale-[0.98]"
            >
              <Download className="w-5 h-5" />
              <span>Download Extension</span>
            </Link>

            <Link
              href="/how-it-works"
              className="px-6 py-3.5 rounded-xl bg-surface border border-border hover:bg-surface-elevated hover:border-border-strong text-foreground font-semibold text-base flex items-center gap-2 transition-all"
            >
              <BookOpen className="w-5 h-5 text-foreground-muted" />
              <span>Installation Guide</span>
            </Link>

          </div>
        </div>

        {/* RIGHT: Hero Image */}
        <div className="flex-1 w-full lg:max-w-[520px] shrink-0">
          <div className="relative rounded-2xl overflow-hidden shadow-2xl ring-1 ring-border">
            <img
              src="/asstes/800.webp"
              alt="MailFlow Extension in action"
              className="w-full h-full object-cover aspect-[4/3]"
            />
            {/* Overlay badge */}
            <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between">
              <div className="drop-shadow-md">
                <p className="text-xs font-mono text-brand font-bold uppercase tracking-wider">Live Scan Preview</p>
                <p className="text-sm font-bold text-white mt-0.5 drop-shadow">Email Discovery: Active</p>
              </div>
              <div className="flex items-end gap-1 pb-1 pr-1 drop-shadow-md">
                <span className="w-1.5 h-3 rounded-full bg-brand opacity-80 animate-pulse" style={{animationDelay: '0ms'}}></span>
                <span className="w-1.5 h-5 rounded-full bg-brand animate-pulse" style={{animationDelay: '150ms'}}></span>
                <span className="w-1.5 h-7 rounded-full bg-brand animate-pulse" style={{animationDelay: '300ms'}}></span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* HERO BOTTOM STATS STRIP */}
      <div className="w-full flex flex-col sm:flex-row items-stretch sm:items-center gap-4 mt-12">
        <div className="flex-1 flex items-center gap-4 p-5 rounded-2xl bg-surface border border-border">
          <div className="w-10 h-10 rounded-xl bg-brand-soft flex items-center justify-center text-brand shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-foreground">Privacy-First</p>
            <p className="text-xs text-foreground-muted mt-0.5">No background scanning. On-demand only.</p>
          </div>
        </div>
        <div className="flex-1 flex items-center gap-4 p-5 rounded-2xl bg-surface border border-border">
          <div className="w-10 h-10 rounded-xl bg-brand-soft flex items-center justify-center text-brand shrink-0">
            <Zap className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-foreground">6-Node Pipeline</p>
            <p className="text-xs text-foreground-muted mt-0.5">Extraction, dedup, name-mapping & more.</p>
          </div>
        </div>
        <div className="flex-1 flex items-center gap-4 p-5 rounded-2xl bg-surface border border-border">
          <div className="w-10 h-10 rounded-xl bg-brand-soft flex items-center justify-center text-brand shrink-0">
            <Download className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-foreground">Instant CSV Export</p>
            <p className="text-xs text-foreground-muted mt-0.5">Copy or export results in one click.</p>
          </div>
        </div>
      </div>

      {/* SECTION 2: PRODUCT ARCHITECTURE */}
      <section className="p-8 rounded-2xl border border-border bg-surface flex flex-col gap-6 shadow-sm mt-28">
        <div className="flex flex-col gap-1.5 border-b border-border pb-4">
          <div className="flex items-center gap-2 text-brand text-sm font-semibold font-mono uppercase tracking-wider">
            <Zap className="w-4 h-4" />
            <span>Product Architecture Overview</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-foreground">
            How MailFlow Operates on Live Webpages
          </h2>
          <p className="text-sm text-foreground-muted">
            A privacy-first, on-demand pipeline engineered to extract verified contact information.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl bg-surface-elevated/40 flex flex-col gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-brand-soft text-brand flex items-center justify-center font-mono font-bold text-sm">
              01
            </div>
            <h3 className="text-base font-bold text-foreground">1-Click Page Scan</h3>
            <p className="text-sm text-foreground-muted leading-relaxed">
              No background auto-scan runs automatically. Scanning initiates strictly when you click "Scan Page".
            </p>
          </div>

          <div className="p-5 rounded-xl bg-surface-elevated/40 flex flex-col gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-brand-soft text-brand flex items-center justify-center font-mono font-bold text-sm">
              02
            </div>
            <h3 className="text-base font-bold text-foreground">DOM Text & Link Parsing</h3>
            <p className="text-sm text-foreground-muted leading-relaxed">
              Scans visible HTML text nodes and mailto: href attributes while ignoring hidden scripts and styles.
            </p>
          </div>

          <div className="p-5 rounded-xl bg-surface-elevated/40 flex flex-col gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-brand-soft text-brand flex items-center justify-center font-mono font-bold text-sm">
              03
            </div>
            <h3 className="text-base font-bold text-foreground">Contextual Name Mapping</h3>
            <p className="text-sm text-foreground-muted leading-relaxed">
              Extracts nearby contact names only when context is clear. Shows email-only when uncertain.
            </p>
          </div>

          <div className="p-5 rounded-xl bg-surface-elevated/40 flex flex-col gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-brand-soft text-brand flex items-center justify-center font-mono font-bold text-sm">
              04
            </div>
            <h3 className="text-base font-bold text-foreground">Clean Output & CSV Export</h3>
            <p className="text-sm text-foreground-muted leading-relaxed">
              Normalizes casing, dedupes results, and provides instant per-card copy or CSV export options.
            </p>
          </div>
        </div>
      </section>


      {/* SECTION 5: ADVANCED PIPELINE TOOLSETS (3-Card Feature Grid) */}
      <section className="flex flex-col items-center gap-10 py-8">
        <div className="flex flex-col items-center text-center gap-3 max-w-2xl mx-auto">
          <h2 className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight">
            Engineered for Web Email Discovery
          </h2>
          <p className="text-sm sm:text-base text-foreground-muted leading-relaxed">
            Comprehensive toolsets designed for precision DOM parsing, contextual name mapping, and clean data export.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full">
          <div className="p-7 rounded-2xl bg-surface flex flex-col gap-4 shadow-sm hover:bg-surface-elevated transition-all duration-300">
            <div className="w-10 h-10 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold text-foreground">Shadow DOM Isolation</h3>
            <p className="text-sm text-foreground-muted leading-relaxed">
              Renders UI components inside isolated ShadowRoot elements so host webpage CSS never overrides MailFlow styles.
            </p>
          </div>

          <div className="p-7 rounded-2xl bg-surface flex flex-col gap-4 shadow-sm hover:bg-surface-elevated transition-all duration-300">
            <div className="w-10 h-10 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0">
              <Search className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold text-foreground">Contextual Name Mapping</h3>
            <p className="text-sm text-foreground-muted leading-relaxed">
              Detects contact names from mailto anchor text and surrounding DOM structure with high contextual confidence.
            </p>
          </div>

          <div className="p-7 rounded-2xl bg-surface flex flex-col gap-4 shadow-sm hover:bg-surface-elevated transition-all duration-300">
            <div className="w-10 h-10 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0">
              <Download className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold text-foreground">Heuristic Cleaning & Export</h3>
            <p className="text-sm text-foreground-muted leading-relaxed">
              Normalizes email casing, trims trailing punctuation, filters out false assets, and exports clean CSV lists.
            </p>
          </div>
        </div>
      </section>

      {/* SECTION 6: REAL-TIME BROWSER EMAIL DISCOVERY (Two-column layout) */}
      <section className="flex flex-col lg:flex-row items-center justify-between gap-12 py-8 w-full">
        {/* Left Column: Text & Bullet Points */}
        <div className="flex flex-col gap-6 flex-1 items-start">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brand-soft text-brand text-xs font-mono font-semibold">
            <Zap className="w-3.5 h-3.5" />
            <span>Chrome Extension v1.0.0</span>
          </div>

          <h2 className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight leading-tight">
            Real-Time Webpage Email Discovery
          </h2>

          <p className="text-sm sm:text-base text-foreground-muted leading-relaxed max-w-lg">
            Discover hidden email addresses, link contact names, and export CSV lists directly from active webpages. MailFlow integrates seamlessly into your Chrome browser.
          </p>

          <ul className="flex flex-col gap-3 text-sm text-foreground-muted">
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-brand shrink-0" />
              <span>On-demand 1-click webpage DOM scanning</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-brand shrink-0" />
              <span>Shadow DOM drawer with zero host CSS leakage</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-brand shrink-0" />
              <span>Contextual name mapping algorithm without hallucinated names</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-brand shrink-0" />
              <span>Instant per-card copy & CSV file export</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-brand shrink-0" />
              <span>Optional local Express API & PostgreSQL scan history</span>
            </li>
          </ul>
        </div>

        {/* Right Column: Clean Dark Extension Widget Card (Borderless) */}
        <div className="flex-1 w-full lg:max-w-[480px]">
          <div className="p-6 rounded-2xl bg-surface-elevated shadow-xl flex flex-col gap-5">
            {/* Header */}
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0">
                <Zap className="w-5 h-5" />
              </div>
              <div className="flex flex-col">
                <h3 className="text-base font-bold text-foreground">MailFlow Extension</h3>
                <span className="text-xs font-mono text-foreground-muted">v1.0.0 • Manifest V3</span>
              </div>
            </div>

            {/* Inner Dashboard Box */}
            <div className="p-5 rounded-xl bg-surface flex flex-col gap-4 font-mono text-xs shadow-inner">
              <div className="flex flex-col gap-1">
                <span className="text-[10px] text-foreground-subtle uppercase tracking-wider">CURRENT WEBPAGE</span>
                <span className="text-foreground font-semibold">https://example.com/team</span>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[10px] text-foreground-subtle uppercase tracking-wider">DISCOVERY RESULTS</span>
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-soft text-brand font-semibold w-fit">
                  <CheckCircle2 className="w-4 h-4 text-brand" />
                  <span>14 Verified Emails & Names Found</span>
                </div>
              </div>

              <div className="flex flex-col gap-1 pt-2">
                <span className="text-[10px] text-foreground-subtle uppercase tracking-wider">QUICK ACTIONS</span>
                <span className="text-brand font-medium">Copy All Emails • Export CSV List</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4: INSTALLATION BANNER */}
      <section className="p-8 rounded-2xl border border-border bg-surface-elevated/40 flex flex-col sm:flex-row items-center justify-between gap-6">
        <div>
          <h3 className="text-lg font-bold text-foreground">Ready to install MailFlow in Chrome?</h3>
          <p className="text-sm text-foreground-muted mt-1">Follow our step-by-step developer installation guide.</p>
        </div>
        <Link
          href="/how-it-works"
          className="px-6 py-3 rounded-xl bg-brand text-white font-semibold text-sm flex items-center gap-2 hover:bg-brand-hover transition-colors shrink-0 shadow-sm"
        >
          <span>Installation Guide</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </section>
    </div>
  );
}
