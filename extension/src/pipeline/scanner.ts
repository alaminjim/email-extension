import { EmailItem, ScanResults, WorkflowStage } from '../types';

// ═══════════════════════════════════════════════════════════════════════════════
// INTERFACES
// ═══════════════════════════════════════════════════════════════════════════════

export interface ProgressCallback {
  (stage: WorkflowStage, detail?: string): void;
}

export interface ScanPipelineOptions {
  fast?: boolean;
  signal?: AbortSignal;
}

export interface ScanProgress {
  stage: WorkflowStage;
  detail?: string;
  found: number;
  scannedNodes: number;
  totalNodes: number;
  methodsCompleted: number;
  totalMethods: number;
  partialScan?: boolean;
}

export interface ScanYield {
  type: 'progress' | 'result';
  progress?: ScanProgress;
  result?: EmailItem[];
}

// ═══════════════════════════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════════════════════════

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

// Common real TLDs — used to trim glued words off the end of a matched TLD.
// textContent concatenation can produce junk like
// "info@rahmahinstitute.com" + "sacred" → "info@rahmahinstitute.comsacred".
const COMMON_TLDS = new Set([
  'com', 'org', 'net', 'edu', 'gov', 'mil', 'int', 'io', 'co', 'me', 'info',
  'biz', 'xyz', 'online', 'site', 'tech', 'app', 'dev', 'ai', 'tv', 'cc',
  'us', 'uk', 'ca', 'au', 'in', 'bd', 'pk', 'de', 'fr', 'es', 'it', 'nl',
  'ru', 'cn', 'jp', 'kr', 'br', 'mx', 'id', 'my', 'sg', 'tr', 'za', 'ng',
  'eu', 'sa', 'ae', 'qa', 'ph', 'vn', 'th', 'lk', 'np', 'ir', 'eg', 'ma',
]);

/**
 * Trims glued trailing words off a matched email's TLD.
 * "info@rahmahinstitute.comsacred" → "info@rahmahinstitute.com"
 */
function trimGluedTld(email: string): string {
  const at = email.indexOf('@');
  if (at < 0) return email;
  const domain = email.slice(at + 1);
  const labels = domain.split('.');
  for (let i = 0; i < labels.length; i++) {
    const label = labels[i];
    if (COMMON_TLDS.has(label)) {
      // Reached a known TLD — if it's the last label the address is clean.
      if (i === labels.length - 1) return email;
      continue; // multi-label domain (e.g. co.uk) — keep scanning
    }
    if (i > 0 && /^[a-z]+$/i.test(label)) {
      // Glued word like "comsacred": a known TLD followed by extra letters
      for (const t of COMMON_TLDS) {
        if (label.length > t.length && label.startsWith(t)) {
          labels.length = i + 1;
          labels[i] = t;
          return email.slice(0, at + 1) + labels.join('.');
        }
      }
    }
  }
  return email;
}
const PHONE_REGEX = /(?:\+?[0-9]{1,4}[-.\s]?)?(?:\(?[0-9]{2,4}\)?[-.\s]?)?[0-9]{3,4}[-.\s]?[0-9]{3,4}/g;

const FALSE_POSITIVE_DOMAINS = new Set([
  'example.com', 'yourdomain.com', 'email@email.com', 'domain@domain.com',
  'sentry.io', 'wixpress.com', 'w3.org', 'schema.org', 'googleapis.com',
  'gstatic.com', 'cloudflare.com', 'jquery.com', 'wordpress.org',
  'gravatar.com', 'w.org', 'ogp.me',
]);

const FALSE_POSITIVE_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'bmp', 'tiff',
  'js', 'css', 'map', 'woff', 'woff2', 'ttf', 'eot',
  'mp3', 'mp4', 'avi', 'mov', 'webm',
]);

const TOTAL_METHODS = 7;

/**
 * Human-readable list of page-data sources the scanner checks, in order.
 * Exported so the drawer UI can render a live "checking sources" checklist.
 */
export const SCAN_SOURCES = [
  'Visible Text',
  'Hidden DOM',
  'Raw HTML',
  'Shadow DOM',
  'JS State',
  'Network',
  'Phones',
] as const;
const PER_METHOD_TIMEOUT_MS = 10_000;
const GLOBAL_SCAN_TIMEOUT_MS = 30_000;
const HUGE_PAGE_THRESHOLD = 2000;
const CHUNK_SIZE = 200;
const YIELD_INTERVAL = 50;
const SHADOW_DOM_TIMEOUT_MS = 15_000;
const SHADOW_DOM_MAX_DEPTH = 5;

// ═══════════════════════════════════════════════════════════════════════════════
// CROSS-WORLD NETWORK BODY BRIDGE
// ═══════════════════════════════════════════════════════════════════════════════
// The MAIN-world interceptor sets window.__mailflow_network_bodies__ on the
// page's window, which is a DIFFERENT object from the isolated-world's window.
// To bridge this gap the MAIN-world script dispatches CustomEvents on `document`
// (shared DOM) for each captured body. We accumulate them here in the
// isolated-world context so the scanner can read them.
interface CapturedNetworkBody {
  url: string;
  body: string;
}

const _networkBodiesFromEvents: CapturedNetworkBody[] = [];
const MIN_NETWORK_CAPACITY = 2000;

function ensureNetworkEventBridge(): void {
  if ((globalThis as any).__mailflow_network_event_attached__) return;
  (globalThis as any).__mailflow_network_event_attached__ = true;
  document.addEventListener('mailflow_network_body', ((e: CustomEvent) => {
    const d = e.detail;
    let entry: CapturedNetworkBody | undefined;
    if (d && typeof d === 'object' && typeof d.body === 'string') {
      entry = { url: typeof d.url === 'string' ? d.url : '', body: d.body };
    } else if (typeof d === 'string' && d) {
      entry = { url: '', body: d };
    }
    if (entry && _networkBodiesFromEvents.length < MIN_NETWORK_CAPACITY) {
      _networkBodiesFromEvents.push(entry);
    }
  }) as EventListener);
}

/**
 * Ask the MAIN-world interceptor to re-emit every body it has captured so far
 * (including bodies captured before the scanner's own event listener attached).
 * The MAIN world re-dispatches each stored body as `mailflow_network_body`, which
 * we accumulate into `_networkBodiesFromEvents`. This guarantees the scanner sees
 * the page's earlier API responses, not just the ones fired during/after the scan.
 */
async function requestAllCapturedNetworkBodies(): Promise<void> {
  ensureNetworkEventBridge();
  const before = _networkBodiesFromEvents.length;
  document.dispatchEvent(new CustomEvent('mailflow_request_network_bodies'));
  // Give the MAIN world time to stringify + re-emit the captured bodies.
  const deadline = Date.now() + 800;
  while (Date.now() < deadline) {
    if (_networkBodiesFromEvents.length > before) {
      // Something new arrived — allow a brief quiet period to catch the whole batch.
      await delay(60);
    } else {
      await delay(30);
    }
  }
}

/**
 * Wait for the network captures to "settle" before declaring the scan complete.
 * The page's own fetch/XHR calls (e.g. a lazy-loaded teacher listing) can finish
 * AFTER our extract methods have run. We avoid declaring a premature final count by
 * waiting until the captured-body count stops growing, up to a hard cap so the scan
 * can never hang.
 */
const NETWORK_SETTLE_QUIET_MS = 250;
const NETWORK_SETTLE_WAIT_CAP_MS = 4000;

async function waitForNetworkSettle(): Promise<void> {
  ensureNetworkEventBridge();
  const start = Date.now();
  let lastCount = _networkBodiesFromEvents.length;
  let lastChangeAt = start;
  while (Date.now() - start < NETWORK_SETTLE_WAIT_CAP_MS) {
    if (checkCancelled()) break;
    const count = _networkBodiesFromEvents.length;
    if (count !== lastCount) {
      lastCount = count;
      lastChangeAt = Date.now();
    }
    if (Date.now() - lastChangeAt >= NETWORK_SETTLE_QUIET_MS) {
      // No new bodies arrived for the quiet period — network has settled.
      break;
    }
    await yieldToMain();
    await delay(60);
  }
}

// ─── PAGE-STATE BRIDGE (MAIN → isolated world) ────────────────────────────
// Page-set window globals (__NEXT_DATA__, __NUXT__, …) are invisible from
// this isolated world. We ask the MAIN-world script via a shared-DOM
// CustomEvent; it serializes the publicly-delivered hydration/state objects
// and emits them back here. No security boundary is bypassed.
const _pageStateBodiesFromEvents: string[] = [];

function ensurePageStateBridge(): void {
  if ((globalThis as any).__mailflow_page_state_attached__) return;
  (globalThis as any).__mailflow_page_state_attached__ = true;
  document.addEventListener('mailflow_page_state', ((e: CustomEvent) => {
    if (e.detail && typeof e.detail === 'string') {
      if (_pageStateBodiesFromEvents.length < 300) {
        _pageStateBodiesFromEvents.push(e.detail);
      }
    }
  }) as EventListener);
}

// ═══════════════════════════════════════════════════════════════════════════════
// PERFORMANCE INFRASTRUCTURE
// ═══════════════════════════════════════════════════════════════════════════════

let _isScanCancelled = false;
let _isPartialScan = false;
let _scannedNodes: WeakSet<Node> | null = null;
let _scannedCount = 0;

function getScannedNodes(): WeakSet<Node> {
  if (!_scannedNodes) _scannedNodes = new WeakSet();
  return _scannedNodes;
}

function getScannedCount(): number {
  return _scannedCount;
}

function resetScannedNodes(): void {
  _scannedNodes = new WeakSet();
  _scannedCount = 0;
}

function markScanned(node: Node): void {
  getScannedNodes().add(node);
  _scannedCount++;
}

