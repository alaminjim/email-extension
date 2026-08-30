import React from 'react';
import Link from 'next/link';
import { Layers, Search, UserCheck, Filter, Download, Lock, Database, ArrowRight } from 'lucide-react';

export default function FeaturesPage() {
  const featureList = [
    {
      icon: <Layers className="w-5 h-5 text-brand" />,
      title: 'Injected Shadow DOM Drawer',
      desc: 'Slides in from the right edge with smooth 200ms easing. Uses Shadow DOM isolation so CSS rules on host sites never override MailFlow UI elements.',
    },
    {
      icon: <Search className="w-5 h-5 text-brand" />,
      title: '6-Node Pipeline Engine',
      desc: 'Visualizes extraction step-by-step: Page tab info → DOM Content scanning → Regex/href extraction → Name association → Deduplication → Discovered Results.',
    },
    {
      icon: <UserCheck className="w-5 h-5 text-brand" />,
      title: 'Reliable Contextual Name Detection',
      desc: 'Detects associated names from mailto anchor text and surrounding structure. If confidence is low, MailFlow displays email-only without hallucinating names.',
    },
    {
      icon: <Filter className="w-5 h-5 text-brand" />,
      title: 'Automatic Normalization & Cleaning',
      desc: 'Trims trailing punctuation, converts casing to lowercase, strips query strings from mailto links, and filters out false positives like image assets.',
    },
    {
      icon: <Download className="w-5 h-5 text-brand" />,
      title: 'Instant Copy & CSV Export',
      desc: 'Copy individual cards, copy all emails in bulk, or export a cleanly formatted CSV containing names, emails, source URLs, and timestamps.',
    },
    {
      icon: <Lock className="w-5 h-5 text-brand" />,
      title: 'Privacy-First & On-Demand Only',
      desc: 'No background auto-scanning. Scanning starts only when you explicitly click "Scan Page". Inspects only publicly visible DOM text and links.',
    },
    {
      icon: <Database className="w-5 h-5 text-brand" />,
      title: 'Optional Local Express API Backend',
      desc: 'Seamlessly connects to a local Express + Prisma + PostgreSQL server to persist scan history anonymously without breaking if offline.',
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 md:py-16 flex flex-col gap-12">
      <div className="flex flex-col items-center text-center gap-4 max-w-3xl mx-auto">
        <h1 className="text-4xl sm:text-5xl font-extrabold text-foreground tracking-tight">
          Engineered for <span className="text-brand">Precision & Speed</span>
        </h1>
        <p className="text-base sm:text-lg text-foreground-muted leading-relaxed">
          MailFlow combines robust browser DOM parsing with an n8n-inspired node execution pipeline. Explore the core capabilities below.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {featureList.map((item, index) => (
          <div
            key={index}
            className="p-6 rounded-2xl border border-border bg-surface flex flex-col gap-3 hover:border-border-strong transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-brand-soft flex items-center justify-center shrink-0">
                {item.icon}
              </div>
              <h3 className="text-lg font-bold text-foreground">{item.title}</h3>
            </div>
            <p className="text-sm text-foreground-muted leading-relaxed">{item.desc}</p>
          </div>
        ))}
      </div>

      <div className="p-8 rounded-2xl border border-border bg-surface-elevated/40 flex flex-col sm:flex-row items-center justify-between gap-6">
        <div>
          <h3 className="text-lg font-bold text-foreground">Ready to try MailFlow on your browser?</h3>
          <p className="text-sm text-foreground-muted mt-1">Follow our step-by-step developer installation guide.</p>
        </div>
        <Link
          href="/how-it-works"
          className="px-6 py-3 rounded-xl bg-brand text-white font-semibold text-sm flex items-center gap-2 hover:bg-brand-hover transition-colors shrink-0"
        >
          <span>Installation Guide</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}
