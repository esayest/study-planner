/**
 * Service Worker for Study Planner PWA
 * آکادمی دکتر شهروز فروتن کیا
 * طراح و توسعه‌دهنده: محمد شکیبا (Mohammad Shakiba)
 * نسخه: 1.1.62
 */

const CACHE_NAME = 'study-planner-pwa-v1.1.62';

// فایل‌های حیاتی مورد نیاز برنامه در حالت آفلاین
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './js/tailwindcss.js',
  './js/supabase.min.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/favicon-32.png',
  // فونت‌های دانا و پیدا (از assets بارگذاری می‌شوند تا حجم index.html کاهش یابد)
  './assets/fonts/dana-regular.woff2',
  './assets/fonts/dana-medium.woff2',
  './assets/fonts/dana-demibold.woff2',
  './assets/fonts/dana-bold.woff2',
  './assets/fonts/PeydaWeb-Regular.woff2',
  './assets/fonts/PeydaWeb-Medium.woff2',
  './assets/fonts/PeydaWeb-SemiBold.woff2',
  './assets/fonts/PeydaWeb-Bold.woff2',
  // آرم‌ها و تصویر جلد پاییزی
  './assets/academy-logo-dark-transparent.png',
  './assets/academy-logo-transparent.png',
  './assets/cover-autumn-bg.jpg'
];

// فایل‌های کمکی و اختیاری (شکست کش این موارد مانع کارکرد هسته نمی‌شود)
const OPTIONAL_ASSETS = [
  './index-mobile-standalone.html'
];

async function cleanRedirectedResponse(response) {
  if (!response || !response.redirected) return response;
  const body = await response.arrayBuffer();
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: new Headers(response.headers),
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

      if (OPTIONAL_ASSETS.length > 0) {
        await Promise.allSettled(
          OPTIONAL_ASSETS.map((asset) =>
            fetchAndCacheClean(cache, asset).catch((err) => {
              console.warn('[SW] Optional asset pre-cache skipped:', asset, err);
            })
          )
        );
      }

      await self.skipWaiting();
    })
  );
});

// مرحله فعال‌سازی و پاک‌سازی کش‌های قدیمی (Activation & Cache Cleanup)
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
    }).then(() => self.clients.claim())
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
    event.respondWith(
      fetch(event.request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseToCache = networkResponse.clone();
          event.waitUntil((async () => {
            try {
              const cache = await caches.open(CACHE_NAME);
              const clean = await cleanRedirectedResponse(responseToCache);
              if (isShellRoute) {
                await cache.put('./', clean.clone());
                await cache.put('./index.html', clean.clone());
              }
              await cache.put(event.request, clean);
            } catch (err) {
              console.warn('[SW] Navigate cache update failed:', err);
            }
          })());
        }
        return networkResponse;
      }).catch(async () => {
        const cached =
          (await caches.match(event.request)) ||
          (await caches.match(event.request, { ignoreSearch: true })) ||
          (await caches.match('./index.html')) ||
          (await caches.match('./'));

        if (cached) {
          return cleanRedirectedResponse(cached);
        }

        return new Response('در حالت آفلاین، نسخه ذخیره‌شده صفحه در دسترس نیست.', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      })
    );
    return;
  }

  // برای فایل‌های استاتیک دیگر (فونت‌ها، تصاویر، آیکون‌ها): Cache-First با Fallback به شبکه
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        // بازگردانی از کش و به‌روزرسانی نامحسوس در پس‌زمینه (Stale-While-Revalidate)
        event.waitUntil(
          fetch(event.request).then(async (networkResponse) => {
            if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
              const cache = await caches.open(CACHE_NAME);
              await cache.put(event.request, await cleanRedirectedResponse(networkResponse));
            }
          }).catch(() => {/* وضعیت آفلاین */})
        );

        return cachedResponse;
      }

      // در صورت عدم وجود در کش، دریافت از شبکه و ذخیره در کش
      return fetch(event.request).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse;
        }

        const responseToCache = networkResponse.clone();
        event.waitUntil((async () => {
          try {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(event.request, await cleanRedirectedResponse(responseToCache));
          } catch (err) {}
        })());

        return networkResponse;
      }).catch(async () => {
        const fallback = await caches.match(event.request, { ignoreSearch: true });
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
});