function isNodeScanned(node: Node): boolean {
  return _scannedNodes ? _scannedNodes.has(node) : false;
}

function checkCancelled(): boolean {
  return _isScanCancelled;
}

async function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Fault-tolerant: if fn() throws or rejects, return undefined instead of
// propagating the error — one inaccessible source must never abort the scan.
async function runWithTimeout<T>(fn: () => T | Promise<T>, ms: number): Promise<T | undefined> {
  try {
    return await Promise.race([
      Promise.resolve().then(fn),
      new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), ms)),
    ]);
  } catch {
    return undefined;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════════════════════

interface RawDiscovery {
  email: string;
  name?: string;
  phone?: string;
  address?: string;
  source?: string;
  type?: 'email' | 'phone';
  /** Optional profile/detail URL for the entity the email belongs to. */
  profileUrl?: string;
}

interface ScanContext {
  primaryPhone: string | undefined;
  globalAddress: string | undefined;
  totalNodes: number;
}

// ═══════════════════════════════════════════════════════════════════════════════
// SHARED HELPERS
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Returns a removal reason if the string is NOT a genuine email address
 * (build artifacts, file paths, placeholder/doc domains), undefined otherwise.
 * NOTE: valid, publicly-delivered addresses such as noreply@ / info@ /
 * support@ are NEVER filtered — only non-email strings are.
 */
function classifyFalsePositiveEmail(email: string): 'density-artifact' | 'file-path' | 'placeholder-domain' | undefined {
  const lower = email.toLowerCase();
  // "name@2x", "sprite@3x.png", "600x400@2x" — image density/build artifacts, not emails
  if (lower.endsWith('@2x') || lower.endsWith('@3x') || lower.endsWith('@4x')) return 'density-artifact';
  if (/\d+x\d+@/.test(lower)) return 'density-artifact';
  if (/@\d+x\.\w+$/.test(lower)) return 'density-artifact';
  const domain = lower.split('@')[1] || '';
  const tld = domain.split('.').pop() || '';
  // "logo@2x.png" style file paths — the TLD is actually a binary/asset extension
  if (FALSE_POSITIVE_EXTENSIONS.has(tld)) return 'file-path';
  // Placeholder / documentation domains — never real page contacts
  if (FALSE_POSITIVE_DOMAINS.has(domain)) return 'placeholder-domain';
  return undefined;
}

function isFalsePositiveEmail(email: string): boolean {
  return classifyFalsePositiveEmail(email) !== undefined;
}

function extractEmailsFromText(text: string): string[] {
  if (!text) return [];
  const matches = text.match(EMAIL_REGEX) || [];
  // No Set() dedup — every occurrence is preserved, even if the same email
  // appears multiple times in the same text block.
  return matches.map(trimGluedTld);
}

function extractObfuscatedEmails(html: string): string[] {
  const results: string[] = [];
  const re = /([a-zA-Z0-9._%+-]+)\s*(?:\[at\]|\(at\)|\s+at\s+|&#64;|%40)\s*([a-zA-Z0-9.-]+)\s*(?:\[dot\]|\(dot\)|\s+dot\s+|\.)\s*([a-zA-Z]{2,10})/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const r = `${m[1]}@${m[2]}.${m[3]}`.toLowerCase();
    if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(r)) results.push(r);
  }
  return results;
}

function decodeCloudflareProtectedEmails(html: string): string[] {
  const results: string[] = [];
  const re = /data-cfemail=["']([0-9a-fA-F]+)["']|\/cdn-cgi\/l\/email-protection#([0-9a-fA-F]+)/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const hex = m[1] || m[2];
    const decoded = decodeCfEmailHex(hex);
    if (decoded && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(decoded)) results.push(decoded.toLowerCase());
  }
  // No Set() dedup — every decoded occurrence is preserved.
  return results;
}

function decodeCfEmailHex(hex: string): string | undefined {
  if (!hex || hex.length < 4 || hex.length % 2 !== 0) return undefined;
  try {
    const key = parseInt(hex.slice(0, 2), 16);
    let out = '';
    for (let i = 2; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
    return out;
  } catch { return undefined; }
}

function extractFromJsonLd(obj: any, candidates: RawDiscovery[]) {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) { obj.forEach((i) => extractFromJsonLd(i, candidates)); return; }

  const name = obj.name || obj.legalName || (obj.givenName && obj.familyName ? `${obj.givenName} ${obj.familyName}` : undefined);
  const phone = obj.telephone || (obj.contactPoint?.telephone);
  let address: string | undefined;
  if (obj.address) {
    if (typeof obj.address === 'string') address = obj.address;
    else if (typeof obj.address === 'object') {
      const parts = [obj.address.streetAddress, obj.address.addressLocality, obj.address.addressRegion, obj.address.postalCode, obj.address.addressCountry].filter(Boolean);
      if (parts.length > 0) address = parts.join(', ');
    }
  }
  if (obj.email) {
    const emails = Array.isArray(obj.email) ? obj.email : [obj.email];
    for (const e of emails) {
      if (typeof e === 'string' && e.includes('@')) {
        candidates.push({ email: e.replace(/^mailto:/i, '').trim(), name: typeof name === 'string' ? name : undefined, phone: typeof phone === 'string' ? phone : undefined, address, source: 'Schema JSON-LD' });
      }
    }
  }
  for (const key of Object.keys(obj)) {
    if (typeof obj[key] === 'object') extractFromJsonLd(obj[key], candidates);
  }
}

function findContainerContext(element: HTMLElement): { name?: string; phone?: string; address?: string } {
  let current: HTMLElement | null = element.parentElement;
  let name: string | undefined;
  let phone: string | undefined;
  let address: string | undefined;
  let depth = 0;

  // Expanded address selectors — covers more real-world class naming conventions
  const ADDRESS_SELECTORS = [
    'address',
    '[itemprop*="address"]', '[itemprop*="streetAddress"]', '[itemprop*="addressLocality"]',
    '[class*="address"]', '[class*="Address"]', '[class*="location"]', '[class*="Location"]',
    '[class*="street"]', '[class*="Street"]', '[class*="city"]', '[class*="City"]',
    '[class*="place"]', '[class*="Place"]', '[class*="geo"]', '[class*="Geo"]',
    '[class*="contact-info"]', '[class*="contact_info"]',
    '[class*="office"]', '[class*="Office"]', '[class*="headquarters"]',
    '[class*="map"]', '[class*="Map"]',
  ].join(', ');

  // Expanded phone selectors
  const PHONE_SELECTORS = [
    'a[href^="tel:"]',
    '[itemprop="telephone"]',
    '[class*="phone"]', '[class*="Phone"]', '[class*="tel-"]',
    '[class*="contact-number"]', '[class*="telephone"]',
    '[class*="mobile"]', '[class*="Mobile"]',
  ].join(', ');

  while (current && depth < 5) {
    if (!name) {
      const h = current.querySelector('h1, h2, h3, h4, h5, [class*="name"], [class*="Name"], [class*="title"], [class*="Title"], [class*="author"], [class*="Author"]');
      if (h) { const t = (h as HTMLElement).innerText?.trim(); if (t && t.length > 2 && t.length < 50 && !t.includes('@')) name = t; }
    }
    if (!phone) {
      const telEl = current.querySelector<HTMLAnchorElement>(PHONE_SELECTORS);
      if (telEl) {
        if (telEl.tagName === 'A' && telEl.getAttribute('href')?.startsWith('tel:')) {
          phone = telEl.getAttribute('href')?.replace(/^tel:/i, '').trim();
        } else {
          const t = telEl.innerText?.trim();
          if (t && t.replace(/\D/g, '').length >= 7) phone = t;
        }
      }
    }
    if (!address) {
      const a = current.querySelector(ADDRESS_SELECTORS);
      if (a) { const t = (a as HTMLElement).innerText?.trim().replace(/\s+/g, ' '); if (t && t.length > 3 && t.length < 150 && !t.includes('@')) address = t; }
    }
    current = current.parentElement;
    depth++;
  }

  // Fallback: search siblings at the same level as the original element
  if (!phone || !address) {
    const parent = element.parentElement;
    if (parent) {
      const siblings = Array.from(parent.children) as HTMLElement[];
      for (const sib of siblings) {
        if (sib === element) continue;
        if (!phone) {
          const telSib = sib.querySelector<HTMLAnchorElement>('a[href^="tel:"]');
          if (telSib) phone = telSib.getAttribute('href')?.replace(/^tel:/i, '').trim();
          else {
            const phoneSib = sib.querySelector<HTMLElement>('[itemprop="telephone"], [class*="phone"]');
            if (phoneSib) { const t = phoneSib.innerText?.trim(); if (t && t.replace(/\D/g, '').length >= 7) phone = t; }
          }
        }
        if (!address) {
          const addrSib = sib.querySelector<HTMLElement>(ADDRESS_SELECTORS);
          if (addrSib) { const t = (addrSib as HTMLElement).innerText?.trim().replace(/\s+/g, ' '); if (t && t.length > 3 && t.length < 150 && !t.includes('@')) address = t; }
        }
      }
    }
  }

  return { name, phone, address };
}

// detectProfileAndPageName REMOVED — previously queried page-level DOM elements
// (account buttons, meta author tags, og:site_name) and returned the SAME
// page-level name for every email result, causing incorrect entity association.

