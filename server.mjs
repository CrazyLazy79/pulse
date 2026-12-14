#!/usr/bin/env node
/**
 * Pulse — a zero-dependency news aggregator.
 *
 * Fetches every publisher RSS/Atom feed in parallel, normalises the items,
 * and serves them as JSON to the single-page front end. Running this locally
 * avoids CORS walls, third-party RSS proxies and API keys entirely.
 */

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { readFile, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CATEGORIES, SOURCES } from './public/sources.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = process.env.PULSE_DATA_DIR || path.join(ROOT, 'data');
const CUSTOM_FILE = path.join(DATA_DIR, 'custom-feeds.json');
const IMAGE_FILE = path.join(DATA_DIR, 'images.json');
const ARCHIVE_FILE = path.join(DATA_DIR, 'archive.json');
const SNAPSHOT_FILE = path.join(DATA_DIR, 'snapshot.json');
const ALERTS_FILE = path.join(DATA_DIR, 'alerts.json');
const HEALTH_FILE = path.join(DATA_DIR, 'health-history.json');
const CATEGORY_IDS = new Set(CATEGORIES.map((c) => c.id).filter((id) => id !== 'all'));
const BASE_PORT = Number(process.env.PORT) || 5173;
const MAX_PORT_TRIES = 12;

// Set by launch.sh so the launcher can find the exact process to stop later.
const PID_FILE = process.env.PULSE_PID_FILE || '';

const CACHE_TTL = 4 * 60 * 1000;      // reuse a feed for 4 minutes
const MIN_REFRESH = 20 * 1000;        // never re-hit a fee more than this often
const ITEMS_PER_FEED = 22;
const MAX_AGE_DAYS = 21;              // keeps the feed genuinely "live"
const FETCH_TIMEOUT = 11_000;

const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/126.0 Safari/537.36 PulseNews/1.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

/* ────────────────────────────── XML helpers ───────────────────────────── */

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘',
  rdquo: '”', ldquo: '“', bull: '•', middot: '·', copy: '©',
  reg: '®', trade: '™', deg: '°', pound: '£', euro: '€'
};

function decodeEntities(input) {
  return String(input).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (match, code) => {
    if (code[0] === '#') {
      const hex = code[1] === 'x' || code[1] === 'X';
      const value = parseInt(hex ? code.slice(2) : code.slice(1), hex ? 16 : 10);
      if (!Number.isFinite(value) || value < 0 || value > 0x10ffff) return match;
      try { return String.fromCodePoint(value); } catch { return match; }
    }
    const named = NAMED_ENTITIES[code.toLowerCase()];
    return named ?? match;
  });
}

function stripCdata(input) {
  return String(input)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/^\s*<!\[CDATA\[/, '')
    .replace(/\]\]>\s*$/, '');
}

function htmlToText(input) {
  if (!input) return '';
  // Most feeds escape twice (XML entity + HTML entity), so decode, strip,
  // decode again, then strip whatever tags the second pass revealed.
  const strip = (value) => value
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ');

  const once = strip(decodeEntities(stripCdata(input)));
  const twice = strip(decodeEntities(once));
  return twice.replace(/\s+/g, ' ').trim();
}

/** True when a description is only the headline (and maybe the outlet name). */
function sameAsTitle(preview, title) {
  const norm = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const p = norm(preview);
  const t = norm(title);
  if (!p) return true;
  if (p === t) return true;
  if (p.startsWith(t) && p.length - t.length < 24) return true;
  return t.startsWith(p) && p.length >= 40;
}

