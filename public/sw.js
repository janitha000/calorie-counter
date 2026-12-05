const CACHE_NAME = 'macroforge-v3';
const STATIC_ASSETS = [
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
];

const STATIC_EXT_REGEX = /\.(?:js|css|svg|png|jpg|jpeg|webp|gif|ico|woff2?|ttf|webmanifest)$/i;

const OFFLINE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>MacroForge • Offline</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0e0d0c; color: #ede9e6; font-family: system-ui, sans-serif; padding: 24px; text-align: center; }
    .card { max-width: 340px; padding: 24px; border-radius: 16px; background: #151312; border: 1px solid #282422; }
    h1 { margin: 0 0 8px; font-size: 18px; color: #10b981; }
    p { margin: 0 0 16px; font-size: 13px; color: #8e8680; line-height: 1.5; }
    button { background: #10b981; color: #0e0d0c; border: 0; border-radius: 10px; padding: 10px 18px; font-weight: 700; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <h1>You're offline</h1>
    <p>MacroForge needs a connection to sync meals with your database and AI nutrition engine.</p>
    <button onclick="location.reload()">Try again</button>
  </div>
</body>
</html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.origin) return;

  // Network-first for navigations with offline fallback (satisfies desktop PWA installability without stale cache)
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(
        () =>
          new Response(OFFLINE_HTML, {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          })
      )
    );
    return;
  }

  // Never cache Next.js RSC/router fetches or API calls
  if (
    url.pathname.startsWith('/api/') ||
    url.searchParams.has('_rsc') ||
    event.request.headers.get('RSC') === '1' ||
    event.request.headers.get('Next-Router-State-Tree')
  ) {
    return;
  }

  // Cache immutable Next.js static bundles and static media/manifest assets
  const isImmutableNextAsset = url.pathname.startsWith('/_next/static/');
  const isStaticFile = STATIC_EXT_REGEX.test(url.pathname);
  if (!isImmutableNextAsset && !isStaticFile) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached && isImmutableNextAsset) {
        return cached;
      }

      const fetched = fetch(event.request)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
          }
          return res;
        })
        .catch(() => cached);

      return cached || fetched;
    })
  );
});
