// ANDROMEDA Service Worker — strictly static shell caching only.
// v3 purges legacy v2 caches and explicitly refuses /api/, /v1/, /v2/, /downloads/,
// authenticated requests, and private/no-store responses.
const CACHE_NAME = 'andromeda-shell-v3';
const SHELL_ASSETS = [
  '/',
  '/offline.html',
  '/manifest.webmanifest',
  '/theme-init.js',
  '/icon.svg',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
];

const NEVER_CACHE_PREFIXES = ['/api/', '/v1/', '/v2/', '/downloads/'];
const STATIC_EXT_RE = /\.(?:js|mjs|css|png|jpg|jpeg|webp|svg|ico|woff2?|ttf|webmanifest)$/i;

function isSensitiveOrExcluded(url, req) {
  if (url.origin !== self.location.origin) return true;
  if (NEVER_CACHE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return true;
  if (req.headers.has('authorization') || req.headers.has('x-auth-token') || req.headers.has('x-profile-id')) return true;
  if (req.headers.has('range')) return true;
  return false;
}

function isCacheableResponse(res) {
  if (!res || !res.ok || res.status !== 200) return false;
  if (res.type !== 'basic') return false;
  const cc = (res.headers.get('cache-control') || '').toLowerCase();
  if (cc.includes('no-store') || cc.includes('private')) return false;
  const cd = (res.headers.get('content-disposition') || '').toLowerCase();
  if (cd.includes('attachment')) return false;
  return true;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        SHELL_ASSETS.map((asset) =>
          fetch(asset, { cache: 'reload' }).then((res) => (isCacheableResponse(res) ? cache.put(asset, res) : undefined))
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (type === 'CLEAR_CACHE') {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Never intercept or cache API, auth, v1/v2 data, downloads, Range, or cross-origin traffic
  if (isSensitiveOrExcluded(url, req)) return;

  // Navigation requests: network-first, update only clean '/' shell cache, fallback to / -> /offline.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (url.pathname === '/' && !url.search && isCacheableResponse(res)) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const offline = await cache.match('/offline.html');
          if (offline) return offline;
          const shell = await cache.match('/');
          if (shell) return shell;
          return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
        })
    );
    return;
  }

  // Vite-hashed immutable static bundles: cache-first for fast standalone launches
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req)
          .then((res) => {
            if (isCacheableResponse(res)) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => new Response('', { status: 504, statusText: 'Gateway Timeout' }));
      })
    );
    return;
  }

  // Other public static shell assets: network-first with cache fallback
  if (STATIC_EXT_RE.test(url.pathname)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (isCacheableResponse(res)) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          return cached || new Response('', { status: 503, statusText: 'Offline' });
        })
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'ANDROMEDA',
    body: 'Время для короткой отметки состояния, если сейчас удобно.',
    url: '/?tab=tracker',
    tag: 'andromeda-checkin',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: payload.tag,
      data: { url: payload.url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = (event.notification.data && event.notification.data.url) || '/';
  let targetUrl = '/';
  try {
    const resolved = new URL(rawUrl, self.location.origin);
    if (resolved.origin === self.location.origin) {
      targetUrl = resolved.pathname + resolved.search + resolved.hash;
    }
  } catch {
    targetUrl = '/';
  }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          if ('navigate' in client) client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