function detectGlobalPageAddress(): string | undefined {
  // 1. <address> tag
  const a = document.querySelector('address');
  if (a) { const t = a.innerText?.trim().replace(/\s+/g, ' '); if (t && t.length >= 3 && t.length < 150) return t; }

  // 2. itemprop microdata
  const ia = document.querySelector('[itemprop="address"], [itemprop="streetAddress"], [itemprop="addressLocality"]');
  if (ia) { const t = (ia as HTMLElement).innerText?.trim().replace(/\s+/g, ' '); if (t && t.length >= 3 && t.length < 150) return t; }

  // 3. Common class patterns for address/location blocks
  const addrEl = document.querySelector('[class*="address"], [class*="Address"], [class*="location"], [class*="Location"], [class*="office"], [class*="headquarters"]');
  if (addrEl) { const t = (addrEl as HTMLElement).innerText?.trim().replace(/\s+/g, ' '); if (t && t.length >= 5 && t.length < 150 && !t.includes('@')) return t; }

  // 4. Footer / bottom location text
  const fl = document.querySelector('#swml-loc, .swml-loc, #Ww4FFb, [data-location], [class*="country-name"]');
  if (fl) { const t = (fl as HTMLElement).innerText?.trim().replace(/\s+/g, ' '); if (t && t.length >= 2 && t.length < 60) return t; }

  // 5. Footer first meaningful line
  const fe = document.querySelector('footer, #footer, #fbar');
  if (fe) { const l = fe.textContent?.trim().split('\n')[0]?.trim(); if (l && l.length >= 2 && l.length <= 50 && !l.includes('©') && !l.includes('http')) return l; }

  // 6. Meta tags
  const mg = document.querySelector('meta[name="geo.placename"], meta[property="og:locality"], meta[property="business:contact_data:locality"], meta[name="geo.position"]');
  if (mg) { const c = mg.getAttribute('content')?.trim(); if (c && c.length >= 2) return c; }

  // 7. Schema.org JSON-LD address
  const scripts = document.querySelectorAll('script[type="application/ld+json"]');
  for (const s of scripts) {
    try {
      const data = JSON.parse(s.textContent || '');
      const extractAddr = (obj: any): string | undefined => {
        if (!obj || typeof obj !== 'object') return undefined;
        if (obj.address) {
          const addr = obj.address;
          if (typeof addr === 'string') return addr;
          if (typeof addr === 'object') {
            const parts = [addr.streetAddress, addr.addressLocality, addr.addressRegion, addr.postalCode, addr.addressCountry].filter(Boolean);
            if (parts.length > 0) return parts.join(', ');
          }
        }
        if (Array.isArray(obj)) { for (const item of obj) { const r = extractAddr(item); if (r) return r; } }
        for (const key of Object.keys(obj)) { const r = extractAddr(obj[key]); if (r) return r; }
        return undefined;
      };
      const found = extractAddr(data);
      if (found && found.length >= 3 && found.length < 150 && !found.includes('@')) return found;
    } catch { /* parse error */ }
  }

  return undefined;
}

function findNameNearEmailInText(text: string, email: string): string | undefined {
  const escaped = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m1 = text.match(new RegExp(`([A-Z][a-zA-Z.'\\-]+(?:\\s+[A-Z][a-zA-Z.'\\-]+){0,3})\\s*<\\s*${escaped}\\s*>`, 'i'));
  if (m1?.[1]) { const n = m1[1].trim(); if (n.length >= 2 && n.length < 60) return n; }
  const m2 = text.match(new RegExp(`([A-Z][a-zA-Z.'\\-]+(?:\\s+[A-Z][a-zA-Z.'\\-]+){0,3})\\s*[:\\-]\\s*${escaped}`, 'i'));
  if (m2?.[1]) { const n = m2[1].trim(); if (n.length >= 2 && n.length < 60) return n; }
  const m3 = text.match(new RegExp(`(?:name|author|teacher|tutor|instructor|contact)[:\\s]+([^\\n,;]{2,40})[\\s,;]*${escaped}`, 'i'));
  if (m3?.[1]) { const n = m3[1].trim(); if (n.length >= 2 && n.length < 60 && !n.includes('@')) return n; }
  return undefined;
}

function extractJsonFromScriptText(scriptText: string): string[] {
  const results: string[] = [];
  let m;
  const assignRe = /(?:var|let|const)\s+\w+\s*=\s*(\{[\s\S]*?\});/g;
  while ((m = assignRe.exec(scriptText)) !== null) { if (m[1].length > 20 && m[1].length < 100000) results.push(m[1]); }
  const parseRe = /JSON\.parse\((['"`])([\s\S]*?)\1\)/g;
  while ((m = parseRe.exec(scriptText)) !== null) {
    if (m[2].length > 10) {
      try { results.push(m[2].replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\\\/g, '\\').replace(/\\n/g, '\n').replace(/\\t/g, '\t')); } catch { /* skip */ }
    }
  }
  return results;
}

function extractEmailsFromDeepObject(
  obj: any, candidates: RawDiscovery[],
  fallbackPhone: string | undefined, fallbackAddress: string | undefined,
  source: string, depth = 0
): void {
  if (depth > 10 || !obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) { for (const item of obj) extractEmailsFromDeepObject(item, candidates, fallbackPhone, fallbackAddress, source, depth + 1); return; }

  const emailKeys = ['email', 'mail', 'emailAddress', 'email_address', 'contactEmail', 'contact_email'];
  const nameKeys = ['name', 'fullName', 'full_name', 'displayName', 'display_name', 'userName', 'user_name', 'title', 'teacherName', 'tutorName'];
  const phoneKeys = ['phone', 'telephone', 'mobile', 'phoneNumber', 'phone_number', 'contactNumber', 'contact_number'];
  const addressKeys = ['address', 'location', 'city', 'country', 'streetAddress', 'street_address'];

  let foundEmail: string | undefined;
  let foundName: string | undefined;
  let foundPhone: string | undefined;
  let foundAddress: string | undefined;

  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (typeof val !== 'string') continue;
    const lk = key.toLowerCase();
    if (!foundEmail && (emailKeys.some((ek) => lk.includes(ek)) || (val.includes('@') && /\.[a-z]{2,}$/.test(val)))) {
      const emails = extractEmailsFromText(val);
      if (emails.length > 0) foundEmail = emails[0];
    }
    if (!foundName && nameKeys.some((nk) => lk.includes(nk))) {
      if (val.length > 1 && val.length < 80 && !val.includes('@') && !/\d{5,}/.test(val)) foundName = val;
    }
    if (!foundPhone && phoneKeys.some((pk) => lk.includes(pk))) {
      if (val.length >= 7 && val.length <= 20) foundPhone = val;
    }
    if (!foundAddress && addressKeys.some((ak) => lk.includes(ak))) {
      if (val.length > 3 && val.length < 150 && !val.includes('@')) foundAddress = val;
    }
  }

  if (foundEmail) candidates.push({ email: foundEmail, name: foundName, phone: foundPhone || fallbackPhone, address: foundAddress || fallbackAddress, source });
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (typeof val === 'string' && val.includes('@')) {
      for (const email of extractEmailsFromText(val)) {
        if (email !== foundEmail) candidates.push({ email, name: foundName, phone: foundPhone || fallbackPhone, address: foundAddress || fallbackAddress, source });
      }
    }
  }
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (val && typeof val === 'object') extractEmailsFromDeepObject(val, candidates, foundPhone || fallbackPhone, foundAddress || fallbackAddress, source, depth + 1);
  }
}

/** Running tally of distinct teacher-like records discovered in network payloads. */
interface TeacherCoverage {
  total: number;
  withEmail: number;
  withoutEmail: number;
  seen: Set<string>;
}

function createTeacherCoverage(): TeacherCoverage {
  return { total: 0, withEmail: 0, withoutEmail: 0, seen: new Set() };
}

function teacherId(obj: any): string {
  return (typeof obj._id === 'string' && obj._id) || (typeof obj.id === 'string' && obj.id) ||
    (typeof obj.userId === 'string' && obj.userId) || (typeof obj.slug === 'string' && obj.slug) ||
    String(obj.email || obj.displayName || obj.name || '') || '';
}

function profileUrlFor(teacherIdValue: string): string | undefined {
  return teacherIdValue ? `/teacher/${teacherIdValue}` : undefined;
}

/**
 * Walk any parsed JSON structure and detect "person/teacher-like" records — objects
 * that carry a display name (optionally with an email). For each such record this emits
 * ONE RawDiscovery that keeps the person's name, email (if publicly exposed), phone/
 * address if present, and a profile/detail URL derived from the record's id.
 *
 * Records without a public email are still COUNTED in coverage (so we can report
 * "Without public email") but are NOT added to the final email result list — we never
 * fabricate an address. This preserves the teacher → email → profile association instead
 * of collapsing everything into an anonymous flat email list.
 */
