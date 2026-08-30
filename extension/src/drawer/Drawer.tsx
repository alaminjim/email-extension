import React, { useState, useEffect, useRef, useCallback } from 'react';
import { DrawerHeader } from './DrawerHeader';
import { WorkflowCanvas } from './WorkflowCanvas';
import { EmailCard } from './EmailCard';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { EmailItem, PipelineNodeState, ScanResults, WorkflowStage } from '../types';
import { scanPipelineGenerator, ScanProgress, SCAN_SOURCES } from '../pipeline/scanner';
import { Play, Copy, Download, Check, Square, Mail } from 'lucide-react';

interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

const initialNodes: PipelineNodeState[] = [
  { stage: 'PAGE', label: 'Page', description: 'Tab Metadata', status: 'idle' },
  { stage: 'EXTRACT', label: 'Extract', description: 'DOM Scan & Analysis', status: 'idle' },
  { stage: 'IDENTIFY', label: 'Identify', description: 'Validate Emails', status: 'idle' },
  { stage: 'CLEAN', label: 'Clean', description: 'Validate & Normalize', status: 'idle' },
  { stage: 'RESULTS', label: 'Results', description: 'Discovered List', status: 'idle' },
];

const getSystemTheme = (): 'dark' | 'light' => {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
};

export const Drawer: React.FC<DrawerProps> = ({ isOpen, onClose }) => {
  // First time user default: automatically match Chrome / System theme
  const [theme, setTheme] = useState<'dark' | 'light'>(getSystemTheme);
  const [nodes, setNodes] = useState<PipelineNodeState[]>(initialNodes);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResults, setScanResults] = useState<ScanResults | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [hasScanned, setHasScanned] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);

  // Progressive / real-time results — accumulated during scan, shown before final results
  const [streamItems, setStreamItems] = useState<EmailItem[]>([]);

  // AbortController for stopping scan mid-way
  const abortControllerRef = useRef<AbortController | null>(null);
  const streamResultsRef = useRef<ScanResults | null>(null);

  // Check storage: if user manually set a theme, respect it; otherwise use Chrome/System theme
  useEffect(() => {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['mailflow_theme'], (res) => {
        if (res.mailflow_theme === 'light' || res.mailflow_theme === 'dark') {
          setTheme(res.mailflow_theme);
        } else {
          // No manual preference saved yet -> automatically adopt Chrome's system theme
          setTheme(getSystemTheme());
        }
      });
    } else {
      setTheme(getSystemTheme());
    }
  }, []);

  // Listen for Chrome/System theme changes in real-time (auto-switches unless user manually picked a theme)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(['mailflow_theme'], (res) => {
          if (!res.mailflow_theme) {
            setTheme(e.matches ? 'dark' : 'light');
          }
        });
      } else {
        setTheme(e.matches ? 'dark' : 'light');
      }
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Save scan results to chrome.storage.local whenever they change
  useEffect(() => {
    if (scanResults && typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      try {
        const key = `mailflow_results_${new URL(scanResults.url).hostname}`;
        chrome.storage.local.set({ [key]: scanResults });
      } catch { /* storage full or unavailable */ }
    }
  }, [scanResults]);

  // ─── Auto-restore scan results from storage on mount ──────────────────
  useEffect(() => {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      try {
        const hostname = window.location.hostname;
        const key = `mailflow_results_${hostname}`;
        chrome.storage.local.get([key], (res) => {
          if (res[key]) {
            setScanResults(res[key]);
            setHasScanned(true);
          }
        });
      } catch { /* storage unavailable */ }
    }
  }, []);

  // ─── MutationObserver: batched + node-count-limited auto-re-scan ─────────
  const observerRef = useRef<MutationObserver | null>(null);
  const rescanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const batchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadScanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRescanRef = useRef<number>(0);
  const rescanCountRef = useRef<number>(0);
  const hasScannedRef = useRef<boolean>(false);
  const isScanningRef = useRef<boolean>(false);
  const mutationQueueRef = useRef<MutationRecord[]>([]);
  const MAX_AUTOMATIC_RESCANS = 10;
  const BULK_NODE_THRESHOLD = 500;
  const BATCH_PROCESS_INTERVAL = 100;   // ms between batch drain attempts
  const BATCH_CHUNK_SIZE = 80;          // max addedNodes to inspect per drain
  const DEBOUNCE_DELAY = 1000;          // ms after bulk burst before triggering full scan

  // Keep refs in sync with state
  useEffect(() => { hasScannedRef.current = hasScanned; }, [hasScanned]);
  useEffect(() => { isScanningRef.current = isScanning; }, [isScanning]);

  // Count total added nodes across a batch of mutations
  const countAddedNodes = useCallback((mutations: MutationRecord[]): number => {
    let count = 0;
    for (const m of mutations) count += m.addedNodes.length;
    return count;
  }, []);

  // Check if mutation targets are all inside our own extension DOM
  const dominatedByExtension = useCallback((mutations: MutationRecord[]): boolean => {
    for (const m of mutations) {
      let target = m.target as HTMLElement;
      while (target) {
        if (target.id === 'mailflow-extension-root' || target.id === 'mailflow-app') continue;
        target = target.parentElement!;
      }
      // If we got here without finding extension root, NOT dominated
      // Need to actually walk — re-do properly
      break;
    }
    // Proper check: every mutation target must have an extension ancestor
    return mutations.every((m) => {
      let target = m.target as HTMLElement;
      while (target) {
        if (target.id === 'mailflow-extension-root' || target.id === 'mailflow-app') return true;
        target = target.parentElement!;
      }
      return false;
    });
  }, []);

  // Check if queued mutations contain any significant text changes (batched)
  const hasSignificantBatchChange = useCallback((mutations: MutationRecord[]): boolean => {
    let checked = 0;
    for (const m of mutations) {
      if (m.type !== 'childList' || m.addedNodes.length === 0) continue;
      for (const node of Array.from(m.addedNodes)) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const text = (node as HTMLElement).textContent || '';
          if (text.length > 20) return true;
        }
        checked++;
        if (checked >= BATCH_CHUNK_SIZE) return false; // Don't scan too many in one tick
      }
    }
    return false;
  }, []);

  // Drain the mutation queue in requestIdleCallback chunks
  const drainMutationQueue = useCallback(() => {
    if (batchTimerRef.current) { clearTimeout(batchTimerRef.current); batchTimerRef.current = null; }
    if (!hasScannedRef.current || isScanningRef.current) return;
    if (rescanCountRef.current >= MAX_AUTOMATIC_RESCANS) return;

    const flush = () => {
      const mutations = mutationQueueRef.current.splice(0);
      if (mutations.length === 0) return;

      // 1. Check for bulk DOM injection burst (>500 added nodes)
      const totalAdded = countAddedNodes(mutations);
      if (totalAdded >= BULK_NODE_THRESHOLD) {
        // Skip processing — schedule a debounced full scan after page settles
        if (!loadScanTimerRef.current) {
          loadScanTimerRef.current = setTimeout(() => {
            loadScanTimerRef.current = null;
            triggerRescan('Bulk DOM injection detected — deferred full scan');
          }, DEBOUNCE_DELAY);
        }
        return;
      }

      // 2. Ignore extension-owned mutations
      if (dominatedByExtension(mutations)) return;

      // 3. Check for significant changes in the batch
      if (!hasSignificantBatchChange(mutations)) return;

      // 4. Throttle: minimum 8 seconds between re-scans
      const now = Date.now();
      if (now - lastRescanRef.current < 8000) return;

      triggerRescan();
    };

    // Use requestIdleCallback to drain queue in idle time (browser breathing room)
    if ('requestIdleCallback' in window) {
      (window as any).requestIdleCallback(flush, { timeout: 1000 });
    } else {
      setTimeout(flush, 0);
    }
  }, [countAddedNodes, dominatedByExtension, hasSignificantBatchChange]);

  const triggerRescan = useCallback((_reason?: string) => {
    if (rescanTimerRef.current) clearTimeout(rescanTimerRef.current);
    rescanTimerRef.current = setTimeout(async () => {
      if (!hasScannedRef.current || isScanningRef.current) return;
      if (rescanCountRef.current >= MAX_AUTOMATIC_RESCANS) return;

      lastRescanRef.current = Date.now();
      rescanCountRef.current++;
      setIsScanning(true);

      // Disconnect observer DURING scan to prevent re-triggering
      observerRef.current?.disconnect();

      // Reset progressive results for rescan
      setStreamItems([]);

      try {
        const gen = scanPipelineGenerator();
        let next = await gen.next();
        while (!next.done) {
          const yieldVal = next.value;
          if (yieldVal.type === 'progress' && yieldVal.progress) {
            const p = yieldVal.progress;
            setNodes((prev) =>
              prev.map((node) => {
                if (node.stage === p.stage) return { ...node, status: 'running', detail: p.detail };
                const stages: WorkflowStage[] = ['PAGE', 'EXTRACT', 'IDENTIFY', 'CLEAN', 'RESULTS'];
                if (stages.indexOf(node.stage) < stages.indexOf(p.stage)) return { ...node, status: 'success' };
                return node;
              })
            );
          }
          // Progressive results during auto-rescan — show every occurrence
          if (yieldVal.type === 'result' && yieldVal.result) {
            setStreamItems(yieldVal.result);
          }
          next = await gen.next();
        }
        const finalResults = (next.value as ScanResults) || null;
        setNodes((prev) => prev.map((n) => ({ ...n, status: 'success' })));
        if (finalResults) setScanResults(finalResults);
      } catch {
        /* silent */
      } finally {
        setIsScanning(false);
        if (rescanCountRef.current < MAX_AUTOMATIC_RESCANS) {
          setTimeout(() => {
            observerRef.current?.observe(document.documentElement, { childList: true, subtree: true });
          }, 2000);
        }
      }
    }, 2000);
  }, []);

  const setupAutoRescan = useCallback(() => {
    if (observerRef.current) return;

    observerRef.current = new MutationObserver((mutations) => {
      if (!hasScannedRef.current || isScanningRef.current) return;
      if (rescanCountRef.current >= MAX_AUTOMATIC_RESCANS) return;

      // Push mutations into the queue (batched processing)
      mutationQueueRef.current.push(...mutations);

      // Throttle queue draining
      if (!batchTimerRef.current) {
        batchTimerRef.current = setTimeout(() => {
          drainMutationQueue();
        }, BATCH_PROCESS_INTERVAL);
      }
    });

    observerRef.current.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });

    // Also listen for window 'load' to catch bulk injections that finish late
    const handleWindowLoad = () => {
      // If a bulk burst was detected and timer is pending, accelerate it
      if (loadScanTimerRef.current) {
        clearTimeout(loadScanTimerRef.current);
        loadScanTimerRef.current = null;
        triggerRescan('Page load complete — deferred scan triggered');
      }
    };
    window.addEventListener('load', handleWindowLoad, { once: true });

    // Listen for SPA navigation events (pushState, replaceState, popstate)
    // to re-scan when the URL changes without a full page reload
    const spaNavRef = { lastUrl: window.location.href };
    const handleSpaNav = () => {
      const newUrl = window.location.href;
      if (newUrl !== spaNavRef.lastUrl) {
        spaNavRef.lastUrl = newUrl;
        triggerRescan('SPA navigation detected');
      }
    };
    window.addEventListener('popstate', handleSpaNav);
    // Intercept pushState / replaceState to detect programmatic navigation
    const origPushState = history.pushState;
    const origReplaceState = history.replaceState;
    history.pushState = function (...args) {
      origPushState.apply(this, args);
      handleSpaNav();
    };
    history.replaceState = function (...args) {
      origReplaceState.apply(this, args);
      handleSpaNav();
    };
    // Store cleanup refs
    (observerRef.current as any).__spaCleanup = () => {
      window.removeEventListener('popstate', handleSpaNav);
      history.pushState = origPushState;
      history.replaceState = origReplaceState;
    };
  }, [drainMutationQueue, triggerRescan]);

  useEffect(() => {
    if (hasScanned) setupAutoRescan();
    return () => {
      // Cleanup SPA navigation interceptors
      const cleanup = (observerRef.current as any)?.__spaCleanup;
      if (cleanup) cleanup();
      observerRef.current?.disconnect();
      observerRef.current = null;
      if (rescanTimerRef.current) clearTimeout(rescanTimerRef.current);
      if (batchTimerRef.current) clearTimeout(batchTimerRef.current);
      if (loadScanTimerRef.current) clearTimeout(loadScanTimerRef.current);
    };
  }, [hasScanned]);

  // ─── Fresh state on mount: restore from storage if available ──────────
  // Results auto-restored from chrome.storage.local on mount (see useEffect above).
  // Tab switches / closes clear the drawer state so the next scan is fresh.

  // Handle theme toggle & save
  const handleToggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ mailflow_theme: nextTheme });
    }
  };

  const handleStartScan = async () => {
    if (isScanning) return;

    // Set up abort controller
    abortControllerRef.current = new AbortController();
    const { signal } = abortControllerRef.current;

    setIsScanning(true);
    setScanError(null);
    setHasScanned(false);
    setScanResults(null);
    setScanProgress(null);
    streamResultsRef.current = null;

    // Reset progressive results
    setStreamItems([]);

    // Reset nodes to idle
    setNodes(initialNodes.map((n) => ({ ...n, status: 'idle', detail: undefined })));

    try {
      const gen = scanPipelineGenerator({ signal });
      let next = await gen.next();

      while (!next.done) {
        const yieldVal = next.value;

        if (yieldVal.type === 'progress' && yieldVal.progress) {
          const p = yieldVal.progress;
          setScanProgress(p);

          // Update pipeline nodes
          setNodes((prev) =>
            prev.map((node) => {
              if (node.stage === p.stage) return { ...node, status: 'running', detail: p.detail };
              const stages: WorkflowStage[] = ['PAGE', 'EXTRACT', 'IDENTIFY', 'CLEAN', 'RESULTS'];
              if (stages.indexOf(node.stage) < stages.indexOf(p.stage)) return { ...node, status: 'success' };
              return node;
            })
          );
        }

        // ─── PROGRESSIVE RESULT HANDLING ─────────────────────────────────
        // Scanner yields type:'result' after each method — each yield is a
        // CUMULATIVE snapshot of every discovery so far. Render every
        // occurrence as-is: duplicates are preserved, never filtered.
        if (yieldVal.type === 'result' && yieldVal.result && yieldVal.result.length > 0) {
          setStreamItems(yieldVal.result);
        }

        next = await gen.next();
      }

      // Generator finished — `next.value` is the final ScanResults
      const finalResults = (next.value as ScanResults) || streamResultsRef.current;
      if (finalResults) {
        streamResultsRef.current = finalResults;
        setScanResults(finalResults);
      }

      // Mark all nodes as success at the end
      setNodes((prev) => prev.map((n) => ({ ...n, status: 'success' })));
      setHasScanned(true);
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        // User cancelled — show whatever we collected progressively
        if (streamItems.length > 0) {
          setScanResults({ url: window.location.href, title: document.title, emails: streamItems, timestamp: Date.now() });
          setHasScanned(true);
        }
      } else {
        setScanError(err?.message || 'Failed to scan DOM content on the current tab.');
        setNodes((prev) => prev.map((n) => (n.status === 'running' ? { ...n, status: 'error' } : n)));
      }
    } finally {
      setIsScanning(false);
      setScanProgress(null);
      abortControllerRef.current = null;
    }
  };

  const handleStopScan = () => {
    abortControllerRef.current?.abort();
  };

  const handleCopyAll = async () => {
    if (!scanResults || scanResults.emails.length === 0) return;
    const allText = scanResults.emails
      .filter((item) => item.type !== 'phone' && item.email)
      .map((item) => item.email)
      .join('\n');

    try {
      await navigator.clipboard.writeText(allText);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    } catch {
      // Clipboard unavailable — ignore
    }
  };

  const handleExportCSV = () => {
    if (!scanResults || scanResults.emails.length === 0) return;

    const headers = ['Name', 'Profile URL', 'Email', 'Source', 'Source URL', 'Timestamp'];
    const rows = scanResults.emails
      .filter((item) => item.type !== 'phone' && item.email)
      .map((item) => [
      `"${item.name || ''}"`,
      `"${item.profileUrl || ''}"`,
      `"${item.email}"`,
      `"${item.source || ''}"`,
      `"${scanResults.url}"`,
      `"${new Date(scanResults.timestamp).toISOString()}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const filename = `mailflow_emails_${new URL(scanResults.url).hostname.replace(/[^a-z0-9]/gi, '_')}.csv`;

    if (typeof chrome !== 'undefined' && chrome.downloads) {
      chrome.downloads.download({
        url: URL.createObjectURL(blob),
        filename,
        saveAs: true,
      });
    } else {
      // Fallback standard download
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      link.click();
    }
  };

  const isDark = theme === 'dark';

  return (
    <div className={theme}>
      {/* Keyframe animation for progressive result items */}
      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(4px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
      <div
        className={`fixed top-0 right-0 bottom-0 w-[380px] max-w-full h-full z-[2147483647] flex flex-col border-l shadow-2xl transition-transform duration-200 ease-out select-none ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        } ${
          isDark
            ? 'bg-slate-900 text-slate-100 border-slate-800'
            : 'bg-white text-slate-900 border-slate-200'
        }`}
        style={{
          fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
          backgroundColor: isDark ? '#0f172a' : '#ffffff',
          color: isDark ? '#f8fafc' : '#0f172a',
          borderColor: isDark ? '#1e293b' : '#e2e8f0',
        }}
      >
        {/* Header */}
        <DrawerHeader onClose={onClose} theme={theme} onToggleTheme={handleToggleTheme} />

        {/* 6-Node Workflow Pipeline Visualizer */}
        <WorkflowCanvas nodes={nodes} />

        {/* Main Content Body */}
        <div
          className="flex-1 overflow-y-auto p-4 flex flex-col gap-4"
          style={{
            backgroundColor: isDark ? '#0f172a' : '#ffffff',
            color: isDark ? '#f8fafc' : '#0f172a',
          }}
        >
          {/* Scan Page CTA Button */}
          {!hasScanned && !isScanning && !scanError && (
            <div className="flex flex-col items-center justify-center py-8 text-center px-2">
              <div className="w-12 h-12 rounded-2xl bg-indigo-100 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-3 shadow-xs border border-indigo-200 dark:border-indigo-800">
                <Play className="w-6 h-6 ml-0.5" />
              </div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Ready to Discover Emails</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-[260px] leading-relaxed font-medium">
                Click below to run a 7-source deep scan across every publicly
                accessible data source on this page — visible & hidden DOM,
                mailto links, scripts, embedded JSON, Shadow DOM and network
                responses.
              </p>
              <button
                onClick={handleStartScan}
                className="mt-5 w-full py-2.5 px-4 rounded-xl bg-indigo-600 dark:bg-indigo-500 text-white font-semibold text-xs hover:bg-indigo-700 dark:hover:bg-indigo-600 active:scale-[0.99] transition-all shadow-md flex items-center justify-center gap-2"
                type="button"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Scan Page</span>
              </button>
            </div>
          )}

          {/* Scanning active — progress bar + live results */}
          {isScanning && (
            <div className="flex flex-col py-4 px-2 gap-3">
              {/* Progress info (centered) */}
              <div className="flex flex-col items-center text-center">
                <p className="text-xs font-mono text-indigo-600 dark:text-indigo-400 font-bold animate-pulse mb-1">
                  {scanProgress?.detail || 'Scanning…'}
                </p>

                {/* DOM node counter */}
                {scanProgress && scanProgress.totalNodes > 0 && (
                  <p className="text-[10px] font-mono text-slate-400 dark:text-slate-500 mb-1">
                    {scanProgress.scannedNodes.toLocaleString()} / {scanProgress.totalNodes.toLocaleString()} DOM nodes
                  </p>
                )}

                {/* Progress bar */}
                <div className="w-full max-w-[280px] h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden mb-2">
                  <div
                    className="h-full bg-indigo-500 rounded-full transition-all duration-300"
                    style={{
                      width: scanProgress
                        ? `${Math.min(Math.round((scanProgress.methodsCompleted / Math.max(scanProgress.totalMethods, 1)) * 100), 98)}%`
                        : '3%',
                    }}
                  />
                </div>

                {/* Live counter */}
                <p className="text-[10px] font-mono text-slate-500 dark:text-slate-500">
                  {scanProgress
                    ? `${scanProgress.found} ${scanProgress.found === 1 ? 'email found' : 'emails found'}`
                    : 'Starting…'}
                </p>

                {/* Live teacher/contact count — updates as records stream in */}
                {streamItems.length > 0 && (
                  <p className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400">
                    {streamItems.length} record{streamItems.length === 1 ? '' : 's'} discovered · {streamItems.filter((i) => i.type !== 'phone' && i.profileUrl).length} with public email
                  </p>
                )}

                {/* Data-source checklist — communicates which page-data sources
                    are being checked (visible text, hidden DOM, raw HTML,
                    shadow DOM, JS state, network, phones) */}
                <div className="w-full max-w-[280px] flex flex-wrap justify-center gap-1 mt-1">
                  {SCAN_SOURCES.map((src, i) => {
                    const completed = scanProgress ? scanProgress.methodsCompleted > i : false;
                    const active = scanProgress ? scanProgress.methodsCompleted === i : i === 0;
                    return (
                      <span
                        key={src}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[8px] font-mono transition-colors duration-200 ${
                          completed
                            ? 'bg-emerald-50/40 dark:bg-emerald-950/30 border-emerald-200/60 dark:border-emerald-800/40 text-emerald-600 dark:text-emerald-400'
                            : active
                            ? 'bg-indigo-50/70 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/80 text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {completed && <Check className="w-2 h-2 text-emerald-500 stroke-[2.5]" />}
                        {active && !completed && (
                          <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 dark:bg-indigo-400 animate-pulse" />
                        )}
                        <span>{src}</span>
                      </span>
                    );
                  })}
                </div>

                {/* Partial scan indicator */}
                {scanProgress?.partialScan && !isScanning && (
                  <p className="text-[10px] font-mono text-amber-500 dark:text-amber-400 mt-1">
                    Stabilizing — waiting for DOM changes to settle…
                  </p>
                )}
              </div>

              {/* Live progressive results — step by step as each method finishes */}
              {streamItems.length > 0 && (
                <div className="flex flex-col gap-1.5 max-h-[240px] overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-2">
                  {streamItems.map((item, idx) => (
                    <div
                      key={`${item.type === 'phone' ? 'p' : 'e'}-${item.phone || item.email}-${idx}`}
                      className="flex items-center gap-2 px-2 py-1.5 rounded-md bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 animate-[fadeIn_0.3s_ease-out]"
                    >
                      <Mail className="w-3 h-3 text-indigo-500 shrink-0" />
                      <span className="text-[11px] font-mono font-medium text-slate-800 dark:text-slate-200 truncate">
                        {item.email}
                      </span>
                      {item.name && (
                        <span className="text-[9px] text-slate-400 dark:text-slate-500 truncate shrink-0">
                          {item.name}
                        </span>
                      )}
                      <span className="text-[8px] text-slate-300 dark:text-slate-600 ml-auto shrink-0 font-mono">
                        {item.source}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Stop Scan button */}
              <div className="flex justify-center">
                <button
                  onClick={handleStopScan}
                  className="py-2 px-5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-100 dark:hover:bg-red-950/60 active:scale-[0.99] transition-all flex items-center gap-1.5"
                  type="button"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Stop Scan</span>
                </button>
              </div>
            </div>
          )}

          {/* Error State */}
          {scanError && <ErrorState onRetry={handleStartScan} message={scanError} />}

          {/* Results view */}
          {hasScanned && scanResults && !isScanning && (
            <div className="flex flex-col gap-3">
              {(() => {
                const emailItems = scanResults.emails.filter((e) => e.type !== 'phone' && e.email);
                const hasResults = emailItems.length > 0;

                return (
                  <>
                    {/* Header / Summary bar */}
                    <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                      <div>
                        <h3 className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                          Results
                        </h3>
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {hasResults ? <>{emailItems.length} {emailItems.length === 1 ? 'email' : 'emails'} found</> : <>0 results found</>}
                        </p>
                        {hasResults && emailItems.filter((e) => e.profileUrl).length > 0 && (
                          <p className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                            {emailItems.filter((e) => e.profileUrl).length} teacher profile{emailItems.filter((e) => e.profileUrl).length === 1 ? '' : 's'} with public email
                          </p>
                        )}
                      </div>

                      <button
                        onClick={handleStartScan}
                        className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-semibold"
                        type="button"
                      >
                        Re-scan
                      </button>
                    </div>

                    {!hasResults ? (
                      <EmptyState onScanAgain={handleStartScan} />
                    ) : (
                      <>
                        {/* Email Results */}
                        <div className="flex flex-col gap-2">
                          {emailItems.map((item, idx) => (
                            <EmailCard key={`${item.email}-${idx}`} item={item} />
                          ))}
                        </div>

                        {/* Bulk Actions */}
                        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
                          <button
                            onClick={handleCopyAll}
                            className={`flex-1 py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                              copiedAll
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-600 dark:text-emerald-400 shadow-xs'
                                : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shadow-xs'
                            }`}
                            type="button"
                          >
                            {copiedAll ? (
                              <>
                                <Check className="w-4 h-4 text-emerald-500" />
                                <span>All Copied!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                                <span>Copy All</span>
                              </>
                            )}
                          </button>

                          <button
                            onClick={handleExportCSV}
                            className="flex-1 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
                            type="button"
                          >
                            <Download className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                            <span>Export CSV</span>
                          </button>
                        </div>
                      </>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
