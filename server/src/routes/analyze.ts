import { Router, Request, Response } from 'express';
import { z } from 'zod';

/**
 * MailFlow Deep Scan API
 *
 * Server-side analyzer: fetches any URL and extracts every hidden or visible
 * email, name, phone number and address from the raw HTML source — including
 * obfuscated ("name [at] domain dot com"), entity-encoded (&#64;),
 * Cloudflare-protected (email-protection), noscript tags, data-* attributes,
 * inline scripts, framework data stores, and per-card/profile elements.
 *
 *   GET  /api/analyze?url=https://example.com
 *   POST /api/analyze { "url": "https://example.com" }
 */

export const analyzeRouter = Router();

const AnalyzeQuerySchema = z.object({
  url: z.string().url({ message: 'Invalid URL format' }),
});

const MAX_HTML_BYTES = 3 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15000;

interface ContactRecord {
  email: string;
  name?: string;
  phone?: string;
  address?: string;
  sources: string[];
}

// ---------------------------------------------------------------------------
// Helpers: decoding & text extraction
// ---------------------------------------------------------------------------

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => safeFromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => safeFromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}

function safeFromCodePoint(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return '';
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
}

function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, ' ');
}

function htmlToText(html: string): string {
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  return decodeHtmlEntities(stripTags(withoutScripts)).replace(/[ \t\r\n]+/g, ' ');
}

function isValidEmail(email: string): boolean {
  return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email);
}

function isJunkEmail(email: string): boolean {
  const junkDomains = ['example.com', 'example.org', 'domain.com', 'yourdomain.com', 'email.com', 'sentry.io', 'wixpress.com'];
  const junkLocalParts = ['username', 'user', 'test', 'john.doe', 'jane.doe', 'name@example', 'youremail'];
  const [local, domain] = email.toLowerCase().split('@');
  if (!domain) return true;
  if (junkDomains.some((d) => domain === d || domain.endsWith(`.${d}`))) return true;
  if (/\.(png|jpe?g|gif|webp|svg|js|css|woff2?)$/i.test(domain)) return true;
  return junkLocalParts.includes(local);
}

function normalizePhone(raw: string): string | undefined {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return undefined;
  return trimmed;
}

