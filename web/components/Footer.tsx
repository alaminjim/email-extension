import React from 'react';
import Link from 'next/link';
import { Zap, Github } from 'lucide-react';

export function Footer() {
  return (
    <footer className="w-full border-t border-border bg-surface py-10 mt-auto">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="flex flex-col items-center md:items-start gap-1">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-brand-soft flex items-center justify-center text-brand">
              <Zap className="w-3.5 h-3.5 fill-brand/20" />
            </div>
            <span className="font-semibold text-sm tracking-tight text-foreground">MailFlow</span>
          </div>
          <p className="text-xs text-foreground-muted">Email Discovery for the Web</p>
        </div>

        <nav className="flex items-center gap-6 text-xs text-foreground-muted">
          <Link href="/" className="hover:text-foreground transition-colors">
            Home
          </Link>
          <Link href="/features" className="hover:text-foreground transition-colors">
            Features
          </Link>
          <Link href="/how-it-works" className="hover:text-foreground transition-colors">
            How it Works
          </Link>
          <Link href="/download" className="hover:text-foreground transition-colors">
            Download
          </Link>
        </nav>

        <a
          href="https://github.com"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-xs text-foreground-muted hover:text-foreground transition-colors border border-border px-3 py-1.5 rounded-lg bg-surface-elevated"
        >
          <Github className="w-3.5 h-3.5" />
          <span>GitHub</span>
        </a>
      </div>
    </footer>
  );
}