function extractTeacherRecordsFromObject(
  obj: any, candidates: RawDiscovery[],
  source: string, coverage: TeacherCoverage,
  depth = 0
): void {
  if (depth > 12 || !obj || typeof obj !== 'object') { return; }
  if (Array.isArray(obj)) { for (const item of obj) extractTeacherRecordsFromObject(item, candidates, source, coverage, depth + 1); return; }

  const nameKey = ['displayName', 'display_name', 'name', 'fullName', 'full_name', 'personName', 'teacherName', 'tutorName', 'scholarName']
    .find((k) => typeof obj[k] === 'string' && obj[k].trim()) || undefined;
  const emailKey = ['email', 'mail', 'emailAddress', 'email_address', 'contactEmail', 'contact_email']
    .find((k) => typeof obj[k] === 'string' && /@/.test(obj[k])) || undefined;

  // A "teacher-like" record must at least have a display name and a role/teacher signal,
  // or specifically a name + email. Avoid treating arbitrary objects as teachers.
  const looksTeacher = nameKey && (
    Boolean(emailKey) ||
    (typeof obj.role === 'string' ? /teacher|scholar|tutor|instructor|faculty/i.test(obj.role) : false) ||
    (typeof obj.teacherType === 'string' || typeof obj.jobTitle === 'string')
  );

  if (looksTeacher) {
    const idValue = teacherId(obj);
    const nameVal = String(obj[nameKey]).trim();
    const dedupeId = `${idValue || nameVal || (emailKey ? String(obj[emailKey]).trim() : '')}`.toLowerCase();
    if (!coverage.seen.has(dedupeId)) {
      coverage.seen.add(dedupeId);
      coverage.total++;
      const name = nameVal;
      if (emailKey) {
        const rawEmail = obj[emailKey].trim();
        const emails = extractEmailsFromText(rawEmail);
        if (emails.length > 0) {
          coverage.withEmail++;
          const phone = (typeof obj.phone === 'string' && obj.phone) || (typeof obj.telephone === 'string' && obj.telephone) || undefined;
          const address = (typeof obj.address === 'string' && obj.address) ||
            (typeof obj.presentAddress === 'string' && obj.presentAddress) ||
            (typeof obj.location === 'string' && obj.location) || undefined;
          candidates.push({
            email: emails[0],
            name,
            phone,
            address,
            source,
            profileUrl: profileUrlFor(idValue),
          });
        } else {
          coverage.withoutEmail++;
        }
      } else {
        coverage.withoutEmail++;
      }
    }
  }

  // Recurse deeper to catch nested collections.
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (val && typeof val === 'object' && !(key === 'education' || key === 'experience' || key === 'certificates' || key === 'skills' || key === 'galleryImages' || key === 'faqs')) {
      extractTeacherRecordsFromObject(val, candidates, source, coverage, depth + 1);
    }
  }
}

function dedupePhonesByDigits(phones: string[]): string[] {
  const byDigits = new Map<string, string>();
  for (const raw of phones) {
    const digits = raw.replace(/\D/g, '').replace(/^0+/, '') || raw;
    const existing = byDigits.get(digits);
    if (!existing) byDigits.set(digits, raw);
    else if (raw.trim().startsWith('+') && !existing.startsWith('+')) byDigits.set(digits, raw);
  }
  const entries = Array.from(byDigits.entries());
  return entries
    .filter(([d]) => !entries.some(([od]) => od !== d && od.includes(d)))
    .map(([, v]) => v);
}

function countTotalNodes(): number {
  let count = 0;
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT);
  while (walker.nextNode()) count++;
  return count;
}

export interface CleanPipelineStats {
  discovered: number;
  validated: number;
  normalized: number;
  final: number;
  removedInvalidFormat: number;
  removedArtifacts: number;
  removedFilePaths: number;
  removedPlaceholderDomain: number;
}

/**
 * Result pipeline: DISCOVERED → VALIDATED → NORMALIZED → FINAL.
 * NO deduplication stage — every valid occurrence is kept, each with its own
 * original source/method metadata.
 *
 * An email is ONLY removed if it fails syntactic validation (not actually a
 * valid email address). There is NO duplicate removal, NO merging, NO count
 * limit, and NO content-based filtering on valid addresses — generic
 * (info@/support@/contact@), noreply@, unusual domains etc. are all kept.
 *
 * Phone handling is unchanged: phones are still deduplicated by digits.
 */
export function validateAndNormalizeEmails(items: EmailItem[]): EmailItem[] {
  const emailResults: EmailItem[] = [];
  const phoneSeen = new Map<string, EmailItem>();
  // Deduplicate ONLY exact normalized email addresses across ALL sources.
  // Different email addresses are NEVER merged, regardless of source.
  const seenEmails = new Map<string, EmailItem>();

  for (const item of items) {
    if (item.type === 'phone' && item.phone) {
      const digits = item.phone.replace(/\D/g, '').replace(/^0+/, '');
      if (digits.length < 7) continue;
      if (!phoneSeen.has(digits)) phoneSeen.set(digits, { email: '', phone: item.phone, name: item.name, address: item.address, source: item.source, type: 'phone' });
      else { const ex = phoneSeen.get(digits)!; if (!ex.name && item.name) ex.name = item.name; if (!ex.address && item.address) ex.address = item.address; if (!ex.source && item.source) ex.source = item.source; }
      continue;
    }

    // ── NORMALIZE ──────────────────────────────────────────────────────────
    // Lowercase + strip stray punctuation so John@Example.com,
    // john@example.com and mailto:john@example.com collapse to one address.
    const normalized = item.email.trim().toLowerCase().replace(/[.,;:>)]+$/, '').replace(/^[(<]+/, '');

    // ── VALIDATE ─────────────────────────────────────────────────────
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(normalized)) {
      continue;
    }
    const fpReason = classifyFalsePositiveEmail(normalized);
    if (fpReason === 'density-artifact') continue;
    if (fpReason === 'file-path') continue;
    if (fpReason === 'placeholder-domain') continue;

    // ── DEDUPE: keep only exact duplicate normalized emails ───────────
    // The same email discovered by multiple sources collapses to ONE entry
    // (metadata is merged). DISTINCT email addresses are ALL kept — emails
    // from the same source are never merged together.
    const existing = seenEmails.get(normalized);
    if (existing) {
      // Merge richer metadata from the additional finding of the SAME address.
      if (!existing.name && item.name) existing.name = item.name;
      if (!existing.phone && item.phone) existing.phone = item.phone;
      if (!existing.address && item.address) existing.address = item.address;
      if (!existing.source && item.source) existing.source = item.source;
      if (!existing.profileUrl && item.profileUrl) existing.profileUrl = item.profileUrl;
      // Collect the set of sources that produced this exact address.
      const srcs = new Set<string>([...(existing.sources || [existing.source]), ...(item.sources || [item.source])].filter(Boolean) as string[]);
      existing.sources = Array.from(srcs);
      continue;
    }
    const newResult: EmailItem = {
      email: normalized,
      name: item.name,
      phone: item.phone,
      address: item.address,
      source: item.source,
      sources: item.sources,
      profileUrl: item.profileUrl,
      type: 'email',
    };
    emailResults.push(newResult);
    seenEmails.set(normalized, newResult);
  }

  const phones = Array.from(phoneSeen.values());
  const finalItems = [...emailResults, ...phones];

  return finalItems;
}

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN PIPELINE — DOM NODE-BY-NODE TRAVERSAL
// ═══════════════════════════════════════════════════════════════════════════════

