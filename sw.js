/**
 * Service Worker for Study Planner PWA
 * آکادمی دکتر شهروز فروتن کیا
 * طراح و توسعه‌دهنده: محمد شکیبا (Mohammad Shakiba)
 * نسخه: 3.1.0
 */

const CACHE_NAME = 'study-planner-pwa-v3.1.0';
const NAVIGATE_NETWORK_TIMEOUT_MS = 4500;

// Critical offline shell assets
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './js/supabase.min.js',
  './assets/icons/icon-192.png?v=2',
  './assets/icons/apple-touch-icon.png?v=2',
  './assets/icons/favicon-32.png?v=2',
  './assets/fonts/dana-regular.woff2',
  './assets/fonts/dana-medium.woff2',
  './assets/fonts/dana-demibold.woff2',
  './assets/fonts/dana-bold.woff2',
  './assets/fonts/PeydaWeb-Regular.woff2',
  './assets/fonts/PeydaWeb-Medium.woff2',
  './assets/fonts/PeydaWeb-SemiBold.woff2',
  './assets/fonts/PeydaWeb-Bold.woff2',
  './assets/academy-logo-dark-transparent.png',
  './assets/academy-logo-transparent.png'
];

// Non-critical large assets pre-cached after activation
const OPTIONAL_ASSETS = [
  './assets/icons/icon-512.png?v=2',
  './assets/icons/icon-maskable-512.png?v=2',
  './assets/cover-autumn-bg.jpg',
  './assets/cover-winter-bg.jpg'
];

