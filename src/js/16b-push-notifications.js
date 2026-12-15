  // ==================== اعلان‌های وب‌پوش (PWA Web Push Opt-In Pop-up) ====================
  const STORAGE_KEY_PUSH_PROMPT_STATE_PREFIX = 'forootan_kia_push_prompt_';
  const STORAGE_KEY_PUSH_SYNC_CACHE_PREFIX = 'forootan_kia_push_sync_';
  const PUSH_PROMPT_SNOOZE_MS = 3 * 24 * 60 * 60 * 1000; // ۳ روز یادآوری مجدد پس از «بعداً»
  const PUSH_SYNC_REFRESH_MS = 7 * 24 * 60 * 60 * 1000; // همگام‌سازی مجدد اشتراک بدون تغییر هر ۷ روز

  let isPushSubscribedLocal = false;
  let isPushBusy = false;
  let hasPushInitCompleted = false;
  let pendingPushOnlineSync = false;
  let pushSwMessageListenerBound = false;
  let pushOnlineListenerBound = false;
  let pushPromptTimer = null;
  let queuedPushNavigationTarget = null;
  let pushInitSeq = 0;

  function isSecurePushContext() {
    if (typeof window === 'undefined' || !window.location) return false;
    const protocol = window.location.protocol || '';
    const hostname = window.location.hostname || '';
    return protocol === 'https:' ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '[::1]' ||
      hostname.endsWith('.localhost');
  }

  function isIosDevice() {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /iPad|iPhone|iPod/i.test(ua) ||
      (navigator.platform === 'MacIntel' && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1);
  }

  function isStandalonePwaMode() {
    if (typeof window === 'undefined') return false;
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
      if (typeof navigator !== 'undefined' && navigator.standalone === true) return true;
    } catch (e) {}
    return false;
  }

  function getPushSupportStatus() {
    if (!isSecurePushContext()) {
      return { supported: false, reason: 'insecure' };
    }
    if (isIosDevice() && !isStandalonePwaMode()) {
      return { supported: false, reason: 'ios-install-required' };
    }
    const hasApis = Boolean(
      typeof window !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window
    );
    if (!hasApis) {
      return { supported: false, reason: 'unsupported' };
    }
    return { supported: true, reason: 'ok' };
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  function extractPushSubscriptionKeys(subscription) {
    if (!subscription || typeof subscription.toJSON !== 'function') return null;
    const json = subscription.toJSON();
    if (!json || !json.endpoint || !json.keys || !json.keys.p256dh || !json.keys.auth) {
      return null;
    }
    return {
      endpoint: String(json.endpoint),
      p256dh: String(json.keys.p256dh),
      auth: String(json.keys.auth),
    };
  }

  function getPushPromptStorageKey() {
    const uid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : '';
    return uid ? `${STORAGE_KEY_PUSH_PROMPT_STATE_PREFIX}${uid}` : '';
  }

  function readPushPromptState() {
    const key = getPushPromptStorageKey();
    if (!key) return null;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function writePushPromptState(stateObj) {
    const key = getPushPromptStorageKey();
    if (!key) return;
    try {
      if (!stateObj) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(stateObj));
    } catch (e) {}
  }

  function getPushSyncCacheKey() {
    const uid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : '';
    return uid ? `${STORAGE_KEY_PUSH_SYNC_CACHE_PREFIX}${uid}` : '';
  }

  function buildPushSubscriptionFingerprint(uid, keys) {
    if (!uid || !keys) return '';
    return `${uid}|${keys.endpoint}|${keys.p256dh}|${keys.auth}`;
  }

  function readPushSyncCache() {
    const key = getPushSyncCacheKey();
    if (!key) return null;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function writePushSyncCache(cacheObj) {
    const key = getPushSyncCacheKey();
    if (!key) return;
    try {
      if (!cacheObj) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(cacheObj));
    } catch (e) {}
  }

  function isPushSubscriptionSyncFresh(uid, keys) {
    const fp = buildPushSubscriptionFingerprint(uid, keys);
    if (!fp) return false;
    const cached = readPushSyncCache();
    if (!cached || typeof cached !== 'object' || cached.fp !== fp) return false;
    return typeof cached.syncedAt === 'number' && (Date.now() - cached.syncedAt) < PUSH_SYNC_REFRESH_MS;
  }

  function bindPushOnlineRetryListener() {
    if (pushOnlineListenerBound) return;
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    pushOnlineListenerBound = true;
    window.addEventListener('online', () => {
      if (!pendingPushOnlineSync || isPushBusy) return;
      if (!currentAuthSession || !currentAuthSession.user) {
        pendingPushOnlineSync = false;
        return;
      }
      pendingPushOnlineSync = false;
      initPushNotificationState().catch(() => {});
    });
  }

  function shouldSuppressPushOptInPopup() {
    const saved = readPushPromptState();
    if (!saved || typeof saved !== 'object') return false;
    if (saved.never === true) return true;
    if (typeof saved.snoozeUntil === 'number' && Date.now() < saved.snoozeUntil) {
      return true;
    }
    return false;
  }

  function cancelPendingPushPromptTimer() {
    if (pushPromptTimer) {
      clearTimeout(pushPromptTimer);
      pushPromptTimer = null;
    }
  }

  async function getPushServiceWorkerRegistration(timeoutMs = 8000) {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      throw new Error('مرورگر از Service Worker پشتیبانی نمی‌کند.');
    }
    const existing = await navigator.serviceWorker.getRegistration('./').catch(() => null)
      || await navigator.serviceWorker.getRegistration().catch(() => null);
    if (!existing) {
      await navigator.serviceWorker.register('./sw.js');
    }
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => setTimeout(() => reject(new Error('زمان آماده‌سازی Service Worker به پایان رسید.')), timeoutMs)),
    ]);
  }

  async function savePushSubscriptionToSupabase(subscription) {
    const sb = initSupabaseClient();
    if (!sb || !currentAuthSession || !currentAuthSession.user) {
      throw new Error('نشست کاربری فعال نیست.');
    }
    const keys = extractPushSubscriptionKeys(subscription);
    if (!keys) {
      throw new Error('اطلاعات اشتراک اعلان مرورگر نامعتبر است.');
    }
    const counselorId = currentAuthSession.user.id;
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent)
      ? String(navigator.userAgent).slice(0, 280)
      : '';

    const row = {
      counselor_id: counselorId,
      endpoint: keys.endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      user_agent: ua,
    };

    const { error } = await sb
      .from('push_subscriptions')
      .upsert(row, { onConflict: 'endpoint' });

    if (error) {
      throw error;
    }
    writePushSyncCache({
      fp: buildPushSubscriptionFingerprint(counselorId, keys),
      syncedAt: Date.now(),
    });
    return true;
  }

  async function subscribeAndPersistPush(reg, { force = false } = {}) {
    let sub = await reg.pushManager.getSubscription();
    if (sub && !force && currentAuthSession && currentAuthSession.user) {
      const existingKeys = extractPushSubscriptionKeys(sub);
      if (existingKeys && isPushSubscriptionSyncFresh(currentAuthSession.user.id, existingKeys)) {
        return sub;
      }
    }
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }
    try {
      await savePushSubscriptionToSupabase(sub);
    } catch (saveErr) {
      // اگر این endpoint متعلق به حساب قبلی روی همین مرورگر بوده، اشتراک تازه می‌سازیم
      const code = String((saveErr && saveErr.code) || '');
      if (code === '42501' || code === '23505') {
        await sub.unsubscribe();
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
        await savePushSubscriptionToSupabase(sub);
      } else {
        throw saveErr;
      }
    }
    return sub;
  }

  function closePushOptInPopup() {
    cancelPendingPushPromptTimer();
    if (typeof document === 'undefined') return;
    const existing = document.getElementById('push-optin-popup-overlay');
    if (existing) {
      if (typeof existing._closeModal === 'function') existing._closeModal();
      else existing.remove();
    }
  }

  function hasBlockingModalOpen() {
    if (typeof document === 'undefined') return false;
    return Boolean(
      document.body.classList.contains('auth-locked') ||
      document.getElementById('sync-conflict-modal-overlay') ||
      document.getElementById('app-confirm-modal-overlay') ||
      document.getElementById('push-optin-popup-overlay')
    );
  }

  function showPushOptInPopup({ force = false } = {}) {
    if (typeof document === 'undefined') return false;
    if (!currentAuthSession || !currentAuthSession.user) return false;
    if (!force && (isPushSubscribedLocal || shouldSuppressPushOptInPopup() || hasBlockingModalOpen())) {
      return false;
    }

    const support = getPushSupportStatus();
    if (!support.supported && support.reason !== 'ios-install-required') {
      return false;
    }
    if (support.supported && typeof Notification !== 'undefined' && Notification.permission === 'denied') {
      return false;
    }

    closePushOptInPopup();

    const isIosInstallHint = !support.supported && support.reason === 'ios-install-required';
    const overlay = document.createElement('div');
    overlay.id = 'push-optin-popup-overlay';
    overlay.className = 'no-print fixed inset-0 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center z-[90] p-4 transition-opacity duration-200 opacity-0';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'push-optin-title');

    overlay.innerHTML = isIosInstallHint
      ? `
        <div class="push-popup-card bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full overflow-hidden text-right transform scale-95 transition-all duration-200" dir="rtl">
          <div class="bg-gradient-to-l from-indigo-50 via-sky-50 to-white border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/></svg>
              </div>
              <div class="min-w-0">
                <h3 id="push-optin-title" class="text-sm font-extrabold text-slate-900">یادآور پایان برنامه در آیفون</h3>
                <p class="text-[11px] text-slate-500 mt-0.5">نیاز به نصب روی صفحه اصلی</p>
              </div>
            </div>
            <button type="button" id="btn-push-optin-close" class="w-7 h-7 rounded-lg bg-white/80 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer shrink-0" aria-label="بستن">&times;</button>
          </div>
          <div class="p-5 space-y-4">
            <p class="text-xs text-slate-700 leading-relaxed">
              برای دریافت یادآور خودکار در روز پایانی برنامه دانش‌آموزان (ساعت <strong>۹ صبح</strong> و <strong>۱۵ عصر</strong>)، در سافاری دکمه <strong>Share</strong> را بزنید و گزینه <strong>Add to Home Screen</strong> را انتخاب کنید، سپس از طریق آیکون برنامه وارد شوید.
            </p>
            <div class="flex flex-col gap-2">
              <button type="button" id="btn-push-optin-later" class="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition cursor-pointer">
                متوجه شدم
              </button>
              <button type="button" id="btn-push-optin-never" class="w-full py-1.5 px-3 rounded-lg text-slate-400 hover:text-slate-600 text-[11px] font-semibold transition cursor-pointer">
                دیگر در این دستگاه نشان نده
              </button>
            </div>
          </div>
        </div>
      `
      : `
        <div class="push-popup-card bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full overflow-hidden text-right transform scale-95 transition-all duration-200" dir="rtl">
          <div class="bg-gradient-to-l from-emerald-50 via-teal-50/70 to-white border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm shrink-0">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/></svg>
              </div>
              <div class="min-w-0">
                <h3 id="push-optin-title" class="text-sm font-extrabold text-slate-900">فعالسازی یادآور پایان برنامه</h3>
                <p class="text-[11px] text-emerald-800/80 mt-0.5">اطلاع‌رسانی خودکار در روز پایانی</p>
              </div>
            </div>
            <button type="button" id="btn-push-optin-close" class="w-7 h-7 rounded-lg bg-white/80 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer shrink-0" aria-label="بستن">&times;</button>
          </div>
          <div class="p-5 space-y-4">
            <p class="text-xs text-slate-700 leading-relaxed">
              در هر روزی که آخرین روز «بازه زمانی» برنامه یکی از دانش‌آموزان شما باشد، ساعت <strong>۹ صبح</strong> و <strong>۱۵ عصر</strong> (حتی در صورت بسته بودن مرورگر) به شما یادآوری می‌شود.
            </p>
            <div class="flex flex-col gap-2">
              <button type="button" id="btn-push-optin-enable" class="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-xs sm:text-[13px] font-bold shadow-sm transition cursor-pointer">
                فعالسازی اعلان‌ها
              </button>
              <button type="button" id="btn-push-optin-later" class="w-full py-2 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer">
                فعلاً نه (بعداً یادآوری کن)
              </button>
              <button type="button" id="btn-push-optin-never" class="w-full py-1 px-3 rounded-lg text-slate-400 hover:text-slate-600 text-[11px] font-semibold transition cursor-pointer">
                در این دستگاه نشان نده
              </button>
            </div>
          </div>
        </div>
      `;

    document.body.appendChild(overlay);
    requestAnimationFrame(() => {
      overlay.classList.remove('opacity-0');
      const card = overlay.querySelector('.push-popup-card');
      if (card) card.classList.remove('scale-95');
    });

    const closeModal = () => {
      overlay._closeModal = null;
      overlay.classList.add('opacity-0');
      const card = overlay.querySelector('.push-popup-card');
      if (card) card.classList.add('scale-95');
      setTimeout(() => overlay.remove(), 180);
    };
    overlay._closeModal = closeModal;

    const snoozeAndClose = () => {
      writePushPromptState({ snoozeUntil: Date.now() + PUSH_PROMPT_SNOOZE_MS });
      closeModal();
    };
    const neverAndClose = () => {
      writePushPromptState({ never: true });
      closeModal();
    };

    overlay.querySelector('#btn-push-optin-close')?.addEventListener('click', snoozeAndClose);
    overlay.querySelector('#btn-push-optin-later')?.addEventListener('click', snoozeAndClose);
    overlay.querySelector('#btn-push-optin-never')?.addEventListener('click', neverAndClose);

    const enableBtn = overlay.querySelector('#btn-push-optin-enable');
    enableBtn?.addEventListener('click', async () => {
      if (isPushBusy) return;
      enableBtn.disabled = true;
      enableBtn.classList.add('opacity-60');
      enableBtn.textContent = 'در حال فعال‌سازی...';
      const ok = await enablePushNotifications();
      if (ok || (typeof Notification !== 'undefined' && Notification.permission === 'denied')) {
        closeModal();
      } else {
        enableBtn.disabled = false;
        enableBtn.classList.remove('opacity-60');
        enableBtn.textContent = 'فعالسازی اعلان‌ها';
      }
    });

    return true;
  }

  function schedulePushOptInPopup(delayMs = 900) {
    cancelPendingPushPromptTimer();
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (!currentAuthSession || !currentAuthSession.user) return;
    if (isPushSubscribedLocal || shouldSuppressPushOptInPopup()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const support = getPushSupportStatus();
    if (!support.supported && support.reason !== 'ios-install-required') return;
    if (support.supported && typeof Notification !== 'undefined' && Notification.permission === 'denied') return;

    const targetUid = currentAuthSession.user.id;
    pushPromptTimer = setTimeout(() => {
      pushPromptTimer = null;
      if (!currentAuthSession || !currentAuthSession.user || currentAuthSession.user.id !== targetUid) return;
      showPushOptInPopup();
    }, delayMs);
  }

  function canOfferPushInlineEnable() {
    if (!currentAuthSession || !currentAuthSession.user) return false;
    if (isPushSubscribedLocal) return false;
    const support = getPushSupportStatus();
    if (support.reason === 'ios-install-required') return true;
    if (!support.supported) return false;
    if (typeof Notification !== 'undefined') {
      if (Notification.permission === 'denied') return false;
      if (Notification.permission === 'granted' && !hasPushInitCompleted) return false;
    }
    return true;
  }

  function refreshPushReminderHintUI() {
    if (typeof updateTimeframeReminderHint === 'function') {
      updateTimeframeReminderHint();
    }
  }

  async function initPushNotificationState() {
    bindPushSwMessageListener();
    bindPushOnlineRetryListener();
    cancelPendingPushPromptTimer();
    const myInitSeq = ++pushInitSeq;
    hasPushInitCompleted = false;

    if (!currentAuthSession || !currentAuthSession.user) {
      pendingPushOnlineSync = false;
      isPushSubscribedLocal = false;
      hasPushInitCompleted = true;
      refreshPushReminderHintUI();
      return;
    }

    const targetUid = currentAuthSession.user.id;
    const isStillCurrent = () => Boolean(
      myInitSeq === pushInitSeq &&
      currentAuthSession &&
      currentAuthSession.user &&
      currentAuthSession.user.id === targetUid
    );

    const support = getPushSupportStatus();
    if (!support.supported) {
      pendingPushOnlineSync = false;
      isPushSubscribedLocal = false;
      hasPushInitCompleted = true;
      refreshPushReminderHintUI();
      if (support.reason === 'ios-install-required') {
        schedulePushOptInPopup(1200);
      }
      return;
    }

    if (isPushBusy) return;
    isPushBusy = true;
    try {
      const permission = Notification.permission;
      if (permission === 'denied') {
        pendingPushOnlineSync = false;
        isPushSubscribedLocal = false;
        return;
      }

      if (permission === 'granted') {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          const reg = await navigator.serviceWorker.getRegistration('./') || await navigator.serviceWorker.getRegistration();
          if (!isStillCurrent()) return;
          const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
          if (!isStillCurrent()) return;
          isPushSubscribedLocal = Boolean(sub);
          pendingPushOnlineSync = true;
          return;
        }
        const reg = await getPushServiceWorkerRegistration();
        if (!isStillCurrent()) return;
        await subscribeAndPersistPush(reg);
        if (!isStillCurrent()) return;
        pendingPushOnlineSync = false;
        isPushSubscribedLocal = true;
        return;
      }

      // permission === 'default': نمایش پاپ‌آپ فعال‌سازی اعلان پس از بارگذاری کامل
      isPushSubscribedLocal = false;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        pendingPushOnlineSync = true;
        return;
      }
      pendingPushOnlineSync = false;
      schedulePushOptInPopup(900);
    } catch (e) {
      console.warn('[Push Init]', e);
      if (isStillCurrent()) {
        isPushSubscribedLocal = false;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          pendingPushOnlineSync = true;
        }
      }
    } finally {
      isPushBusy = false;
      if (myInitSeq === pushInitSeq) {
        hasPushInitCompleted = true;
        refreshPushReminderHintUI();
      }
    }
  }

  async function sendPushActivationTest(endpoint) {
    const sb = initSupabaseClient();
    if (!sb || !currentAuthSession || !currentAuthSession.user) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    const { data: sessionRes, error: sessionErr } = await sb.auth.getSession();
    const token = sessionRes && sessionRes.session && sessionRes.session.access_token;
    if (sessionErr || !token) return false;

    const payload = { action: 'test' };
    if (endpoint) payload.endpoint = String(endpoint);

    const res = await fetch(`${SUPABASE_URL}/functions/v1/send-plan-reminders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_PUBLISHABLE_KEY,
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    return res.ok;
  }

  async function enablePushNotifications() {
    if (isPushBusy) return false;
    const support = getPushSupportStatus();
    if (!support.supported) {
      if (support.reason === 'ios-install-required') {
        showToast('در آیفون/آیپد ابتدا از منوی Share گزینه «Add to Home Screen» را بزنید و از آیکون برنامه وارد شوید.', 'warning');
      } else if (support.reason === 'insecure') {
        showToast('اعلان‌های پوش فقط در نسخه آنلاین (HTTPS) قابل فعال‌سازی هستند.', 'warning');
      } else {
        showToast('این مرورگر از اعلان‌های وب‌پوش (Web Push) پشتیبانی نمی‌کند.', 'warning');
      }
      return false;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      showToast('برای فعال‌سازی اعلان‌ها اتصال اینترنت لازم است.', 'warning');
      return false;
    }

    isPushBusy = true;
    try {
      let permission = Notification.permission;
      if (permission === 'default') {
        permission = await Notification.requestPermission();
      }
      if (permission !== 'granted') {
        isPushSubscribedLocal = false;
        showToast('اجازه نمایش اعلان در مرورگر داده نشد.', 'warning');
        return false;
      }

      const reg = await getPushServiceWorkerRegistration();
      const sub = await subscribeAndPersistPush(reg, { force: true });
      isPushSubscribedLocal = true;
      hasPushInitCompleted = true;
      pendingPushOnlineSync = false;
      writePushPromptState(null);
      showToast('اعلان‌های یادآور پایان برنامه فعال شد (ساعت ۹ صبح و ۱۵ عصر).', 'success');
      sendPushActivationTest(sub && sub.endpoint).catch((testErr) => {
        console.warn('[Push Activation Test]', testErr);
      });
      return true;
    } catch (err) {
      console.warn('[Push Enable]', err);
      isPushSubscribedLocal = false;
      showToast('خطا در فعال‌سازی اعلان‌ها: ' + ((err && err.message) || err), 'error');
      return false;
    } finally {
      isPushBusy = false;
      refreshPushReminderHintUI();
    }
  }

  async function cleanupPushSubscriptionOnLogout() {
    pushInitSeq++;
    pendingPushOnlineSync = false;
    cancelPendingPushPromptTimer();
    closePushOptInPopup();
    writePushSyncCache(null);
    try {
      const reg = (typeof navigator !== 'undefined' && 'serviceWorker' in navigator)
        ? (await navigator.serviceWorker.getRegistration('./') || await navigator.serviceWorker.getRegistration())
        : null;
      const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
      if (!sub) return;
      const endpoint = sub.endpoint;
      if (endpoint && currentAuthSession && currentAuthSession.user) {
        const sb = initSupabaseClient();
        if (sb && !(typeof navigator !== 'undefined' && navigator.onLine === false)) {
          await sb
            .from('push_subscriptions')
            .delete()
            .eq('endpoint', endpoint)
            .eq('counselor_id', currentAuthSession.user.id);
        }
      }
      await sub.unsubscribe().catch(() => {});
    } catch (e) {
      console.warn('[Push Logout Cleanup]', e);
    } finally {
      isPushSubscribedLocal = false;
      hasPushInitCompleted = false;
      refreshPushReminderHintUI();
    }
  }

  function consumePendingPushNavigationParams() {
    let targetFromUrl = null;
    if (typeof window !== 'undefined' && window.location) {
      try {
        const url = new URL(window.location.href);
        const studentId = url.searchParams.get('student');
        const openStudents = url.searchParams.get('open_students') === '1';
        if (studentId || openStudents) {
          url.searchParams.delete('student');
          url.searchParams.delete('open_students');
          if (window.history && typeof window.history.replaceState === 'function') {
            window.history.replaceState({}, '', url.pathname + url.search + url.hash);
          }
          targetFromUrl = { studentId: studentId || null, openStudents };
        }
      } catch (e) {}
    }

    const queued = queuedPushNavigationTarget;
    queuedPushNavigationTarget = null;
    return targetFromUrl || queued || null;
  }

  function handlePushNavigationTarget(target) {
    if (!target || (!target.studentId && !target.openStudents)) return false;
    const isAuthLocked = Boolean(
      typeof document !== 'undefined' &&
      document.body &&
      document.body.classList &&
      document.body.classList.contains('auth-locked')
    );
    if (!currentAuthSession || isAuthLocked) {
      // اگر تب روی صفحه ورود یا در حال راه‌اندازی است، مقصد اعلان صف می‌شود تا بلافاصله پس از ورود باز شود
      queuedPushNavigationTarget = {
        studentId: target.studentId || null,
        openStudents: Boolean(target.openStudents),
      };
      return false;
    }
    if (target.studentId) {
      if (activeStudentId && activeStudentId !== target.studentId && typeof confirmDiscardUnsavedRenameIfNeeded === 'function') {
        if (confirmDiscardUnsavedRenameIfNeeded(() => { openStudentById(target.studentId); })) {
          return true;
        }
      }
      openStudentById(target.studentId);
      return true;
    }
    if (target.openStudents) {
      openStudentsModal();
      return true;
    }
    return false;
  }

  function bindPushSwMessageListener() {
    if (pushSwMessageListenerBound) return;
    if (typeof navigator === 'undefined' || !navigator.serviceWorker || typeof navigator.serviceWorker.addEventListener !== 'function') {
      return;
    }
    pushSwMessageListenerBound = true;
    navigator.serviceWorker.addEventListener('message', (event) => {
      const msg = event && event.data;
      if (!msg || msg.type !== 'OPEN_PUSH_TARGET') return;
      handlePushNavigationTarget({
        studentId: msg.studentId || null,
        openStudents: Boolean(msg.openStudentsModal),
      });
    });
  }