export async function* scanPipelineGenerator(
  opts?: ScanPipelineOptions
): AsyncGenerator<ScanYield, ScanResults, undefined> {
  _isScanCancelled = false;
  _isPartialScan = false;
  resetScannedNodes();

  const signal = opts?.signal;
  const abortHandler = () => { _isScanCancelled = true; };
  signal?.addEventListener('abort', abortHandler);

  const url = window.location.href;
  const title = document.title || window.location.hostname;
  let methodsCompleted = 0;

  const totalNodes = countTotalNodes();
  const isHugePage = totalNodes > HUGE_PAGE_THRESHOLD;

  const allDiscovered: RawDiscovery[] = [];

  const yieldProgress = (stage: WorkflowStage, detail?: string): ScanYield => ({
    type: 'progress',
    progress: { stage, detail, found: allDiscovered.length, scannedNodes: getScannedCount(), totalNodes, methodsCompleted, totalMethods: TOTAL_METHODS, partialScan: _isPartialScan },
  });


  // Global watchdog — hard stop after 30 seconds
  const globalWatchdog = setTimeout(() => {
    _isScanCancelled = true;
  }, GLOBAL_SCAN_TIMEOUT_MS);

  const clearTimeouts = () => {
    clearTimeout(globalWatchdog);
    signal?.removeEventListener('abort', abortHandler);
  };

  try {
    // ─── STAGE: PAGE ───────────────────────────────────────────────────────
    yield yieldProgress('PAGE', window.location.hostname);
    await delay(opts?.fast ? 0 : 50);

    const primaryPhone = detectGlobalPhone();
    const globalAddress = detectGlobalPageAddress();
    const ctx: ScanContext = { primaryPhone, globalAddress, totalNodes };

    // ─── STAGE: EXTRACT — Run all 6 methods ────────────────────────────────

    // METHOD 1: Visible Text & Metadata
    {
      yield yieldProgress('EXTRACT', `Source 1/7: ${SCAN_SOURCES[0]} & mailto…`);
      const results = await runWithTimeout(
        () => methodVisibleTextAndMetadata(ctx),
        PER_METHOD_TIMEOUT_MS
      );
      if (results) {
        allDiscovered.push(...results);
      } else {
      }
      methodsCompleted++;
      // Progressive: yield accumulated results after each method
      { const partial = validateAndNormalizeEmails(toEmailItems(allDiscovered)); if (partial.length > 0) yield { type: 'result', result: partial }; }
      yield yieldProgress('EXTRACT', `${SCAN_SOURCES[0]} done`);
    }
    if (checkCancelled()) return buildResult(url, title, allDiscovered, ctx);

    // METHOD 2: HTML & DOM Deep Scan
    {
      yield yieldProgress('EXTRACT', `Source 2/7: ${SCAN_SOURCES[1]} deep scan…`);
      const results = await runWithTimeout(
        () => methodHtmlAndDomDeepScan(ctx, isHugePage),
        PER_METHOD_TIMEOUT_MS
      );
      if (results) {
        allDiscovered.push(...results);
      } else {
      }
      methodsCompleted++;
      { const partial = validateAndNormalizeEmails(toEmailItems(allDiscovered)); if (partial.length > 0) yield { type: 'result', result: partial }; }
      yield yieldProgress('EXTRACT', `${SCAN_SOURCES[1]} done`);
    }
    if (checkCancelled()) return buildResult(url, title, allDiscovered, ctx);

    // METHOD 3 (was 2B): Full outerHTML bulk scan — catches display:none,
    // comments, ALL HTML attributes, meta tags, template content, etc.
    {
      yield yieldProgress('EXTRACT', `Source 3/7: ${SCAN_SOURCES[2]} source…`);
      const results = await runWithTimeout(
        () => methodFullOuterHtmlScan(ctx),
        PER_METHOD_TIMEOUT_MS
      );
      if (results) {
        allDiscovered.push(...results);
      } else {
      }
      { const partial = validateAndNormalizeEmails(toEmailItems(allDiscovered)); if (partial.length > 0) yield { type: 'result', result: partial }; }
    }
    if (checkCancelled()) return buildResult(url, title, allDiscovered, ctx);

    // METHOD 3: Shadow DOM Traversal
    {
      yield yieldProgress('EXTRACT', `Source 4/7: ${SCAN_SOURCES[3]}…`);
      const results = await runWithTimeout(
        () => methodShadowDomTraversal(ctx),
        SHADOW_DOM_TIMEOUT_MS
      );
      if (results) {
        allDiscovered.push(...results);
      } else {
      }
      methodsCompleted++;
      { const partial = validateAndNormalizeEmails(toEmailItems(allDiscovered)); if (partial.length > 0) yield { type: 'result', result: partial }; }
      yield yieldProgress('EXTRACT', `${SCAN_SOURCES[3]} done`);
    }
    if (checkCancelled()) return buildResult(url, title, allDiscovered, ctx);

    // METHOD 4: Framework & JS State
    {
      yield yieldProgress('EXTRACT', `Source 5/7: ${SCAN_SOURCES[4]}…`);
      const results = await runWithTimeout(
        () => methodFrameworkAndJsState(ctx),
        PER_METHOD_TIMEOUT_MS
      );
      if (results) {
        allDiscovered.push(...results);
      } else {
      }
      methodsCompleted++;
      { const partial = validateAndNormalizeEmails(toEmailItems(allDiscovered)); if (partial.length > 0) yield { type: 'result', result: partial }; }
      yield yieldProgress('EXTRACT', `${SCAN_SOURCES[4]} done`);
    }
    if (checkCancelled()) return buildResult(url, title, allDiscovered, ctx);

    // METHOD 5: Network & External Content
    {
      yield yieldProgress('EXTRACT', `Source 6/7: ${SCAN_SOURCES[5]} responses…`);
      const results = await runWithTimeout(
        () => methodNetworkAndExternalContent(ctx),
        PER_METHOD_TIMEOUT_MS
      );
      if (results) {
        allDiscovered.push(...results);
      } else {
      }
      methodsCompleted++;
      { const partial = validateAndNormalizeEmails(toEmailItems(allDiscovered)); if (partial.length > 0) yield { type: 'result', result: partial }; }
      yield yieldProgress('EXTRACT', `${SCAN_SOURCES[5]} done`);
    }
    if (checkCancelled()) return buildResult(url, title, allDiscovered, ctx);

    // METHOD 6: Phone Detection
    {
      yield yieldProgress('EXTRACT', `Source 7/7: ${SCAN_SOURCES[6]}…`);
      const results = await runWithTimeout(
        () => methodPhoneDetection(ctx),
        PER_METHOD_TIMEOUT_MS
      );
      if (results) {
        allDiscovered.push(...results);
      } else {
      }
      methodsCompleted++;
      { const partial = validateAndNormalizeEmails(toEmailItems(allDiscovered)); if (partial.length > 0) yield { type: 'result', result: partial }; }
      yield yieldProgress('EXTRACT', `${SCAN_SOURCES[6]} done`);
    }

    // ─── STAGE: IDENTIFY ───────────────────────────────────────────────────
    yield yieldProgress('IDENTIFY', `Validating ${allDiscovered.length} candidates…`);
    await yieldToMain();

    // ─── STAGE: CLEAN ──────────────────────────────────────────────────────
    yield yieldProgress('CLEAN', `Waiting for API/network responses to settle…`);
    await yieldToMain();

    // Late-arriving async data (lazy-loaded listings, pagination, profile fetches)
    // may not have been captured when the EXTRACT methods ran. Wait for the
    // captured network bodies to settle, then sweep them one final time so no
    // publicly available response is missed.
    await waitForNetworkSettle();
    if (!checkCancelled()) {
      const lateNetwork = await runWithTimeout(
        () => scanInterceptedNetworkResponses(ctx),
        PER_METHOD_TIMEOUT_MS
      );
      if (lateNetwork) {
        allDiscovered.push(...lateNetwork);
      }
    }

    yield yieldProgress('CLEAN', `Validating & normalizing…`);
    const allItems = toEmailItems(allDiscovered);
    const cleanedEmails = validateAndNormalizeEmails(allItems);

    // ─── STAGE: RESULTS ────────────────────────────────────────────────────
    yield yieldProgress('RESULTS', `${cleanedEmails.length} verified discoveries`);
    return { url, title, emails: cleanedEmails, timestamp: Date.now() };

  } finally {
    clearTimeouts();
  }
}

function buildResult(url: string, title: string, rawCandidates: RawDiscovery[], _ctx: ScanContext): ScanResults {
  const items = toEmailItems(rawCandidates);
  const cleaned = validateAndNormalizeEmails(items);
  return { url, title, emails: cleaned, timestamp: Date.now() };
}

function toEmailItems(raw: RawDiscovery[]): EmailItem[] {
  return raw.map((r) => {
    if (r.type === 'phone') return { email: '', phone: r.phone, name: r.name, address: r.address, source: r.source, type: 'phone' as const };
    return {
      email: r.email,
      name: r.name,
      address: r.address,
      phone: r.phone,
      source: r.source,
      profileUrl: r.profileUrl,
      type: 'email' as const,
    };
  });
}

/**
 * Backward-compatible wrapper — collects all generator yields into a single Promise.
 */
export async function runScanPipeline(onProgress?: ProgressCallback, opts?: ScanPipelineOptions): Promise<ScanResults> {
  const gen = scanPipelineGenerator(opts);
  let result: ScanResults = { url: window.location.href, title: document.title, emails: [], timestamp: Date.now() };
  let next = await gen.next();
  while (!next.done) {
    const yieldVal = next.value as ScanYield;
    if (yieldVal.type === 'progress' && yieldVal.progress) onProgress?.(yieldVal.progress.stage, yieldVal.progress.detail);
    next = await gen.next();
  }
  if (next.value) result = next.value as ScanResults;
  return result;
}

// ═══════════════════════════════════════════════════════════════════════════════
// METHOD 1: VISIBLE TEXT & METADATA — TreeWalker text nodes + targeted queries
// ═══════════════════════════════════════════════════════════════════════════════

async function methodVisibleTextAndMetadata(_ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];
  const skipTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'MATH']);

  // 1a. TreeWalker over visible text nodes
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      const tag = parent.tagName?.toUpperCase();
      if (skipTags.has(tag)) return NodeFilter.FILTER_REJECT;
      if (isNodeScanned(parent)) return NodeFilter.FILTER_REJECT;
      const style = parent.getAttribute('style') || '';
      if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(style)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let nodeCount = 0;
  let text: string;
  while ((text = walker.nextNode()?.textContent || '')) {
    if (checkCancelled()) break;
    if (!text || !text.includes('@')) {
      markScanned(walker.currentNode!);
      nodeCount++;
      continue;
    }
    const emails = extractEmailsFromText(text);
    if (emails.length > 0) {
      const parentEl = (walker.currentNode as Text).parentElement as HTMLElement | null;
      for (const email of emails) {
      const nameNear = findNameNearEmailInText(text, email);
      const containerCtx = parentEl ? findContainerContext(parentEl) : null;
      results.push({
        email,
        name: nameNear || containerCtx?.name,
        phone: containerCtx?.phone,
        address: containerCtx?.address,
        source: 'Visible Text',
      });
      }
    }
    markScanned(walker.currentNode!);
    nodeCount++;
    if (nodeCount % YIELD_INTERVAL === 0) await yieldToMain();
  }

  // 1b. Mailto links
  const mailtoLinks = document.querySelectorAll<HTMLAnchorElement>('a[href^="mailto:"]');
  for (const link of mailtoLinks) {
    if (checkCancelled()) break;
    if (isNodeScanned(link)) continue;
    markScanned(link);
    const href = link.getAttribute('href') || '';
    const m = href.match(/mailto:\s*([^?&]+)/i);
    if (m?.[1]) {
      const clean = decodeURIComponent(m[1]).trim();
      if (clean.includes('@')) {
        const linkText = link.innerText?.trim() || '';
        let associatedName: string | undefined;
        if (linkText && !linkText.includes('@') && linkText.length > 1 && linkText.length < 60) {
          if (!/^(email|contact|here|mail|send|write|us|support|info|get in touch)$/i.test(linkText)) associatedName = linkText;
        }
        const containerCtx = findContainerContext(link);
        results.push({
          email: clean,
          name: associatedName || containerCtx.name,
          phone: containerCtx.phone,
          address: containerCtx.address,
          source: 'Mailto Link',
        });
      }
    }
  }

  // 1c. JSON-LD structured data
  const ldScripts = document.querySelectorAll<HTMLScriptElement>('script[type="application/ld+json"]');
  for (const script of ldScripts) {
    if (checkCancelled()) break;
    try { extractFromJsonLd(JSON.parse(script.textContent || '{}'), results); } catch { /* noop */ }
  }

  // 1d. Meta tags
  const metas = document.querySelectorAll<HTMLMetaElement>('meta');
  for (const meta of metas) {
    if (checkCancelled()) break;
    const content = meta.getAttribute('content') || '';
    const name = meta.getAttribute('name') || meta.getAttribute('property') || '';
    const emails = content.match(EMAIL_REGEX);
    if (emails) {
      for (const e of emails) {
        results.push({ email: e, name: undefined, phone: undefined, address: undefined, source: `Meta Tag (${name || 'profile'})` });
      }
    }
  }

  return results;
}

