import { runScanPipeline } from '../pipeline/scanner';
import type { EmailItem, ScanResults } from '../types';

/**
 * MailFlow MAIN-world console bridge + network interceptor.
 *
 * 1. Monkey-patches fetch & XMLHttpRequest to capture response bodies
 *    so the scanner can extract emails from API responses.
 * 2. Exposes window.mailflow console API (lazy — scans only on explicit call).
 *
 * IMPORTANT: This script does NOT auto-scan on page load.
 * Scanning only happens when user explicitly calls mailflow.scan()
 * or when the drawer UI triggers a scan.
 */

// ═══════════════════════════════════════════════════════════════════════════════
// NETWORK INTERCEPTION — Capture API response bodies for email extraction
// ═══════════════════════════════════════════════════════════════════════════════

const MAX_CAPTURED_BODIES = 2000;
const MAX_BODY_LENGTH = 1_500_000;
const EVENT_NAME = 'mailflow_network_body';

// ─── Page-state bridge (hydration / SSR globals) ─────────────────────────
// The isolated-world content script cannot read page-set window globals
// (different JS worlds). It requests this data via a CustomEvent on the
// shared DOM; we serialize the publicly-delivered state objects and emit
// them back as string events. No security boundaries are bypassed — these
// are objects the page itself already placed in its global scope.
const STATE_EVENT = 'mailflow_page_state';
const REQUEST_STATE_EVENT = 'mailflow_request_page_state';

const HYDRATION_KEYS = [
  '__NEXT_DATA__', '__NUXT__', '__NUXT_DATA__',
  '__VUE_SSR_CONTEXT__', '__INITIAL_STATE__', '__PRELOADED_STATE__',
  'pageData', 'initialProps', '__APP_DATA__', '__remixContext',
  'Drupal', 'drupalSettings',
];

/** JSON.stringify that tolerates circular refs, functions and throwing getters. */
function safeStringify(value: unknown): string | undefined {
  const seen = new WeakSet();
  try {
    return JSON.stringify(value, (_k, v) => {
      if (typeof v === 'function') return undefined;
      if (typeof v === 'object' && v !== null) {
        if (seen.has(v)) return undefined;
        seen.add(v);
      }
      return v;
    });
  } catch { return undefined; }
}

function emitPageState(json: string): void {
  try {
    if (json && json.length > 10 && json.length < MAX_BODY_LENGTH) {
      document.dispatchEvent(new CustomEvent(STATE_EVENT, { detail: json }));
    }
  } catch { /* noop */ }
}

let pageStatesEmitted = 0;

function collectPageState(): void {
  // 1. Known framework hydration keys
  for (const key of HYDRATION_KEYS) {
    if (pageStatesEmitted >= MAX_CAPTURED_BODIES) return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const v = (window as any)[key];
      if (v != null && typeof v === 'object') {
        const json = safeStringify(v);
        if (json && json.includes('@')) { emitPageState(json); pageStatesEmitted++; }
      }
    } catch { /* getter threw — skip this key */ }
  }

  // 1b. GTM dataLayer — array of event payloads the page pushed (teacher/
  // contact/filter data often lives here). Scan entry-by-entry to avoid
  // serializing one giant array.
  try {
    const dl = (window as any).dataLayer;
    if (Array.isArray(dl)) {
      for (const entry of dl) {
        if (pageStatesEmitted >= MAX_CAPTURED_BODIES) break;
        if (entry == null || typeof entry !== 'object') continue;
        const json = safeStringify(entry);
        if (json && json.includes('@')) { emitPageState(json); pageStatesEmitted++; }
      }
    }
  } catch { /* noop */ }

  // 2. Generic pass over dunder-style window props (common hydration convention).
  //    Restricted to '__'-prefixed names to avoid poking unrelated getters.
  try {
    for (const key of Object.getOwnPropertyNames(window)) {
      if (pageStatesEmitted >= MAX_CAPTURED_BODIES) break;
      if (!key.startsWith('__')) continue;
      if (key.startsWith('__mailflow') || key.startsWith('__react') || key.startsWith('__zone') || key.startsWith('__proto')) continue;
      let v: unknown;
      try { v = (window as unknown as Record<string, unknown>)[key]; } catch { continue; }
      if (v == null || typeof v !== 'object') continue;
      const json = safeStringify(v);
      if (json && json.includes('@')) { emitPageState(json); pageStatesEmitted++; }
    }
  } catch { /* noop */ }
}

/**
 * Dispatch intercepted body to the isolated-world content script via CustomEvent.
 * The page's window and the content script's window share the same DOM, so
 * CustomEvents dispatched on `document` are visible to both worlds.
 */
interface CapturedNetworkBody {
  url: string;
  body: string;
}

function emitBody(entry: CapturedNetworkBody): void {
  try {
    document.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: entry }));
  } catch { /* noop */ }
}

// Serve page-state snapshots when the isolated-world scanner asks for them.
if (!document.documentElement.hasAttribute('data-mailflow-state-listener')) {
  document.documentElement.setAttribute('data-mailflow-state-listener', '');
  document.addEventListener(REQUEST_STATE_EVENT, () => { collectPageState(); });
}

