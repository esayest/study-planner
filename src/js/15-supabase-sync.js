  const SUPABASE_AUTH_STORAGE_KEY = (() => {
    try {
      const host = new URL(SUPABASE_URL).hostname;
      const ref = host ? host.split('.')[0] : '';
      return ref ? `sb-${ref}-auth-token` : '';
    } catch (e) {
      return '';
    }
  })();

  let switchableAuthStorage = null;
  let lastSeenSupabaseAuthKey = '';
  let authRefreshInFlightPromise = null;
  let isIntentionalAuthSignOut = false;

  function createBlackoutSafeSupabaseFetch() {
    return async (input, init) => {
      if (isAppOffline()) {
        throw new TypeError('Failed to fetch');
      }
      const res = await fetch(input, init);
      if (res && !res.ok && res.headers && typeof res.headers.get === 'function') {
        const ct = String(res.headers.get('content-type') || '').toLowerCase();
        // National firewall / ISP block page / captive portal returning HTML instead of Supabase JSON
        if (ct.includes('text/html')) {
          throw new TypeError('Failed to fetch (HTML network block page)');
        }
      }
      return res;
    };
  }

  function syncSupabaseAutoRefreshForConnectivity(sb = supabaseClient) {
    if (!sb || !sb.auth) return;
    try {
      if (isAppOffline()) {
        if (typeof sb.auth.stopAutoRefresh === 'function') sb.auth.stopAutoRefresh();
      } else if (typeof sb.auth.startAutoRefresh === 'function') {
        sb.auth.startAutoRefresh();
      }
    } catch (e) {}
  }

  async function performLocalAuthSignOut(sb, { timeoutMs = 4000, globalFirst = false } = {}) {
    isIntentionalAuthSignOut = true;
    try {
      if (!sb || !sb.auth || typeof sb.auth.signOut !== 'function') return;
      if (globalFirst && !isAppOffline()) {
        let needsLocalSignOut = false;
        try {
          const res = await withNetworkTimeout(sb.auth.signOut(), timeoutMs);
          if (res && res.error) {
            needsLocalSignOut = true;
            console.warn('[Logout] signOut error, falling back to local sign-out:', res.error);
          }
        } catch (signOutErr) {
          needsLocalSignOut = true;
          console.warn('[Logout] signOut threw, falling back to local sign-out:', signOutErr);
        }
        if (needsLocalSignOut) {
          try {
            await sb.auth.signOut({ scope: 'local' });
          } catch (localSignOutErr) {
            console.warn('[Logout] local signOut fallback error:', localSignOutErr);
          }
        }
        return;
      }
      try {
        await withNetworkTimeout(sb.auth.signOut({ scope: 'local' }), timeoutMs);
      } catch (localSignOutErr) {
        console.warn('[Logout] local signOut error:', localSignOutErr);
      }
    } finally {
      isIntentionalAuthSignOut = false;
    }
  }

  function createSwitchableAuthStorage() {
    const memoryFallback = new Map();
    const trackAuthKey = (key) => {
      if (typeof key === 'string' && key.endsWith('-auth-token')) {
        lastSeenSupabaseAuthKey = key;
      }
    };
    const getTabPersistMode = () => {
      try {
        const tabMode = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(AUTH_PERSIST_MODE_KEY) : null;
        if (tabMode === 'session' || tabMode === 'local') return tabMode;
        const globalMode = typeof localStorage !== 'undefined' ? localStorage.getItem(AUTH_PERSIST_MODE_KEY) : null;
        if (globalMode === 'session' || globalMode === 'local') return globalMode;
      } catch (e) {}
      return 'local';
    };

    return {
      getItem(key) {
        trackAuthKey(key);
        try {
          const mode = getTabPersistMode();
          if (mode === 'session' && typeof sessionStorage !== 'undefined') {
            const v = sessionStorage.getItem(key);
            if (v !== null && v !== undefined) return v;
            return memoryFallback.has(key) ? memoryFallback.get(key) : null;
          }
          const fromLocal = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
          if (fromLocal !== null && fromLocal !== undefined) return fromLocal;
          const fromSession = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(key) : null;
          if (fromSession !== null && fromSession !== undefined) return fromSession;
        } catch (e) {}
        return memoryFallback.has(key) ? memoryFallback.get(key) : null;
      },
      setItem(key, value) {
        trackAuthKey(key);
        memoryFallback.set(key, String(value));
        try {
          const mode = getTabPersistMode();
          if (mode === 'session') {
            // Keep session-only logins in tab sessionStorage without clearing localStorage in other tabs
            if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(key, value);
          } else {
            if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
            if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key);
          }
        } catch (e) {}
      },
      removeItem(key) {
        if (
          typeof key === 'string' &&
          key.endsWith('-auth-token') &&
          !isIntentionalAuthSignOut &&
          isEffectivelyOffline()
        ) {
          // Guard persisted session against background auto-refresh eviction while offline
          return;
        }
        memoryFallback.delete(key);
        const tabMode = (() => {
          try { return typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(AUTH_PERSIST_MODE_KEY) : null; } catch (e) { return null; }
        })();
        try { if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key); } catch (e) {}
        if (tabMode !== 'session') {
          try { if (typeof localStorage !== 'undefined') localStorage.removeItem(key); } catch (e) {}
        }
      }
    };
  }

  function getSwitchableAuthStorage() {
    if (!switchableAuthStorage) {
      switchableAuthStorage = createSwitchableAuthStorage();
    }
    return switchableAuthStorage;
  }

  function parseStoredSupabaseSession(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try {
      const parsed = JSON.parse(raw);
      const candidate = (parsed && parsed.currentSession && typeof parsed.currentSession === 'object')
        ? parsed.currentSession
        : ((parsed && parsed.session && typeof parsed.session === 'object') ? parsed.session : parsed);
      if (
        candidate &&
        typeof candidate === 'object' &&
        candidate.user &&
        typeof candidate.user === 'object' &&
        candidate.user.id &&
        (candidate.access_token || candidate.refresh_token)
      ) {
        return candidate;
      }
    } catch (e) {}
    return null;
  }

  function readPersistedAuthSession() {
    const adapter = getSwitchableAuthStorage();
    const candidateKeys = [];
    if (lastSeenSupabaseAuthKey) candidateKeys.push(lastSeenSupabaseAuthKey);
    if (SUPABASE_AUTH_STORAGE_KEY && !candidateKeys.includes(SUPABASE_AUTH_STORAGE_KEY)) {
      candidateKeys.push(SUPABASE_AUTH_STORAGE_KEY);
    }
    for (let i = 0; i < candidateKeys.length; i++) {
      const parsed = parseStoredSupabaseSession(adapter.getItem(candidateKeys[i]));
      if (parsed) return parsed;
    }
    const scanStorage = (store) => {
      if (!store || typeof store.length !== 'number' || typeof store.key !== 'function') return null;
      try {
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          if (k && /^sb-[a-z0-9_-]+-auth-token$/i.test(k)) {
            const parsed = parseStoredSupabaseSession(store.getItem(k));
            if (parsed) {
              lastSeenSupabaseAuthKey = k;
              return parsed;
            }
          }
        }
      } catch (e) {}
      return null;
    };
    try {
      const tabMode = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(AUTH_PERSIST_MODE_KEY) : null;
      if (tabMode === 'session') {
        return typeof sessionStorage !== 'undefined' ? scanStorage(sessionStorage) : null;
      }
    } catch (e) {}
    return (typeof localStorage !== 'undefined' ? scanStorage(localStorage) : null) ||
      (typeof sessionStorage !== 'undefined' ? scanStorage(sessionStorage) : null);
  }

  function initSupabaseClient() {
    if (supabaseClient) return supabaseClient;
    if (typeof window !== 'undefined' && window.supabase && typeof window.supabase.createClient === 'function') {
      supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: {
          storage: getSwitchableAuthStorage(),
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
        global: {
          fetch: createBlackoutSafeSupabaseFetch(),
        },
      });
      syncSupabaseAutoRefreshForConnectivity(supabaseClient);
    }
    return supabaseClient;
  }

  async function ensureFreshAuthSessionIfOnline({ forceRefresh = false } = {}) {
    if (!currentAuthSession || !currentAuthSession.user) {
      return { ok: false, skipped: true };
    }
    if (isAppOffline()) {
      return { ok: false, offline: true };
    }
    const sb = initSupabaseClient();
    if (!sb || !sb.auth) {
      return { ok: false, offline: true };
    }
    const tokenExpired = isAuthSessionTokenExpired(currentAuthSession, 30);
    if (!forceRefresh && !tokenExpired) {
      return { ok: true, session: currentAuthSession };
    }
    if (authRefreshInFlightPromise) {
      return authRefreshInFlightPromise;
    }

    const startUid = currentAuthSession.user.id;
    const startSeq = authTransitionSeq;
    const isSame = () => Boolean(
      authTransitionSeq === startSeq &&
      currentAuthSession &&
      currentAuthSession.user &&
      currentAuthSession.user.id === startUid
    );

    const exec = (async () => {
      try {
        let res = null;
        if (typeof sb.auth.refreshSession === 'function') {
          res = await withNetworkTimeout(sb.auth.refreshSession(), 8000);
        } else if (typeof sb.auth.getSession === 'function') {
          res = await withNetworkTimeout(sb.auth.getSession(), 8000);
        }
        if (!isSame()) return { ok: false, skipped: true };
        const nextSession = res && res.data ? res.data.session : null;
        const err = res ? res.error : null;
        if (nextSession && nextSession.access_token) {
          currentAuthSession = nextSession;
          markServerReachable();
          return { ok: true, session: nextSession };
        }
        if (err && isDefinitiveAuthError(err)) {
          await performLocalAuthSignOut(sb, { timeoutMs: 4000 });
          if (isSame()) {
            resetWorkspaceOnSignOut();
            showToast('نشست کاربری منقضی شده است؛ تغییرات شما روی دستگاه محفوظ است، لطفاً مجدداً وارد شوید.', 'warning');
          }
          return { ok: false, authExpired: true, error: err };
        }
        if (err && isNetworkOrOfflineError(err)) {
          markServerUnreachable();
        }
        return { ok: false, transient: true, error: err || null };
      } catch (err) {
        if (!isSame()) return { ok: false, skipped: true };
        if (isDefinitiveAuthError(err)) {
          await performLocalAuthSignOut(sb, { timeoutMs: 4000 });
          if (isSame()) {
            resetWorkspaceOnSignOut();
            showToast('نشست کاربری منقضی شده است؛ تغییرات شما روی دستگاه محفوظ است، لطفاً مجدداً وارد شوید.', 'warning');
          }
          return { ok: false, authExpired: true, error: err };
        }
        if (isNetworkOrOfflineError(err)) {
          markServerUnreachable();
        }
        return { ok: false, transient: true, error: err };
      } finally {
        if (authRefreshInFlightPromise === exec) {
          authRefreshInFlightPromise = null;
        }
      }
    })();

    authRefreshInFlightPromise = exec;
    return exec;
  }

  function resolveUserLoginEmail(rawInput) {
    const clean = String(rawInput || '').trim().toLowerCase();
    return clean.includes('@') ? clean : `${clean}@${SUPABASE_EMAIL_DOMAIN}`;
  }

  function sha256HexFallback(str) {
    const bytes = typeof TextEncoder !== 'undefined'
      ? Array.from(new TextEncoder().encode(str))
      : Array.from(unescape(encodeURIComponent(str)), c => c.charCodeAt(0));
    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while ((bytes.length % 64) !== 56) bytes.push(0);
    const highBits = Math.floor(bitLen / 0x100000000);
    const lowBits = bitLen >>> 0;
    bytes.push((highBits >>> 24) & 0xff, (highBits >>> 16) & 0xff, (highBits >>> 8) & 0xff, highBits & 0xff);
    bytes.push((lowBits >>> 24) & 0xff, (lowBits >>> 16) & 0xff, (lowBits >>> 8) & 0xff, lowBits & 0xff);

    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const rotr = (n, x) => (x >>> n) | (x << (32 - n));
    const w = new Uint32Array(64);

    for (let i = 0; i < bytes.length; i += 64) {
      for (let j = 0; j < 16; j++) {
        const o = i + j * 4;
        w[j] = ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
      }
      for (let j = 16; j < 64; j++) {
        const s0 = rotr(7, w[j - 15]) ^ rotr(18, w[j - 15]) ^ (w[j - 15] >>> 3);
        const s1 = rotr(17, w[j - 2]) ^ rotr(19, w[j - 2]) ^ (w[j - 2] >>> 10);
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let j = 0; j < 64; j++) {
        const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
        const ch = (e & f) ^ ((~e) & g);
        const temp1 = (h + S1 + ch + K[j] + w[j]) >>> 0;
        const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map(v => v.toString(16).padStart(8, '0')).join('');
  }

  async function deriveSupabasePassword(rawPassword) {
    const pw = String(rawPassword || '');
    if (pw.length >= 6) return pw;
    const input = 'forootan-legacy:' + pw;
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const bytes = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const hex = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
      return `${pw}#fk_${hex.slice(0, 8)}`;
    }
    const hex = sha256HexFallback(input);
    return `${pw}#fk_${hex.slice(0, 8)}`;
  }

  function updateHeaderAccountUI() {
    const isAdmin = Boolean(currentUserProfile && currentUserProfile.role === 'admin');
    const adminBtn = document.getElementById('btn-admin-counselors');
    if (adminBtn) {
      adminBtn.classList.toggle('hidden', !isAdmin);
      adminBtn.classList.toggle('flex', isAdmin);
    }
    const sampleBtn = document.getElementById('btn-load-sample');
    if (sampleBtn) {
      sampleBtn.classList.toggle('hidden', !isAdmin);
      sampleBtn.classList.toggle('flex', isAdmin);
      if (sampleBtn.style) {
        if (typeof sampleBtn.style.setProperty === 'function') {
          sampleBtn.style.setProperty('display', isAdmin ? 'inline-flex' : 'none', 'important');
        } else {
          sampleBtn.style.display = isAdmin ? 'inline-flex' : 'none';
        }
      }
    }
    const mobileAdminSection = document.getElementById('mobile-menu-admin-section');
    if (mobileAdminSection) {
      mobileAdminSection.classList.toggle('hidden', !isAdmin);
    }
    const mobileAdminBtn = document.getElementById('mobile-menu-admin-counselors');
    if (mobileAdminBtn) {
      mobileAdminBtn.classList.toggle('hidden', !isAdmin);
      mobileAdminBtn.classList.toggle('flex', isAdmin);
    }
    const mobileSampleBtn = document.getElementById('mobile-menu-load-sample');
    if (mobileSampleBtn) {
      mobileSampleBtn.classList.toggle('hidden', !isAdmin);
      mobileSampleBtn.classList.toggle('flex', isAdmin);
    }
    if (typeof updateMobileRestControls === 'function') {
      updateMobileRestControls();
    }
    if (typeof updatePlannerAiControls === 'function') {
      updatePlannerAiControls();
    }
  }

  function updateActiveStudentBarUI() {
    const nameEl = document.getElementById('active-student-name-label');
    const statusEl = document.getElementById('cloud-sync-status-label');
    const dotEl = document.getElementById('cloud-sync-dot');
    const saveBtn = document.getElementById('btn-save-student-cloud');

    const liveName = appState && appState.student ? getStudentFullName(appState.student) : '';
    const nameChanged = Boolean(activeStudentId && hasActiveStudentNameChanged());
    const cachedRow = (activeStudentId && !liveName) ? studentsListCache.find(s => s.id === activeStudentId) : null;
    const displayName = activeStudentId
      ? (liveName || (cachedRow && cachedRow.full_name) || 'دانش‌آموز بدون نام')
      : (liveName || 'دانش‌آموز بدون نام');
    const offlineNow = isEffectivelyOffline();
    const otherOfflinePendingCount = getOfflinePendingCount({ excludeStudentId: activeStudentId });

    if (nameEl && nameEl.textContent !== displayName) {
      nameEl.textContent = displayName;
    }

    if (statusEl) {
      let nextStatusText = '';
      let nextStatusClass = 'hidden';
      let nextStatusTitle = '';
      if (offlineNow) {
        nextStatusText = 'آفلاین';
        nextStatusClass = 'offline-status-pill inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300/90 text-[10px] font-bold shrink-0 select-none';
        nextStatusTitle = (pendingCloudSync || otherOfflinePendingCount > 0)
          ? 'حالت آفلاین — تغییرات روی دستگاه ذخیره شده و پس از اتصال به اینترنت ارسال می‌شوند'
          : 'حالت آفلاین — می‌توانید به ویرایش و چاپ ادامه دهید؛ تغییرات به‌صورت محلی ذخیره می‌شوند';
      } else if (otherOfflinePendingCount > 0) {
        nextStatusText = `${toPersianDigits(otherOfflinePendingCount)} در انتظار ارسال`;
        nextStatusClass = 'offline-status-pill inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/90 text-[10px] font-bold shrink-0 select-none';
        nextStatusTitle = 'تغییرات آفلاین برخی پرونده‌ها در صف همگام‌سازی با سرور است';
      }
      if (statusEl.textContent !== nextStatusText) statusEl.textContent = nextStatusText;
      if (statusEl.className !== nextStatusClass) statusEl.className = nextStatusClass;
      if (statusEl.title !== nextStatusTitle) statusEl.title = nextStatusTitle;
    }

    if (dotEl) {
      let nextDotClass = '';
      let nextDotTitle = '';
      if (!activeStudentId) {
        nextDotClass = 'w-2.5 h-2.5 rounded-full bg-slate-400 shrink-0 transition-colors duration-300';
        nextDotTitle = offlineNow ? 'آفلاین — ذخیره محلی روی دستگاه' : 'ذخیره نشده';
      } else if (nameChanged) {
        nextDotClass = 'w-2.5 h-2.5 rounded-full bg-slate-400 shrink-0 transition-colors duration-300';
        nextDotTitle = 'نام دانش‌آموز تغییر کرده و ذخیره نشده است';
      } else if (offlineNow) {
        if (pendingCloudSync) {
          nextDotClass = 'w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0 transition-colors duration-300';
          nextDotTitle = 'آفلاین — تغییرات روی دستگاه ذخیره شده و پس از اتصال ارسال می‌شوند';
        } else {
          nextDotClass = 'w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0 shadow-2xs transition-colors duration-300';
          nextDotTitle = 'آفلاین — نسخه ذخیره‌شده روی دستگاه فعال است';
        }
      } else if (cloudSyncFailed && !isCloudSyncInFlight) {
        nextDotClass = 'w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0 transition-colors duration-300';
        nextDotTitle = 'خطا در همگام‌سازی با سرور؛ برای تلاش مجدد روی «اعمال» کلیک کنید';
      } else if (isCloudSyncInFlight || pendingCloudSync) {
        nextDotClass = 'w-2.5 h-2.5 rounded-full bg-amber-400 sync-dot-saving shrink-0';
        nextDotTitle = 'در حال ذخیره...';
      } else {
        nextDotClass = 'w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0 shadow-2xs transition-colors duration-300';
        nextDotTitle = 'ذخیره شده در سایت';
      }
      if (dotEl.className !== nextDotClass) dotEl.className = nextDotClass;
      if (dotEl.title !== nextDotTitle) dotEl.title = nextDotTitle;
    }

    if (saveBtn) {
      const nextSaveText = activeStudentId
        ? (nameChanged ? 'ذخیره جدید' : 'اعمال')
        : 'ذخیره';
      if (saveBtn.textContent !== nextSaveText) {
        saveBtn.textContent = nextSaveText;
      }
    }
  }

  function normalizeStudentNameKey(name) {
    if (!name) return '';
    return normalizePersianText(String(name)).toLowerCase();
  }

  const studentNameKeyCache = new WeakMap();

  function getCachedStudentNameKey(item) {
    if (!item || typeof item !== 'object') return '';
    const rawName = item.full_name || '';
    const cached = studentNameKeyCache.get(item);
    if (cached && cached.rawName === rawName) {
      return cached.nameKey;
    }
    const nameKey = normalizeStudentNameKey(rawName);
    studentNameKeyCache.set(item, {
      rawName,
      nameKey,
      rawCounselor: cached ? cached.rawCounselor : null,
      counselorKey: cached ? cached.counselorKey : '',
    });
    return nameKey;
  }

  function getCachedCounselorNameKey(item) {
    if (!item || !item.counselor || typeof item !== 'object') return '';
    const rawCounselor = item.counselor.display_name || '';
    const cached = studentNameKeyCache.get(item);
    if (cached && cached.rawCounselor === rawCounselor) {
      return cached.counselorKey;
    }
    const counselorKey = normalizeStudentNameKey(rawCounselor);
    studentNameKeyCache.set(item, {
      rawName: cached ? cached.rawName : (item.full_name || ''),
      nameKey: cached ? cached.nameKey : normalizeStudentNameKey(item.full_name || ''),
      rawCounselor,
      counselorKey,
    });
    return counselorKey;
  }

  function findDuplicateStudentByName(fullName, { excludeStudentId = null, counselorId, preferredCounselorName = '', preferredCounselorId = null } = {}) {
    const targetKey = normalizeStudentNameKey(fullName);
    if (!targetKey) return null;
    // Fallback to active counselor only when counselorId is omitted; null means admin global search
    const ownerId = counselorId === undefined
      ? (activeStudentCounselorId || (currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : null))
      : counselorId;
    const matches = [];
    for (let i = 0; i < studentsListCache.length; i++) {
      const item = studentsListCache[i];
      if (!item) continue;
      if (excludeStudentId && item.id === excludeStudentId) continue;
      if (ownerId && item.counselor_id && item.counselor_id !== ownerId) continue;
      if (getCachedStudentNameKey(item) === targetKey) {
        matches.push(item);
      }
    }
    if (matches.length <= 1) return matches[0] || null;
    const prefNameKey = normalizeStudentNameKey(preferredCounselorName);
    if (prefNameKey) {
      const byName = matches.find(item => item.counselor && getCachedCounselorNameKey(item) === prefNameKey);
      if (byName) return byName;
    }
    if (preferredCounselorId) {
      const byId = matches.find(item => item.counselor_id === preferredCounselorId);
      if (byId) return byId;
    }
    return matches[0];
  }

  function buildStudentRowPayload(state, counselorIdOverride) {
    const clean = normalizeState(state);
    const parsedEnd = typeof parseTimeframeEndDate === 'function'
      ? parseTimeframeEndDate(clean.student && clean.student.timeframe, {
          academicYear: clean.meta && clean.meta.academicYear,
        })
      : null;
    const payload = {
      full_name: getStudentFullName(clean.student) || 'دانش‌آموز بدون نام',
      field_of_study: (clean.student && clean.student.fieldOfStudy ? String(clean.student.fieldOfStudy) : '').trim(),
      weeks_passed: (clean.student && clean.student.weeksPassed ? String(clean.student.weeksPassed) : '').trim(),
      school_name: (clean.student && clean.student.schoolName ? String(clean.student.schoolName) : '').trim(),
      plan_end_date: parsedEnd ? parsedEnd.isoDate : null,
      plan_data: clean,
    };
    if (counselorIdOverride) {
      payload.counselor_id = counselorIdOverride;
    }
    return payload;
  }

  let cloudSyncRetryCount = 0;
  let cloudSyncRetryStudentId = null;
  let cloudSyncRetryVersion = -1;

  function closeSyncConflictModal(immediate = false) {
    isSyncConflictModalOpen = false;
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
    document.querySelectorAll('#sync-conflict-modal-overlay').forEach((el) => {
      if (typeof el._closeModal === 'function') {
        el._closeModal(immediate);
      } else {
        el.remove();
      }
    });
  }

  function showSyncConflictModal({ studentId, studentName, serverUpdatedAt, localUpdatedAt }) {
    if (typeof document === 'undefined' || !studentId || isSyncConflictModalOpen) return;
    if (typeof hideHighlightToolbar === 'function') {
      hideHighlightToolbar();
    }
    isSyncConflictModalOpen = true;
    const conflictKey = `${studentId}|${serverUpdatedAt || ''}`;

    const existing = document.getElementById('sync-conflict-modal-overlay');
    if (existing) existing.remove();

    const safeName = sanitizeHtml(studentName || 'دانش‌آموز');
    const serverTimeText = sanitizeHtml(formatConflictTimestamp(serverUpdatedAt));
    const localTimeText = sanitizeHtml(formatConflictTimestamp(localUpdatedAt));

    const overlay = document.createElement('div');
    overlay.id = 'sync-conflict-modal-overlay';
    overlay.className = 'no-print fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm transition-opacity duration-200 opacity-0';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'sync-conflict-modal-title');

    overlay.innerHTML = `
      <div class="modal-card bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden transform scale-95 transition-[transform,opacity] duration-200">
        <div class="bg-amber-50 border-b border-amber-200 px-5 py-4 flex items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center text-xl shrink-0">⚠️</div>
            <div>
              <h3 id="sync-conflict-modal-title" class="text-sm sm:text-base font-extrabold text-amber-950">تعارض همگام‌سازی با سرور</h3>
              <p class="text-[11px] text-amber-800 mt-0.5">این پرونده روی دستگاه دیگری تغییر کرده است</p>
            </div>
          </div>
          <button type="button" id="btn-sync-conflict-close-x" aria-label="بستن" class="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-white/80 transition">✕</button>
        </div>
        <div class="p-5 space-y-3 text-xs sm:text-sm text-slate-700 leading-relaxed">
          <p>
            نسخه جدیدتری از پرونده <strong class="font-bold text-slate-900">«${safeName}»</strong> در سرور ذخیره شده است. برای جلوگیری از از دست رفتن تغییرات، لطفاً مشخص کنید کدام نسخه حفظ شود:
          </p>
          <div class="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-[11px] sm:text-xs">
            <div class="flex items-center justify-between gap-2">
              <span class="text-slate-500">آخرین ذخیره روی سرور:</span>
              <span class="font-bold text-indigo-700" dir="ltr">${serverTimeText}</span>
            </div>
            <div class="flex items-center justify-between gap-2">
              <span class="text-slate-500">آخرین نسخه همگام‌شده این دستگاه:</span>
              <span class="font-bold text-slate-700" dir="ltr">${localTimeText}</span>
            </div>
          </div>
          <p class="text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-3 py-2">
            تا زمان انتخاب شما، تغییرات این دستگاه به‌صورت امن در حافظه محلی باقی می‌ماند و نسخه سرور بازنویسی نمی‌شود.
          </p>
        </div>
        <div class="bg-slate-50 border-t border-slate-200 px-5 py-3.5 flex flex-col gap-2">
          <button type="button" id="btn-sync-conflict-load-server" class="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold shadow-sm transition cursor-pointer">
            بارگذاری نسخه جدید سرور (جایگزینی در این دستگاه)
          </button>
          <button type="button" id="btn-sync-conflict-overwrite-server" class="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-bold shadow-sm transition cursor-pointer">
            ذخیره نسخه فعلی روی سرور (بازنویسی نسخه سرور)
          </button>
          <button type="button" id="btn-sync-conflict-cancel" class="w-full py-2 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-300 text-xs font-bold transition cursor-pointer">
            فعلاً دست نزن (بررسی بعدی)
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    requestAnimationFrame(() => {
      overlay.classList.remove('opacity-0');
      const card = overlay.querySelector('.modal-card');
      if (card) card.classList.remove('scale-95');
    });

    const closeConflictModal = (immediate = false, { defer = false } = {}) => {
      document.removeEventListener('keydown', onConflictKeyDown);
      isSyncConflictModalOpen = false;
      if (defer && studentId) {
        deferredSyncConflictKey = conflictKey;
      }
      if (immediate) {
        overlay.remove();
        return;
      }
      overlay.classList.add('opacity-0');
      const card = overlay.querySelector('.modal-card');
      if (card) card.classList.add('scale-95');
      setTimeout(() => overlay.remove(), 180);
    };
    overlay._closeModal = (immediate = false) => closeConflictModal(immediate, { defer: false });

    const onConflictKeyDown = (ev) => {
      if (!overlay.isConnected) {
        document.removeEventListener('keydown', onConflictKeyDown);
        isSyncConflictModalOpen = false;
        return;
      }
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeConflictModal(false, { defer: true });
      }
    };
    document.addEventListener('keydown', onConflictKeyDown);

    overlay.querySelector('#btn-sync-conflict-close-x')?.addEventListener('click', () => closeConflictModal(false, { defer: true }));
    overlay.querySelector('#btn-sync-conflict-cancel')?.addEventListener('click', () => closeConflictModal(false, { defer: true }));
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) closeConflictModal(false, { defer: true });
    });

    overlay.querySelector('#btn-sync-conflict-load-server')?.addEventListener('click', async () => {
      deferredSyncConflictKey = '';
      closeConflictModal(false, { defer: false });
      cloudSyncFailed = false;
      await openStudentById(studentId, { silent: false, skipPreFlush: true });
    });

    overlay.querySelector('#btn-sync-conflict-overwrite-server')?.addEventListener('click', async () => {
      deferredSyncConflictKey = '';
      closeConflictModal(false, { defer: false });
      if (activeStudentId !== studentId) return;
      if (lastSyncedEditVersion >= localEditVersion) {
        localEditVersion++;
      }
      setCloudDirtyFlag(true);
      await flushCloudSync({ silent: false, forceOverwrite: true });
    });

    setTimeout(() => {
      overlay.querySelector('#btn-sync-conflict-load-server')?.focus();
    }, 40);
  }

  async function flushCloudSync({ silent = true, forceOverwrite = false } = {}) {
    // Never overwrite original record if student name changed
    if (hasActiveStudentNameChanged()) {
      return { ok: false, skipped: true, nameChanged: true };
    }
    const sb = initSupabaseClient();
    if (!sb || !currentAuthSession || !activeStudentId) {
      return { ok: false, skipped: true };
    }

    // Serialize against any in-flight cloud sync to prevent race overwrites
    let lastInFlightResult = null;
    while (cloudSyncInFlightPromise) {
      try {
        lastInFlightResult = await cloudSyncInFlightPromise;
      } catch (e) {
        lastInFlightResult = { ok: false, error: e };
      }
      if (!currentAuthSession) {
        return { ok: false, skipped: true };
      }
      if (hasActiveStudentNameChanged()) {
        return { ok: false, skipped: true, nameChanged: true };
      }
      if (!activeStudentId) {
        if (lastInFlightResult && lastInFlightResult.notFound) {
          if (!silent) {
            showToast('پرونده این دانش‌آموز در سرور یافت نشد (ممکن است حذف شده باشد). برای ثبت مجدد روی «ذخیره» کلیک کنید.', 'warning');
          }
          return { ok: false, notFound: true };
        }
        return { ok: false, skipped: true };
      }
      if (!pendingCloudSync) {
        const actuallySynced = lastSyncedEditVersion >= localEditVersion && (!lastInFlightResult || lastInFlightResult.ok !== false);
        if (actuallySynced) {
          if (!silent) {
            showToast('برنامه با موفقیت در سایت ذخیره شد.', 'success');
          }
          return { ok: true, alreadySynced: true };
        }
        return lastInFlightResult || { ok: false, skipped: true };
      }
    }

    if (!pendingCloudSync) {
      return { ok: false, skipped: true };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      updateActiveStudentBarUI();
      if (!silent) {
        showToast('اتصال اینترنت برقرار نیست؛ تغییرات به‌صورت محلی ذخیره شدند و پس از اتصال ارسال می‌شوند.', 'warning');
      }
      return { ok: false, offline: true };
    }
    if (!silent) {
      // Explicit user save always probes the server immediately
      markServerReachable();
    } else if (isServerTemporarilyUnreachable()) {
      updateActiveStudentBarUI();
      return { ok: false, offline: true };
    }

    if (isAuthSessionTokenExpired(currentAuthSession, 30)) {
      const refreshRes = await ensureFreshAuthSessionIfOnline();
      if (!refreshRes || !refreshRes.ok) {
        if (refreshRes && refreshRes.authExpired) {
          return { ok: false, authExpired: true };
        }
        updateActiveStudentBarUI();
        if (!silent) {
          showToast('اتصال به سرور احراز هویت برقرار نشد؛ تغییرات به‌صورت محلی ذخیره شده‌اند.', 'warning');
        }
        return { ok: false, offline: true };
      }
    }

    if (cloudSaveTimeout) {
      clearTimeout(cloudSaveTimeout);
      cloudSaveTimeout = null;
    }

    const syncStudentId = activeStudentId;
    const syncVersion = localEditVersion;
    if (!silent || syncStudentId !== cloudSyncRetryStudentId || syncVersion !== cloudSyncRetryVersion) {
      cloudSyncRetryCount = 0;
      cloudSyncRetryStudentId = syncStudentId;
      cloudSyncRetryVersion = syncVersion;
    }
    if (!silent) {
      deferredSyncConflictKey = '';
    }
    cloudSyncFailed = false;
    let syncSettled = false;
    let shouldScheduleRetry = false;
    let shouldFlushNewerLocalEdits = false;
    inFlightCloudSyncVersion = syncVersion;

    const syncExecution = (async () => {
      isCloudSyncInFlight = true;
      updateActiveStudentBarUI();

      try {
        const payload = buildStudentRowPayload(appState);
        const ownerId = activeStudentCounselorId || (currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : null);
        const dupStudent = findDuplicateStudentByName(payload.full_name, { excludeStudentId: syncStudentId, counselorId: ownerId });
        if (dupStudent) {
          if (activeStudentId === syncStudentId) {
            cloudSyncFailed = true;
            setCloudDirtyFlag(true);
          }
          if (!silent) {
            showToast(`دانش‌آموزی با نام «${payload.full_name}» از قبل در لیست شما وجود دارد.`, 'warning');
          }
          return { ok: false, duplicateName: true };
        }

        const expectedUpdatedAt = activeStudentUpdatedAt;
        let lockUpdatedAt = expectedUpdatedAt || null;

        if (isOfflineLocalStudentId(syncStudentId)) {
          const insertPayload = buildStudentRowPayload(appState, ownerId);
          const { data: insertedRow, error: insertErr } = await withNetworkTimeout(
            sb
              .from('students')
              .insert(insertPayload)
              .select('id, counselor_id, full_name, field_of_study, weeks_passed, school_name, updated_at, counselor:profiles(username, display_name)')
              .single(),
            15000
          );
          if (insertErr) throw insertErr;
          if (!insertedRow || !insertedRow.id) {
            throw new Error('خطا در ثبت پرونده آفلاین روی سرور');
          }
          markServerReachable();

          studentsListCache = [
            insertedRow,
            ...studentsListCache.filter((item) => item.id !== syncStudentId && item.id !== insertedRow.id),
          ];
          saveStudentsListCacheToStorage(studentsListCache);
          removeStudentSnapshotFromOfflineCache(syncStudentId);
          removeOfflinePendingStudent(syncStudentId);
          saveStudentSnapshotToOfflineCache({
            ...insertedRow,
            plan_data: insertPayload.plan_data,
          });

          if (activeStudentId === syncStudentId) {
            cloudSyncRetryCount = 0;
            cloudSyncFailed = false;
            setActiveStudentTracking(insertedRow.id, insertedRow.counselor_id, insertedRow.full_name, insertedRow.updated_at);
            lastSyncedEditVersion = Math.max(lastSyncedEditVersion, syncVersion);
            if (localEditVersion === syncVersion || lastSyncedEditVersion >= localEditVersion) {
              setCloudDirtyFlag(false);
              if (!silent) {
                showToast('پرونده آفلاین با موفقیت در سایت ثبت شد.', 'success');
              }
            } else {
              setCloudDirtyFlag(true);
              shouldFlushNewerLocalEdits = true;
            }
          }
          return { ok: true, data: insertedRow, migratedFromOfflineId: syncStudentId };
        }

        if (!forceOverwrite && expectedUpdatedAt) {
          const { data: remoteMeta, error: remoteCheckErr } = await withNetworkTimeout(
            sb
              .from('students')
              .select('id, full_name, updated_at')
              .eq('id', syncStudentId)
              .maybeSingle(),
            15000
          );

          if (remoteCheckErr) throw remoteCheckErr;
          if (!remoteMeta) {
            studentsListCache = studentsListCache.filter(item => item.id !== syncStudentId);
            saveStudentsListCacheToStorage(studentsListCache);
            removeStudentSnapshotFromOfflineCache(syncStudentId);
            removeOfflinePendingStudent(syncStudentId);
            if (activeStudentId === syncStudentId) {
              cloudSyncFailed = false;
              setActiveStudentTracking(null);
            }
            if (!silent) {
              showToast('پرونده این دانش‌آموز در سرور یافت نشد (ممکن است حذف شده باشد). برای ثبت مجدد روی «ذخیره» کلیک کنید.', 'warning');
            }
            return { ok: false, notFound: true };
          }
          if (hasRemoteTimestampChanged(remoteMeta.updated_at, expectedUpdatedAt)) {
            if (activeStudentId === syncStudentId) {
              cloudSyncFailed = true;
              setCloudDirtyFlag(true);
              const conflictKey = `${syncStudentId}|${remoteMeta.updated_at || ''}`;
              if (!silent || deferredSyncConflictKey !== conflictKey) {
                showSyncConflictModal({
                  studentId: syncStudentId,
                  studentName: remoteMeta.full_name || payload.full_name,
                  serverUpdatedAt: remoteMeta.updated_at,
                  localUpdatedAt: expectedUpdatedAt,
                });
              }
            }
            return { ok: false, conflict: true, serverUpdatedAt: remoteMeta.updated_at };
          }
          if (remoteMeta.updated_at) {
            lockUpdatedAt = remoteMeta.updated_at;
          }
        }

        if (activeStudentId === syncStudentId && lastSyncedEditVersion > syncVersion) {
          return { ok: true, superseded: true };
        }

        payload.updated_at = getNextSyncTimestamp(lockUpdatedAt || expectedUpdatedAt);
        let updateQuery = sb
          .from('students')
          .update(payload)
          .eq('id', syncStudentId);
        if (!forceOverwrite && lockUpdatedAt) {
          updateQuery = updateQuery.eq('updated_at', lockUpdatedAt);
        }
        const { data, error } = await withNetworkTimeout(
          updateQuery
            .select('id, counselor_id, full_name, field_of_study, weeks_passed, school_name, updated_at')
            .maybeSingle(),
          15000
        );

        if (error) throw error;
        markServerReachable();
        if (!data) {
          if (!forceOverwrite && lockUpdatedAt) {
            if (activeStudentId === syncStudentId && lastSyncedEditVersion > syncVersion) {
              return { ok: true, superseded: true };
            }
            const { data: latestMeta, error: latestCheckErr } = await withNetworkTimeout(
              sb
                .from('students')
                .select('id, full_name, updated_at')
                .eq('id', syncStudentId)
                .maybeSingle(),
              15000
            );

            if (latestCheckErr) throw latestCheckErr;
            if (latestMeta) {
              if (activeStudentId === syncStudentId && lastSyncedEditVersion > syncVersion) {
                return { ok: true, superseded: true };
              }
              if (activeStudentId === syncStudentId) {
                cloudSyncFailed = true;
                setCloudDirtyFlag(true);
                const conflictKey = `${syncStudentId}|${latestMeta.updated_at || ''}`;
                if (!silent || deferredSyncConflictKey !== conflictKey) {
                  showSyncConflictModal({
                    studentId: syncStudentId,
                    studentName: latestMeta.full_name || payload.full_name,
                    serverUpdatedAt: latestMeta.updated_at,
                    localUpdatedAt: expectedUpdatedAt || lockUpdatedAt,
                  });
                }
              }
              return { ok: false, conflict: true, serverUpdatedAt: latestMeta.updated_at };
            }
          }

          studentsListCache = studentsListCache.filter(item => item.id !== syncStudentId);
          saveStudentsListCacheToStorage(studentsListCache);
          removeStudentSnapshotFromOfflineCache(syncStudentId);
          removeOfflinePendingStudent(syncStudentId);
          // Clear tracking only if active student still matches the uploaded one
          if (activeStudentId === syncStudentId) {
            cloudSyncFailed = false;
            setActiveStudentTracking(null);
          }
          if (!silent) {
            showToast('پرونده این دانش‌آموز در سرور یافت نشد (ممکن است حذف شده باشد). برای ثبت مجدد روی «ذخیره» کلیک کنید.', 'warning');
          }
          return { ok: false, notFound: true };
        }

        if (syncVersion >= lastSyncedEditVersion) {
          const idx = studentsListCache.findIndex(item => item.id === syncStudentId);
          if (idx >= 0) {
            studentsListCache[idx] = { ...studentsListCache[idx], ...data };
            saveStudentsListCacheToStorage(studentsListCache);
          }
          saveStudentSnapshotToOfflineCache({
            ...(idx >= 0 ? studentsListCache[idx] : {}),
            ...data,
            plan_data: payload.plan_data,
          });
          removeOfflinePendingStudent(syncStudentId);
          const isUnnamedOriginal = normalizeStudentNameKey(activeStudentOriginalName) === normalizeStudentNameKey('دانش‌آموز بدون نام');
          const isTypingInitialFullName = Boolean(
            silent &&
            isUnnamedOriginal &&
            typeof document !== 'undefined' &&
            document.activeElement &&
            typeof document.activeElement.getAttribute === 'function' &&
            document.activeElement.getAttribute('data-prop') === 'fullName'
          );
          const hasPendingInitialRenameEdits = Boolean(isUnnamedOriginal && localEditVersion !== syncVersion);
          if (activeStudentId === syncStudentId && !isTypingInitialFullName && !hasPendingInitialRenameEdits) {
            activeStudentOriginalName = data.full_name || payload.full_name || activeStudentOriginalName;
            persistActiveStudentOriginalName(activeStudentOriginalName);
          }
          if (activeStudentId === syncStudentId && (data.updated_at || payload.updated_at)) {
            activeStudentUpdatedAt = data.updated_at || payload.updated_at;
            persistActiveStudentUpdatedAt(activeStudentUpdatedAt);
          }
        }

        if (activeStudentId === syncStudentId) {
          cloudSyncRetryCount = 0;
          cloudSyncFailed = false;
          lastSyncedEditVersion = Math.max(lastSyncedEditVersion, syncVersion);
          if (localEditVersion === syncVersion || lastSyncedEditVersion >= localEditVersion) {
            setCloudDirtyFlag(false);
            if (!silent) {
              showToast('برنامه با موفقیت در سایت ذخیره شد.', 'success');
            }
          } else {
            // Newer edits arrived mid-upload; chain another flush after lock releases
            setCloudDirtyFlag(true);
            shouldFlushNewerLocalEdits = true;
          }
        }

        return { ok: true, data };
      } catch (err) {
        console.warn('[Cloud Sync]', err);
        const alreadySupersededByNewerSync = activeStudentId === syncStudentId && lastSyncedEditVersion > syncVersion;
        if (activeStudentId === syncStudentId && !alreadySupersededByNewerSync) {
          setCloudDirtyFlag(true);
        }
        const isDuplicateErr = Boolean(err && (err.code === '23505' || String(err.message || '').includes('duplicate key')));
        const isNetErr = isNetworkOrOfflineError(err);
        const errStatus = Number(err && (err.status || err.statusCode)) || 0;
        const isNonRetryableClientErr = !isNetErr && errStatus >= 400 && errStatus < 500 && errStatus !== 408 && errStatus !== 429;
        if (isDuplicateErr) {
          if (activeStudentId === syncStudentId) cloudSyncFailed = true;
          if (!silent) {
            showToast('دانش‌آموزی با این نام از قبل در لیست شما وجود دارد.', 'warning');
          }
        } else if (isNetErr) {
          markServerUnreachable();
          if (!alreadySupersededByNewerSync && !isAppOffline() && cloudSyncRetryCount < 3) {
            shouldScheduleRetry = true;
          } else if (!alreadySupersededByNewerSync && activeStudentId === syncStudentId && !isAppOffline()) {
            cloudSyncFailed = true;
          }
          if (!silent) {
            showToast('اتصال اینترنت برقرار نیست؛ تغییرات به‌صورت محلی ذخیره شدند و پس از اتصال ارسال می‌شوند.', 'warning');
          }
          return { ok: false, offline: true, error: err };
        } else {
          if (!alreadySupersededByNewerSync && !isNonRetryableClientErr && cloudSyncRetryCount < 3) {
            shouldScheduleRetry = true;
            if (!silent) {
              showToast('خطا در همگام‌سازی با سرور: تغییرات به‌صورت محلی ذخیره شدند.', 'warning');
            }
          } else if (!alreadySupersededByNewerSync && activeStudentId === syncStudentId) {
            cloudSyncFailed = true;
            if (!silent) {
              showToast('همگام‌سازی با سرور ناموفق بود؛ تغییرات به‌صورت محلی ذخیره شده‌اند. برای تلاش مجدد روی «اعمال» کلیک کنید.', 'warning');
            }
          }
        }
        return { ok: false, error: err };
      } finally {
        syncSettled = true;
        if (cloudSyncInFlightPromise === syncExecution) {
          isCloudSyncInFlight = false;
          cloudSyncInFlightPromise = null;
          inFlightCloudSyncVersion = -1;
          updateActiveStudentBarUI();
        }
        if (
          shouldFlushNewerLocalEdits &&
          activeStudentId === syncStudentId &&
          pendingCloudSync &&
          lastSyncedEditVersion < localEditVersion &&
          !isCloudSyncInFlight &&
          !hasActiveStudentNameChanged() &&
          !(typeof navigator !== 'undefined' && navigator.onLine === false)
        ) {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
            const followUpRes = flushCloudSyncKeepalive();
            if (!followUpRes.sent && followUpRes.reason === 'tooLarge') {
              flushCloudSync({ silent: true });
            }
          } else {
            if (cloudSaveTimeout) {
              clearTimeout(cloudSaveTimeout);
              cloudSaveTimeout = null;
            }
            cloudSaveTimeout = setTimeout(() => {
              cloudSaveTimeout = null;
              flushCloudSync({ silent: true });
            }, 50);
          }
        } else if (
          shouldScheduleRetry &&
          activeStudentId === syncStudentId &&
          pendingCloudSync &&
          !isCloudSyncInFlight &&
          !cloudSaveTimeout &&
          !hasActiveStudentNameChanged() &&
          (typeof document === 'undefined' || document.visibilityState === 'visible') &&
          !(typeof navigator !== 'undefined' && navigator.onLine === false)
        ) {
          const retryDelays = [3000, 8000, 15000];
          const delayMs = retryDelays[Math.min(cloudSyncRetryCount, retryDelays.length - 1)];
          cloudSyncRetryCount++;
          cloudSaveTimeout = setTimeout(() => {
            cloudSaveTimeout = null;
            flushCloudSync({ silent: true });
          }, delayMs);
        }
      }
    })();

    if (!syncSettled) {
      cloudSyncInFlightPromise = syncExecution;
    } else {
      isCloudSyncInFlight = false;
      if (cloudSyncInFlightPromise === syncExecution) {
        cloudSyncInFlightPromise = null;
      }
      inFlightCloudSyncVersion = -1;
      updateActiveStudentBarUI();
    }
    return syncExecution;
  }

  async function drainOfflinePendingSyncQueue({ silent = true } = {}) {
    if (offlinePendingDrainPromise) {
      return offlinePendingDrainPromise;
    }
    if (isAppOffline() || !currentAuthSession || !currentAuthSession.user) {
      return { synced: 0, conflicts: 0, remaining: getOfflinePendingCount() };
    }
    const sb = initSupabaseClient();
    if (!sb) {
      return { synced: 0, conflicts: 0, remaining: getOfflinePendingCount() };
    }

    const startUid = currentAuthSession.user.id;
    const startSeq = authTransitionSeq;
    const isSame = () => Boolean(
      authTransitionSeq === startSeq &&
      currentAuthSession &&
      currentAuthSession.user &&
      currentAuthSession.user.id === startUid
    );

    const exec = (async () => {
      let synced = 0;
      let conflicts = 0;
      try {
        const pendingMap = loadOfflinePendingMapFromStorage(startUid);
        const studentIds = Object.keys(pendingMap).filter((id) => id && id !== activeStudentId);
        if (studentIds.length === 0) {
          return { synced: 0, conflicts: 0, remaining: getOfflinePendingCount() };
        }

        if (isAuthSessionTokenExpired(currentAuthSession, 30)) {
          const refreshRes = await ensureFreshAuthSessionIfOnline();
          if (!refreshRes || !refreshRes.ok || !isSame()) {
            return { synced: 0, conflicts: 0, remaining: getOfflinePendingCount() };
          }
        }

        for (let i = 0; i < studentIds.length; i++) {
          if (!isSame() || isAppOffline()) break;
          const sid = studentIds[i];
          if (sid === activeStudentId) continue;
          const entry = getOfflinePendingStudent(sid, startUid);
          if (!entry || !entry.plan_data) {
            removeOfflinePendingStudent(sid, startUid);
            continue;
          }

          try {
            const isLocalNewEntry = Boolean(entry.isNewLocal || isOfflineLocalStudentId(sid));
            if (isLocalNewEntry) {
              const ownerId = entry.counselor_id || startUid;
              const insertPayload = buildStudentRowPayload(entry.plan_data, ownerId);
              const dupServer = findDuplicateStudentByName(insertPayload.full_name, {
                excludeStudentId: sid,
                counselorId: ownerId,
              });
              if (dupServer && !isOfflineLocalStudentId(dupServer.id)) {
                conflicts++;
                continue;
              }
              const { data: insertedRow, error: insErr } = await withNetworkTimeout(
                sb
                  .from('students')
                  .insert(insertPayload)
                  .select('id, counselor_id, full_name, field_of_study, weeks_passed, school_name, updated_at, counselor:profiles(username, display_name)')
                  .single(),
                12000
              );
              if (!isSame()) break;
              if (insErr) {
                const isDup = Boolean(insErr.code === '23505' || String(insErr.message || '').includes('duplicate key'));
                if (isDup) {
                  conflicts++;
                  continue;
                }
                throw insErr;
              }
              if (!insertedRow || !insertedRow.id) {
                conflicts++;
                continue;
              }
              markServerReachable();
              removeOfflinePendingStudent(sid, startUid);
              removeStudentSnapshotFromOfflineCache(sid, startUid);
              studentsListCache = [
                insertedRow,
                ...studentsListCache.filter((item) => item.id !== sid && item.id !== insertedRow.id),
              ];
              saveStudentsListCacheToStorage(studentsListCache, startUid);
              saveStudentSnapshotToOfflineCache({
                ...insertedRow,
                plan_data: insertPayload.plan_data,
              }, startUid);
              synced++;
              continue;
            }

            const payload = buildStudentRowPayload(entry.plan_data);
            let lockUpdatedAt = entry.baseUpdatedAt || null;

            if (lockUpdatedAt) {
              const { data: remoteMeta, error: metaErr } = await withNetworkTimeout(
                sb.from('students').select('id, full_name, updated_at').eq('id', sid).maybeSingle(),
                12000
              );
              if (!isSame()) break;
              if (metaErr) throw metaErr;
              if (!remoteMeta) {
                conflicts++;
                continue;
              }
              if (hasRemoteTimestampChanged(remoteMeta.updated_at, lockUpdatedAt)) {
                conflicts++;
                continue;
              }
              if (remoteMeta.updated_at) lockUpdatedAt = remoteMeta.updated_at;
            }

            payload.updated_at = getNextSyncTimestamp(lockUpdatedAt);
            let q = sb.from('students').update(payload).eq('id', sid);
            if (lockUpdatedAt) q = q.eq('updated_at', lockUpdatedAt);
            const { data, error } = await withNetworkTimeout(
              q.select('id, counselor_id, full_name, field_of_study, weeks_passed, school_name, updated_at').maybeSingle(),
              12000
            );
            if (!isSame()) break;
            if (error) throw error;
        markServerReachable();
            if (!data) {
              conflicts++;
              continue;
            }
            markServerReachable();

            removeOfflinePendingStudent(sid, startUid);
            const idx = studentsListCache.findIndex((item) => item.id === sid);
            if (idx >= 0) {
              studentsListCache[idx] = { ...studentsListCache[idx], ...data };
            }
            saveStudentsListCacheToStorage(studentsListCache, startUid);
            saveStudentSnapshotToOfflineCache({
              ...(idx >= 0 ? studentsListCache[idx] : {}),
              ...data,
              plan_data: payload.plan_data,
            }, startUid);
            synced++;
          } catch (itemErr) {
            console.warn('[Offline Queue Drain]', sid, itemErr);
            if (isNetworkOrOfflineError(itemErr)) {
              markServerUnreachable();
              break;
            }
          }
        }

        if (isSame()) {
          updateActiveStudentBarUI();
          if (typeof renderStudentsModalList === 'function') {
            renderStudentsModalList();
          }
          if (!silent || synced > 0 || conflicts > 0) {
            if (conflicts > 0 && synced > 0) {
              showToast(`${toPersianDigits(synced)} تغییر آفلاین ذخیره شد؛ ${toPersianDigits(conflicts)} پرونده نیاز به بررسی تعارض دارد.`, 'warning');
            } else if (conflicts > 0) {
              showToast(`${toPersianDigits(conflicts)} پرونده آفلاین با نسخه سرور تعارض دارد؛ برای بررسی آن را از لیست «دانش‌آموزان» باز کنید.`, 'warning');
            } else if (synced > 0) {
              showToast(
                synced === 1
                  ? 'تغییرات آفلاین با موفقیت در سرور ذخیره شد.'
                  : `تغییرات آفلاین ${toPersianDigits(synced)} پرونده با موفقیت در سرور ذخیره شد.`,
                'success'
              );
            }
          }
        }
        return { synced, conflicts, remaining: getOfflinePendingCount() };
      } finally {
        if (offlinePendingDrainPromise === exec) {
          offlinePendingDrainPromise = null;
        }
      }
    })();

    offlinePendingDrainPromise = exec;
    return exec;
  }

