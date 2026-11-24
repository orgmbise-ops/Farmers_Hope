// Service Worker for 100% Offline-First APK and PWA
const CACHE_NAME = 'shamba-smart-v4';
const OFFLINE_URLS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/assets/aistudio/IMG_20260412_202715_a89599b2.png',
  '/assets/aistudio/1781632170308_812cc8ee.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[SW] Caching app shell for 100% offline usage');
      return cache.addAll(OFFLINE_URLS).catch((err) => console.warn('Cache prefill notice:', err));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE_NAME) {
            console.log('[SW] Clearing old cache:', name);
            return caches.delete(name);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Cache First with Network Fallback for assets, Network First with Cache Fallback for data
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip chrome-extension or external APIs except assets
  if (request.method !== 'GET') return;

  // App shell (HTML) is Network First, so a new deployment is picked up immediately.
  // Cached copy is only the offline fallback.
  if (url.origin === self.location.origin && (url.pathname === '/' || url.pathname === '/index.html')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => caches.match(request).then((res) => res || caches.match('/index.html')))
    );
    return;
  }

  // Static Assets (Cache First - file names are hashed per build)
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.jpg') ||
    url.pathname.endsWith('.svg') ||
    url.pathname === '/' ||
    url.pathname === '/index.html'
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((response) => {
            if (response.status === 200) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return response;
          })
          .catch(() => caches.match('/index.html'));
      })
    );
    return;
  }

  // Network First for API with graceful offline fallback
  event.respondWith(
    fetch(request).catch(() => caches.match(request).then((res) => res || caches.match('/index.html')))
  );
});