// ─── Network-body dump bridge ────────────────────────────────────────────
// The isolated-world scanner runs in a DIFFERENT JS world from the page, so
// it cannot read window.__mailflow_network_bodies__ directly, and it only
// receives bodies pushed live via CustomEvent AFTER its listener attaches.
// Bodies captured BEFORE the scanner attached (e.g. the page's initial
// listing/API requests made while the extension was still being injected)
// would otherwise be lost. When the scanner asks, we re-emit every captured
// body so the full captured dataset becomes visible to it.
const REQUEST_NETWORK_BODIES_EVENT = 'mailflow_request_network_bodies';
if (!document.documentElement.hasAttribute('data-mailflow-netdump-listener')) {
  document.documentElement.setAttribute('data-mailflow-netdump-listener', '');
  document.addEventListener(REQUEST_NETWORK_BODIES_EVENT, () => {
    try {
      const arr = (window as any).__mailflow_network_bodies__;
      if (Array.isArray(arr)) {
        for (const entry of arr) {
          if (entry && typeof entry === 'object' && typeof entry.body === 'string' && entry.body) {
            emitBody(entry as CapturedNetworkBody);
          }
        }
      }
    } catch { /* noop */ }
  });
}

if (!(window as any).__mailflow_network_bodies__) {
  (window as any).__mailflow_network_bodies__ = [];

  // --- Monkey-patch fetch ---
  const originalFetch = window.fetch;
  window.fetch = async function mailflowFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const response = await originalFetch.call(this, input, init);
    try {
      const ct = response.headers.get('content-type') || '';
      if (ct.includes('json') || ct.includes('text') || ct.includes('xml')) {
        const requestedUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : (input?.url || '');
        const cloned = response.clone();
        cloned.text().then((body) => {
          if (body && body.length > 10 && body.length < MAX_BODY_LENGTH) {
            const arr = (window as any).__mailflow_network_bodies__;
            if (arr.length < MAX_CAPTURED_BODIES) arr.push({ url: requestedUrl, body });
            emitBody({ url: requestedUrl, body });
          }
        }).catch(() => {});
      }
    } catch { /* ignore */ }
    return response;
  };

  // --- Monkey-patch XMLHttpRequest ---
  const OriginalXHR = window.XMLHttpRequest;
  const originalOpen = OriginalXHR.prototype.open;
  const originalSend = OriginalXHR.prototype.send;

  OriginalXHR.prototype.open = function mailflowXhrOpen(_method: string, url: string | URL) {
    (this as any).__mailflow_url = String(url);
    // eslint-disable-next-line prefer-rest-params
    return originalOpen.apply(this, arguments as unknown as Parameters<typeof originalOpen>);
  };

  OriginalXHR.prototype.send = function mailflowXhrSend() {
    this.addEventListener('load', function () {
      try {
        const ct = this.getResponseHeader('content-type') || '';
        if (ct.includes('json') || ct.includes('text') || ct.includes('xml')) {
          const body = this.responseText;
          if (body && body.length > 10 && body.length < MAX_BODY_LENGTH) {
            const requestedUrl = (this as any).__mailflow_url || '';
            const arr = (window as any).__mailflow_network_bodies__;
            if (arr.length < MAX_CAPTURED_BODIES) arr.push({ url: requestedUrl, body });
            emitBody({ url: requestedUrl, body });
          }
        }
      } catch { /* ignore */ }
    });
    // eslint-disable-next-line prefer-rest-params
    return originalSend.apply(this, arguments as unknown as [body?: Document | XMLHttpRequestBodyInit | null]);
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// CONSOLE API — Lazy scan, only runs when user explicitly calls it
// ═══════════════════════════════════════════════════════════════════════════════

let cachedResults: ScanResults | null = null;
let inflight: Promise<ScanResults> | null = null;

function ensureScan(force = false): Promise<ScanResults> {
  if (!force && cachedResults) return Promise.resolve(cachedResults);
  if (inflight) return inflight;

  inflight = runScanPipeline(undefined, { fast: true })
    .then((res) => {
      cachedResults = res;
      inflight = null;
      return res;
    })
    .catch((err) => {
      inflight = null;
      throw err;
    });

  return inflight;
}

function unique(values: Array<string | undefined>): string[] {
  const seen = new Set<string>();
  for (const v of values) {
    if (v && v.trim()) seen.add(v.trim());
  }
  return Array.from(seen);
}

const mailflow = {
  version: '2.0.0',

  get ready(): boolean {
    return cachedResults !== null;
  },

  get results(): ScanResults | null {
    void ensureScan();
    return cachedResults;
  },

  get contacts(): EmailItem[] {
    void ensureScan();
    return cachedResults?.emails ?? [];
  },

  get emails(): string[] {
    void ensureScan();
    return unique((cachedResults?.emails ?? []).filter((c) => c.type !== 'phone').map((c) => c.email));
  },

  get names(): string[] {
    void ensureScan();
    return unique((cachedResults?.emails ?? []).map((c) => c.name));
  },

  get phones(): string[] {
    void ensureScan();
    return unique((cachedResults?.emails ?? []).map((c) => c.phone));
  },

  get addresses(): string[] {
    void ensureScan();
    return unique((cachedResults?.emails ?? []).map((c) => c.address));
  },

  async scan(): Promise<ScanResults> {
    return ensureScan(true);
  },

  async refresh(): Promise<ScanResults> {
    return ensureScan(true);
  },

  json(): ScanResults | null {
    return cachedResults ? JSON.parse(JSON.stringify(cachedResults)) : null;
  },
};

const GLOBAL_KEY = 'mailflow';
const host = globalThis as unknown as Record<string, unknown>;
host[GLOBAL_KEY] = mailflow;

// NO auto-scan on page load. Website stays unaffected.
// Scan only triggers when user clicks drawer scan button or calls mailflow.scan().
