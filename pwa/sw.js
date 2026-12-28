// Lets the app open and show saved stalls without signal. vite.config.ts fills in the three
// values below during a build. Saving stalls and unsent updates is done in src/lib/outbox.ts.
const VERSION = '__VERSION__';
const FILES = '__FILES__';
const MAP_ORIGIN = '__MAP_ORIGIN__';

const APP = `app-${VERSION}`;
const PHOTOS = 'photos-1';
const MAP = 'map-1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('app-') && n !== APP).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/api/photos/')) event.respondWith(savedFirst(event, PHOTOS, 60));
    else if (url.pathname.startsWith('/api/')) return;
    else event.respondWith(appFile(request));
  } else if (url.origin === MAP_ORIGIN) {
    // Tiles, lettering and shading never change at the same address. The style and tile list can.
    const fixed = /\.(pbf|mvt|png|webp|jpe?g)$/.test(url.pathname) && !url.pathname.includes('sprite');
    event.respondWith(fixed ? savedFirst(event, MAP, 800) : networkFirst(event, MAP));
  }
});

async function appFile(request) {
  const cache = await caches.open(APP);
  const saved = await cache.match(request.mode === 'navigate' ? '/' : request, { ignoreVary: true });
  return saved ?? fetch(request);
}

async function savedFirst(event, name, max) {
  const cache = await caches.open(name);
  const saved = await cache.match(event.request, { ignoreVary: true });
  if (saved) return saved;
  const response = await fetch(event.request);
  if (response.status === 200) event.waitUntil(cache.put(event.request, response.clone()).then(() => trim(cache, max)).catch(() => {}));
  return response;
}

async function networkFirst(event, name) {
  const cache = await caches.open(name);
  const fresh = fetch(event.request).then((response) => {
    if (response.status === 200) event.waitUntil(cache.put(event.request, response.clone()).catch(() => {}));
    return response;
  });
  const saved = await cache.match(event.request, { ignoreVary: true });
  if (!saved) return fresh;
  // With weak signal, don't hold up the map for longer than this.
  const patience = new Promise((resolve) => setTimeout(resolve, 3000, saved));
  return Promise.race([fresh.catch(() => saved), patience]);
}

/** Drops the oldest entries. Checked only now and then, because counting is slow. */
async function trim(cache, max) {
  if (Math.random() > 0.1) return;
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((key) => cache.delete(key)));
}