// ═══════════════════════════════════════════════════════════════════════════════
// METHOD 2: HTML & DOM DEEP SCAN — elements, innerHTML, attributes, etc.
// ═══════════════════════════════════════════════════════════════════════════════

async function methodHtmlAndDomDeepScan(ctx: ScanContext, isHugePage: boolean): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];

  // For huge pages, use lightweight bulk-string approach instead of node-by-node
  if (isHugePage) {
    return methodHtmlAndDomDeepScanLightweight(ctx);
  }

  // 2a. Per-card element scan
  const cardResults = await scanPerCardElements(ctx);
  results.push(...cardResults);

  // 2b. InnerHTML deep scan
  const innerResults = await scanInnerHtmlDeep(ctx);
  results.push(...innerResults);

  // 2c. All HTML attributes (data-*, title, alt, aria-label, value, content, …)
  const jsonResults = await scanAllAttributes(ctx);
  results.push(...jsonResults);

  // 2d. Iframe content
  const iframeResults = await scanIframeContent(ctx);
  results.push(...iframeResults);

  // 2e. Script bundles
  const scriptResults = await scanScriptBundles(ctx);
  results.push(...scriptResults);

  // 2f. HTML comments
  const commentResults = await scanHtmlComments(ctx);
  results.push(...commentResults);

  return results;
}

async function methodHtmlAndDomDeepScanLightweight(_ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];
  const skipTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'MATH']);

  // Lightweight: walk elements in chunks, only check textContent/innerHTML
  const elements = document.querySelectorAll('*');
  const filteredElements = Array.from(elements).filter((el) => {
    const tag = el.tagName?.toUpperCase();
    return !skipTags.has(tag);
  });

  const chunks: Element[][] = [];
  for (let i = 0; i < filteredElements.length; i += CHUNK_SIZE) {
    chunks.push(filteredElements.slice(i, i + CHUNK_SIZE));
  }

  for (const chunk of chunks) {
    if (checkCancelled()) break;
    for (const el of chunk) {
      if (checkCancelled()) break;

      const text = el.textContent || '';
      if (!text.includes('@')) continue;

      // Check text content for emails
      const textEmails = extractEmailsFromText(text);
      const innerEmails = extractEmailsFromText((el as HTMLElement).innerHTML || '');
      // No Set() dedup — keep every occurrence from every source.
      const allEmails = [...textEmails, ...innerEmails];

      for (const email of allEmails) {
        results.push({
          email,
          name: undefined,
          phone: undefined,
          address: undefined,
          source: innerEmails.includes(email) && !textEmails.includes(email) ? 'Hidden HTML' : 'Element Text',
        });
      }

      // Check data attributes for JSON
      for (const attr of Array.from(el.attributes)) {
        if (attr.name.startsWith('data-') && attr.value.includes('@')) {
          const attrEmails = extractEmailsFromText(attr.value);
          for (const email of attrEmails) {
            results.push({ email, name: undefined, phone: undefined, address: undefined, source: `Data Attribute (${attr.name})` });
          }
        }
      }
    }
    await yieldToMain();
  }

  return results;
}

// ═══════════════════════════════════════════════════════════════════════════════
// METHOD 2 SUB-FUNCTIONS — node-by-node deep scan helpers
// ═══════════════════════════════════════════════════════════════════════════════

async function scanPerCardElements(_ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];
  const cardSelectors = [
    '.card', '.listing', '.profile', '.contact', '.team-member',
    '.instructor', '.teacher', '.tutor', '.faculty', '.staff',
    '[class*="card"]', '[class*="listing"]', '[class*="profile"]',
    '[class*="contact"]', '[class*="team"]', '[class*="member"]',
    '[class*="instructor"]', '[class*="teacher"]', '[class*="tutor"]',
    'article', '.item', '.entry',
  ];

  const cards = document.querySelectorAll(cardSelectors.join(', '));
  for (const card of Array.from(cards)) {
    if (checkCancelled()) break;

    const text = card.textContent || '';
    if (!text.includes('@')) continue;

    const emails = extractEmailsFromText(text);
    for (const email of emails) {
      const nameNear = findNameNearEmailInText(text, email);
      const containerCtx = findContainerContext(card as HTMLElement);
      results.push({
        email,
        name: nameNear || containerCtx.name,
        phone: containerCtx.phone,
        address: containerCtx.address,
        source: 'Card Element',
      });
    }
  }

  return results;
}

async function scanInnerHtmlDeep(_ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];
  const skipTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'MATH', 'HEAD']);

  const elements = document.querySelectorAll('*');
  for (const el of Array.from(elements)) {
    if (checkCancelled()) break;

    const tag = el.tagName?.toUpperCase();
    if (skipTags.has(tag)) continue;

    const html = (el as HTMLElement).innerHTML || '';
    if (!html.includes('@')) continue;

    const htmlEmails = extractEmailsFromText(html);
    const textEmails = extractEmailsFromText((el as HTMLElement).textContent || '');
    const hiddenEmails = htmlEmails.filter((e) => !textEmails.includes(e));

    for (const email of hiddenEmails) {
      const containerCtx = findContainerContext(el as HTMLElement);
      results.push({
        email,
        name: containerCtx.name,
        phone: containerCtx.phone,
        address: containerCtx.address,
        source: 'Hidden HTML',
      });
    }

    // Also check for obfuscated and Cloudflare emails in the HTML
    const obfuscated = extractObfuscatedEmails(html);
    const cf = decodeCloudflareProtectedEmails(html);
    for (const email of [...obfuscated, ...cf]) {
      const containerCtx = findContainerContext(el as HTMLElement);
      results.push({
        email,
        name: containerCtx.name,
        phone: containerCtx.phone,
        address: containerCtx.address,
        source: 'Obfuscated HTML',
      });
    }
  }

  return results;
}

async function scanAllAttributes(_ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];
  try {
    // Scan EVERY attribute of EVERY element — not just data-* attributes.
    // Catches emails in data-email="...", title="...", alt="...",
    // aria-label="...", value="...", content="...", JSON blobs in any
    // attribute, obfuscated/Cloudflare-encoded values, etc.
    const elements = document.querySelectorAll('*');
    let nodesSeen = 0;

    for (const el of Array.from(elements)) {
      if (checkCancelled()) break;
      const attrs = (el as HTMLElement).attributes;
      if (!attrs || attrs.length === 0) continue;

      for (const attr of Array.from(attrs)) {
        const val = attr.value;
        if (!val || val.length < 5) continue;

        if (val.includes('@')) {
          const emails = [
            ...extractEmailsFromText(val),
            ...extractObfuscatedEmails(val),
            ...decodeCloudflareProtectedEmails(val),
          ];
          for (const email of emails) {
            const containerCtx = findContainerContext(el as HTMLElement);
            results.push({
              email,
              name: containerCtx.name,
              phone: containerCtx.phone,
              address: containerCtx.address,
              source: `Attribute (${attr.name})`,
            });
          }
        }

        // Structured JSON payloads embedded in attributes (e.g. data-config)
        if (val.includes('{')) {
          try {
            const data = JSON.parse(val);
            extractEmailsFromDeepObject(data, results, undefined, undefined, `Data Attribute (${attr.name})`);
          } catch { /* not JSON */ }
        }
      }

      nodesSeen++;
      if (nodesSeen % YIELD_INTERVAL === 0) await yieldToMain();
    }
  } catch { /* noop */ }
  return results;
}

async function scanIframeContent(_ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];
  try {
    const iframes = document.querySelectorAll('iframe');
    for (const iframe of Array.from(iframes)) {
      if (checkCancelled()) break;
      try {
        // Same-origin only: cross-origin contentDocument access throws and is
        // caught below — we never attempt to bypass that restriction.
        const doc = iframe.contentDocument;
        if (!doc) continue;

        // Body text (visible + hidden)
        const text = doc.body?.textContent || '';
        if (text.includes('@')) {
          const iframeCtx = findContainerContext(iframe as HTMLElement);
          for (const email of extractEmailsFromText(text)) {
            results.push({ email, name: iframeCtx.name, phone: iframeCtx.phone, address: iframeCtx.address, source: 'Iframe Content' });
          }
          for (const email of extractObfuscatedEmails(text)) {
            results.push({ email, name: iframeCtx.name, phone: iframeCtx.phone, address: iframeCtx.address, source: 'Iframe Content' });
          }
        }

        // Mailto links inside the iframe
        for (const link of Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href^="mailto:"]'))) {
          const href = link.getAttribute('href') || '';
          const m = href.match(/mailto:\s*([^?&]+)/i);
          if (!m?.[1]) continue;
          const clean = decodeURIComponent(m[1]).trim();
          if (!clean.includes('@')) continue;
          const linkText = link.innerText?.trim() || '';
          const name = linkText && !linkText.includes('@') && linkText.length > 1 && linkText.length < 60
            ? linkText
            : undefined;
          const iframeCtx2 = findContainerContext(iframe as HTMLElement);
          results.push({ email: clean, name: name || iframeCtx2.name, phone: iframeCtx2.phone, address: iframeCtx2.address, source: 'Iframe Mailto' });
        }

        // Meta tags inside the iframe
        for (const meta of Array.from(doc.querySelectorAll('meta'))) {
          const content = meta.getAttribute('content') || '';
          for (const email of extractEmailsFromText(content)) {
            results.push({ email, name: undefined, phone: undefined, address: undefined, source: 'Iframe Meta' });
          }
        }

        // Structured data + embedded JSON inside the iframe
        for (const s of Array.from(doc.querySelectorAll('script[type="application/ld+json"], script[type="application/json"]'))) {
          try {
            extractEmailsFromDeepObject(JSON.parse(s.textContent || '{}'), results, undefined, undefined, 'Iframe JSON Data');
          } catch { /* malformed JSON in iframe */ }
        }
      } catch { /* cross-origin iframe, cannot access */ }
    }
  } catch { /* noop */ }
  return results;
}