function decodeCfEmailHex(hex: string): string | undefined {
  if (!hex || hex.length < 4 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return undefined;
  const key = parseInt(hex.slice(0, 2), 16);
  let out = '';
  for (let i = 2; i < hex.length; i += 2) {
    out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Extractors
// ---------------------------------------------------------------------------

interface RawFindings {
  emails: Map<string, ContactRecord>;
  phones: Set<string>;
  addresses: Set<string>;
}

function addEmail(findings: RawFindings, email: string, meta: { name?: string; phone?: string; address?: string; source: string }): void {
  const normalized = email.trim().toLowerCase().replace(/[.,;:>)]+$/, '').replace(/^[(<]+/, '');
  if (!isValidEmail(normalized) || isJunkEmail(normalized)) return;

  const existing = findings.emails.get(normalized);
  if (!existing) {
    findings.emails.set(normalized, {
      email: normalized,
      name: meta.name,
      phone: meta.phone,
      address: meta.address,
      sources: [meta.source],
    });
  } else {
    if (!existing.name && meta.name) existing.name = meta.name;
    if (!existing.phone && meta.phone) existing.phone = meta.phone;
    if (!existing.address && meta.address) existing.address = meta.address;
    if (!existing.sources.includes(meta.source)) existing.sources.push(meta.source);
  }
}

function extractFromJsonLd(obj: unknown, findings: RawFindings): void {
  if (!obj || typeof obj !== 'object') return;

  if (Array.isArray(obj)) {
    obj.forEach((item) => extractFromJsonLd(item, findings));
    return;
  }

  const node = obj as Record<string, unknown>;

  const name =
    typeof node.name === 'string'
      ? node.name
      : typeof node.legalName === 'string'
        ? node.legalName
        : typeof node.givenName === 'string' && typeof node.familyName === 'string'
          ? `${node.givenName} ${node.familyName}`
          : undefined;

  const phone =
    typeof node.telephone === 'string'
      ? node.telephone
      : node.contactPoint && typeof node.contactPoint === 'object' && typeof (node.contactPoint as Record<string, unknown>).telephone === 'string'
        ? (node.contactPoint as Record<string, unknown>).telephone as string
        : undefined;

  let address: string | undefined;
  const addrNode = node.address;
  if (typeof addrNode === 'string') {
    address = addrNode;
  } else if (addrNode && typeof addrNode === 'object') {
    const a = addrNode as Record<string, unknown>;
    const parts = [
      typeof a.streetAddress === 'string' ? a.streetAddress : undefined,
      typeof a.addressLocality === 'string' ? a.addressLocality : undefined,
      typeof a.addressRegion === 'string' ? a.addressRegion : undefined,
      typeof a.postalCode === 'string' ? a.postalCode : undefined,
      typeof a.addressCountry === 'string' ? a.addressCountry : undefined,
    ].filter(Boolean) as string[];
    if (parts.length > 0) address = parts.join(', ');
  }

  if (typeof phone === 'string') {
    const normalizedPhone = normalizePhone(phone);
    if (normalizedPhone) findings.phones.add(normalizedPhone);
  }
  if (address && address.length >= 3 && address.length < 200) findings.addresses.add(address.trim());

  if (typeof node.email === 'string') {
    addEmail(findings, node.email.replace(/^mailto:/i, '').trim(), { name, phone, address, source: 'Schema JSON-LD' });
  }

  for (const key of Object.keys(node)) {
    const value = node[key];
    if (value && typeof value === 'object') extractFromJsonLd(value, findings);
  }
}

/**
 * Recursively extract emails from a deep JavaScript object/JSON structure.
 */
function extractEmailsFromDeepObject(
  obj: any,
  findings: RawFindings,
  fallbackPhone: string | undefined,
  fallbackAddress: string | undefined,
  source: string,
  depth = 0
): void {
  if (depth > 10 || !obj || typeof obj !== 'object') return;

  if (Array.isArray(obj)) {
    for (const item of obj) {
      extractEmailsFromDeepObject(item, findings, fallbackPhone, fallbackAddress, source, depth + 1);
    }
    return;
  }

  const emailKeys = ['email', 'mail', 'emailAddress', 'email_address', 'contactEmail', 'contact_email'];
  const nameKeys = ['name', 'fullName', 'full_name', 'displayName', 'display_name', 'userName', 'user_name', 'title', 'teacherName', 'tutorName'];
  const phoneKeys = ['phone', 'telephone', 'mobile', 'phoneNumber', 'phone_number', 'contactNumber', 'contact_number'];
  const addressKeys = ['address', 'location', 'city', 'country', 'streetAddress', 'street_address'];

  let foundName: string | undefined;
  let foundPhone: string | undefined;
  let foundAddress: string | undefined;

  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (typeof val !== 'string') continue;

    const lowerKey = key.toLowerCase();

    // Check for email
    if (emailKeys.some((ek) => lowerKey.includes(ek)) || (val.includes('@') && /\.[a-z]{2,}$/.test(val))) {
      const emails = val.match(EMAIL_REGEX) || [];
      for (const email of emails) {
        addEmail(findings, email, {
          name: foundName,
          phone: foundPhone || fallbackPhone,
          address: foundAddress || fallbackAddress,
          source,
        });
      }
    }

    // Check for name
    if (!foundName && nameKeys.some((nk) => lowerKey.includes(nk))) {
      if (val.length > 1 && val.length < 80 && !val.includes('@') && !/\d{5,}/.test(val)) {
        foundName = val;
      }
    }

    // Check for phone
    if (!foundPhone && phoneKeys.some((pk) => lowerKey.includes(pk))) {
      if (val.length >= 7 && val.length <= 20) {
        foundPhone = val;
      }
    }

    // Check for address
    if (!foundAddress && addressKeys.some((ak) => lowerKey.includes(ak))) {
      if (val.length > 3 && val.length < 150 && !val.includes('@')) {
        foundAddress = val;
      }
    }
  }

  // Recurse into nested objects
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (val && typeof val === 'object') {
      extractEmailsFromDeepObject(val, findings, foundPhone || fallbackPhone, foundAddress || fallbackAddress, source, depth + 1);
    }
  }
}

async function fetchPageHtml(url: string): Promise<{ html: string; finalUrl: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 MailFlowBot/1.1',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9,bn;q=0.8',
      },
    });

    if (!res.ok) {
      throw new Error(`Target responded with HTTP ${res.status}`);
    }

    const reader = res.body?.getReader();
    if (!reader) {
      const text = await res.text();
      return { html: text.slice(0, MAX_HTML_BYTES), finalUrl: res.url || url };
    }

    const decoder = new TextDecoder('utf-8');
    let html = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      html += decoder.decode(value, { stream: true });
      if (html.length > MAX_HTML_BYTES) {
        await reader.cancel();
        break;
      }
    }
    return { html: html.slice(0, MAX_HTML_BYTES), finalUrl: res.url || url };
  } finally {
    clearTimeout(timeout);
  }
}

