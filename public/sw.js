/* Pulse service worker.
 * Keeps the app shell and the last news snapshot on disk so Pulse still opens
 * and shows stories when the network is gone. Everything is network-first, so
 * an online visit always gets fresh files.
 */

/* The build fills this in (scripts/stamp-sw.mjs), so each deploy gets a new cache
 * name and the old cache is dropped. Do not type a version here by hand. */
const VERSION = '__PULSE_VERSION__';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './sources.js',
  './mock.js',
  './manifest.webmanifest',
  './icon.svg'
];
const SNAPSHOT_KEY = new URL('./api/news/last', self.location.href).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request) {
  try {
    /* no-cache revalidates with the host on every load, so a new deploy shows at once. */
    const response = await fetch(request, { cache: 'no-cache' });
    if (response && response.ok) {
      const copy = response.clone();
      caches.open(VERSION).then((cache) => cache.put(request, copy)).catch(() => undefined);
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request);
    if (cached) return cached;
    throw error;
  }
}

async function newsFirst(request) {
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    if (response && response.ok) {
      const copy = response.clone();
      caches.open(VERSION).then((cache) => cache.put(SNAPSHOT_KEY, copy)).catch(() => undefined);
    }
    return response;
  } catch (error) {
    const cached = await caches.match(SNAPSHOT_KEY);
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/image')) return;

  if (url.pathname.endsWith('/api/news')) {
    event.respondWith(newsFirst(request));
    return;
  }

  if (!url.pathname.includes('/api/')) {
    event.respondWith(networkFirst(request));
  }
});
