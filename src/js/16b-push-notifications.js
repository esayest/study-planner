  // ==================== اعلان‌های وب‌پوش (PWA Web Push Notifications) ====================
  let isPushSubscribedLocal = false;
  let isPushBusy = false;
  let pushSwMessageListenerBound = false;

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

  function updatePushBellUI() {
    if (typeof document === 'undefined') return;
    const dot = document.getElementById('push-status-dot');
    const mobileDot = document.getElementById('mobile-menu-push-dot');
    const btn = document.getElementById('btn-push-notifications');
    const mobileLabel = document.getElementById('mobile-menu-push-label');

    if (dot) {
      dot.classList.toggle('hidden', !isPushSubscribedLocal);
    }
    if (mobileDot) {
      mobileDot.classList.toggle('hidden', !isPushSubscribedLocal);
    }
    if (btn) {
      btn.title = isPushSubscribedLocal
        ? 'یادآور پایان برنامه فعال است (ساعت ۹ و ۱۵)'
        : 'تنظیمات اعلان یادآور پایان برنامه';
      btn.classList.toggle('border-emerald-500/50', isPushSubscribedLocal);
      btn.classList.toggle('text-emerald-300', isPushSubscribedLocal);
      btn.classList.toggle('border-slate-700', !isPushSubscribedLocal);
      btn.classList.toggle('text-slate-300', !isPushSubscribedLocal);
    }
    if (mobileLabel) {
      mobileLabel.textContent = isPushSubscribedLocal ? 'اعلان یادآور (فعال)' : 'اعلان یادآور پایان برنامه';
    }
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
    return true;
  }

  async function initPushNotificationState() {
    bindPushSwMessageListener();
    const support = getPushSupportStatus();
    if (!support.supported || !currentAuthSession || !currentAuthSession.user) {
      isPushSubscribedLocal = false;
      updatePushBellUI();
      return;
    }

    try {
      if (Notification.permission !== 'granted') {
        isPushSubscribedLocal = false;
        updatePushBellUI();
        return;
      }
      const reg = await navigator.serviceWorker.getRegistration('./') || await navigator.serviceWorker.getRegistration();
      if (!reg || !reg.pushManager) {
        isPushSubscribedLocal = false;
        updatePushBellUI();
        return;
      }
      const existingSub = await reg.pushManager.getSubscription();
      if (!existingSub) {
        isPushSubscribedLocal = false;
        updatePushBellUI();
        return;
      }

      isPushSubscribedLocal = true;
      updatePushBellUI();

      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        try {
          await savePushSubscriptionToSupabase(existingSub);
        } catch (err) {
          // اگر این endpoint متعلق به حساب کاربری قبلی روی همین مرورگر بوده، اشتراک تازه می‌سازیم
          const code = String((err && err.code) || '');
          if (code === '42501' || code === '23505') {
            try {
              await existingSub.unsubscribe();
              const freshSub = await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
              });
              await savePushSubscriptionToSupabase(freshSub);
            } catch (reErr) {
              console.warn('[Push Resync]', reErr);
              isPushSubscribedLocal = false;
              updatePushBellUI();
            }
          } else {
            console.warn('[Push Sync]', err);
          }
        }
      }
    } catch (e) {
      isPushSubscribedLocal = false;
      updatePushBellUI();
    }
  }

  async function enablePushNotifications() {
    if (isPushBusy) return false;
    const support = getPushSupportStatus();
    if (!support.supported) {
      if (support.reason === 'ios-install-required') {
        showToast('در آیفون/آیپد ابتدا از منوی Share گزینه «Add to Home Screen» را بزنید و از آیکون برنامه وارد شوید.', 'warning');
      } else if (support.reason === 'insecure') {
        showToast('اعلان‌های پوش فقط در نسخه HTTPS یا localhost قابل فعال‌سازی هستند.', 'warning');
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
    renderPushSettingsModalContent();
    try {
      let permission = Notification.permission;
      if (permission === 'default') {
        permission = await Notification.requestPermission();
      }
      if (permission !== 'granted') {
        isPushSubscribedLocal = false;
        updatePushBellUI();
        showToast('اجازه نمایش اعلان در مرورگر داده نشد. لطفاً از تنظیمات سایت در مرورگر اعلان را مجاز کنید.', 'warning');
        return false;
      }

      const reg = await getPushServiceWorkerRegistration();
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
      }

      try {
        await savePushSubscriptionToSupabase(sub);
      } catch (saveErr) {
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

      isPushSubscribedLocal = true;
      updatePushBellUI();
      showToast('اعلان‌های یادآور با موفقیت در این دستگاه فعال شد (ساعت ۹ صبح و ۱۵ عصر در روز پایانی برنامه).', 'success');
      return true;
    } catch (err) {
      console.warn('[Push Enable]', err);
      isPushSubscribedLocal = false;
      updatePushBellUI();
      showToast('خطا در فعال‌سازی اعلان‌ها: ' + ((err && err.message) || err), 'error');
      return false;
    } finally {
      isPushBusy = false;
      renderPushSettingsModalContent();
    }
  }

  async function disablePushNotifications({ silent = false } = {}) {
    if (isPushBusy) return false;
    isPushBusy = true;
    if (!silent) renderPushSettingsModalContent();
    try {
      const reg = (typeof navigator !== 'undefined' && 'serviceWorker' in navigator)
        ? (await navigator.serviceWorker.getRegistration('./') || await navigator.serviceWorker.getRegistration())
        : null;
      const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
      const endpoint = sub ? sub.endpoint : null;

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

      if (sub) {
        await sub.unsubscribe().catch(() => {});
      }

      isPushSubscribedLocal = false;
      updatePushBellUI();
      if (!silent) {
        showToast('اعلان‌های یادآور در این دستگاه غیرفعال شد.', 'info');
      }
      return true;
    } catch (err) {
      console.warn('[Push Disable]', err);
      if (!silent) {
        showToast('خطا در غیرفعال‌سازی اعلان: ' + ((err && err.message) || err), 'error');
      }
      return false;
    } finally {
      isPushBusy = false;
      if (!silent) renderPushSettingsModalContent();
    }
  }

  async function cleanupPushSubscriptionOnLogout() {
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
      updatePushBellUI();
    }
  }

  async function sendTestPushNotification() {
    if (isPushBusy) return;
    const sb = initSupabaseClient();
    if (!sb || !currentAuthSession) {
      showToast('ابتدا وارد حساب کاربری شوید.', 'warning');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      showToast('اتصال اینترنت برقرار نیست.', 'warning');
      return;
    }

    isPushBusy = true;
    renderPushSettingsModalContent();
    try {
      const { data: sessionRes } = await sb.auth.getSession();
      const token = sessionRes && sessionRes.session && sessionRes.session.access_token;
      if (!token) throw new Error('نشست کاربری منقضی شده است.');

      const res = await fetch(`${SUPABASE_URL}/functions/v1/send-plan-reminders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_PUBLISHABLE_KEY,
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'test' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      if (Number(json.sent || 0) > 0) {
        showToast('اعلان آزمایشی ارسال شد؛ تا چند لحظه دیگر روی دستگاه نمایش داده می‌شود.', 'success');
      } else {
        showToast('اشتراک فعالی روی سرور یافت نشد؛ لطفاً یک‌بار اعلان را غیرفعال و مجدداً فعال کنید.', 'warning');
      }
    } catch (err) {
      console.warn('[Push Test]', err);
      showToast('خطا در ارسال اعلان آزمایشی: ' + ((err && err.message) || err), 'error');
    } finally {
      isPushBusy = false;
      renderPushSettingsModalContent();
    }
  }

  function closePushSettingsModal() {
    const existing = document.getElementById('push-settings-modal-overlay');
    if (existing) {
      if (typeof existing._closeModal === 'function') existing._closeModal();
      else existing.remove();
    }
  }

  function renderPushSettingsModalContent() {
    const bodyEl = document.getElementById('push-settings-modal-body');
    if (!bodyEl) return;

    const support = getPushSupportStatus();
    const permission = (typeof Notification !== 'undefined') ? Notification.permission : 'unsupported';
    const disabledAttr = isPushBusy ? 'disabled' : '';
    const disabledCls = isPushBusy ? ' opacity-60 pointer-events-none' : '';

    if (!support.supported) {
      let reasonHtml = 'این مرورگر از اعلان‌های وب‌پوش پشتیبانی نمی‌کند.';
      if (support.reason === 'ios-install-required') {
        reasonHtml = 'برای دریافت اعلان در آیفون و آیپد، ابتدا در سافاری دکمه <strong>Share</strong> را بزنید و گزینه <strong>Add to Home Screen</strong> را انتخاب کنید، سپس از طریق آیکون نصب‌شده وارد سامانه شوید.';
      } else if (support.reason === 'insecure') {
        reasonHtml = 'اعلان‌های مرورگر تنها در نسخه آنلاین (HTTPS) فعال هستند.';
      }
      bodyEl.innerHTML = `
        <div class="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 leading-relaxed">
          ${reasonHtml}
        </div>
      `;
      return;
    }

    if (permission === 'denied') {
      bodyEl.innerHTML = `
        <div class="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-900 leading-relaxed space-y-1.5">
          <p class="font-bold">دسترسی اعلان در مرورگر مسدود شده است.</p>
          <p class="text-[11px] text-rose-800">برای فعال‌سازی، روی آیکون قفل/تنظیمات کنار آدرس سایت کلیک کنید، مجوز <strong>Notifications</strong> را روی <strong>Allow</strong> قرار دهید و صفحه را تازه‌سازی کنید.</p>
        </div>
      `;
      return;
    }

    if (isPushSubscribedLocal) {
      bodyEl.innerHTML = `
        <div class="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex items-start gap-2.5">
          <span class="w-2.5 h-2.5 rounded-full bg-emerald-500 mt-1 shrink-0"></span>
          <div class="text-xs text-emerald-950 leading-relaxed">
            <p class="font-bold">اعلان یادآور در این دستگاه فعال است</p>
            <p class="text-[11px] text-emerald-800 mt-0.5">در هر روزی که آخرین روز برنامه یکی از دانش‌آموزان شما باشد، ساعت <strong>۹ صبح</strong> و <strong>۱۵ عصر</strong> (به‌وقت ایران) اعلان دریافت می‌کنید.</p>
          </div>
        </div>
        <div class="flex flex-col gap-2 pt-1">
          <button type="button" id="btn-push-send-test" ${disabledAttr} class="w-full py-2.5 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition cursor-pointer active:scale-[0.99]${disabledCls}">
            ${isPushBusy ? 'لطفاً صبر کنید...' : 'ارسال اعلان آزمایشی'}
          </button>
          <button type="button" id="btn-push-disable" ${disabledAttr} class="w-full py-2 px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition cursor-pointer${disabledCls}">
            غیرفعال‌سازی اعلان در این دستگاه
          </button>
        </div>
      `;
      bodyEl.querySelector('#btn-push-send-test')?.addEventListener('click', () => sendTestPushNotification());
      bodyEl.querySelector('#btn-push-disable')?.addEventListener('click', () => disablePushNotifications());
      return;
    }

    bodyEl.innerHTML = `
      <div class="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 leading-relaxed space-y-1.5">
        <p class="font-bold text-slate-900">یادآور خودکار پایان برنامه دانش‌آموزان</p>
        <p class="text-[11px] text-slate-600">با فعال‌سازی اعلان‌ها، در هر روزی که آخرین روز «بازه زمانی» برنامه یک دانش‌آموز باشد، ساعت <strong>۹ صبح</strong> و <strong>۱۵ عصر</strong> (حتی در صورت بسته بودن مرورگر) به شما اطلاع داده می‌شود.</p>
      </div>
      <button type="button" id="btn-push-enable" ${disabledAttr} class="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition cursor-pointer active:scale-[0.99]${disabledCls}">
        ${isPushBusy ? 'در حال فعال‌سازی...' : 'فعالسازی اعلان‌ها در این دستگاه'}
      </button>
    `;
    bodyEl.querySelector('#btn-push-enable')?.addEventListener('click', () => enablePushNotifications());
  }

  function openPushSettingsModal() {
    if (typeof document === 'undefined') return;
    closePushSettingsModal();

    const overlay = document.createElement('div');
    overlay.id = 'push-settings-modal-overlay';
    overlay.className = 'fixed inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-[90] p-4';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'push-settings-modal-title');
    overlay.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full overflow-hidden text-right" dir="rtl">
        <div class="bg-slate-50 border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200/80 flex items-center justify-center shrink-0">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/></svg>
            </span>
            <h3 id="push-settings-modal-title" class="text-xs sm:text-sm font-extrabold text-slate-900 truncate">اعلان یادآور پایان برنامه</h3>
          </div>
          <button type="button" id="btn-close-push-modal" class="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer shrink-0" aria-label="بستن">&times;</button>
        </div>
        <div id="push-settings-modal-body" class="p-4 space-y-3"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    const closeModal = () => {
      document.removeEventListener('keydown', onKeyDown);
      overlay._closeModal = null;
      overlay.remove();
    };
    overlay._closeModal = closeModal;
    const onKeyDown = (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeModal();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    overlay.querySelector('#btn-close-push-modal')?.addEventListener('click', closeModal);
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) closeModal();
    });

    renderPushSettingsModalContent();
    initPushNotificationState().then(() => renderPushSettingsModalContent()).catch(() => {});
  }

  function consumePendingPushNavigationParams() {
    if (typeof window === 'undefined' || !window.location) return null;
    try {
      const url = new URL(window.location.href);
      const studentId = url.searchParams.get('student');
      const openStudents = url.searchParams.get('open_students') === '1';
      if (!studentId && !openStudents) return null;

      url.searchParams.delete('student');
      url.searchParams.delete('open_students');
      if (window.history && typeof window.history.replaceState === 'function') {
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
      return { studentId: studentId || null, openStudents };
    } catch (e) {
      return null;
    }
  }

  function handlePushNavigationTarget(target) {
    if (!target || !currentAuthSession) return false;
    if (target.studentId) {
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
