/**
 * Service Worker for Study Planner PWA
 * آکادمی دکتر شهروز فروتن کیا
 * طراح و توسعه‌دهنده: محمد شکیبا (Mohammad Shakiba)
 * نسخه: 2.1.3
 */

const CACHE_NAME = 'study-planner-pwa-v2.1.3';

// فایل‌های حیاتی مورد نیاز برنامه در حالت آفلاین (بارگذاری سریع اولیه)
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './js/supabase.min.js',
  './assets/icons/icon-192.png?v=2',
  './assets/icons/apple-touch-icon.png?v=2',
  './assets/icons/favicon-32.png?v=2',
  // فونت‌های دانا و پیدا (از assets بارگذاری می‌شوند تا حجم index.html کاهش یابد)
  './assets/fonts/dana-regular.woff2',
  './assets/fonts/dana-medium.woff2',
  './assets/fonts/dana-demibold.woff2',
  './assets/fonts/dana-bold.woff2',
  './assets/fonts/PeydaWeb-Regular.woff2',
  './assets/fonts/PeydaWeb-Medium.woff2',
  './assets/fonts/PeydaWeb-SemiBold.woff2',
  './assets/fonts/PeydaWeb-Bold.woff2',
  // آرم‌های اصلی آکادمی
  './assets/academy-logo-dark-transparent.png',
  './assets/academy-logo-transparent.png'
];

// فایل‌های حجیم غیرحیاتی (آیکون‌های ۵۱۲ و پس‌زمینه‌های فصلی): پس از فعال‌سازی در پس‌زمینه کش می‌شوند تا نصب اولیه مسدود نشود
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

// مرحله نصب (Installation & Pre-caching)
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(CORE_ASSETS.map((asset) => fetchAndCacheClean(cache, asset)));
      await self.skipWaiting();
    })
  );
});

// مرحله فعال‌سازی و پاک‌سازی کش‌های قدیمی (Activation & Cache Cleanup + Background Optional Pre-cache)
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
    }).then(() => self.clients.claim()).then(async () => {
      if (OPTIONAL_ASSETS.length === 0) return;
      const cache = await caches.open(CACHE_NAME);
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

// استراتژی پاسخ‌دهی به درخواست‌ها
self.addEventListener('fetch', (event) => {
  // فقط درخواست‌های GET با پروتکل http/https و هم‌مبدأ را مدیریت کن
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (!url.protocol.startsWith('http')) return;
  if (url.origin !== self.location.origin) return;

  // برای درخواست‌های ناوبری صفحه اصلی (HTML)، استراتژی Network-First جهت دریافت آنی تغییرات جدید
  if (event.request.mode === 'navigate') {
    const rootPath = new URL('./', self.location).pathname;
    const indexPath = new URL('./index.html', self.location).pathname;
    const isShellRoute = url.pathname === rootPath || url.pathname === indexPath;
    let backgroundWork = Promise.resolve();
    const responsePromise = fetch(event.request).then((networkResponse) => {
      if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
        const responseToCache = networkResponse.clone();
        backgroundWork = (async () => {
          try {
            const cache = await caches.open(CACHE_NAME);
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
    }).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = isShellRoute
        ? ((await cache.match('./index.html')) || (await cache.match('./')))
        : (
            (await cache.match(event.request)) ||
            (await cache.match(event.request, { ignoreSearch: true })) ||
            (await cache.match('./index.html')) ||
            (await cache.match('./'))
          );

      if (cached) {
        return cleanRedirectedResponse(cached);
      }

      return new Response('در حالت آفلاین، نسخه ذخیره‌شده صفحه در دسترس نیست.', {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    });

    event.respondWith(responsePromise);
    event.waitUntil(responsePromise.then(() => backgroundWork, () => {}));
    return;
  }

  // فایل‌های استاتیک نسخه‌بندی‌شده با CACHE_NAME (فونت‌ها، تصاویر، آیکون‌ها، کتابخانه Supabase): Cache-First خالص بدون ترافیک پس‌زمینه تکراری در هر بارگذاری
  const isImmutableCoreAsset =
    url.pathname.includes('/assets/fonts/') ||
    url.pathname.includes('/assets/icons/') ||
    url.pathname.endsWith('/js/supabase.min.js') ||
    url.pathname.includes('/assets/academy-logo') ||
    url.pathname.includes('/assets/cover-');

  let staticBackgroundWork = Promise.resolve();
  const staticResponsePromise = caches.open(CACHE_NAME).then((cache) =>
    cache.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        if (!isImmutableCoreAsset) {
          // برای سایر فایل‌های استاتیک مثل manifest.json، به‌روزرسانی نامحسوس در پس‌زمینه (Stale-While-Revalidate)
          staticBackgroundWork = fetch(event.request).then(async (networkResponse) => {
            if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
              await cache.put(event.request, await cleanRedirectedResponse(networkResponse));
            }
          }).catch(() => {/* وضعیت آفلاین */});
        }

        return cachedResponse;
      }

      // در صورت عدم وجود در کش، دریافت از شبکه و ذخیره در کش
      return fetch(event.request).then((networkResponse) => {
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

// دریافت اعلان‌های وب‌پوش (یادآور روز پایانی برنامه دانش‌آموزان)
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
      // مسیرهای شروع‌شده با «/» نسبت به scope اپلیکیشن (شامل زیرمسیر GitHub Pages) حل می‌شوند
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

// باز کردن مستقیم پرونده دانش‌آموز یا فهرست دانش‌آموزان هنگام کلیک روی اعلان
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