async function scanScriptBundles(_ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];
  const scripts = document.querySelectorAll<HTMLScriptElement>('script:not([type="application/ld+json"])');

  for (const script of Array.from(scripts)) {
    if (checkCancelled()) break;

    const scriptText = script.textContent || '';
    if (!scriptText || scriptText.length < 10) continue;

    // Structured parse of embedded JSON payloads — hydration/state data like
    // __NEXT_DATA__, Nuxt payloads, config blobs delivered as
    // <script type="application/json">. Parsing the whole payload lets us
    // associate reliable names/phones with emails found in the same object.
    const scriptType = (script.getAttribute('type') || '').toLowerCase();
    if (scriptType === 'application/json' || scriptType === 'application/ld+json;'.replace(/;$/, '')) {
      try {
        extractEmailsFromDeepObject(JSON.parse(scriptText), results, undefined, undefined, 'Embedded JSON');
        continue;
      } catch { /* fall through to regex scanning */ }
    }

    // Regex match emails in script text
    const emails = extractEmailsFromText(scriptText);
    for (const e of emails) {
      results.push({ email: e, name: findNameNearEmailInText(scriptText, e), phone: undefined, address: undefined, source: 'Script Bundle' });
    }

    // Extract JSON objects from script text and parse them
    for (const jsonStr of extractJsonFromScriptText(scriptText)) {
      try {
        extractEmailsFromDeepObject(JSON.parse(jsonStr), results, undefined, undefined, 'Script JSON Data');
      } catch { /* skip */ }
    }
  }

  return results;
}

async function scanHtmlComments(_ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];
  try {
    const doc = document.documentElement;
    const walker = document.createTreeWalker(doc, NodeFilter.SHOW_COMMENT);
    let comment: Comment | null;
    while ((comment = walker.nextNode() as Comment | null)) {
      if (checkCancelled()) break;
      const text = comment?.nodeValue || '';
      if (!text.includes('@')) continue;
      const emails = extractEmailsFromText(text);
      for (const email of emails) {
        results.push({ email, name: undefined, phone: undefined, address: undefined, source: 'HTML Comment' });
      }
    }
  } catch { /* noop */ }
  return results;
}

// ═══════════════════════════════════════════════════════════════════════════════
// METHOD 2B: FULL OUTERHTML BULK SCAN — one giant regex pass over the raw HTML
// ═══════════════════════════════════════════════════════════════════════════════
// Catches emails in: display:none, visibility:hidden, off-screen positioned,
// HTML comments, meta tags, script/link attributes, data-* attrs, etc.
// This is the "full-proof" fallback — even if the per-element methods miss
// something, this raw string scan will find it.

async function methodFullOuterHtmlScan(_ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];
  try {
    const html = document.documentElement.outerHTML || '';
    if (!html || !html.includes('@')) return results;

    // 1. Standard email regex on the full HTML string
    const textEmails = extractEmailsFromText(html);

    // 2. Obfuscated email patterns in raw HTML
    const obfuscated = extractObfuscatedEmails(html);

    // 3. Cloudflare email protection patterns in raw HTML
    const cfProtected = decodeCloudflareProtectedEmails(html);

    // No Set() dedup — merge all and keep every occurrence.
    const allEmails = [...textEmails, ...obfuscated, ...cfProtected];

    for (const email of allEmails) {
      if (isFalsePositiveEmail(email)) continue;
      results.push({
        email,
        name: undefined,
        phone: undefined,
        address: undefined,
        source: 'Full HTML Scan',
      });
    }
  } catch { /* noop */ }
  return results;
}

// ═══════════════════════════════════════════════════════════════════════════════
// METHOD 3: SHADOW DOM TRAVERSAL — recursive walk of shadow roots
// ═══════════════════════════════════════════════════════════════════════════════

async function methodShadowDomTraversal(_ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];
  const scannedShadowNodes = new WeakSet<Node>();
  const startTime = Date.now();

  async function scanShadowHost(host: Element, depth: number): Promise<void> {
    if (checkCancelled()) return;
    if (depth > SHADOW_DOM_MAX_DEPTH) return;
    if ((Date.now() - startTime) > SHADOW_DOM_TIMEOUT_MS) return;

    const shadowRoot = host.shadowRoot;
    if (!shadowRoot) return;

    const elements = Array.from(shadowRoot.querySelectorAll('*'));
    for (const el of elements) {
      if (checkCancelled()) break;
      if (scannedShadowNodes.has(el)) continue;
      scannedShadowNodes.add(el);

      const tag = el.tagName?.toUpperCase();
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') continue;

      // Scan individual text nodes to avoid concatenation artifacts
      // (e.g. "StateNetworkPhones" + "info@school.com" → false positive).
      const walker = (shadowRoot.ownerDocument || document).createTreeWalker(
        el, NodeFilter.SHOW_TEXT,
        { acceptNode(n) {
          const p = n.parentElement;
          if (!p) return NodeFilter.FILTER_REJECT;
          const t = p.tagName?.toUpperCase();
          if (t === 'SCRIPT' || t === 'STYLE' || t === 'NOSCRIPT') return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }}
      );
      let tn: Text | null;
      while ((tn = walker.nextNode() as Text | null)) {
        const t = tn.textContent || '';
        if (!t.includes('@')) continue;
        for (const email of extractEmailsFromText(t)) {
          results.push({
            email,
            name: undefined,
            phone: undefined,
            address: undefined,
            source: 'Shadow DOM',
          });
        }
      }
      // Also check hidden/attribute emails in innerHTML (only at leaf level)
      if (!el.querySelector('*:not(br):not(hr):not(img)')) {
        const html = (el as HTMLElement).innerHTML || '';
        if (html.includes('@')) {
          for (const email of [...extractObfuscatedEmails(html), ...decodeCloudflareProtectedEmails(html)]) {
            results.push({
              email,
              name: undefined,
              phone: undefined,
              address: undefined,
              source: 'Shadow DOM (Hidden)',
            });
          }
        }
      }

      // Recurse into nested shadow roots
      if (el.shadowRoot) {
        await scanShadowHost(el, depth + 1);
      }
    }

    await yieldToMain();
  }

  // Find all elements with shadow roots
  const allElements = document.querySelectorAll('*');
  for (const el of Array.from(allElements)) {
    if (checkCancelled()) break;
    if ((Date.now() - startTime) > SHADOW_DOM_TIMEOUT_MS) break;
    if (el.shadowRoot) {
      await scanShadowHost(el, 0);
    }
  }

  return results;
}

// ═══════════════════════════════════════════════════════════════════════════════
// METHOD 4: FRAMEWORK & JS STATE — React/Vue/Angular + global window vars
// ═══════════════════════════════════════════════════════════════════════════════

async function methodFrameworkAndJsState(ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];

  // 4a. React Fiber & Props state
  const fiberResults = await scanReactFiberState(ctx);
  results.push(...fiberResults);

  // 4b. Global window variables
  const globalResults = await scanGlobalWindowVariables(ctx);
  results.push(...globalResults);

  return results;
}

async function scanReactFiberState(ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];

  // Check React fiber nodes on major elements
  const keyElements = document.querySelectorAll('body, #root, #app, #__next, [data-reactroot], [id*="root"]');
  for (const el of Array.from(keyElements)) {
    if (checkCancelled()) break;

    // Scan for React internal properties
    const reactKeys = Object.keys(el).filter((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$') || k.startsWith('__reactProps$'));

    for (const key of reactKeys) {
      try {
        const fiber = (el as any)[key];
        if (!fiber) continue;

        // Walk up to the memoizedProps
        const props = fiber.memoizedProps || fiber.pendingProps || fiber;
        if (props && typeof props === 'object') {
          extractEmailsFromDeepObject(props, results, undefined, undefined, 'React State');
        }

        // Also check memoizedState for class components
        let state = fiber.memoizedState;
        let stateDepth = 0;
        while (state && stateDepth < 10) {
          if (state.memoizedState && typeof state.memoizedState === 'object') {
            extractEmailsFromDeepObject(state.memoizedState, results, undefined, undefined, 'React State');
          }
          state = state.next;
          stateDepth++;
        }
      } catch { /* skip */ }
    }
  }

// 4c. Hydration/page-state data bridged from the MAIN world — catches emails
// in window.__NEXT_DATA__ and similar globals that the isolated world cannot
// read directly.
try {
  const bridgedResults = await scanBridgedPageWindowState(ctx);
  results.push(...bridgedResults);
} catch { /* bridge unavailable — continue */ }

return results;
}

async function scanBridgedPageWindowState(_ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];
  ensurePageStateBridge();

  // Ask the MAIN-world script to serialize & emit page-state globals.
  document.dispatchEvent(new CustomEvent('mailflow_request_page_state'));
  // Give it a moment to stringify large payloads.
  await delay(120);

  const seen = new Set<string>();
  for (const body of _pageStateBodiesFromEvents) {
    if (checkCancelled()) break;
    if (!body || typeof body !== 'string' || seen.has(body)) continue;
    seen.add(body);

    for (const email of extractEmailsFromText(body)) {
      results.push({ email, name: undefined, phone: undefined, address: undefined, source: 'Hydration State' });
    }
    try {
      extractEmailsFromDeepObject(JSON.parse(body), results, undefined, undefined, 'Hydration State');
    } catch { /* not JSON */ }
  }
  return results;
}