// ---------------------------------------------------------------------------
// Core analyzer
// ---------------------------------------------------------------------------

interface AnalyzeResult {
  url: string;
  title: string;
  scannedAt: string;
  counts: { emails: number; names: number; phones: number; addresses: number };
  emails: ContactRecord[];
  names: string[];
  phones: string[];
  addresses: string[];
}

export function analyzeHtml(html: string, pageUrl: string): AnalyzeResult {
  const findings: RawFindings = {
    emails: new Map(),
    phones: new Set(),
    addresses: new Set(),
  };

  const fullText = htmlToText(html);
  const rawLowerHtml = html;

  // --- Page title -----------------------------------------------------------
  const titleMatch = rawLowerHtml.match(/<title[^>]*>([\s\S]{0,300}?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : '';

  // --- Global phone candidates ----------------------------------------------
  const telMatches = Array.from(rawLowerHtml.matchAll(/href=["']tel:([^"']+)["']/gi));
  for (const m of telMatches) {
    const phone = normalizePhone(decodeHtmlEntities(m[1]));
    if (phone) findings.phones.add(phone);
  }

  const waMatches = Array.from(rawLowerHtml.matchAll(/(?:wa\.me\/|whatsapp\.com\/send\?(?:[^"'>]*&)?phone=)([0-9+]{7,15})/gi));
  for (const m of waMatches) {
    const phone = normalizePhone(m[1]);
    if (phone) findings.phones.add(phone);
  }

  const itempropPhones = Array.from(
    rawLowerHtml.matchAll(/itemprop=["']telephone["'][^>]*>([\s\S]{0,120}?)</gi)
  );
  for (const m of itempropPhones) {
    const phone = normalizePhone(stripTags(m[1]));
    if (phone) findings.phones.add(phone);
  }

  // Generic phone regex on rendered text (validated by digit count)
  const genericPhoneRegex = /(?:\+\d{1,3}[-.\s]?)?(?:\(\d{2,4}\)|\d{2,4})[-.\s]\d{3,4}[-.\s]?\d{3,4}/g;
  for (const m of fullText.match(genericPhoneRegex) || []) {
    const phone = normalizePhone(m);
    if (phone) findings.phones.add(phone);
  }
  const primaryPhone = Array.from(findings.phones)[0];

  // --- Global address candidates ---------------------------------------------
  const addressTagMatches = Array.from(rawLowerHtml.matchAll(/<address[^>]*>([\s\S]{0,400}?)<\/address>/gi));
  for (const m of addressTagMatches) {
    const text = decodeHtmlEntities(stripTags(m[1])).replace(/\s+/g, ' ').trim();
    if (text.length >= 3 && text.length < 200 && !text.includes('@')) findings.addresses.add(text);
  }

  const itempropAddr = rawLowerHtml.match(/itemprop=["']address["'][^>]*>([\s\S]{0,400}?)</i);
  if (itempropAddr) {
    const text = decodeHtmlEntities(stripTags(itempropAddr[1])).replace(/\s+/g, ' ').trim();
    if (text.length >= 3 && text.length < 200) findings.addresses.add(text);
  }

  for (const metaKey of ['geo.placename', 'og:street-address', 'business:contact_data:street_address', 'business:contact_data:locality']) {
    const metaMatch = rawLowerHtml.match(new RegExp(`<meta[^>]+(?:name|property)=["']${metaKey.replace(/[:.]/g, '\\$&')}["'][^>]+content=["']([^"']{2,200})["']`, 'i'));
    if (metaMatch) findings.addresses.add(decodeHtmlEntities(metaMatch[1]).trim());
  }

  const primaryAddress = Array.from(findings.addresses)[0];

  // --- JSON-LD structured data -------------------------------------------------
  const jsonLdBodies = Array.from(rawLowerHtml.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi));
  for (const body of jsonLdBodies) {
    try {
      const parsed = JSON.parse(body[1].trim());
      extractFromJsonLd(parsed, findings);
    } catch {
      /* malformed JSON-LD — ignore */
    }
  }

  // --- mailto: links with link-text name resolution ----------------------------
  const mailtoMatches = Array.from(rawLowerHtml.matchAll(/<a[^>]+href=["']mailto:\s*([^"'?&>]+)[^"']*["'][^>]*>([\s\S]{0,200}?)<\/a>/gi));
  for (const m of mailtoMatches) {
    const email = decodeHtmlEntities(m[1]).trim();
    const linkText = decodeHtmlEntities(stripTags(m[2] || '')).replace(/\s+/g, ' ').trim();
    let name: string | undefined;
    if (linkText && !linkText.includes('@') && linkText.length > 1 && linkText.length < 60 && !/^(email|contact|here|mail|send|write|us|support|get in touch)$/i.test(linkText)) {
      name = linkText;
    }
    addEmail(findings, email, { name, phone: primaryPhone, address: primaryAddress, source: 'Mailto Link' });
  }

  // --- "Name <email>" signature patterns ----------------------------------------
  const sigMatches = Array.from(fullText.matchAll(/([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,3})\s*<\s*([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\s*>/g));
  for (const m of sigMatches) {
    addEmail(findings, m[2], { name: m[1].trim(), phone: primaryPhone, address: primaryAddress, source: 'Signature Pattern' });
  }

  // --- Meta tags ------------------------------------------------------------------
  for (const metaContent of Array.from(rawLowerHtml.matchAll(/<meta[^>]+content=["']([^"']{0,500})["'][^>]*>/gi))) {
    const tag = metaContent[0];
    if (!/@/.test(metaContent[1])) continue;
    const isAuthorish = /(?:name|property)=["'](author|article:author|og:email|twitter:creator|reply-to)["']/i.test(tag);
    for (const email of metaContent[1].match(EMAIL_REGEX) || []) {
      addEmail(findings, email, { phone: primaryPhone, address: primaryAddress, source: isAuthorish ? 'Meta Author Tag' : 'Meta Tag' });
    }
  }

  // --- Plain-text & hidden emails from full rendered text ---------------------------
  for (const email of fullText.match(EMAIL_REGEX) || []) {
    addEmail(findings, email, { phone: primaryPhone, address: primaryAddress, source: 'Page Content' });
  }

  // Emails embedded in attributes / scripts of the RAW source (often hidden UI data)
  for (const email of decodeHtmlEntities(rawLowerHtml).match(EMAIL_REGEX) || []) {
    addEmail(findings, email, { phone: primaryPhone, address: primaryAddress, source: 'Raw Source' });
  }

  // --- Obfuscated emails --------------------------------------------------------------
  const obfuscatedRegex = /([a-zA-Z0-9._%+-]+)\s*(?:\[at\]|\(at\)|\s+at\s+|&#64;|%40)\s*([a-zA-Z0-9.-]+)\s*(?:\[dot\]|\(dot\)|\s+dot\s+|\.)\s*([a-zA-Z]{2,10})/gi;
  for (const m of fullText.match(obfuscatedRegex) || []) {
    const rebuilt = m
      .replace(/\s*(?:\[at\]|\(at\)|\s+at\s+|&#64;|%40)\s*/gi, '@')
      .replace(/\s*(?:\[dot\]|\(dot\)|\s+dot\s+)\s*/gi, '.');
    addEmail(findings, rebuilt, { phone: primaryPhone, address: primaryAddress, source: 'De-obfuscated Text' });
  }

  // --- Cloudflare protected emails -------------------------------------------------------
  const cfRegex = /data-cfemail=["']([0-9a-fA-F]+)["']|\/cdn-cgi\/l\/email-protection#([0-9a-fA-F]+)/gi;
  for (const m of rawLowerHtml.match(cfRegex) || []) {
    const attrMatch = m.match(/data-cfemail=["']([0-9a-fA-F]+)["']/i);
    const linkMatch = m.match(/#([0-9a-fA-F]+)$/);
    const cleanHex = attrMatch?.[1] || linkMatch?.[1] || '';
    const decoded = decodeCfEmailHex(cleanHex);
    if (decoded) {
      addEmail(findings, decoded, { phone: primaryPhone, address: primaryAddress, source: 'Cloudflare Decoded' });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // NEW DEEP SCANNING METHODS (server-side)
  // ═══════════════════════════════════════════════════════════════════════════

  // --- Scan inline <script> tags for emails in JS code -------------------------
  const scriptBodies = Array.from(rawLowerHtml.matchAll(/<script(?![^>]*type=["']application\/ld\+json["'])[^>]*>([\s\S]*?)<\/script>/gi));
  for (const script of scriptBodies) {
    const scriptText = script[1] || '';
    if (!scriptText || scriptText.length < 10) continue;

    // Extract emails directly from script text
    for (const email of scriptText.match(EMAIL_REGEX) || []) {
      addEmail(findings, email, { phone: primaryPhone, address: primaryAddress, source: 'Inline Script' });
    }

    // Try to parse JSON assignments in scripts
    const jsonAssignRegex = /(?:var|let|const)\s+\w+\s*=\s*(\{[\s\S]{20,}?\});/g;
    let jsonMatch;
    while ((jsonMatch = jsonAssignRegex.exec(scriptText)) !== null) {
      try {
        const parsed = JSON.parse(jsonMatch[1]);
        extractEmailsFromDeepObject(parsed, findings, primaryPhone, primaryAddress, 'Script JSON Data');
      } catch {
        // Not valid JSON
      }
    }
  }

  // --- Scan noscript tags ------------------------------------------------------
  const noscriptBodies = Array.from(rawLowerHtml.matchAll(/<noscript[^>]*>([\s\S]*?)<\/noscript>/gi));
  for (const noscript of noscriptBodies) {
    const noscriptContent = noscript[1] || '';
    if (!noscriptContent) continue;

    for (const email of noscriptContent.match(EMAIL_REGEX) || []) {
      addEmail(findings, email, { phone: primaryPhone, address: primaryAddress, source: 'Noscript Tag' });
    }
  }

  // --- Scan data-* attributes with JSON data -----------------------------------
  const dataAttrRegex = /data-([a-zA-Z_-]+)=["'](\{[^"']{20,}\})["']/g;
  let dataMatch;
  while ((dataMatch = dataAttrRegex.exec(rawLowerHtml)) !== null) {
    try {
      const parsed = JSON.parse(dataMatch[2]);
      extractEmailsFromDeepObject(parsed, findings, primaryPhone, primaryAddress, `Data Attribute (data-${dataMatch[1]})`);
    } catch {
      // Not valid JSON, try raw extraction
      for (const email of dataMatch[2].match(EMAIL_REGEX) || []) {
        addEmail(findings, email, { phone: primaryPhone, address: primaryAddress, source: `Data Attribute (data-${dataMatch[1]})` });
      }
    }
  }

  // Also scan all data-* attributes for plain email patterns
  const allDataAttrRegex = /data-[a-zA-Z_-]+=["']([^"']*@[^"']{5,})["']/g;
  let plainDataMatch;
  while ((plainDataMatch = allDataAttrRegex.exec(rawLowerHtml)) !== null) {
    for (const email of plainDataMatch[1].match(EMAIL_REGEX) || []) {
      addEmail(findings, email, { phone: primaryPhone, address: primaryAddress, source: 'Data Attribute' });
    }
  }

  // --- Scan card/profile elements (repeated structures) -----------------------
  // Detect common card patterns and extract emails from each
  const cardPatterns = [
    /<div[^>]*class=["'][^"']*(?:card|Card|profile|Profile|teacher|Teacher|instructor|Instructor|tutor|Tutor|member|Member|user|User|contact|Contact)[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi,
    /<article[^>]*>([\s\S]*?)<\/article>/gi,
  ];

  const cardEmails = new Set<string>();
  for (const pattern of cardPatterns) {
    let cardMatch;
    while ((cardMatch = pattern.exec(rawLowerHtml)) !== null) {
      const cardHtml = cardMatch[1] || '';
      for (const email of cardHtml.match(EMAIL_REGEX) || []) {
        if (!cardEmails.has(email.toLowerCase())) {
          cardEmails.add(email.toLowerCase());
          addEmail(findings, email, { phone: primaryPhone, address: primaryAddress, source: 'Card Element' });
        }
      }
    }
  }

  // --- Scan framework data stores (Next.js __NEXT_DATA__, Nuxt, etc.) ----------
  const frameworkPatterns = [
    /window\.__NEXT_DATA__\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/gi,
    /window\.__NUXT__\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/gi,
    /window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/gi,
    /window\.__APP_DATA__\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/gi,
  ];

  for (const pattern of frameworkPatterns) {
    let fwMatch;
    while ((fwMatch = pattern.exec(rawLowerHtml)) !== null) {
      try {
        const parsed = JSON.parse(fwMatch[1]);
        extractEmailsFromDeepObject(parsed, findings, primaryPhone, primaryAddress, 'Framework Data Store');
      } catch {
        // Not valid JSON, try raw extraction
        for (const email of fwMatch[1].match(EMAIL_REGEX) || []) {
          addEmail(findings, email, { phone: primaryPhone, address: primaryAddress, source: 'Framework Data Store' });
        }
      }
    }
  }

  // --- Scan inline JSON in HTML attributes (e.g., onclick="..." data="...") ---
  const inlineJsonRegex = /["'](\{[^"']{50,}?\})["']/g;
  let inlineMatch;
  let inlineCount = 0;
  while ((inlineMatch = inlineJsonRegex.exec(rawLowerHtml)) !== null && inlineCount < 100) {
    inlineCount++;
    try {
      const parsed = JSON.parse(inlineMatch[1]);
      extractEmailsFromDeepObject(parsed, findings, primaryPhone, primaryAddress, 'Inline JSON');
    } catch {
      // Not valid JSON
    }
  }

  // --- Assemble result ----------------------------------------------------------------------
  const emails = Array.from(findings.emails.values()).map((c) => ({
    ...c,
    name: c.name?.trim() || undefined,
    phone: c.phone?.trim() || undefined,
    address: c.address?.trim() || undefined,
  }));

  const names = uniqueStrings(emails.map((e) => e.name).filter(Boolean) as string[]);

  const dedupedPhones = uniquePhones(findings.phones);

  return {
    url: pageUrl,
    title,
    scannedAt: new Date().toISOString(),
    counts: {
      emails: emails.length,
      names: names.length,
      phones: dedupedPhones.length,
      addresses: findings.addresses.size,
    },
    emails,
    names,
    phones: dedupedPhones,
    addresses: Array.from(findings.addresses),
  };
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values.map((v) => v.trim()).filter(Boolean)));
}

function uniquePhones(values: Iterable<string>): string[] {
  const byDigits = new Map<string, string>();
  for (const raw of values) {
    const digits = raw.replace(/\D/g, '').replace(/^0+/, '') || raw;
    const existing = byDigits.get(digits);
    if (!existing) {
      byDigits.set(digits, raw);
    } else if (raw.trim().startsWith('+') && !existing.startsWith('+')) {
      byDigits.set(digits, raw);
    }
  }
  const entries = Array.from(byDigits.entries());
  return entries
    .filter(([digits]) => !entries.some(([otherDigits]) => otherDigits !== digits && otherDigits.includes(digits)))
    .map(([, value]) => value);
}

// ---------------------------------------------------------------------------
// Route handlers
// ---------------------------------------------------------------------------

async function handleAnalyze(req: Request, res: Response, requestedUrl: string | undefined): Promise<void> {
  const parseResult = AnalyzeQuerySchema.safeParse({ url: requestedUrl });

  if (!parseResult.success) {
    res.status(400).json({
      success: false,
      error: 'Invalid or missing URL',
      details: parseResult.error.errors,
    });
    return;
  }

  let targetUrl: URL;
  try {
    targetUrl = new URL(parseResult.data.url);
  } catch {
    res.status(400).json({ success: false, error: 'Invalid URL format' });
    return;
  }

  if (!/^https?:$/.test(targetUrl.protocol)) {
    res.status(400).json({ success: false, error: 'Only http(s) URLs are supported' });
    return;
  }

  try {
    const { html, finalUrl } = await fetchPageHtml(targetUrl.toString());
    const result = analyzeHtml(html, finalUrl);

    persistAnalyzedScan(result).catch(() => {});

    res.status(200).json({ success: true, data: result });
  } catch (err: any) {
    const reason = err?.name === 'AbortError' ? 'Request timed out after 15s' : err?.message || 'Failed to fetch target URL';
    res.status(502).json({ success: false, error: `Deep scan failed: ${reason}`, url: parseResult.data.url });
  }
}

analyzeRouter.get('/', async (req: Request, res: Response): Promise<void> => {
  await handleAnalyze(req, res, typeof req.query.url === 'string' ? req.query.url : undefined);
});

analyzeRouter.post('/', async (req: Request, res: Response): Promise<void> => {
  await handleAnalyze(req, res, typeof req.body?.url === 'string' ? req.body.url : undefined);
});

async function persistAnalyzedScan(result: AnalyzeResult): Promise<void> {
  const { prisma } = await import('../db/prisma');
  await prisma.scan.create({
    data: {
      url: result.url,
      pageTitle: result.title || null,
      emailCount: result.emails.length,
      results: {
        create: result.emails.map((c) => ({
          email: c.email,
          name: c.name || null,
        })),
      },
    },
  });
}