async function cleanRedirectedResponse(response) {
  if (!response || !response.redirected) return response;
  const body = await response.arrayBuffer();
  const headers = new Headers(response.headers);
  headers.delete('content-encoding');
  headers.delete('content-length');
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function fetchAndCacheClean(cache, asset) {
  const res = await fetch(new Request(asset, { cache: 'reload' }));
  if (!res || !res.ok) throw new Error('Failed to fetch ' + asset + ' (' + (res ? res.status : 'no response') + ')');
  const cleanRes = await cleanRedirectedResponse(res);
  await cache.put(asset, cleanRes);
}

let appCachePromise = null;
function getAppCache() {
  if (!appCachePromise) {
    appCachePromise = caches.open(CACHE_NAME).catch((err) => {
      appCachePromise = null;
      throw err;
    });
  }
  return appCachePromise;
}

async function matchCachedNavigation(cache, request, isShellRoute) {
  const cached = isShellRoute
    ? ((await cache.match('./index.html')) || (await cache.match('./')))
    : (
        (await cache.match(request)) ||
        (await cache.match(request, { ignoreSearch: true })) ||
        (await cache.match('./index.html')) ||
        (await cache.match('./'))
      );
  return cached ? cleanRedirectedResponse(cached) : null;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    getAppCache().then(async (cache) => {
      // Fetch HTML shell once and cache under both './' and './index.html' to halve install download size
      const otherCoreAssets = CORE_ASSETS.filter((asset) => asset !== './' && asset !== './index.html');
      await Promise.all([
        (async () => {
          const res = await fetch(new Request('./index.html', { cache: 'reload' }));
          if (!res || !res.ok) throw new Error('Failed to fetch ./index.html (' + (res ? res.status : 'no response') + ')');
          const cleanRes = await cleanRedirectedResponse(res);
          await Promise.all([
            cache.put('./', cleanRes.clone()),
            cache.put('./index.html', cleanRes),
          ]);
        })(),
        ...otherCoreAssets.map((asset) => fetchAndCacheClean(cache, asset)),
      ]);
      await self.skipWaiting();
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE_NAME) {
            return caches.delete(name);
          }
        })
      );
    }).then(async () => {
      if (self.registration && self.registration.navigationPreload && typeof self.registration.navigationPreload.enable === 'function') {
        try {
          await self.registration.navigationPreload.enable();
        } catch (err) {}
      }
      await self.clients.claim();
    }).then(async () => {
      if (OPTIONAL_ASSETS.length === 0) return;
      const cache = await getAppCache();
      await Promise.allSettled(
        OPTIONAL_ASSETS.map(async (asset) => {
          try {
            const existing = await cache.match(asset);
            if (!existing) {
              await fetchAndCacheClean(cache, asset);
            }
          } catch (err) {
            console.warn('[SW] Optional asset pre-cache skipped:', asset, err);
          }
        })
      );
    })
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (!url.protocol.startsWith('http')) return;
  if (url.origin !== self.location.origin) return;

  // Network-First with Navigation Preload + Lie-Fi timeout fallback for HTML shell
  if (event.request.mode === 'navigate') {
    const rootPath = new URL('./', self.location).pathname;
    const indexPath = new URL('./index.html', self.location).pathname;
    const isShellRoute = url.pathname === rootPath || url.pathname === indexPath;
    let cacheUpdatePromise = Promise.resolve();
    let backgroundWork = Promise.resolve();
    const preloadPromise = event.preloadResponse
      ? Promise.resolve(event.preloadResponse).catch(() => null)
      : Promise.resolve(null);

    const cacheLookupPromise = getAppCache()
      .then((cache) => matchCachedNavigation(cache, event.request, isShellRoute))
      .catch(() => null);

    const networkPromise = preloadPromise
      .then((preloaded) => preloaded || fetch(event.request))
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseToCache = networkResponse.clone();
          cacheUpdatePromise = (async () => {
            try {
              const cache = await getAppCache();
              const clean = await cleanRedirectedResponse(responseToCache);
              if (isShellRoute) {
                await cache.put('./', clean.clone());
                await cache.put('./index.html', clean);
              } else {
                await cache.put(event.request, clean);
              }
            } catch (err) {
              console.warn('[SW] Navigate cache update failed:', err);
            }
          })();
        }
        return networkResponse;
      });

    const responsePromise = (async () => {
      const cached = await cacheLookupPromise;
      if (cached) {
        let timeoutId = null;
        const timedOut = Symbol('timeout');
        try {
          const winner = await Promise.race([
            networkPromise.catch(() => null),
            new Promise((resolve) => {
              timeoutId = setTimeout(() => resolve(timedOut), NAVIGATE_NETWORK_TIMEOUT_MS);
            }),
          ]);
          if (timeoutId !== null) clearTimeout(timeoutId);
          if (winner === timedOut) {
            backgroundWork = networkPromise.then(() => cacheUpdatePromise, () => {});
            return cached;
          }
          if (winner && winner.ok) {
            backgroundWork = cacheUpdatePromise;
            return winner;
          }
          return cached;
        } catch (err) {
          if (timeoutId !== null) clearTimeout(timeoutId);
          return cached;
        }
      }

      try {
        const res = await networkPromise;
        if (res) {
          backgroundWork = cacheUpdatePromise;
          return res;
        }
      } catch (err) {}

      return new Response('در حالت آفلاین، نسخه ذخیره‌شده صفحه در دسترس نیست.', {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    })();

    event.respondWith(responsePromise);
    event.waitUntil(responsePromise.then(() => backgroundWork, () => {}));
    return;
  }

  // Cache-First for versioned immutable assets
  const isImmutableCoreAsset =
    url.pathname.includes('/assets/fonts/') ||
    url.pathname.includes('/assets/icons/') ||
    url.pathname.endsWith('/js/supabase.min.js') ||
    url.pathname.includes('/assets/academy-logo') ||
    url.pathname.includes('/assets/cover-');

  let staticBackgroundWork = Promise.resolve();
  const staticResponsePromise = getAppCache().then((cache) =>
    cache.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        if (!isImmutableCoreAsset) {
          // Stale-While-Revalidate for mutable static assets (e.g., manifest.json)
          staticBackgroundWork = fetch(event.request).then(async (networkResponse) => {
            if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
              await cache.put(event.request, await cleanRedirectedResponse(networkResponse));
            }
          }).catch(() => {});
        }

        return cachedResponse;
      }

      return fetch(event.request).then(async (networkResponse) => {
        if (!networkResponse || networkResponse.status >= 500) {
          const fallback = await cache.match(event.request, { ignoreSearch: true });
          if (fallback) return fallback;
        }
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse;
        }

        const responseToCache = networkResponse.clone();
        staticBackgroundWork = (async () => {
          try {
            await cache.put(event.request, await cleanRedirectedResponse(responseToCache));
          } catch (err) {}
        })();

        return networkResponse;
      }).catch(async () => {
        const fallback = await cache.match(event.request, { ignoreSearch: true });
        if (fallback) {
          return fallback;
        }

        return new Response('', {
          status: 503,
          statusText: 'Service Unavailable'
        });
      });
    })
  );

  event.respondWith(staticResponsePromise);
  event.waitUntil(staticResponsePromise.then(() => staticBackgroundWork, () => {}));
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { body: event.data ? event.data.text() : '' };
  }

  const title = payload.title || 'یادآور پایان برنامه دانش‌آموز';
  const options = {
    body: payload.body || 'امروز آخرین روز برنامه یکی از دانش‌آموزان شماست.',
    icon: './assets/icons/icon-192.png?v=2',
    badge: './assets/icons/favicon-32.png?v=2',
    dir: 'rtl',
    lang: 'fa',
    tag: payload.tag || 'study-planner-plan-reminder',
    renotify: true,
    data: {
      url: payload.url || './',
      studentId: payload.studentId || null,
      openStudentsModal: Boolean(payload.openStudentsModal),
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

function buildSafePushTargetUrl(data, scopeHref) {
  const scopeUrl = new URL(scopeHref);
  const rawUrl = data && typeof data.url === 'string' ? data.url.trim() : '';
  let targetUrl = new URL('./', scopeUrl);

  if (rawUrl) {
    try {
      // Resolve leading "/" paths relative to SW scope (supports GitHub Pages subpaths)
      const normalizedInput = rawUrl.startsWith('/') && !rawUrl.startsWith('//')
        ? rawUrl.replace(/^\/+/, './')
        : rawUrl;
      const candidate = new URL(normalizedInput, scopeUrl);
      if (candidate.origin === scopeUrl.origin && candidate.href.startsWith(scopeUrl.href)) {
        targetUrl = candidate;
      }
    } catch (e) {
      targetUrl = new URL('./', scopeUrl);
    }
  }

  if (data && data.studentId && !targetUrl.searchParams.has('student')) {
    targetUrl.searchParams.set('student', String(data.studentId));
  } else if (data && data.openStudentsModal && !targetUrl.searchParams.has('open_students')) {
    targetUrl.searchParams.set('open_students', '1');
  }
  return targetUrl.href;
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const targetUrl = buildSafePushTargetUrl(data, self.registration.scope);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && client.url.startsWith(self.registration.scope) && 'focus' in client) {
          client.postMessage({
            type: 'OPEN_PUSH_TARGET',
            studentId: data.studentId || null,
            openStudentsModal: Boolean(data.openStudentsModal),
          });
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