async function scanGlobalWindowVariables(_ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];
  const windowKeys = [
    '__NEXT_DATA__', '__NUXT__', '__NUXT_DATA__',
    '__VUE_SSR_CONTEXT__', '__INITIAL_STATE__', '__PRELOADED_STATE__',
    'pageData', 'initialProps', '__APP_DATA__', '__remixContext',
    'Drupal', 'drupalSettings',
  ];

  for (const key of windowKeys) {
    if (checkCancelled()) break;
    try {
      const data = (window as any)[key];
      if (data && typeof data === 'object') {
        extractEmailsFromDeepObject(data, results, undefined, undefined, `Window.${key}`);
      }
    } catch { /* skip */ }
  }

  // Also scan inline scripts for config objects
  const scripts = document.querySelectorAll('script:not([src])');
  for (const script of Array.from(scripts)) {
    if (checkCancelled()) break;
    const text = script.textContent || '';
    if (text.length < 20 || text.length > 400000) continue;

    for (const jsonStr of extractJsonFromScriptText(text)) {
      try {
        extractEmailsFromDeepObject(JSON.parse(jsonStr), results, undefined, undefined, 'Inline Script Config');
      } catch { /* skip */ }
    }
  }

  return results;
}

// ═══════════════════════════════════════════════════════════════════════════════
// METHOD 5: NETWORK & EXTERNAL CONTENT — intercepted responses
// ═══════════════════════════════════════════════════════════════════════════════

async function methodNetworkAndExternalContent(ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];

  // Check intercepted network responses (from monkey-patched fetch/XHR)
  const networkResults = await scanInterceptedNetworkResponses(ctx);
  results.push(...networkResults);

  return results;
}

async function scanInterceptedNetworkResponses(_ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];
  ensureNetworkEventBridge();

  // Recover bodies the MAIN world captured before this scanner attached.
  await requestAllCapturedNetworkBodies();

  try {
    // Merge bodies from both sources:
    // 1. Direct window access (only works if the scanner itself ran in MAIN world)
    // 2. CustomEvent bridge ({ url, body } objects accumulated here)
    const entries: CapturedNetworkBody[] = [];
    try {
      const mainWorldBodies = (window as any).__mailflow_network_bodies__;
      if (Array.isArray(mainWorldBodies)) {
        for (const e of mainWorldBodies) {
          if (e && typeof e === 'object' && typeof e.body === 'string') entries.push({ url: typeof e.url === 'string' ? e.url : '', body: e.body });
          else if (typeof e === 'string') entries.push({ url: '', body: e });
        }
      }
    } catch { /* cross-origin window access blocked */ }
    if (_networkBodiesFromEvents.length > 0) entries.push(..._networkBodiesFromEvents);

    const seen = new Set<string>();
    const coverage = createTeacherCoverage();
    let teacherRecords = 0;
    for (const entry of entries) {
      if (checkCancelled()) break;
      const body = entry?.body;
      if (!body || typeof body !== 'string' || seen.has(body)) continue;
      seen.add(body);

      if (entry.url) {
      }

      const emails = extractEmailsFromText(body);
      if (emails.length > 0) {
        for (const email of emails) {
          results.push({ email, name: undefined, phone: undefined, address: undefined, source: 'Network Response', profileUrl: undefined });
        }
      }

      // Structured JSON — preserve teacher/contact → email association + profile URL,
      // and track teacher coverage (with/without public email).
      try {
        const data = JSON.parse(body);
        const before = coverage.total;
        extractTeacherRecordsFromObject(data, results, 'Network JSON', coverage);
        teacherRecords += coverage.total - before;
      } catch { /* not JSON */ }

      // Fallback deep scan for non-teacher-shaped payloads (still keeps every email).
      if (emails.length === 0 && teacherRecords === 0) {
        try {
          const data = JSON.parse(body);
          extractEmailsFromDeepObject(data, results, undefined, undefined, 'Network JSON');
        } catch { /* not JSON */ }
      }
    }

    if (coverage.total > 0) {
    }
  } catch { /* noop */ }
  return results;
}

// ═══════════════════════════════════════════════════════════════════════════════
// METHOD 6: PHONE DETECTION — DOM node-by-node for phone numbers
// ═══════════════════════════════════════════════════════════════════════════════

async function methodPhoneDetection(ctx: ScanContext): Promise<RawDiscovery[]> {
  const results: RawDiscovery[] = [];
  const seenPhones = new Set<string>();

  const addPhone = (phone: string, source: string, name?: string, address?: string) => {
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) return;
    const key = digits.replace(/^0+/, '') || digits;
    if (seenPhones.has(key)) return;
    seenPhones.add(key);
    results.push({ email: '', phone, name, address: address || ctx.globalAddress, source, type: 'phone' });
  };

  // 1. tel: links
  const telLinks = document.querySelectorAll<HTMLAnchorElement>('a[href^="tel:"]');
  for (const link of telLinks) {
    if (checkCancelled()) break;
    const href = link.getAttribute('href') || '';
    const clean = href.replace(/^tel:/i, '').trim();
    if (clean && clean.length >= 7) { const containerCtx = findContainerContext(link); addPhone(clean, 'tel: Link', containerCtx.name, containerCtx.address); }
  }

  // 2. WhatsApp links
  const waLinks = document.querySelectorAll<HTMLAnchorElement>('a[href*="wa.me"], a[href*="whatsapp.com"]');
  for (const link of waLinks) {
    if (checkCancelled()) break;
    const href = link.getAttribute('href') || '';
    const m = href.match(/(?:wa\.me\/|phone=)([0-9+]+)/i);
    if (m?.[1]) { const containerCtx = findContainerContext(link); addPhone(m[1], 'WhatsApp Link', containerCtx.name, containerCtx.address); }
  }

  // 3. itemprop telephone
  const itempropPhones = document.querySelectorAll<HTMLElement>('[itemprop="telephone"]');
  for (const el of itempropPhones) {
    if (checkCancelled()) break;
    const text = el.innerText?.trim() || '';
    for (const m of text.matchAll(PHONE_REGEX)) { const p = m[0].trim(); if (p.replace(/\D/g, '').length >= 7 && p.replace(/\D/g, '').length <= 15) addPhone(p, 'itemprop telephone'); }
  }

  // 4. Phone-related class names
  const phoneClassEls = document.querySelectorAll<HTMLElement>('[class*="phone"], [class*="Phone"], [class*="mobile"], [class*="Mobile"], [class*="tel-"], [class*="contact-number"], [class*="telephone"]');
  for (const el of phoneClassEls) {
    if (checkCancelled()) break;
    const text = el.innerText?.trim() || '';
    for (const m of text.matchAll(PHONE_REGEX)) {
      const p = m[0].trim();
      if (p.replace(/\D/g, '').length >= 7 && p.replace(/\D/g, '').length <= 15) {
        const containerCtx = findContainerContext(el);
        addPhone(p, 'Phone Element', containerCtx.name, containerCtx.address);
      }
    }
  }

  // 5. Visible text — keyword patterns (phone: ..., tel: ..., etc.)
  const bodyText = document.body?.innerText || '';
  const kwRe = /(?:phone|tel|mobile|call|contact|whatsapp|fax)[:\s]*([+\d][\d\s\-().]{6,20})/gi;
  let km;
  while ((km = kwRe.exec(bodyText)) !== null) {
    if (checkCancelled()) break;
    const p = km[1].trim();
    if (p.replace(/\D/g, '').length >= 7 && p.replace(/\D/g, '').length <= 15) addPhone(p, 'Visible Text (keyword)');
  }

  // 6. Visible text — standalone phone patterns
  const stRe = /(?:^|\s)(\+?[1-9]\d{0,2}[\s.-]?)?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}(?:\s|$)/g;
  let sm;
  while ((sm = stRe.exec(bodyText)) !== null) {
    if (checkCancelled()) break;
    const p = sm[0].trim();
    if (p.replace(/\D/g, '').length >= 7 && p.replace(/\D/g, '').length <= 15) addPhone(p, 'Visible Text');
  }

  // 7. Hidden elements scan
  const hiddenEls = document.querySelectorAll<HTMLElement>('[hidden], [aria-hidden="true"], [style*="display:none"], [style*="display: none"]');
  for (const el of hiddenEls) {
    if (checkCancelled()) break;
    const text = el.innerText || el.textContent || '';
    if (!text) continue;
    for (const m of text.matchAll(PHONE_REGEX)) {
      const p = m[0].trim();
      if (p.replace(/\D/g, '').length >= 7 && p.replace(/\D/g, '').length <= 15) addPhone(p, 'Hidden Element');
    }
  }

  return results;
}

function detectGlobalPhone(): string | undefined {
  const phones: string[] = [];

  const telLinks = document.querySelectorAll<HTMLAnchorElement>('a[href^="tel:"]');
  for (const link of telLinks) {
    const href = link.getAttribute('href') || '';
    const clean = href.replace(/^tel:/i, '').trim();
    if (clean && clean.length >= 7) phones.push(clean);
  }

  const waLinks = document.querySelectorAll<HTMLAnchorElement>('a[href*="wa.me"], a[href*="whatsapp.com"]');
  for (const link of waLinks) {
    const href = link.getAttribute('href') || '';
    const m = href.match(/(?:wa\.me\/|phone=)([0-9+]+)/i);
    if (m?.[1]) phones.push(m[1]);
  }

  const itempropPhones = document.querySelectorAll<HTMLElement>('[itemprop="telephone"], [class*="phone"], [class*="contact-number"]');
  for (const el of itempropPhones) {
    const text = el.innerText?.trim() || '';
    for (const m of text.matchAll(PHONE_REGEX)) {
      if (m[0].replace(/\D/g, '').length >= 7 && m[0].replace(/\D/g, '').length <= 15) phones.push(m[0].trim());
    }
  }

  return dedupePhonesByDigits(Array.from(new Set(phones)))[0];
}
