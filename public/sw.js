// ATIS app-shell service worker: offline launch + cached hashed assets.
// Live API (/api/), the ~90MB Kokoro model (/models/) and WASM runtime
// (/wasm/) are passed through untouched — the worker seeds/caches those
// itself via the Cache API. Bump VERSION to invalidate the shell cache.
const CACHE = 'atis-shell-v1';
const KEEP = new Set([CACHE, 'transformers-cache', 'kokoro-voices']);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(['/index.html', '/manifest.webmanifest', '/icons/icon-192.png']);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (!KEEP.has(key)) await caches.delete(key);
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // fonts etc: plain network
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/models/') ||
    url.pathname.startsWith('/wasm/') ||
    request.headers.has('range')
  ) return; // live data / large files / media ranges: let the network handle it

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(request);
          const cache = await caches.open(CACHE);
          cache.put('/index.html', res.clone());
          return res;
        } catch {
          const cached = await caches.match('/index.html');
          if (cached) return cached;
          throw new Error('Offline and no cached app shell');
        }
      })()
    );
    return;
  }

  // Hashed JS/CSS/images: cache-first (immutable per deploy), then network.
  event.respondWith(
    (async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      const res = await fetch(request);
      if (res.ok) {
        const cache = await caches.open(CACHE);
        cache.put(request, res.clone());
      }
      return res;
    })()
  );
});
