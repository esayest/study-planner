/**
 * Service Worker for Study Planner PWA
 * آکادمی دکتر شهروز فروتن کیا
 * طراح و توسعه‌دهنده: محمد شکیبا (Mohammad Shakiba)
 * نسخه: 1.1.35
 */

const CACHE_NAME = 'study-planner-pwa-v1.1.35';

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
  './assets/icons/favicon-32.png'
];

// فایل‌های کمکی و اختیاری (شکست کش این موارد مانع کارکرد هسته نمی‌شود)
const OPTIONAL_ASSETS = [
  './index-mobile-standalone.html'
];

// مرحله نصب (Installation & Pre-caching)
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // ۱. کش کردن فایل‌های حیاتی و اصلی: در صورت بروز هرگونه خطا در این مرحله،
      // پرامیس ریجکت شده و نصب متوقف می‌شود تا سرویس‌ورکر و کش معتبر قبلی فعال باقی بماند.
      await cache.addAll(CORE_ASSETS);

      // ۲. کش کردن دارایی‌های اختیاری: با Promise.allSettled مدیریت می‌شود تا شکست آنها به هسته آسیب نزند
      if (OPTIONAL_ASSETS.length > 0) {
        await Promise.allSettled(
          OPTIONAL_ASSETS.map((asset) =>
            cache.add(asset).catch((err) => {
              console.warn('[SW] Optional asset pre-cache skipped:', asset, err);
            })
          )
        );
      }

      // تنها پس از اطمینان کامل از ذخیره شدن دارایی‌های حیاتی، سرویس‌ورکر جدید آماده فعال‌سازی می‌شود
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
    event.respondWith(
      fetch(event.request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      }).catch(async () => {
        const cached =
          (await caches.match(event.request)) ||
          (await caches.match(event.request, { ignoreSearch: true })) ||
          (await caches.match('./index.html')) ||
          (await caches.match('./'));

        if (cached) {
          return cached;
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
        fetch(event.request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
        }).catch(() => {/* وضعیت آفلاین */});

        return cachedResponse;
      }

      // در صورت عدم وجود در کش، دریافت از شبکه و ذخیره در کش
      return fetch(event.request).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse;
        }

        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseToCache);
        });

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