/** Publisher CDNs happily serve bigger renders than the feed advertises. */
function upgradeImage(url) {
  if (!url) return '';
  return url.replace(/(ichef\.bbci\.co\.uk\/ace\/standard\/)\d+\//, '$1976/');
}

function tagText(block, name) {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i');
  const match = re.exec(block);
  return match ? match[1] : '';
}

function tagAttr(block, tagName, attr) {
  const re = new RegExp(`<${tagName}[^>]*\\b${attr}=["']([^"']+)["']`, 'i');
  const match = re.exec(block);
  return match ? decodeEntities(match[1]) : '';
}

function pickLink(block) {
  const alternate = /<link[^>]*\brel=["']alternate["'][^>]*\bhref=["']([^"']+)["']/i.exec(block)
    || /<link[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["']alternate["']/i.exec(block);
  if (alternate) return decodeEntities(alternate[1]);

  const withHref = /<link[^>]*\bhref=["']([^"']+)["']/i.exec(block);
  if (withHref) return decodeEntities(withHref[1]);

  const inner = htmlToText(tagText(block, 'link'));
  if (inner && /^https?:\/\//i.test(inner)) return inner;

  const guid = htmlToText(tagText(block, 'guid')) || htmlToText(tagText(block, 'id'));
  return /^https?:\/\//i.test(guid) ? guid : '';
}

function pickImage(block, contentHtml) {
  const mediaRe = /<media:(?:content|thumbnail)\b[^>]*>/gi;
  const candidates = [];
  for (const tag of block.match(mediaRe) || []) {
    const url = tagAttr(tag, 'media:(?:content|thumbnail)', 'url') || tagAttr(tag, 'media:content', 'url');
    if (!url) continue;
    const isImage = /image\//i.test(tag) || /medium=["']image["']/i.test(tag);
    candidates.push({ url, priority: isImage ? 0 : 1 });
  }

  const enclosureRe = /<enclosure\b[^>]*>/gi;
  for (const tag of block.match(enclosureRe) || []) {
    const url = tagAttr(tag, 'enclosure', 'url');
    if (!url) continue;
    const type = tagAttr(tag, 'enclosure', 'type');
    if (!type || /image\//i.test(type)) candidates.push({ url, priority: 2 });
  }

  const imageTag = tagAttr(block, 'image', 'href') || tagAttr(block, 'image', 'url');
  if (imageTag) candidates.push({ url: imageTag, priority: 3 });

  const html = decodeEntities(stripCdata(contentHtml || ''));
  const imgMatch = /<img[^>]*\bsrc=["']([^"']+)["']/i.exec(html);
  if (imgMatch) candidates.push({ url: decodeEntities(imgMatch[1]), priority: 4 });

  candidates.sort((a, b) => a.priority - b.priority);
  const found = candidates.find((c) => /^https?:\/\//i.test(c.url));
  return found ? found.url.replace(/&amp;/g, '&') : '';
}

// Some aggregators point <link> at the original social/video post while their
// own article URL lives in <guid>. Sources opt into that with preferGuid.
function pickGuid(block) {
  const raw = htmlToText(tagText(block, 'guid')).trim();
  return /^https?:\/\//i.test(raw) ? raw : '';
}

function pickDate(block) {
  const fields = ['pubDate', 'dc:date', 'dcterms:date', 'published', 'updated', 'date', 'lastBuildDate'];
  for (const field of fields) {
    const raw = htmlToText(tagText(block, field));
    if (!raw) continue;
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return null;
}

function shortPreview(text, limit = 320) {
  const clean = htmlToText(text)
    .replace(/\b(Read more|Continue reading)\b.*$/i, '')
    .trim();

  // Google News descriptions are just a link + a list of related headlines.
  if (clean.length < 45) return '';
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit);
  const boundary = cut.lastIndexOf(' ');
  return `${cut.slice(0, boundary > 120 ? boundary : limit).trim()}…`;
}

/* ────────────────────────────── Feed parsing ──────────────────────────── */

function parseFeed(xml) {
  if (typeof xml !== 'string' || xml.length < 40) return [];

  const items = [];
  const itemRe = /<(item|entry)\b[\s\S]*?<\/\1>/gi;
  let match;
  while ((match = itemRe.exec(xml)) !== null) {
    const block = match[0];
    const title = htmlToText(tagText(block, 'title'));
    if (!title) continue;

    const isAtom = /^<entry/i.test(block);
    const rawContent = tagText(block, 'content:encoded')
      || tagText(block, 'content')
      || tagText(block, 'description')
      || tagText(block, 'summary');

    const cleanTitle = title.replace(/\s+/g, ' ').trim();
    let preview = shortPreview(rawContent);
    if (preview && sameAsTitle(preview, cleanTitle)) preview = '';

    items.push({
      title: cleanTitle,
      link: pickLink(block),
      guid: pickGuid(block),
      preview,
      image: upgradeImage(pickImage(block, rawContent)),
      published: pickDate(block),
      kind: isAtom ? 'atom' : 'rss'
    });
  }
  return items;
}

const feedCache = new Map();

async function loadFeed(url, { force = false } = {}) {
  const now = Date.now();
  const cached = feedCache.get(url);
  const ttl = force ? MIN_REFRESH : CACHE_TTL;
  if (cached && now - cached.ts < ttl) return cached;

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9'
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(FETCH_TIMEOUT)
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const xml = await response.text();
    const items = parseFeed(xml).slice(0, ITEMS_PER_FEED);
    if (!items.length) throw new Error('no items');

    const entry = { ts: now, items, error: null };
    feedCache.set(url, entry);
    return entry;
  } catch (error) {
    const entry = {
      ts: now,
      items: cached?.items ?? [],
      error: error?.name === 'TimeoutError' ? 'timeout' : String(error?.message || error)
    };
    feedCache.set(url, entry);
    return entry;
  }
}

/* ────────────────────── Article thumbnails on demand ──────────────────── */

// Some publishers ship no image in their feed. The browser asks for one per
// visible card and this caches the answer, so a refresh never waits on 40
// extra page loads.
const imageCache = new Map();
const IMAGE_TTL = 6 * 60 * 60 * 1000;
const IMAGE_KEEP = 7 * 24 * 60 * 60 * 1000;
const ARCHIVE_KEEP = 60 * 24 * 60 * 60 * 1000;
const ARCHIVE_MAX = 6000;

/** Share images survive a restart instead of being fetched again. */
function loadImageCache() {
  try {
    const raw = JSON.parse(readFileSync(IMAGE_FILE, 'utf8'));
    const cutoff = Date.now() - IMAGE_KEEP;
    let kept = 0;
    for (const [url, entry] of Object.entries(raw)) {
      if (!entry || typeof entry.image !== 'string' || !(entry.ts > cutoff)) continue;
      imageCache.set(url, entry);
      kept += 1;
    }
    if (kept) console.log(`  ▸ ${kept} cached thumbnails reused`);
  } catch {
    /* no cache on the first run */
  }
}

let imageSaveTimer;
function scheduleImageSave() {
  clearTimeout(imageSaveTimer);
  imageSaveTimer = setTimeout(() => {
    const cutoff = Date.now() - IMAGE_KEEP;
    const out = {};
    for (const [url, entry] of imageCache) if (entry.ts > cutoff) out[url] = entry;
    try {
      mkdirSync(DATA_DIR, { recursive: true });
      writeFileSync(IMAGE_FILE, JSON.stringify(out));
    } catch {
      /* the cache is optional */
    }
  }, 1500);
  imageSaveTimer.unref?.();
}
const IMAGE_MAX_BYTES = 300_000;
const IMAGE_TIMEOUT = 6000;

function isPrivateHost(hostname) {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (/^(127|10)\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  return host === '::1' || host === '0.0.0.0';
}

function metaImage(html) {
  const patterns = [
    /<meta[^>]+property=["']og:image(?::url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::url)?["']/i,
    /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image(?::src)?["']/i
  ];
  for (const re of patterns) {
    const match = re.exec(html);
    if (!match) continue;
    const url = decodeEntities(match[1]).trim();
    if (!/^https?:\/\//i.test(url) || /\.svg(\?|$)/i.test(url)) continue;
    return upgradeImage(url);
  }
  return '';
}

/** Read just enough of a page to reach its <head>, never the whole article. */
async function readHead(response, limit) {
  const reader = response.body?.getReader?.();
  if (!reader) return (await response.text()).slice(0, limit);
  const decoder = new TextDecoder();
  let text = '';
  let seen = 0;
  while (seen < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    seen += value.byteLength;
    text += decoder.decode(value, { stream: true });
    if (/<\/head>/i.test(text)) break;
  }
  try { await reader.cancel(); } catch { /* already closed */ }
  return text;
}

async function articleImage(pageUrl) {
  const cached = imageCache.get(pageUrl);
  if (cached && Date.now() - cached.ts < IMAGE_TTL) return cached.image;

  let image = '';
  try {
    const parsed = new URL(pageUrl);
    if (!/^https?:$/.test(parsed.protocol) || isPrivateHost(parsed.hostname)) {
      throw new Error('blocked host');
    }
    const response = await fetch(parsed, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9'
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(IMAGE_TIMEOUT)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    image = metaImage(await readHead(response, IMAGE_MAX_BYTES));
  } catch {
    image = '';
  }
  imageCache.set(pageUrl, { image, ts: Date.now() });
  scheduleImageSave();
  return image;
}

/* ──────────────────────────  Custom feeds  ───────────────────────────── */

/* ─────────────────────────  Story archive  ────────────────────────────── */

const archive = new Map();

function loadArchive() {
  try {
    const raw = JSON.parse(readFileSync(ARCHIVE_FILE, 'utf8'));
    for (const entry of raw) if (entry?.id) archive.set(entry.id, entry);
    if (archive.size) console.log(`  ▸ ${archive.size} archived stories available`);
  } catch {
    /* no archive yet */
  }
}

let archiveTimer;
function rememberStories(stories) {
  const now = Date.now();
  for (const story of stories) {
    archive.set(story.id, { ...story, archivedAt: archive.get(story.id)?.archivedAt || now });
  }
  clearTimeout(archiveTimer);
  archiveTimer = setTimeout(persistArchive, 2500);
  archiveTimer.unref?.();
}

function persistArchive() {
  const cutoff = Date.now() - ARCHIVE_KEEP;
  const entries = [...archive.values()]
    .filter((story) => (Date.parse(story.published) || 0) > cutoff)
    .sort((a, b) => (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0))
    .slice(0, ARCHIVE_MAX);
  archive.clear();
  for (const story of entries) archive.set(story.id, story);
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(ARCHIVE_FILE, JSON.stringify(entries));
  } catch {
    /* the archive is optional */
  }
}

function archivedStories(limit = 400) {
  const cutoff = Date.now() - ARCHIVE_KEEP;
  return [...archive.values()]
    .filter((story) => (Date.parse(story.published) || 0) > cutoff)
    .sort((a, b) => (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0))
    .slice(0, limit);
}

/* ──────────────────────────  Reader text  ─────────────────────────────── */

const readerCache = new Map();
const READER_TTL = 30 * 60 * 1000;

async function readCapped(response, limit) {
  const reader = response.body?.getReader?.();
  if (!reader) return (await response.text()).slice(0, limit);
  const decoder = new TextDecoder();
  let text = '';
  let seen = 0;
  while (seen < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    seen += value.byteLength;
    text += decoder.decode(value, { stream: true });
  }
  try { await reader.cancel(); } catch { /* already closed */ }
  return text;
}

async function articleParagraphs(pageUrl) {
  const cached = readerCache.get(pageUrl);
  if (cached && Date.now() - cached.ts < READER_TTL) return cached.paragraphs;

  const paragraphs = [];
  try {
    const parsed = new URL(pageUrl);
    if (!/^https?:$/.test(parsed.protocol) || isPrivateHost(parsed.hostname)) throw new Error('blocked host');
    const response = await fetch(parsed, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9'
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const html = (await readCapped(response, 800_000))
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<(nav|aside|footer|header|form)\b[\s\S]*?<\/\1>/gi, ' ');

    const seen = new Set();
    for (const match of html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
      const text = htmlToText(match[1]);
      if (text.length < 80) continue;
      if (/cookie|subscribe to|newsletter|sign in|advertisement|all rights reserved/i.test(text)) continue;
      const key = text.slice(0, 80);
      if (seen.has(key)) continue;
      seen.add(key);
      paragraphs.push(text);
      if (paragraphs.length >= 8) break;
    }
  } catch {
    paragraphs.length = 0;
  }

  readerCache.set(pageUrl, { ts: Date.now(), paragraphs });
  return paragraphs;
}

const CUSTOM_SOURCES = [];

function catalog() {
  return [...SOURCES, ...CUSTOM_SOURCES];
}

function catalogEntry({ id, name, color, categories, lean, note, custom, feeds }) {
  return {
    id,
    name,
    color,
    categories,
    lean: lean || null,
    note: note || null,
    custom: Boolean(custom),
    feeds: Array.isArray(feeds) ? feeds : []
  };
}

function loadCustomFeeds() {
  try {
    const raw = JSON.parse(readFileSync(CUSTOM_FILE, 'utf8'));
    if (!Array.isArray(raw)) return;
    for (const entry of raw) {
      if (!entry?.url || !/^https?:\/\//i.test(entry.url)) continue;
      CUSTOM_SOURCES.push({
        id: entry.id || `custom-${createHash('sha1').update(entry.url).digest('base64url').slice(0, 6)}`,
        name: String(entry.name || 'Custom feed').slice(0, 60),
        color: '#38bdf8',
        categories: [CATEGORY_IDS.has(entry.category) ? entry.category : 'culture'],
        feeds: [entry.url],
        custom: true
      });
    }
    if (CUSTOM_SOURCES.length) console.log(`  ▸ ${CUSTOM_SOURCES.length} custom feed${CUSTOM_SOURCES.length === 1 ? '' : 's'} loaded`);
  } catch {
    /* first run: no file yet */
  }
}

function saveCustomFeeds() {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(
      CUSTOM_FILE,
      JSON.stringify(
        CUSTOM_SOURCES.map((s) => ({ id: s.id, url: s.feeds[0], name: s.name, category: s.categories[0] })),
        null,
        2
      )
    );
  } catch (error) {
    console.error('[pulse] could not save custom feeds:', error.message);
  }
}

function feedTitle(xml) {
  const channel = /<channel\b[\s\S]*?<\/channel>/i.exec(xml);
  return htmlToText(tagText(channel ? channel[0] : xml, 'title')).trim();
}

async function addCustomFeed(url, name, category) {
  if (!/^https?:\/\//i.test(url || '')) throw new Error('The feed address must start with http or https');
  if (catalog().some((s) => s.feeds.includes(url))) throw new Error('That feed is already in the list');

  const response = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8'
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(FETCH_TIMEOUT)
  });
  if (!response.ok) throw new Error(`That address answered HTTP ${response.status}`);
  const xml = await response.text();
  const items = parseFeed(xml);
  if (!items.length) throw new Error('No RSS or Atom stories found at that address');

  const label = (name || feedTitle(xml) || new URL(url).hostname).replace(/\s+/g, ' ').trim().slice(0, 60);
  const source = {
    id: `custom-${createHash('sha1').update(url).digest('base64url').slice(0, 6)}`,
    name: label || 'Custom feed',
    color: '#38bdf8',
    categories: [CATEGORY_IDS.has(category) ? category : 'culture'],
    feeds: [url],
    custom: true
  };

  CUSTOM_SOURCES.push(source);
  feedCache.set(url, { ts: 0, items: items.slice(0, ITEMS_PER_FEED), error: null });
  saveCustomFeeds();
  return source;
}

function removeCustomFeed(id) {
  const index = CUSTOM_SOURCES.findIndex((s) => s.id === id);
  if (index === -1) return false;
  CUSTOM_SOURCES.splice(index, 1);
  saveCustomFeeds();
  return true;
}

function readBody(req, limit = 16_384) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/* ────────────────────────────── Aggregation ───────────────────────────── */

const BLOCKLIST = /(^|\/)(privacy|cookie|terms|newsletter|subscribe|sign-?in|account)\b/i;

function normaliseUrl(url) {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'oc'].forEach((key) =>
      parsed.searchParams.delete(key)
    );
    return parsed.toString();
  } catch {
    return url;
  }
}

function cleanTitle(title, source) {
  let out = title.replace(/\s+/g, ' ').trim();
  // Google News appends " - Publisher" to every headline.
  if (/news\.google\.com/.test((source.feeds || [])[0] || '')) {
    out = out.replace(new RegExp(`\\s+-\\s+${source.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), '');
    out = out.replace(/\s+-\s+[A-Z][\w .,&'’\-]{2,34}$/, '');
  }
  return out;
}

async function buildSnapshot({ force = false, withArchive = false } = {}) {
  const startedAt = Date.now();
  const cutoff = Date.now() - MAX_AGE_DAYS * 24 * 60 * 60 * 1000;

  const perSource = await Promise.all(
    catalog().map(async (source) => {
      const feeds = await Promise.all(source.feeds.map((url) => loadFeed(url, { force })));
      const errors = feeds.map((f) => f.error).filter(Boolean);
      const seen = new Set();
      const items = [];
      const old = [];

      for (const feed of feeds) {
        for (const item of feed.items) {
          const link = source.preferGuid && item.guid ? item.guid : item.link;
          if (!link || !/^https?:\/\//i.test(link)) continue;
          if (BLOCKLIST.test(link)) continue;
          const url = normaliseUrl(link);
          const titleKey = item.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
          if (seen.has(url) || seen.has(titleKey)) continue;
          seen.add(url);
          seen.add(titleKey);

          const title = cleanTitle(item.title, source);
          if (!title || /^print edition\b/i.test(title)) continue;

          const published = item.published ? new Date(item.published) : null;
          const stamp = published ? published.getTime() : null;
          const record = {
            // Hash the whole URL: a truncated base64 url collides for every
            // story from one outlet, because they share a long prefix.
            id: `${source.id}:${createHash('sha1').update(url).digest('base64url').slice(0, 12)}`,
            title,
            url,
            preview: item.preview,
            image: item.image || '',
            source: source.id,
            sourceName: source.name,
            categories: source.categories,
            published: published ? published.toISOString() : null
          };

          if (stamp && stamp < cutoff) {
            // Too old for the live grid, but inside the archive window: keep it
            // for the "past month" view.
            if (stamp > Date.now() - ARCHIVE_KEEP) old.push({ ...record, archived: true });
            continue;
          }

          items.push(record);
        }
      }

      return {
        source,
        items: items.slice(0, ITEMS_PER_FEED),
        old,
        // An outlet with no feeds (an archived one) did not fail; it has nothing to fetch.
        error: feeds.length && feeds.every((f) => f.error) ? errors[0] || 'unavailable' : null
      };
    })
  );

  const stories = perSource.flatMap((entry) => entry.items);
  const sourceHealth = perSource.map(({ source, items, error }) => ({
    id: source.id,
    name: source.name,
    categories: source.categories,
    count: items.length,
    // An archived outlet has no feeds, so it cannot fail and cannot publish.
    ok: !error && (items.length > 0 || source.feeds.length === 0),
    error: error || null
  }));

  recordHealth(sourceHealth);
  rememberStories([...stories, ...perSource.flatMap((entry) => entry.old || [])]);

  if (withArchive) {
    const have = new Set(stories.map((story) => story.id));
    for (const story of archivedStories(400)) {
      if (have.has(story.id)) continue;
      have.add(story.id);
      stories.push({ ...story, archived: true });
    }
  }

  // Reuse thumbnails the browser already asked for, so they survive refreshes.
  for (const story of stories) {
    if (story.image) continue;
    const cached = imageCache.get(story.url);
    if (cached?.image) story.image = cached.image;
  }

  return {
    stories,
    sources: sourceHealth,
    catalog: catalog().map(catalogEntry),
    fetchedAt: new Date().toISOString(),
    tookMs: Date.now() - startedAt,
    live: stories.length > 0
  };
}

/* ─────────────  Saved copy, so a restart paints at once  ────────────── */

const SNAPSHOT_TTL = 4 * 60 * 1000;
let memorySnapshot = null;
let bootSnapshot = null;
let refreshPromise = null;

try {
  const raw = JSON.parse(readFileSync(SNAPSHOT_FILE, 'utf8'));
  if (Array.isArray(raw?.stories) && raw.stories.length) bootSnapshot = raw;
} catch {
  /* first run */
}

const healthHistory = (() => {
  try {
    const raw = JSON.parse(readFileSync(HEALTH_FILE, 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
})();

function recordHealth(rows) {
  const day = new Date().toISOString().slice(0, 10);
  healthHistory[day] = Object.fromEntries(rows.map((row) => [row.id, { ok: row.ok, count: row.count }]));
  for (const key of Object.keys(healthHistory).sort().reverse().slice(8)) delete healthHistory[key];
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(HEALTH_FILE, JSON.stringify(healthHistory));
  } catch (error) {
    console.error('[pulse] could not save feed health:', error.message);
  }
}

function persistSnapshot(snapshot) {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(SNAPSHOT_FILE, JSON.stringify(snapshot));
  } catch (error) {
    console.error('[pulse] could not save the snapshot:', error.message);
  }
}

function acceptSnapshot(snapshot) {
  const previous = memorySnapshot?.data || bootSnapshot;
  const previousCount = previous?.stories.length || 0;
  const badSources = (snapshot.sources || []).filter((source) => !source.ok).length;
  const weak = badSources >= 8 || snapshot.stories.length < 400 || (previousCount > 0 && snapshot.stories.length < previousCount * 0.75);
  if (weak) {
    const failed = new Set((snapshot.sources || []).filter((source) => !source.ok).map((source) => source.id));
    const have = new Set(snapshot.stories.map((story) => story.id));
    const cutoff = Date.now() - MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
    const recent = (story) => (Date.parse(story.published) || 0) >= cutoff;
    const old = (previous?.stories || []).filter((story) => failed.has(story.source) && !have.has(story.id) && recent(story));
    const saved = archivedStories(6000)
      .filter((story) => failed.has(story.source) && !have.has(story.id) && recent(story))
      .map(({ archived, archivedAt, ...story }) => story);
    const fallback = old.concat(saved).filter((story) => {
      if (have.has(story.id)) return false;
      have.add(story.id);
      return true;
    });
    if (fallback.length) {
      for (const story of fallback) {
        const row = (snapshot.sources || []).find((source) => source.id === story.source);
        if (row) row.count += 1;
      }
      snapshot.stories = [...snapshot.stories, ...fallback];
      snapshot.stale = true;
      snapshot.recovered = fallback.length;
    }
  }
  memorySnapshot = { at: Date.now(), data: snapshot };
  persistSnapshot(snapshot);
  return snapshot;
}

function backgroundRefresh() {
  if (refreshPromise) return refreshPromise;
  refreshPromise = buildSnapshot({ force: true })
    .then(acceptSnapshot)
    .catch(() => memorySnapshot?.data || bootSnapshot || null)
    .finally(() => { refreshPromise = null; });
  return refreshPromise;
}

async function getSnapshot({ force = false, withArchive = false } = {}) {
  if (withArchive) return buildSnapshot({ force, withArchive: true });
  const now = Date.now();
  if (!force && memorySnapshot && now - memorySnapshot.at < SNAPSHOT_TTL) {
    return { ...memorySnapshot.data, fromCache: true };
  }
  if (refreshPromise) {
    const shared = await refreshPromise;
    if (shared) return shared;
  }
  const stale = memorySnapshot?.data || bootSnapshot;
  if (!force && stale) {
    backgroundRefresh();
    return { ...stale, stale: true };
  }
  const snapshot = await buildSnapshot({ force });
  return acceptSnapshot(snapshot);
}

/* Re-fetch a few failed feeds between full builds, so a bad minute heals. */
async function repairFeeds() {
  const snapshot = memorySnapshot?.data;
  if (!snapshot) return;
  const bad = snapshot.sources.filter((source) => !source.ok).slice(0, 4);
  for (const row of bad) {
    const source = catalog().find((item) => item.id === row.id);
    if (!source) continue;
    await Promise.all(source.feeds.map((url) => loadFeed(url, { force: true })));
  }
}

/* ───────────────  Desktop alerts while the tab is closed  ────────────── */

let alerts = {
  enabled: false,
  words: [],
  outlets: [],
  muted: [],
  since: Date.now(),
  quietFrom: -1,
  quietTo: -1,
  digestHour: -1,
  digestDay: ''
};

try {
  const raw = JSON.parse(readFileSync(ALERTS_FILE, 'utf8'));
  alerts = {
    enabled: Boolean(raw.enabled),
    words: Array.isArray(raw.words) ? raw.words.slice(0, 10) : [],
    outlets: Array.isArray(raw.outlets) ? raw.outlets.slice(0, 20) : [],
    muted: Array.isArray(raw.muted) ? raw.muted.slice(0, 10) : [],
    since: Number(raw.since) || Date.now(),
    quietFrom: Number.isInteger(raw.quietFrom) ? raw.quietFrom : -1,
    quietTo: Number.isInteger(raw.quietTo) ? raw.quietTo : -1,
    digestHour: Number.isInteger(raw.digestHour) ? raw.digestHour : -1,
    digestDay: typeof raw.digestDay === 'string' ? raw.digestDay : ''
  };
} catch {
  /* no rules yet */
}

function saveAlerts() {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(ALERTS_FILE, JSON.stringify(alerts));
  } catch (error) {
    console.error('[pulse] could not save alerts:', error.message);
  }
}

function desktopNote(title, body) {
  execFile('notify-send', ['--app-name=Pulse', '--icon=internet-news-reader', title, body], () => undefined);
}

function inQuietHours() {
  if (alerts.quietFrom < 0 || alerts.quietTo < 0 || alerts.quietFrom === alerts.quietTo) return false;
  const hour = new Date().getHours();
  return alerts.quietFrom < alerts.quietTo
    ? hour >= alerts.quietFrom && hour < alerts.quietTo
    : hour >= alerts.quietFrom || hour < alerts.quietTo;
}

async function checkAlerts() {
  if (!alerts.enabled || !alerts.words.length && !alerts.outlets.length) return;
  if (inQuietHours()) return;
  const snapshot = await getSnapshot();
  const words = alerts.words;
  const outlets = new Set(alerts.outlets);
  const fresh = snapshot.stories.filter((story) => {
    const stamp = Date.parse(story.published) || 0;
    if (stamp <= alerts.since) return false;
    const text = `${story.title} ${story.preview || ''}`.toLowerCase();
    if (alerts.muted.some((word) => text.includes(word))) return false;
    return outlets.has(story.source) || words.some((word) => text.includes(word));
  });
  if (!fresh.length) return;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  if (alerts.digestHour >= 0 && now.getHours() === alerts.digestHour && alerts.digestDay !== today) {
    alerts.digestDay = today;
    alerts.since = Date.now();
    saveAlerts();
    const more = fresh.length > 1 ? ` (+${fresh.length - 1} more matches)` : '';
    desktopNote('Pulse · daily digest', `${fresh[0].title}${more}`);
    return;
  }
  desktopNote(`Pulse · ${fresh[0].sourceName}`, fresh[0].title);
  alerts.since = Date.now();
  saveAlerts();
}

/* ───────────────────────  Published fact checks  ─────────────────────── */

const FACT_FEEDS = [
  ['Snopes', 'https://www.snopes.com/feed/'],
  ['PolitiFact', 'https://www.politifact.com/rss/factchecks/'],
  ['Full Fact', 'https://fullfact.org/feed/']
];
const FACT_API_KEY = process.env.GOOGLE_FACTCHECK_KEY || '';
let factCache = { at: 0, items: [] };
let factPromise = null;
const factApiCache = new Map();

/* Optional: a Google Fact Check key adds published ratings. No key is required. */
async function searchFactChecks(query) {
  const text = String(query || '').trim();
  if (!FACT_API_KEY) return { configured: false, reviews: [] };
  if (text.length < 8) return { configured: true, reviews: [] };
  const key = text.toLowerCase().slice(0, 200);
  const cached = factApiCache.get(key);
  if (cached && Date.now() - cached.at < 30 * 60 * 1000) return cached.data;
  const api = new URL('https://factchecktools.googleapis.com/v1alpha1/claims:search');
  api.searchParams.set('query', text.slice(0, 200));
  api.searchParams.set('pageSize', '5');
  api.searchParams.set('languageCode', 'en');
  api.searchParams.set('key', FACT_API_KEY);
  const response = await fetch(api);
  if (!response.ok) throw new Error(`fact api ${response.status}`);
  const body = await response.json();
  const seen = new Set();
  const reviews = [];
  for (const claim of body.claims || []) {
    for (const review of claim.claimReview || []) {
      if (!review.url || seen.has(review.url)) continue;
      seen.add(review.url);
      reviews.push({
        claim: claim.text || '',
        claimant: claim.claimant || '',
        rating: review.textualRating || '',
        title: review.title || '',
        url: review.url,
        publisher: review.publisher?.name || review.publisher?.site || '',
        published: review.reviewDate || null
      });
    }
  }
  const data = { configured: true, reviews: reviews.slice(0, 8) };
  factApiCache.set(key, { at: Date.now(), data });
  return data;
}

async function getFactChecks() {
  if (factCache.items.length && Date.now() - factCache.at < 30 * 60 * 1000) return factCache;
  if (factPromise) return factPromise;
  factPromise = Promise.all(FACT_FEEDS.map(async ([name, url]) => {
    const feed = await loadFeed(url);
    return feed.items.map((item) => ({
      title: item.title,
      url: item.link,
      preview: item.preview || '',
      published: item.published || null,
      source: name
    }));
  }))
    .then((lists) => {
      const seen = new Set();
      const items = lists
        .flat()
        .filter((item) => item.url && /^https?:\/\//i.test(item.url))
        .sort((a, b) => (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0))
        .filter((item) => {
          if (seen.has(item.url)) return false;
          seen.add(item.url);
          return true;
        })
        .slice(0, 80);
      factCache = { at: Date.now(), items };
      return factCache;
    })
    .catch(() => factCache)
    .finally(() => { factPromise = null; });
  return factPromise;
}

/* ────────────────────────────── HTTP server ───────────────────────────── */

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(body);
}

async function serveStatic(res, pathname) {
  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const resolved = path.resolve(PUBLIC_DIR, relative);
  if (!resolved.startsWith(PUBLIC_DIR + path.sep) && resolved !== PUBLIC_DIR) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }

  try {
    const info = await stat(resolved);
    if (!info.isFile()) throw new Error('not a file');
    const body = await readFile(resolved);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(resolved).toLowerCase()] || 'application/octet-stream',
      'Content-Length': body.length,
      'Cache-Control': 'no-cache'
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  try {
    if (url.pathname === '/api/news') {
      const force = url.searchParams.get('refresh') === '1';
      const withArchive = url.searchParams.get('archive') === '1';
      sendJson(res, 200, await getSnapshot({ force, withArchive }));
      return;
    }

    if (url.pathname === '/api/archive/search') {
      const query = (url.searchParams.get('q') || '').trim().toLowerCase();
      if (query.length < 2) {
        sendJson(res, 400, { error: 'Type at least two letters' });
        return;
      }
      const terms = query.split(/\s+/).filter(Boolean).slice(0, 4);
      const stories = archivedStories(6000)
        .filter((story) => {
          const text = `${story.title} ${story.preview || ''} ${story.sourceName}`.toLowerCase();
          return terms.every((term) => text.includes(term));
        })
        .slice(0, 80);
      sendJson(res, 200, { stories, count: stories.length });
      return;
    }

    if (url.pathname === '/api/alerts' && req.method === 'POST') {
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        const words = Array.isArray(body.words) ? body.words : [];
        const outlets = Array.isArray(body.outlets) ? body.outlets : [];
        const muted = Array.isArray(body.muted) ? body.muted : [];
        const quietFrom = Number(body.quietFrom);
        const quietTo = Number(body.quietTo);
        const digestHour = Number(body.digestHour);
        alerts = {
          enabled: Boolean(body.enabled),
          words: words.filter((word) => typeof word === 'string' && word.trim()).slice(0, 10),
          outlets: outlets.filter((id) => typeof id === 'string').slice(0, 20),
          muted: muted.filter((word) => typeof word === 'string' && word.trim()).slice(0, 10),
          since: Number(body.since) || Date.now(),
          quietFrom: Number.isInteger(quietFrom) && quietFrom >= 0 && quietFrom <= 23 ? quietFrom : -1,
          quietTo: Number.isInteger(quietTo) && quietTo >= 0 && quietTo <= 23 ? quietTo : -1,
          digestHour: Number.isInteger(digestHour) && digestHour >= 0 && digestHour <= 23 ? digestHour : -1,
          digestDay: alerts.digestDay || ''
        };
        saveAlerts();
        sendJson(res, 200, { enabled: alerts.enabled, since: alerts.since });
      } catch {
        sendJson(res, 400, { error: 'Bad alert rules' });
      }
      return;
    }

    if (url.pathname === '/api/alerts') {
      sendJson(res, 200, alerts);
      return;
    }

    if (url.pathname === '/api/read') {
      const target = url.searchParams.get('url') || '';
      if (!/^https?:\/\//i.test(target)) {
        sendJson(res, 400, { error: 'A http(s) article url is required' });
        return;
      }
      sendJson(res, 200, { paragraphs: await articleParagraphs(target) });
      return;
    }

    if (url.pathname === '/api/health') {
      sendJson(res, 200, { ok: true, sources: catalog().length, uptime: process.uptime() });
      return;
    }

    if (url.pathname === '/api/health/history') {
      sendJson(res, 200, healthHistory);
      return;
    }

    if (url.pathname === '/api/factchecks') {
      const cache = await getFactChecks();
      sendJson(res, 200, cache);
      return;
    }

    if (url.pathname === '/api/factcheck') {
      const query = url.searchParams.get('q') || '';
      try {
        sendJson(res, 200, await searchFactChecks(query));
      } catch (error) {
        console.error('[pulse] fact check lookup failed:', error.message);
        sendJson(res, 200, { configured: true, reviews: [] });
      }
      return;
    }

    if (url.pathname === '/api/storage') {
      const size = async (file) => {
        try { return (await stat(file)).size; } catch { return 0; }
      };
      sendJson(res, 200, {
        files: {
          snapshot: await size(SNAPSHOT_FILE),
          archive: await size(ARCHIVE_FILE),
          images: await size(IMAGE_FILE)
        },
        images: imageCache.size,
        archived: archive.size,
        live: memorySnapshot?.data.stories.length || bootSnapshot?.stories.length || 0
      });
      return;
    }

    if (url.pathname === '/api/sources') {
      sendJson(res, 200, catalog().map(catalogEntry));
      return;
    }

    if (url.pathname === '/api/feeds' && req.method === 'POST') {
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        const source = await addCustomFeed(String(body.url || '').trim(), body.name, body.category);
        sendJson(res, 201, { source: catalogEntry(source) });
      } catch (error) {
        sendJson(res, 400, { error: error.message || 'Could not add that feed' });
      }
      return;
    }

    if (url.pathname === '/api/feeds' && req.method === 'DELETE') {
      const removed = removeCustomFeed(url.searchParams.get('id') || '');
      sendJson(res, removed ? 200 : 404, { removed });
      return;
    }

    if (url.pathname === '/api/digest') {
      const html = await digestPage();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    if (url.pathname === '/api/image') {
      const target = url.searchParams.get('url') || '';
      if (!/^https?:\/\//i.test(target)) {
        sendJson(res, 400, { error: 'A http(s) article url is required' });
        return;
      }
      sendJson(res, 200, { image: await articleImage(target) });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }

    await serveStatic(res, decodeURIComponent(url.pathname));
  } catch (error) {
    console.error('[pulse] request failed:', error);
    sendJson(res, 500, { error: 'Internal error' });
  }
});

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

/** One printable page: the most-covered stories from every channel. */
async function digestPage() {
  const snapshot = await buildSnapshot();
  const byChannel = new Map();
  for (const story of snapshot.stories) {
    const channel = story.categories[0] || 'world';
    if (!byChannel.has(channel)) byChannel.set(channel, []);
    byChannel.get(channel).push(story);
  }

  const order = ['world', 'business', 'tech', 'science', 'gaming', 'entertainment', 'anime', 'culture'];
  const labels = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label]));
  const sections = [...byChannel.keys()]
    .sort((a, b) => order.indexOf(a) - order.indexOf(b))
    .map((channel) => {
      const list = byChannel.get(channel)
        .sort((a, b) => (b.clusterSize || 1) - (a.clusterSize || 1) || (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0))
        .slice(0, 6);
      return `<section>
        <h2>${escapeHtml(labels[channel] || channel)}</h2>
        <ol>${list.map((story) => `<li>
          <a href="${escapeHtml(story.url)}">${escapeHtml(story.title)}</a>
          <span>${escapeHtml(story.sourceName)} · ${new Date(story.published || Date.now()).toUTCString().slice(5, 16)}${story.clusterSize > 1 ? ` · ${story.clusterSize} outlets` : ''}</span>
        </li>`).join('')}</ol>
      </section>`;
    })
    .join('');

  const day = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Pulse digest — ${escapeHtml(day)}</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0 auto; max-width: 780px; padding: 40px 28px 64px; font: 15px/1.55 Georgia, 'Times New Roman', serif; color: #14171c; background: #fbfaf7; }
  header { border-bottom: 2px solid #14171c; padding-bottom: 12px; margin-bottom: 26px; }
  h1 { margin: 0; font: 800 30px/1.1 ui-sans-serif, system-ui, sans-serif; letter-spacing: -0.02em; }
  .sub { margin: 6px 0 0; font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; text-transform: uppercase; letter-spacing: 0.12em; color: #6b7280; }
  section { margin: 0 0 26px; break-inside: avoid; }
  h2 { margin: 0 0 8px; font: 800 12px/1 ui-sans-serif, system-ui, sans-serif; text-transform: uppercase; letter-spacing: 0.14em; color: #b91c1c; }
  ol { margin: 0; padding-left: 20px; }
  li { margin: 0 0 11px; }
  li a { color: #14171c; text-decoration: none; font-weight: 600; }
  li a:hover { text-decoration: underline; }
  li span { display: block; margin-top: 2px; font: 11.5px/1.4 ui-sans-serif, system-ui, sans-serif; color: #6b7280; }
  footer { margin-top: 34px; border-top: 1px solid #d8d8d2; padding-top: 12px; font: 11.5px/1.5 ui-sans-serif, system-ui, sans-serif; color: #6b7280; }
  @media print { body { background: #fff; padding: 0; } li a { text-decoration: none; } }
</style></head>
<body>
<header><h1>Pulse — daily digest</h1><p class="sub">${escapeHtml(day)} · ${snapshot.stories.length} stories from ${snapshot.sources.filter((s) => s.ok).length} outlets</p></header>
${sections}
<footer>Generated by Pulse from publisher RSS feeds. Each headline links to the original article.</footer>
</body></html>`;
}

/* A digest file is written once a day, so you can print or mail it later. */
const digestHour = Number(process.env.PULSE_DIGEST_HOUR);
const DIGEST_HOUR = Number.isInteger(digestHour) && digestHour >= 0 && digestHour <= 23 ? digestHour : 7;

async function writeDailyDigest() {
  const now = new Date();
  if (now.getHours() < DIGEST_HOUR) return;
  const day = now.toISOString().slice(0, 10);
  const dir = path.join(DATA_DIR, 'digests');
  const file = path.join(dir, `${day}.html`);
  try {
    await stat(file);
    return;
  } catch {
    /* not written yet today */
  }
  try {
    mkdirSync(dir, { recursive: true });
    await writeFile(file, await digestPage());
    console.log(`  ▸ daily digest saved to ${path.relative(ROOT, file)}`);
  } catch (error) {
    console.error('[pulse] daily digest failed:', error.message);
  }
}

function listen(port, attempt = 0) {
  server.listen(port, '127.0.0.1');
  server.once('listening', async () => {
    const shown = `http://localhost:${port}`;

    if (PID_FILE) {
      try {
        await writeFile(PID_FILE, `${process.pid}\n`, 'utf8');
      } catch (error) {
        console.error('[pulse] could not write pid file:', error.message);
      }
    }

    console.log(`\n  ▸ Pulse is live at ${shown}`);
    console.log(`    ${catalog().length} sources · refresh with Ctrl+R · stop with Ctrl+C\n`);
    writeDailyDigest();
    setInterval(writeDailyDigest, 15 * 60 * 1000).unref?.();
    setInterval(checkAlerts, 60 * 1000).unref?.();
    setInterval(repairFeeds, 90 * 1000).unref?.();
  });
  server.once('error', (error) => {
    if (error.code === 'EADDRINUSE' && attempt < MAX_PORT_TRIES) {
      console.log(`  port ${port} is busy, trying ${port + 1}…`);
      listen(port + 1, attempt + 1);
      return;
    }
    console.error('[pulse] failed to start:', error.message);
    process.exit(1);
  });
}

loadImageCache();
loadArchive();
loadCustomFeeds();
listen(BASE_PORT);

async function removePidFile() {
  if (!PID_FILE) return;
  try {
    const recorded = (await readFile(PID_FILE, 'utf8')).trim();
    if (recorded === String(process.pid)) await unlink(PID_FILE);
  } catch {
    /* already gone */
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log('\n  Pulse stopped.');
    removePidFile().finally(() => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 500);
    });
  });
}
