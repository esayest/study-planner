  function prefetchCurrentUserProfile(user) {
    if (!user || !user.id) return null;
    const sb = initSupabaseClient();
    if (!sb || (typeof navigator !== 'undefined' && navigator.onLine === false)) return null;
    try {
      return Promise.resolve(
        sb
          .from('profiles')
          .select('id, username, display_name, role')
          .eq('id', user.id)
          .maybeSingle()
      ).catch(() => null);
    } catch (e) {
      return null;
    }
  }

  async function loadCurrentUserProfile(user, prefetchedResultPromise = null) {
    if (!user || !user.id) return null;
    const targetUid = user.id;
    const isStillCurrentUser = () => Boolean(currentAuthSession && currentAuthSession.user && currentAuthSession.user.id === targetUid);
    const cacheKey = `${STORAGE_KEY_PROFILE_PREFIX}${targetUid}`;
    let cachedProfile = null;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        cachedProfile = JSON.parse(cached);
      }
    } catch (e) {}

    const sb = initSupabaseClient();
    if (sb && !isAppOffline()) {
      if ((needsOnlineAuthVerification || isServerTemporarilyUnreachable()) && cachedProfile) {
        currentUserProfile = cachedProfile;
        return currentUserProfile;
      }
      const profileQueryPromise = prefetchedResultPromise
        ? Promise.resolve(prefetchedResultPromise)
        : Promise.resolve(
            sb
              .from('profiles')
              .select('id, username, display_name, role')
              .eq('id', targetUid)
              .maybeSingle()
          );
      try {
        const res = await withNetworkTimeout(profileQueryPromise, cachedProfile ? 3000 : 6000);
        if (!isStillCurrentUser()) return null;
        if (res && !res.error && res.data) {
          markServerReachable();
          currentUserProfile = res.data;
          try { localStorage.setItem(cacheKey, JSON.stringify(res.data)); } catch (e) {}
          return res.data;
        }
      } catch (e) {
        if (!isStillCurrentUser()) return null;
        if (isNetworkOrOfflineError(e)) {
          markServerUnreachable();
        }
        // If timed out on Lie-Fi with cached profile, allow late response to refresh profile silently
        if (cachedProfile && e && e.code === 'OFFLINE_TIMEOUT') {
          profileQueryPromise.then((lateRes) => {
            if (!isStillCurrentUser()) return;
            if (lateRes && !lateRes.error && lateRes.data) {
              markServerReachable();
              currentUserProfile = lateRes.data;
              try { localStorage.setItem(cacheKey, JSON.stringify(lateRes.data)); } catch (err) {}
              updateHeaderAccountUI();
            }
          }).catch(() => {});
        }
      }
    }

    if (!isStillCurrentUser()) return null;
    if (cachedProfile) {
      currentUserProfile = cachedProfile;
      return currentUserProfile;
    }

    const emailStr = String(user.email || '');
    const fallbackUsername = emailStr.includes('@') ? emailStr.split('@')[0] : emailStr;
    currentUserProfile = {
      id: targetUid,
      username: fallbackUsername,
      display_name: (user.user_metadata && user.user_metadata.display_name) || fallbackUsername || 'مشاور',
      role: 'counselor',
    };
    return currentUserProfile;
  }

  function prefetchStudentsList(user) {
    if (!user || !user.id) return null;
    const sb = initSupabaseClient();
    if (!sb || (typeof navigator !== 'undefined' && navigator.onLine === false)) return null;
    try {
      return Promise.resolve(
        sb
          .from('students')
          .select('id, counselor_id, full_name, field_of_study, weeks_passed, school_name, updated_at, counselor:profiles(username, display_name)')
          .order('updated_at', { ascending: false })
      ).catch(() => null);
    } catch (e) {
      return null;
    }
  }

  async function fetchStudentsList(prefetchedResultPromise = null, { manual = false } = {}) {
    const sb = initSupabaseClient();
    if (!sb || !currentAuthSession || !currentAuthSession.user) {
      lastStudentsFetchSucceeded = false;
      return [];
    }
    if (manual && !isAppOffline()) {
      markServerReachable();
    }
    if (isEffectivelyOffline()) {
      lastStudentsFetchSucceeded = false;
      if (studentsListCache.length === 0) {
        studentsListCache = loadStudentsListCacheFromStorage(currentAuthSession.user.id);
      }
      populateStudentsCounselorFilter();
      renderStudentsModalList();
      if (manual) {
        showToast('اتصال اینترنت برقرار نیست؛ بروزرسانی فهرست پس از اتصال امکان‌پذیر است.', 'warning');
      }
      return studentsListCache;
    }

    if (isAuthSessionTokenExpired(currentAuthSession, 30)) {
      const refreshRes = await ensureFreshAuthSessionIfOnline();
      if (!refreshRes || !refreshRes.ok) {
        lastStudentsFetchSucceeded = false;
        if (manual && !(refreshRes && refreshRes.authExpired)) {
          showToast('اتصال به سرور برقرار نشد؛ نمایش فهرست ذخیره‌شده روی دستگاه.', 'warning');
        }
        renderStudentsModalList();
        return studentsListCache;
      }
    }

    const fetchSeq = ++studentsFetchSeq;
    const authUid = currentAuthSession.user.id;
    const isCurrentFetchValid = () => Boolean(
      fetchSeq === studentsFetchSeq &&
      currentAuthSession &&
      currentAuthSession.user &&
      currentAuthSession.user.id === authUid
    );

    const refreshBtn = document.getElementById('btn-refresh-students');
    const refreshIcon = refreshBtn ? refreshBtn.querySelector('svg') : null;
    isStudentsListLoading = true;
    if (refreshBtn) refreshBtn.disabled = true;
    if (refreshIcon) refreshIcon.classList.add('animate-spin');
    if (studentsListCache.length === 0) {
      renderStudentsModalList();
    }

    try {
      let res = null;
      if (prefetchedResultPromise) {
        res = await withNetworkTimeout(prefetchedResultPromise, 12000).catch(() => null);
      }
      if (!isCurrentFetchValid()) return studentsListCache;
      if (!res || res.error) {
        res = await withNetworkTimeout(
          sb
            .from('students')
            .select('id, counselor_id, full_name, field_of_study, weeks_passed, school_name, updated_at, counselor:profiles(username, display_name)')
            .order('updated_at', { ascending: false }),
          12000
        );
      }
      if (!isCurrentFetchValid()) return studentsListCache;
      const { data, error } = res;
      if (error) throw error;
      markServerReachable();
      lastStudentsFetchSucceeded = true;
      studentsListCache = Array.isArray(data) ? data : [];
      const validIds = new Set(studentsListCache.map((s) => s.id));
      const pendingMap = loadOfflinePendingMapFromStorage(authUid);
      Object.values(pendingMap).forEach((entry) => {
        if (!entry || !entry.id || validIds.has(entry.id)) return;
        validIds.add(entry.id);
        const st = entry.plan_data && entry.plan_data.student ? entry.plan_data.student : {};
        studentsListCache.unshift({
          id: entry.id,
          counselor_id: entry.counselor_id || authUid,
          full_name: entry.originalName || getStudentFullName(st) || 'دانش‌آموز بدون نام',
          field_of_study: String(st.fieldOfStudy || '').trim(),
          weeks_passed: String(st.weeksPassed || '').trim(),
          school_name: String(st.schoolName || '').trim(),
          updated_at: entry.baseUpdatedAt || null,
        });
      });
      saveStudentsListCacheToStorage(studentsListCache, authUid);
      pruneStudentSnapshotsCache(validIds, authUid);
      if (activeStudentId) {
        const activeRow = studentsListCache.find(s => s.id === activeStudentId);
        if (activeRow) {
          if (activeRow.counselor_id) {
            activeStudentCounselorId = activeRow.counselor_id;
            persistActiveStudentCounselorId(activeStudentCounselorId);
          }
          const isUnnamedOriginal = normalizeStudentNameKey(activeStudentOriginalName) === normalizeStudentNameKey('دانش‌آموز بدون نام');
          const isTypingInitialFullName = Boolean(
            isUnnamedOriginal &&
            typeof document !== 'undefined' &&
            document.activeElement &&
            typeof document.activeElement.getAttribute === 'function' &&
            document.activeElement.getAttribute('data-prop') === 'fullName'
          );
          if (activeRow.full_name && !isTypingInitialFullName && !(isUnnamedOriginal && (pendingCloudSync || isCloudSyncInFlight))) {
            activeStudentOriginalName = activeRow.full_name;
            persistActiveStudentOriginalName(activeStudentOriginalName);
          }
        }
      }
      updateActiveStudentBarUI();
      populateStudentsCounselorFilter();
      if (typeof pruneDeletedBatchSelections === 'function') {
        pruneDeletedBatchSelections();
      }
      if (manual) {
        scheduleBackgroundOfflineSnapshotSync(authUid, 300);
      }
      return studentsListCache;
    } catch (err) {
      if (isCurrentFetchValid()) {
        lastStudentsFetchSucceeded = false;
        if (isNetworkOrOfflineError(err)) {
          markServerUnreachable();
        }
        if (manual) {
          showToast(formatFriendlyNetworkError(err, 'خطا در بروزرسانی فهرست دانش‌آموزان: '), 'warning');
        }
      }
      console.warn('[Students Fetch]', err);
      return studentsListCache;
    } finally {
      if (fetchSeq === studentsFetchSeq) {
        isStudentsListLoading = false;
        if (refreshBtn) refreshBtn.disabled = false;
        if (refreshIcon) refreshIcon.classList.remove('animate-spin');
        if (currentAuthSession && currentAuthSession.user && currentAuthSession.user.id === authUid) {
          renderStudentsModalList();
        }
      }
    }
  }

  function populateStudentsCounselorFilter() {
    const filterSelect = document.getElementById('students-counselor-filter');
    if (!filterSelect) return;
    const isAdmin = Boolean(currentUserProfile && currentUserProfile.role === 'admin');
    filterSelect.classList.toggle('hidden', !isAdmin);
    if (!isAdmin) {
      const emptyOpt = '<option value="">همه مشاوران</option>';
      if (filterSelect._lastOptionsHtml !== emptyOpt) {
        filterSelect.innerHTML = emptyOpt;
        filterSelect._lastOptionsHtml = emptyOpt;
      }
      filterSelect.value = '';
      return;
    }

    const currentVal = filterSelect.value || '';
    const map = new Map();
    studentsListCache.forEach(item => {
      if (item.counselor_id) {
        const label = (item.counselor && item.counselor.display_name) || item.counselor_id;
        map.set(item.counselor_id, label);
      }
    });
    const nextOptionsHtml = `<option value="">همه مشاوران (${toPersianDigits(studentsListCache.length)})</option>` +
      Array.from(map.entries()).map(([cid, label]) => (
        `<option value="${sanitizeHtml(cid)}" ${cid === currentVal ? 'selected' : ''}>${sanitizeHtml(label)}</option>`
      )).join('');
    if (filterSelect._lastOptionsHtml !== nextOptionsHtml) {
      filterSelect.innerHTML = nextOptionsHtml;
      filterSelect._lastOptionsHtml = nextOptionsHtml;
    }
  }

  let cachedRelativeUpdateFormatter = undefined;

  function formatRelativeUpdateTime(isoStr) {
    if (!isoStr) return '';
    try {
      const dt = new Date(isoStr);
      if (Number.isNaN(dt.getTime())) return '';
      if (cachedRelativeUpdateFormatter === undefined) {
        cachedRelativeUpdateFormatter = new Intl.DateTimeFormat('fa-IR', {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
      }
      if (cachedRelativeUpdateFormatter) {
        return cachedRelativeUpdateFormatter.format(dt);
      }
      return dt.toLocaleDateString('fa-IR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      cachedRelativeUpdateFormatter = null;
      return '';
    }
  }

  const studentSearchMetaCache = new WeakMap();

  function getStudentSearchMeta(item) {
    const rawWeeks = (item.weeks_passed && String(item.weeks_passed).trim()) ? String(item.weeks_passed) : '';
    const sig = `${item.full_name || ''}\0${rawWeeks}\0${item.field_of_study || ''}\0${item.school_name || ''}`;
    const cached = studentSearchMetaCache.get(item);
    if (cached && cached.sig === sig) {
      return cached;
    }
    const formattedWeek = rawWeeks ? formatWeekDisplay(rawWeeks) : '';
    const haystack = toLatinDigits(normalizePersianText([
      item.full_name,
      rawWeeks,
      formattedWeek,
      item.field_of_study,
      item.school_name,
    ].filter(Boolean).join(' '))).toLowerCase();
    const meta = {
      sig,
      weekText: formattedWeek || 'بدون هفته',
      haystack,
    };
    studentSearchMetaCache.set(item, meta);
    return meta;
  }

  const OFFLINE_BULK_SYNC_CHUNK_SIZE = 20;
  const OFFLINE_AUTO_WARM_ADMIN_MAX_STUDENTS = 200;
  let isOfflineSnapshotSyncInFlight = false;
  let hasWarmedSwOfflineCacheThisSession = false;
  let backgroundOfflineSyncTimer = null;

  function cancelBackgroundOfflineSnapshotSync() {
    if (backgroundOfflineSyncTimer) {
      clearTimeout(backgroundOfflineSyncTimer);
      backgroundOfflineSyncTimer = null;
    }
  }

  async function syncStudentsSnapshotsForOffline({ scope = 'auto' } = {}) {
    if (!currentAuthSession || !currentAuthSession.user) {
      return { ok: false, skipped: true };
    }
    if (isOfflineSnapshotSyncInFlight) {
      return { ok: false, busy: true };
    }

    const authUid = currentAuthSession.user.id;
    const startSeq = authTransitionSeq;
    const isStillSame = () => Boolean(
      authTransitionSeq === startSeq &&
      currentAuthSession &&
      currentAuthSession.user &&
      currentAuthSession.user.id === authUid
    );

    if (isAppOffline() || isServerTemporarilyUnreachable()) {
      return { ok: false, offline: true };
    }

    const sb = initSupabaseClient();
    if (!sb || typeof sb.from !== 'function') {
      return { ok: false, skipped: true };
    }

    isOfflineSnapshotSyncInFlight = true;
    let downloaded = 0;
    try {
      const prepTasks = [];
      if (typeof requestPersistentOfflineStorage === 'function') {
        prepTasks.push(requestPersistentOfflineStorage().catch(() => false));
      }
      if (!hasWarmedSwOfflineCacheThisSession && typeof warmServiceWorkerOfflineCache === 'function') {
        prepTasks.push(
          warmServiceWorkerOfflineCache(10000)
            .then((res) => { if (res && res.ok) hasWarmedSwOfflineCacheThisSession = true; })
            .catch(() => {})
        );
      }
      if (typeof hydrateOfflineVaultIds === 'function') {
        prepTasks.push(hydrateOfflineVaultIds(authUid).catch(() => 0));
      }
      await Promise.all(prepTasks);
      if (!isStillSame() || isAppOffline()) {
        return { ok: false, aborted: true };
      }

      let targetList = studentsListCache;
      if (scope === 'own') {
        targetList = studentsListCache.filter((item) => item && item.id && item.counselor_id === authUid);
      } else if (scope === 'auto') {
        const isAdmin = Boolean(currentUserProfile && currentUserProfile.role === 'admin');
        if (isAdmin) {
          // Prioritize admin's own students first, then recent students across counselors up to the auto cap
          const own = [];
          const others = [];
          for (let i = 0; i < studentsListCache.length; i++) {
            const item = studentsListCache[i];
            if (!item || !item.id) continue;
            if (item.counselor_id === authUid) own.push(item);
            else others.push(item);
          }
          targetList = own.concat(others).slice(0, OFFLINE_AUTO_WARM_ADMIN_MAX_STUDENTS);
        } else {
          targetList = studentsListCache;
        }
      }

      const initialStats = typeof getOfflineReadinessStats === 'function'
        ? getOfflineReadinessStats(targetList)
        : { total: targetList.length, ready: 0, missingIds: [], staleIds: [], syncNeededIds: [] };

      if (initialStats.syncNeededIds.length === 0) {
        return { ok: true, downloaded: 0, total: initialStats.total, ready: initialStats.ready };
      }

      if (isAuthSessionTokenExpired(currentAuthSession, 30)) {
        const refreshRes = await ensureFreshAuthSessionIfOnline();
        if (!isStillSame() || !refreshRes || !refreshRes.ok) {
          return { ok: false, offline: true };
        }
      }

      const idsToFetch = initialStats.syncNeededIds.slice();
      const totalNeeded = idsToFetch.length;
      const vaultAvailable = typeof isOfflineVaultSupported === 'function' && isOfflineVaultSupported();

      for (let offset = 0; offset < totalNeeded; offset += OFFLINE_BULK_SYNC_CHUNK_SIZE) {
        if (!isStillSame() || isAppOffline()) break;
        const chunk = idsToFetch.slice(offset, offset + OFFLINE_BULK_SYNC_CHUNK_SIZE);
        const query = sb
          .from('students')
          .select('id, counselor_id, full_name, field_of_study, weeks_passed, school_name, plan_data, updated_at, counselor:profiles(username, display_name)');
        if (!query || typeof query.in !== 'function') {
          break;
        }
        const { data, error } = await withNetworkTimeout(query.in('id', chunk), 15000);
        if (!isStillSame()) break;
        if (error) throw error;
        markServerReachable();

        const rows = (Array.isArray(data) ? data : []).filter((r) => r && r.id && r.plan_data);
        if (rows.length > 0) {
          let storedInVault = 0;
          if (vaultAvailable && typeof putStudentSnapshotsBatchInVault === 'function') {
            storedInVault = await putStudentSnapshotsBatchInVault(rows, authUid);
          }
          if (storedInVault === 0) {
            for (let i = 0; i < rows.length; i++) {
              saveStudentSnapshotToOfflineCache(rows[i], authUid);
            }
          }
          downloaded += rows.length;
        }
      }

      if (!isStillSame()) return { ok: false, aborted: true };
      const finalStats = typeof getOfflineReadinessStats === 'function'
        ? getOfflineReadinessStats(targetList)
        : { total: targetList.length, ready: downloaded };
      return { ok: true, downloaded, total: finalStats.total, ready: finalStats.ready };
    } catch (err) {
      if (isNetworkOrOfflineError(err)) {
        markServerUnreachable();
      }
      console.warn('[Offline Background Snapshot Sync]', err);
      return { ok: false, downloaded, error: err };
    } finally {
      isOfflineSnapshotSyncInFlight = false;
      if (isStillSame()) {
        updateStudentsModalOfflineBanner();
        renderStudentsModalList();
      }
    }
  }

  function scheduleBackgroundOfflineSnapshotSync(uidOverride = null, delayMs = 2500) {
    cancelBackgroundOfflineSnapshotSync();
    const uid = resolveOfflineCacheUid(uidOverride);
    if (!uid || isEffectivelyOffline()) return;
    if (typeof isOfflineVaultSupported === 'function' && !isOfflineVaultSupported()) return;
    const startSeq = authTransitionSeq;
    backgroundOfflineSyncTimer = setTimeout(() => {
      backgroundOfflineSyncTimer = null;
      if (
        authTransitionSeq !== startSeq ||
        !currentAuthSession ||
        !currentAuthSession.user ||
        currentAuthSession.user.id !== uid ||
        isEffectivelyOffline() ||
        isOfflineSnapshotSyncInFlight
      ) {
        return;
      }
      syncStudentsSnapshotsForOffline({ scope: 'auto' }).catch(() => {});
    }, delayMs);
  }

  function updateStudentsModalOfflineBanner() {
    if (typeof document === 'undefined') return;
    const banner = document.getElementById('students-modal-offline-banner');
    const textEl = document.getElementById('students-modal-offline-banner-text');
    if (!banner) return;
    const offlineNow = isEffectivelyOffline();
    const pendingCount = getOfflinePendingCount();
    if (offlineNow) {
      const stats = typeof getOfflineReadinessStats === 'function'
        ? getOfflineReadinessStats(studentsListCache)
        : null;
      const readySuffix = (stats && stats.total > 0)
        ? ` (${toPersianDigits(stats.ready)} از ${toPersianDigits(stats.total)} پرونده آماده)`
        : '';
      if (textEl) {
        textEl.textContent = pendingCount > 0
          ? `حالت آفلاین • ${toPersianDigits(pendingCount)} پرونده در انتظار ارسال${readySuffix}`
          : `حالت آفلاین — پرونده‌های دارای برچسب «آفلاین» بدون اینترنت باز می‌شوند${readySuffix}`;
      }
      banner.classList.remove('hidden');
    } else if (pendingCount > 0) {
      if (textEl) {
        textEl.textContent = `${toPersianDigits(pendingCount)} پرونده دارای تغییرات آفلاین در انتظار همگام‌سازی با سرور است`;
      }
      banner.classList.remove('hidden');
    } else {
      if (textEl) textEl.textContent = '';
      banner.classList.add('hidden');
    }
  }

  function renderStudentsModalList() {
    const modal = document.getElementById('students-manager-modal');
    if (modal && modal.classList && modal.classList.contains('hidden')) return;
    updateStudentsModalOfflineBanner();
    const listEl = document.getElementById('students-modal-list');
    if (!listEl) return;

    const searchInput = document.getElementById('students-search-input');
    const clearSearchBtn = document.getElementById('btn-clear-students-search');
    const countBadge = document.getElementById('students-count-badge');
    const counselorSelect = document.getElementById('students-counselor-filter');
    const rawQ = searchInput ? searchInput.value : '';
    const q = toLatinDigits(normalizePersianText(rawQ)).toLowerCase();
    const isAdmin = Boolean(currentUserProfile && currentUserProfile.role === 'admin');
    const filterCounselorId = (isAdmin && counselorSelect && !counselorSelect.classList.contains('hidden')) ? (counselorSelect.value || '') : '';

    if (clearSearchBtn) {
      clearSearchBtn.classList.toggle('hidden', !rawQ);
    }

    const setListHtmlIfChanged = (html) => {
      if (listEl._lastRenderedHtml !== html || (listEl.childNodes ? listEl.childNodes.length === 0 : !listEl.innerHTML)) {
        listEl.innerHTML = html;
        listEl._lastRenderedHtml = html;
      }
    };

    if (isStudentsListLoading && studentsListCache.length === 0) {
      if (countBadge) countBadge.classList.add('hidden');
      setListHtmlIfChanged(Array.from({ length: 3 }).map(() => `
        <div class="rounded-xl border border-slate-200 bg-white px-3 py-2.5 animate-pulse flex items-center justify-between gap-2">
          <div class="space-y-1.5 flex-1">
            <div class="h-3 bg-slate-200 rounded w-2/5"></div>
            <div class="h-2.5 bg-slate-100 rounded w-1/4"></div>
          </div>
          <div class="h-7 w-24 bg-slate-100 rounded-lg shrink-0"></div>
        </div>
      `).join(''));
      return;
    }

    const filtered = typeof getFilteredStudentsForModal === 'function'
      ? getFilteredStudentsForModal()
      : studentsListCache.filter(item => {
          if (filterCounselorId && item.counselor_id !== filterCounselorId) return false;
          if (!q) return true;
          return getStudentSearchMeta(item).haystack.includes(q);
        });

    if (typeof updateStudentsBatchSelectionUI === 'function') {
      updateStudentsBatchSelectionUI(filtered);
    }

    if (countBadge) {
      const hasFilter = Boolean(q || filterCounselorId);
      countBadge.textContent = hasFilter
        ? `${toPersianDigits(filtered.length)}/${toPersianDigits(studentsListCache.length)}`
        : toPersianDigits(studentsListCache.length);
      countBadge.classList.remove('hidden');
    }

    if (filtered.length === 0) {
      const emptyOfflineMsg = isAppOffline()
        ? 'اتصال اینترنت برقرار نیست و فهرست دانش‌آموزان هنوز در این دستگاه ذخیره نشده است.'
        : 'هنوز دانش‌آموزی ثبت نشده است.';
      setListHtmlIfChanged(studentsListCache.length === 0
        ? `
          <div class="text-center py-7 px-3 bg-white rounded-xl border border-dashed border-slate-300 text-xs text-slate-500 leading-relaxed">
            ${emptyOfflineMsg}
          </div>
        `
        : `
          <div class="text-center py-6 px-3 bg-white rounded-xl border border-dashed border-slate-300 space-y-2">
            <p class="text-xs text-slate-500">موردی یافت نشد.</p>
            <button type="button" id="btn-reset-students-filters" class="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold transition cursor-pointer">
              نمایش همه
            </button>
          </div>
        `);
      return;
    }

    const actionsLocked = Boolean(isDeletingCloudStudent || isCreatingCloudStudent || isImportingJson || (typeof isBatchPdfGenerating !== 'undefined' && isBatchPdfGenerating));
    const openLocked = Boolean(actionsLocked || isOpeningCloudStudent);
    const openDisabledAttr = openLocked ? 'disabled' : '';
    const openDisabledCls = openLocked ? ' opacity-60 pointer-events-none' : '';
    const delDisabledAttr = actionsLocked ? 'disabled' : '';
    const delDisabledCls = actionsLocked ? ' opacity-60 pointer-events-none' : '';
    const batchMode = Boolean(typeof isStudentsBatchSelectMode !== 'undefined' && isStudentsBatchSelectMode);
    const offlineNow = isEffectivelyOffline();

    setListHtmlIfChanged(filtered.map(item => {
      const isCurrent = item.id === activeStudentId;
      const fullName = item.full_name || 'دانش‌آموز بدون نام';
      const weekText = getStudentSearchMeta(item).weekText;
      const isLocalOnlyOffline = isOfflineLocalStudentId(item.id);
      const hasPendingOffline = hasStudentOfflinePending(item.id);
      const isAvailableOffline = isCurrent || hasPendingOffline || hasStudentOfflineSnapshot(item.id);
      const offlineBadgeHtml = isLocalOnlyOffline
        ? '<span class="students-offline-pending-badge text-[9.5px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300/80 font-bold shrink-0">آفلاین جدید</span>'
        : (hasPendingOffline
            ? '<span class="students-offline-pending-badge text-[9.5px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300/80 font-bold shrink-0">در انتظار ارسال</span>'
            : (offlineNow && isAvailableOffline && !isCurrent
                ? '<span class="students-offline-ready-badge text-[9.5px] px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/90 font-bold shrink-0">آفلاین</span>'
                : ''));

      if (batchMode) {
        const isSelected = typeof selectedBatchStudentIds !== 'undefined' && selectedBatchStudentIds.has(item.id);
        const invalidInfo = typeof batchInvalidStudentErrors !== 'undefined' ? batchInvalidStudentErrors.get(item.id) : null;
        const cardBorder = invalidInfo
          ? 'border-rose-400 bg-rose-50/60 ring-1 ring-rose-400/30'
          : (isSelected
              ? 'border-amber-400 bg-amber-50/50 ring-1 ring-amber-400/30'
              : 'border-slate-200/90 bg-white hover:border-amber-300');
        const checkboxCls = isSelected
          ? 'bg-amber-500 border-amber-600 text-white'
          : 'bg-white border-slate-300 text-transparent';
        const firstErr = invalidInfo && Array.isArray(invalidInfo.errors) && invalidInfo.errors[0]
          ? invalidInfo.errors[0]
          : '';

        return `
          <div data-student-batch-row="${sanitizeHtml(item.id)}" role="checkbox" aria-checked="${isSelected ? 'true' : 'false'}" tabindex="0" class="students-batch-row rounded-xl border ${cardBorder} px-2.5 py-2 transition cursor-pointer select-none space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0 flex-1 flex items-center gap-2">
                <span class="students-batch-checkbox w-[18px] h-[18px] rounded-md border ${checkboxCls} flex items-center justify-center shrink-0 transition" aria-hidden="true">
                  <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"/></svg>
                </span>
                <div class="min-w-0 flex-1 flex items-center gap-1.5 flex-wrap">
                  <strong class="text-xs sm:text-[13px] font-bold text-slate-900 truncate">${sanitizeHtml(fullName)}</strong>
                  <span class="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/80 font-medium text-[10px] shrink-0">${sanitizeHtml(weekText)}</span>
                  ${isCurrent ? '<span class="text-[9.5px] px-1.5 py-0.5 rounded-full bg-indigo-600 text-white font-bold shrink-0">فعال</span>' : ''}
                  ${offlineBadgeHtml}
                </div>
              </div>
              ${invalidInfo ? `<button type="button" data-student-action="fix-invalid" data-student-id="${sanitizeHtml(item.id)}" class="px-2 py-0.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-bold transition cursor-pointer shrink-0 active:scale-95">اصلاح</button>` : ''}
            </div>
            ${firstErr ? `<div class="text-[10.5px] font-semibold text-rose-700 pr-6 leading-snug">${sanitizeHtml(firstErr)}</div>` : ''}
          </div>
        `;
      }

      const cardBorder = isCurrent
        ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500/20'
        : 'border-slate-200/90 bg-white hover:border-indigo-300';
      const offlineOpenDimCls = (!openLocked && offlineNow && !isAvailableOffline) ? ' opacity-60' : '';
      const offlineDelDimCls = (!actionsLocked && offlineNow && !isLocalOnlyOffline) ? ' opacity-50' : '';

      return `
        <div class="rounded-xl border ${cardBorder} px-2.5 py-2 transition flex items-center justify-between gap-2">
          <div class="min-w-0 flex-1 flex items-center gap-2 flex-wrap">
            <strong class="text-xs sm:text-[13px] font-bold text-slate-900 truncate">${sanitizeHtml(fullName)}</strong>
            <span class="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/80 font-medium text-[10px] shrink-0">${sanitizeHtml(weekText)}</span>
            ${isCurrent ? '<span class="text-[9.5px] px-1.5 py-0.5 rounded-full bg-indigo-600 text-white font-bold shrink-0">فعال</span>' : ''}
            ${offlineBadgeHtml}
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" data-student-action="open" data-student-id="${sanitizeHtml(item.id)}" ${openDisabledAttr} class="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition cursor-pointer active:scale-95${openDisabledCls}${offlineOpenDimCls}">باز کردن</button>
            <button type="button" data-student-action="delete" data-student-id="${sanitizeHtml(item.id)}" ${delDisabledAttr} class="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 text-[11px] font-bold transition cursor-pointer active:scale-95${delDisabledCls}${offlineDelDimCls}" title="حذف">حذف</button>
          </div>
        </div>
      `;
    }).join(''));
  }

  function updateStudentsModalCopyBanner() {
    if (typeof document === 'undefined') return;
    const banner = document.getElementById('students-modal-copy-banner');
    const textEl = document.getElementById('students-modal-copy-banner-text');
    if (!banner) return;
    let count = 0;
    if (typeof isCrossStudentPasteMode === 'function' && isCrossStudentPasteMode()) {
      count = partClipboard.items.length;
    } else if (isCopyMode && selectedParts && selectedParts.size > 0) {
      count = selectedParts.size;
    }
    if (count > 0) {
      if (textEl) {
        textEl.textContent = `${toPersianDigits(count)} پارت آماده جای‌گذاری`;
      }
      banner.classList.remove('hidden');
    } else {
      if (textEl) textEl.textContent = '';
      banner.classList.add('hidden');
    }
  }

  function openStudentsModal() {
    if (typeof hideHighlightToolbar === 'function') {
      hideHighlightToolbar();
    }
    const modal = document.getElementById('students-manager-modal');
    if (!modal) return;
    if (studentsListCache.length === 0 && currentAuthSession && currentAuthSession.user) {
      studentsListCache = loadStudentsListCacheFromStorage(currentAuthSession.user.id);
    }
    populateStudentsCounselorFilter();
    updateStudentsModalCopyBanner();
    updateStudentsModalOfflineBanner();
    modal.classList.remove('hidden');
    renderStudentsModalList();
    fetchStudentsList();
  }

  function closeStudentsModal() {
    if (typeof isBatchPdfGenerating !== 'undefined' && isBatchPdfGenerating) return;
    if (typeof setStudentsBatchSelectMode === 'function' && typeof isStudentsBatchSelectMode !== 'undefined' && isStudentsBatchSelectMode) {
      setStudentsBatchSelectMode(false, { clearSelection: true, skipRender: true });
    }
    const modal = document.getElementById('students-manager-modal');
    if (modal) modal.classList.add('hidden');
  }

  function setStudentsModalOpenButtonsDisabled(disabled) {
    const listEl = document.getElementById('students-modal-list');
    if (!listEl) return;
    listEl._lastRenderedHtml = null;
    listEl.querySelectorAll('[data-student-action="open"]').forEach((btn) => {
      btn.disabled = Boolean(disabled);
      btn.classList.toggle('opacity-60', Boolean(disabled));
      btn.classList.toggle('pointer-events-none', Boolean(disabled));
    });
  }

  function setStudentsModalActionsDisabled(disabled) {
    const isDisabled = Boolean(disabled);
    const listEl = document.getElementById('students-modal-list');
    if (listEl) {
      listEl._lastRenderedHtml = null;
      listEl.querySelectorAll('[data-student-action="open"], [data-student-action="delete"]').forEach((btn) => {
        btn.disabled = isDisabled;
        btn.classList.toggle('opacity-60', isDisabled);
        btn.classList.toggle('pointer-events-none', isDisabled);
      });
    }
    ['btn-create-new-student', 'btn-save-current-as-student', 'btn-save-student-cloud', 'btn-toggle-students-batch-mode'].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.disabled = isDisabled;
    });
  }

  function areNormalizedStatesEquivalent(stateA, stateB) {
    if (stateA === stateB) return true;
    if (!stateA || !stateB || typeof stateA !== 'object' || typeof stateB !== 'object') return false;
    try {
      const stripMetaTimestamp = (state) => ({
        ...state,
        meta: state.meta ? { ...state.meta, updatedAt: '' } : state.meta,
      });
      return JSON.stringify(stripMetaTimestamp(stateA)) === JSON.stringify(stripMetaTimestamp(stateB));
    } catch (e) {
      return false;
    }
  }

  async function openStudentById(studentId, { silent = false, abortOnLocalEdit = false, skipRenderIfUnchanged = false, skipPreFlush = false } = {}) {
    const sb = initSupabaseClient();
    if (!studentId) return false;
    const isExplicitOpen = !abortOnLocalEdit;
    if (isCreatingCloudStudent || isDeletingCloudStudent || isImportingJson || isResettingPlan) {
      if (isExplicitOpen) {
        showToast('لطفاً تا پایان عملیات فعلی صبر کنید.', 'warning');
      }
      return false;
    }
    if (isOpeningCloudStudent) {
      return false;
    }

    const reqSeq = ++openStudentRequestSeq;
    const authUid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : null;
    const initialEditVersion = localEditVersion;

    const applyOpenedStudentData = (data, { markDirtyFromPending = false, toastMessage = null } = {}) => {
      const nextState = normalizeState(data.plan_data);
      const previewContainer = typeof document !== 'undefined' ? document.getElementById('pdf-pages-wrapper') : null;
      const hasRenderedPreview = Boolean(
        previewContainer &&
        typeof previewContainer.querySelector === 'function' &&
        previewContainer.querySelector('.a4-page')
      );
      const canSkipRender = Boolean(
        skipRenderIfUnchanged &&
        hasRenderedPreview &&
        activeStudentId === data.id &&
        areNormalizedStatesEquivalent(appState, nextState)
      );

      const prevStudentId = activeStudentId;
      const isSameStudent = Boolean(prevStudentId && data.id === prevStudentId);
      let preservedLocalSelectionKeys = null;
      if (!isSameStudent && !isCrossStudentPasteMode() && isCopyMode && selectedParts.size > 0) {
        snapshotSelectionToCrossStudentClipboard();
      } else if (isSameStudent && !isCrossStudentPasteMode() && isCopyMode && selectedParts.size > 0) {
        preservedLocalSelectionKeys = Array.from(selectedParts);
      }

      cancelPendingSave();
      appState = nextState;
      setActiveStudentTracking(data.id, data.counselor_id, data.full_name, data.updated_at);
      setCloudDirtyFlag(Boolean(markDirtyFromPending));
      if (markDirtyFromPending) {
        localEditVersion++;
      }
      const hasCrossClipboard = isCrossStudentPasteMode();
      if (!canSkipRender) {
        cachedMeasuredHeights = {};
        resetPlannerBudgets();
        resetStudentBudgets();
        resetReportBudgets();
        try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
        if (hasCrossClipboard) {
          if (isExplicitOpen && activeTab !== 'planner') {
            activeTab = 'planner';
            updateEditorTabButtons('planner');
          }
          if (isExplicitOpen && typeof isMobileLayout === 'function' && isMobileLayout() && mobileView === 'preview') {
            setMobileView('editor');
          }
          resetPlannerCopying(false, { preserveCrossStudent: true });
          renderAll({ preserveCrossStudentClipboard: true });
        } else if (preservedLocalSelectionKeys && preservedLocalSelectionKeys.length > 0) {
          resetPlannerCopying();
          renderAll();
          if (activeTab === 'planner' && appState && appState.planner) {
            const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
            const validDays = new Set(orderedDays.map(d => d.key));
            const maxRow = appState.planner.rowCount || 6;
            const validKeys = preservedLocalSelectionKeys.filter(k => {
              const parsed = parsePartKey(k);
              return validDays.has(parsed.dayKey) && parsed.r >= 0 && parsed.r < maxRow;
            });
            if (validKeys.length > 0) {
              validKeys.forEach(k => selectedParts.add(k));
              enterCopyMode();
              updatePlannerInteractionModeVisuals();
            }
          }
        } else {
          resetPlannerCopying();
          renderAll();
        }
      } else if (hasCrossClipboard && isExplicitOpen) {
        if (activeTab !== 'planner') {
          switchTab('planner');
        } else {
          enterCopyMode({ crossStudent: true });
          updatePlannerInteractionModeVisuals();
        }
        if (typeof isMobileLayout === 'function' && isMobileLayout() && mobileView === 'preview') {
          setMobileView('editor');
        }
      }
      updateActiveStudentBarUI();
      closeStudentsModal();
      if (!silent) {
        showToast(toastMessage || `پرونده «${data.full_name || 'دانش‌آموز'}» بارگذاری شد.`, 'success');
      }
      return true;
    };

    const resolveOfflineStudentRecord = async () => {
      const pendingEntry = getOfflinePendingStudent(studentId, authUid);
      if (pendingEntry && pendingEntry.plan_data) {
        const metaRow = studentsListCache.find(s => s.id === studentId);
        return {
          isPending: true,
          row: {
            id: pendingEntry.id,
            counselor_id: pendingEntry.counselor_id || (metaRow && metaRow.counselor_id) || authUid,
            full_name: pendingEntry.originalName || getStudentFullName(pendingEntry.plan_data.student) || (metaRow && metaRow.full_name) || 'دانش‌آموز بدون نام',
            updated_at: pendingEntry.baseUpdatedAt || (metaRow && metaRow.updated_at) || null,
            plan_data: pendingEntry.plan_data,
          },
        };
      }
      const snap = typeof getStudentSnapshotFromOfflineCacheAsync === 'function'
        ? await getStudentSnapshotFromOfflineCacheAsync(studentId, authUid)
        : getStudentSnapshotFromOfflineCache(studentId, authUid);
      if (snap && snap.plan_data) {
        return { isPending: false, row: snap };
      }
      return null;
    };

    const prevActiveIdBeforeFlush = activeStudentId;
    const prevWasDirtyBeforeFlush = Boolean(activeStudentId && pendingCloudSync);
    const restoreStrandedDirtyIfNeeded = () => {
      if (
        prevActiveIdBeforeFlush &&
        prevWasDirtyBeforeFlush &&
        activeStudentId === prevActiveIdBeforeFlush &&
        !pendingCloudSync &&
        hasStudentOfflinePending(prevActiveIdBeforeFlush)
      ) {
        setCloudDirtyFlag(true);
      }
    };

    if (isExplicitOpen) {
      isOpeningCloudStudent = true;
      setStudentsModalOpenButtonsDisabled(true);
    }

    try {
      // Explicit reopen of already-active student while offline or Lie-Fi unreachable
      if (isEffectivelyOffline() && isExplicitOpen && studentId === activeStudentId && appState && appState.student && !hasActiveStudentNameChanged()) {
        closeStudentsModal();
        if (!silent) {
          showToast('این پرونده هم‌اکنون باز است.', 'info');
        }
        return true;
      }

      // If offline, Lie-Fi unreachable (with cached copy), or client unavailable, serve from offline queue or L1/L2 snapshot vault
      if ((isEffectivelyOffline() && !skipPreFlush) || !sb) {
        const offlineRecord = await resolveOfflineStudentRecord();
        if (reqSeq !== openStudentRequestSeq) return false;
        if (authUid && (!currentAuthSession || !currentAuthSession.user || currentAuthSession.user.id !== authUid)) {
          return false;
        }
        if (offlineRecord) {
          const canProceedOffline = skipPreFlush ? true : await flushActiveStudentBeforeReset();
          if (reqSeq !== openStudentRequestSeq) {
            restoreStrandedDirtyIfNeeded();
            return false;
          }
          if (authUid && (!currentAuthSession || !currentAuthSession.user || currentAuthSession.user.id !== authUid)) {
            return false;
          }
          if (!canProceedOffline) {
            restoreStrandedDirtyIfNeeded();
            return false;
          }
          if (abortOnLocalEdit && (localEditVersion !== initialEditVersion || pendingCloudSync)) {
            restoreStrandedDirtyIfNeeded();
            return false;
          }
          if (offlineRecord.isPending) {
            removeOfflinePendingStudent(studentId, authUid);
          }
          return applyOpenedStudentData(offlineRecord.row, {
            markDirtyFromPending: offlineRecord.isPending,
            toastMessage: offlineRecord.isPending
              ? `پرونده «${offlineRecord.row.full_name || 'دانش‌آموز'}» همراه با تغییرات آفلاین بارگذاری شد.`
              : `پرونده «${offlineRecord.row.full_name || 'دانش‌آموز'}» از حافظه آفلاین بارگذاری شد.`,
          });
        }
        if (isAppOffline() || !sb) {
          if (!silent) {
            showToast('اتصال اینترنت برقرار نیست و نسخه آفلاین این پرونده در این دستگاه ذخیره نشده است.', 'warning');
          }
          return false;
        }
      }

      // If user clicked "Load server version" from conflict modal, discard queued local offline copy for this student
      if (skipPreFlush) {
        removeOfflinePendingStudent(studentId, authUid);
      }

      // When online and target student has queued offline edits, restore them first and sync/resolve conflict instead of overwriting
      const queuedPendingForTarget = !skipPreFlush ? getOfflinePendingStudent(studentId, authUid) : null;
      if (queuedPendingForTarget && queuedPendingForTarget.plan_data) {
        const canProceedPending = await flushActiveStudentBeforeReset();
        if (reqSeq !== openStudentRequestSeq) {
          restoreStrandedDirtyIfNeeded();
          return false;
        }
        if (authUid && (!currentAuthSession || !currentAuthSession.user || currentAuthSession.user.id !== authUid)) {
          return false;
        }
        if (!canProceedPending) {
          restoreStrandedDirtyIfNeeded();
          return false;
        }
        removeOfflinePendingStudent(studentId, authUid);
        const metaRow = studentsListCache.find(s => s.id === studentId);
        const pendingData = {
          id: queuedPendingForTarget.id,
          counselor_id: queuedPendingForTarget.counselor_id || (metaRow && metaRow.counselor_id) || authUid,
          full_name: queuedPendingForTarget.originalName || getStudentFullName(queuedPendingForTarget.plan_data.student) || (metaRow && metaRow.full_name) || 'دانش‌آموز بدون نام',
          updated_at: queuedPendingForTarget.baseUpdatedAt || (metaRow && metaRow.updated_at) || null,
          plan_data: queuedPendingForTarget.plan_data,
        };
        const applied = applyOpenedStudentData(pendingData, {
          markDirtyFromPending: true,
          toastMessage: `پرونده «${pendingData.full_name}» همراه با تغییرات آفلاین بارگذاری شد؛ در حال همگام‌سازی...`,
        });
        if (applied) {
          flushCloudSync({ silent: false });
        }
        return applied;
      }

      const canProceed = skipPreFlush ? true : await flushActiveStudentBeforeReset();
      if (reqSeq !== openStudentRequestSeq) {
        restoreStrandedDirtyIfNeeded();
        return false;
      }
      if (authUid && (!currentAuthSession || !currentAuthSession.user || currentAuthSession.user.id !== authUid)) {
        return false;
      }
      if (!canProceed) {
        restoreStrandedDirtyIfNeeded();
        return false;
      }
      if (abortOnLocalEdit && (localEditVersion !== initialEditVersion || pendingCloudSync)) {
        restoreStrandedDirtyIfNeeded();
        return false;
      }

      if (isAuthSessionTokenExpired(currentAuthSession, 30)) {
        const refreshRes = await ensureFreshAuthSessionIfOnline();
        if (reqSeq !== openStudentRequestSeq) {
          restoreStrandedDirtyIfNeeded();
          return false;
        }
        if (refreshRes && refreshRes.authExpired) return false;
      }

      const preFetchEditVersion = localEditVersion;
      const { data, error } = await withNetworkTimeout(
        sb
          .from('students')
          .select('id, counselor_id, full_name, field_of_study, weeks_passed, school_name, plan_data, updated_at')
          .eq('id', studentId)
          .single(),
        15000
      );

      if (reqSeq !== openStudentRequestSeq) {
        restoreStrandedDirtyIfNeeded();
        return false;
      }
      if (authUid && (!currentAuthSession || !currentAuthSession.user || currentAuthSession.user.id !== authUid)) {
        return false;
      }
      if (error || !data) throw error || new Error('پرونده یافت نشد');
      markServerReachable();
      if (abortOnLocalEdit && (localEditVersion !== preFetchEditVersion || pendingCloudSync)) {
        // Preserve local edits typed while remote fetch was in flight
        restoreStrandedDirtyIfNeeded();
        return false;
      }

      saveStudentSnapshotToOfflineCache(data, authUid);
      return applyOpenedStudentData(data);
    } catch (err) {
      if (reqSeq !== openStudentRequestSeq) {
        restoreStrandedDirtyIfNeeded();
        return false;
      }
      if (authUid && (!currentAuthSession || !currentAuthSession.user || currentAuthSession.user.id !== authUid)) {
        return false;
      }
      // Lie-Fi fallback: serve cached offline snapshot (L1/L2) when network request failed/timed out
      if (isNetworkOrOfflineError(err)) {
        markServerUnreachable();
        const offlineRecord = await resolveOfflineStudentRecord();
        if (reqSeq !== openStudentRequestSeq) {
          restoreStrandedDirtyIfNeeded();
          return false;
        }
        if (offlineRecord && !(abortOnLocalEdit && (localEditVersion !== initialEditVersion || pendingCloudSync))) {
          if (offlineRecord.isPending) {
            removeOfflinePendingStudent(studentId, authUid);
          }
          return applyOpenedStudentData(offlineRecord.row, {
            markDirtyFromPending: offlineRecord.isPending,
            toastMessage: `ارتباط با سرور برقرار نشد؛ پرونده «${offlineRecord.row.full_name || 'دانش‌آموز'}» از حافظه آفلاین بارگذاری شد.`,
          });
        }
      }
      restoreStrandedDirtyIfNeeded();
      if (!silent) {
        showToast(formatFriendlyNetworkError(err, 'خطا در بارگذاری پرونده دانش‌آموز: '), 'error');
      }
      return false;
    } finally {
      if (isExplicitOpen && reqSeq === openStudentRequestSeq) {
        isOpeningCloudStudent = false;
        setStudentsModalOpenButtonsDisabled(false);
      }
    }
  }

  async function createNewCloudStudent({ fromCurrentState = false } = {}) {
    const sb = initSupabaseClient();
    if (!currentAuthSession || !currentAuthSession.user || isCreatingCloudStudent || isDeletingCloudStudent || isImportingJson || isOpeningCloudStudent || isResettingPlan) return null;

    const authUid = currentAuthSession.user.id;
    const startAuthSeq = authTransitionSeq;
    const isSameSession = () => Boolean(
      authTransitionSeq === startAuthSeq &&
      currentAuthSession &&
      currentAuthSession.user &&
      currentAuthSession.user.id === authUid
    );

    const runOfflineCreateFlow = async ({ skipPreFlush = false } = {}) => {
      if (!fromCurrentState) {
        const canProceed = skipPreFlush ? true : await flushActiveStudentBeforeReset();
        if (!canProceed || !isSameSession()) return null;
        openStudentRequestSeq++;
        localEditVersion++;
        cancelPendingSave();
        cachedMeasuredHeights = {};
        resetPlannerBudgets();
        resetStudentBudgets();
        resetReportBudgets();
        try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
        if (!isCrossStudentPasteMode() && isCopyMode && selectedParts.size > 0) {
          snapshotSelectionToCrossStudentClipboard();
        }
        const preserveCross = isCrossStudentPasteMode();
        resetPlannerCopying(false, { preserveCrossStudent: preserveCross });
        appState = getInitialState();
        if (currentUserProfile && currentUserProfile.role === 'counselor' && appState.student) {
          appState.student.counselorName = currentUserProfile.display_name || '';
        }
        if (appState.student && !appState.student.supervisorCounselor) {
          appState.student.supervisorCounselor = 'دکتر شهروز فروتن کیا';
        }
        setActiveStudentTracking(null);
        renderAll({ preserveCrossStudentClipboard: preserveCross });
        switchTab('student');
        closeStudentsModal();
        showToast('فرم دانش‌آموز جدید به‌صورت آفلاین باز شد؛ پس از ثبت نام و مشخصات روی «ذخیره» کلیک کنید.', 'info');
        return null;
      }

      const clean = normalizeState(appState);
      const liveName = getStudentFullName(clean.student).trim() || 'دانش‌آموز بدون نام';
      const dupOffline = findDuplicateStudentByName(liveName, {
        excludeStudentId: activeStudentId,
        counselorId: authUid,
      });
      const targetId = (dupOffline && dupOffline.id) ? dupOffline.id : generateOfflineLocalStudentId();
      const targetBaseUpdatedAt = (dupOffline && !isOfflineLocalStudentId(dupOffline.id)) ? (dupOffline.updated_at || null) : null;
      const targetIsNewLocal = isOfflineLocalStudentId(targetId);

      if (activeStudentId && activeStudentId !== targetId && pendingCloudSync && !hasActiveStudentNameChanged()) {
        stashStudentToOfflinePendingQueue({
          id: activeStudentId,
          counselorId: activeStudentCounselorId,
          originalName: activeStudentOriginalName,
          baseUpdatedAt: activeStudentUpdatedAt,
          planData: appState,
          isNewLocal: isOfflineLocalStudentId(activeStudentId),
        });
      }

      const stashed = stashStudentToOfflinePendingQueue({
        id: targetId,
        counselorId: (dupOffline && dupOffline.counselor_id) || authUid,
        originalName: liveName,
        baseUpdatedAt: targetBaseUpdatedAt,
        planData: clean,
        isNewLocal: targetIsNewLocal,
      });
      if (!stashed) {
        showToast('حافظه محلی مرورگر پر است؛ لطفاً با دکمه «خروجی فایل JSON» فایل را ذخیره کنید.', 'error');
        return null;
      }

      cancelPendingSave();
      appState = clean;
      setActiveStudentTracking(targetId, (dupOffline && dupOffline.counselor_id) || authUid, liveName, targetBaseUpdatedAt);
      setCloudDirtyFlag(true);
      saveCurrentToLocalStorage(appState);
      updateActiveStudentBarUI();
      populateStudentsCounselorFilter();
      renderStudentsModalList();
      closeStudentsModal();
      showToast(`پرونده «${liveName}» به‌صورت آفلاین ذخیره شد؛ پس از اتصال به اینترنت خودکار به سرور ارسال می‌شود.`, 'success');
      return { id: targetId, full_name: liveName, plan_data: clean, offlineLocal: true };
    };

    if (isAppOffline() || !sb) {
      return await runOfflineCreateFlow();
    }

    isCreatingCloudStudent = true;
    const busyButtons = [
      document.getElementById('btn-save-student-cloud'),
      document.getElementById('btn-create-new-student'),
      document.getElementById('btn-save-current-as-student'),
    ];
    busyButtons.forEach((btn) => {
      if (!btn) return;
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
    });

    const prevActiveIdBeforeCreate = activeStudentId;
    const prevWasDirtyBeforeCreate = Boolean(activeStudentId && pendingCloudSync);
    const restoreStrandedDirtyOnCreateFail = () => {
      if (
        prevActiveIdBeforeCreate &&
        prevWasDirtyBeforeCreate &&
        activeStudentId === prevActiveIdBeforeCreate &&
        !pendingCloudSync &&
        hasStudentOfflinePending(prevActiveIdBeforeCreate)
      ) {
        setCloudDirtyFlag(true);
      }
    };
    let didPreFlushBeforeInsert = false;

    try {
      const createStartEditVersion = localEditVersion;
      const baseState = fromCurrentState ? normalizeState(appState) : getInitialState();
      if (!fromCurrentState && currentUserProfile && baseState.student) {
        if (currentUserProfile.role === 'counselor') {
          baseState.student.counselorName = currentUserProfile.display_name || baseState.student.counselorName || '';
        }
        if (!baseState.student.supervisorCounselor) {
          baseState.student.supervisorCounselor = 'دکتر شهروز فروتن کیا';
        }
      }

      const applyCreatedOrUpdatedStudent = (data, successMsg) => {
        markServerReachable();
        openStudentRequestSeq++;
        cloudSyncFailed = false;
        studentsListCache = [data, ...studentsListCache.filter(s => s.id !== data.id)];
        saveStudentsListCacheToStorage(studentsListCache, authUid);
        saveStudentSnapshotToOfflineCache(data, authUid);
        removeOfflinePendingStudent(data.id, authUid);
        const userEditedDuringSave = Boolean(fromCurrentState && localEditVersion !== createStartEditVersion);
        if (!fromCurrentState && !isCrossStudentPasteMode() && isCopyMode && selectedParts.size > 0) {
          snapshotSelectionToCrossStudentClipboard();
        }
        if (!userEditedDuringSave) {
          cancelPendingSave();
          appState = normalizeState(data.plan_data);
          setActiveStudentTracking(data.id, data.counselor_id, data.full_name, data.updated_at);
          setCloudDirtyFlag(false);
          renderAll({ preserveCrossStudentClipboard: isCrossStudentPasteMode() });
          if (!fromCurrentState) {
            switchTab('student');
          }
        } else {
          setActiveStudentTracking(data.id, data.counselor_id, data.full_name, data.updated_at);
          setCloudDirtyFlag(true);
          saveCurrentToLocalStorage(appState);
          if (!hasActiveStudentNameChanged() && !(typeof navigator !== 'undefined' && navigator.onLine === false)) {
            if (cloudSaveTimeout) {
              clearTimeout(cloudSaveTimeout);
              cloudSaveTimeout = null;
            }
            cloudSaveTimeout = setTimeout(() => {
              cloudSaveTimeout = null;
              flushCloudSync({ silent: true });
            }, 50);
          }
          updateActiveStudentBarUI();
        }
        closeStudentsModal();
        showToast(successMsg, 'success');
        return data;
      };

      if (isAuthSessionTokenExpired(currentAuthSession, 30)) {
        const refreshRes = await ensureFreshAuthSessionIfOnline();
        if (!isSameSession() || (refreshRes && refreshRes.authExpired)) return null;
        if (refreshRes && refreshRes.transient) {
          markServerUnreachable();
          return await runOfflineCreateFlow();
        }
      }

      const insertPayload = buildStudentRowPayload(baseState, authUid);
      const dupStudent = findDuplicateStudentByName(insertPayload.full_name, { counselorId: authUid });
      if (dupStudent) {
        if (fromCurrentState) {
          await waitForInFlightCloudSync();
          if (!isSameSession()) return null;

          const updatePayload = buildStudentRowPayload(baseState);
          updatePayload.updated_at = getNextSyncTimestamp(dupStudent.updated_at);
          const { data, error } = await withNetworkTimeout(
            sb
              .from('students')
              .update(updatePayload)
              .eq('id', dupStudent.id)
              .select('id, counselor_id, full_name, field_of_study, weeks_passed, school_name, plan_data, updated_at, counselor:profiles(username, display_name)')
              .single(),
            15000
          );
          if (!isSameSession()) return null;
          if (error || !data) throw error || new Error('خطا در به‌روزرسانی دانش‌آموز');

          return applyCreatedOrUpdatedStudent(data, `برنامه «${data.full_name || 'دانش‌آموز'}» به‌روزرسانی و ذخیره شد.`);
        }
        const msg = insertPayload.full_name === 'دانش‌آموز بدون نام'
          ? 'یک پرونده «دانش‌آموز بدون نام» از قبل در لیست شما وجود دارد؛ ابتدا نام آن را ثبت کنید.'
          : `دانش‌آموزی با نام «${insertPayload.full_name}» از قبل در لیست شما وجود دارد.`;
        showToast(msg, 'error');
        return null;
      }

      const canProceed = await flushActiveStudentBeforeReset();
      if (!canProceed || !isSameSession()) {
        restoreStrandedDirtyOnCreateFail();
        return null;
      }
      didPreFlushBeforeInsert = true;
      const { data, error } = await withNetworkTimeout(
        sb
          .from('students')
          .insert(insertPayload)
          .select('id, counselor_id, full_name, field_of_study, weeks_passed, school_name, plan_data, updated_at, counselor:profiles(username, display_name)')
          .single(),
        15000
      );
      if (!isSameSession()) return null;
      if (error || !data) throw error || new Error('خطا در ثبت دانش‌آموز');

      return applyCreatedOrUpdatedStudent(
        data,
        fromCurrentState ? 'برنامه فعلی در لیست دانش‌آموزان شما ذخیره شد.' : 'پرونده دانش‌آموز جدید ایجاد شد.'
      );
    } catch (err) {
      if (isSameSession()) {
        if (isNetworkOrOfflineError(err)) {
          markServerUnreachable();
          return await runOfflineCreateFlow({ skipPreFlush: didPreFlushBeforeInsert });
        }
        restoreStrandedDirtyOnCreateFail();
        const isDupErr = err && (err.code === '23505' || String(err.message || '').includes('duplicate key'));
        showToast(
          isDupErr
            ? 'دانش‌آموزی با این نام از قبل در لیست شما وجود دارد.'
            : formatFriendlyNetworkError(err, 'خطا در ایجاد دانش‌آموز جدید: '),
          'error'
        );
      }
      return null;
    } finally {
      if (authTransitionSeq === startAuthSeq) {
        isCreatingCloudStudent = false;
        busyButtons.forEach((btn) => {
          if (!btn) return;
          btn.disabled = false;
          btn.removeAttribute('aria-busy');
        });
      }
    }
  }

  async function syncImportedJsonWithServer(importedState, { confirmOverwrite = true } = {}) {
    const sb = initSupabaseClient();
    if (!currentAuthSession || !currentAuthSession.user) {
      setActiveStudentTracking(null);
      updateActiveStudentBarUI();
      return null;
    }
    if (isCreatingCloudStudent || isDeletingCloudStudent || isOpeningCloudStudent) {
      showToast('عملیات ذخیره‌سازی یا حذف دیگری در حال انجام است؛ لطفاً مجدداً روی «ذخیره» کلیک کنید.', 'warning');
      return null;
    }
    const ownerId = currentAuthSession.user.id;
    const isSameSession = () => Boolean(currentAuthSession && currentAuthSession.user && currentAuthSession.user.id === ownerId);
    const importStartEditVersion = localEditVersion;

    isCreatingCloudStudent = true;
    try {
      await waitForInFlightCloudSync();
      if (!isSameSession()) return null;

      setActiveStudentTracking(null);
      const clean = normalizeState(importedState);
      const studentName = getStudentFullName(clean.student) || 'دانش‌آموز بدون نام';
      const isCounselor = !currentUserProfile || currentUserProfile.role === 'counselor';

      const findImportDuplicateInCache = () => {
        let dup = findDuplicateStudentByName(studentName, {
          counselorId: ownerId,
        });
        if (!dup && !isCounselor) {
          const importedCounselorKey = normalizeStudentNameKey(clean.student && clean.student.counselorName);
          if (importedCounselorKey) {
            const targetNameKey = normalizeStudentNameKey(studentName);
            dup = studentsListCache.find(item =>
              normalizeStudentNameKey(item.full_name) === targetNameKey &&
              item.counselor &&
              normalizeStudentNameKey(item.counselor.display_name) === importedCounselorKey
            ) || null;
          }
        }
        return dup;
      };

      const saveImportedPlanOffline = async () => {
        if (studentsListCache.length === 0) {
          studentsListCache = loadStudentsListCacheFromStorage(ownerId);
        }
        const dupOffline = findImportDuplicateInCache();
        if (dupOffline && confirmOverwrite) {
          const ownerLabel = (dupOffline.counselor_id && dupOffline.counselor_id !== ownerId && dupOffline.counselor && dupOffline.counselor.display_name)
            ? ` (متعلق به مشاور «${dupOffline.counselor.display_name}»)`
            : '';
          const approved = await new Promise((resolve) => {
            showConfirmModal({
              title: 'تأیید جایگزینی پرونده (ذخیره آفلاین)',
              message: [
                'دانش‌آموزی با نام ',
                { strong: `«${dupOffline.full_name || studentName}»${ownerLabel}` },
                ' از قبل در لیست شما وجود دارد. آیا اطلاعات فایل ورودی به‌صورت آفلاین جایگزین این پرونده شود؟',
              ],
              subMessage: 'در صورت تأیید، تغییرات روی همین دستگاه ذخیره شده و پس از اتصال به اینترنت خودکار با سرور همگام‌سازی می‌شوند.',
              subMessageType: 'warning',
              confirmText: 'بله، جایگزین شود (آفلاین)',
              cancelText: 'انصراف (فقط نمایش محلی)',
              type: 'warning',
              icon: '⚠️',
              onConfirm: () => resolve(true),
              onCancel: () => resolve(false),
            });
          });
          if (!isSameSession()) return null;
          if (!approved) {
            setActiveStudentTracking(null);
            updateActiveStudentBarUI();
            showToast('برنامه فقط به‌صورت محلی بارگذاری شد و پرونده موجود بدون تغییر ماند.', 'info');
            return null;
          }
        }

        const targetId = dupOffline ? dupOffline.id : generateOfflineLocalStudentId();
        const targetCounselorId = (dupOffline && dupOffline.counselor_id) || ownerId;
        const targetIsNewLocal = !dupOffline || isOfflineLocalStudentId(targetId);
        const targetBaseUpdatedAt = (dupOffline && !isOfflineLocalStudentId(dupOffline.id)) ? (dupOffline.updated_at || null) : null;
        const stashed = stashStudentToOfflinePendingQueue({
          id: targetId,
          counselorId: targetCounselorId,
          originalName: studentName,
          baseUpdatedAt: targetBaseUpdatedAt,
          planData: clean,
          isNewLocal: targetIsNewLocal,
        });
        if (!stashed) {
          setActiveStudentTracking(null);
          updateActiveStudentBarUI();
          showToast('برنامه در مرورگر بارگذاری شد؛ به دلیل پر بودن حافظه محلی، پس از اتصال به اینترنت با دکمه «ذخیره» آن را در سرور ذخیره کنید.', 'warning');
          return null;
        }
        setActiveStudentTracking(targetId, targetCounselorId, studentName, targetBaseUpdatedAt);
        setCloudDirtyFlag(true);
        saveCurrentToLocalStorage(appState);
        updateActiveStudentBarUI();
        populateStudentsCounselorFilter();
        renderStudentsModalList();
        showToast(
          dupOffline
            ? `برنامه «${studentName}» به‌صورت آفلاین جایگزین شد؛ پس از اتصال به اینترنت خودکار به سرور ارسال می‌شود.`
            : `پرونده «${studentName}» به‌صورت آفلاین ذخیره شد؛ پس از اتصال به اینترنت خودکار به سرور ارسال می‌شود.`,
          'success'
        );
        return { id: targetId, full_name: studentName, plan_data: clean, offlineLocal: targetIsNewLocal };
      };

      if (isAppOffline() || !sb) {
        return await saveImportedPlanOffline();
      }

      // Refresh students list first for accurate duplicate detection
      await fetchStudentsList();
      if (!isSameSession()) return null;
      if (!lastStudentsFetchSucceeded) {
        return await saveImportedPlanOffline();
      }

      const dupStudent = findImportDuplicateInCache();

      if (dupStudent && confirmOverwrite) {
        const ownerLabel = (dupStudent.counselor_id && dupStudent.counselor_id !== ownerId && dupStudent.counselor && dupStudent.counselor.display_name)
          ? ` (متعلق به مشاور «${dupStudent.counselor.display_name}»)`
          : '';
        const approved = await new Promise((resolve) => {
          showConfirmModal({
            title: 'تأیید جایگزینی پرونده موجود',
            message: [
              'دانش‌آموزی با نام ',
              { strong: `«${dupStudent.full_name || studentName}»${ownerLabel}` },
              ' از قبل در سایت وجود دارد. آیا اطلاعات فایل ورودی جایگزین پرونده موجود در سایت شود؟',
            ],
            subMessage: 'در صورت انصراف، برنامه فقط به‌صورت محلی در مرورگر باز می‌ماند و پرونده موجود در سایت تغییر نمی‌کند.',
            subMessageType: 'warning',
            confirmText: 'بله، جایگزین شود',
            cancelText: 'انصراف (فقط نمایش محلی)',
            type: 'warning',
            icon: '⚠️',
            onConfirm: () => resolve(true),
            onCancel: () => resolve(false),
          });
        });

        if (!isSameSession()) return null;
        if (!approved) {
          setActiveStudentTracking(null);
          updateActiveStudentBarUI();
          showToast('برنامه فقط به‌صورت محلی بارگذاری شد و پرونده موجود در سایت بدون تغییر ماند.', 'info');
          return null;
        }
      }

      const applySyncedImportResult = (data, successMsg) => {
        markServerReachable();
        cloudSyncFailed = false;
        studentsListCache = [data, ...studentsListCache.filter(s => s.id !== data.id)];
        saveStudentsListCacheToStorage(studentsListCache, ownerId);
        saveStudentSnapshotToOfflineCache(data, ownerId);
        removeOfflinePendingStudent(data.id, ownerId);
        setActiveStudentTracking(data.id, data.counselor_id, data.full_name, data.updated_at);
        const userEditedDuringImport = localEditVersion !== importStartEditVersion;
        if (!userEditedDuringImport) {
          setCloudDirtyFlag(false);
          appState = normalizeState(data.plan_data);
          saveCurrentToLocalStorage(appState);
          renderAll({ preserveCrossStudentClipboard: isCrossStudentPasteMode() });
        } else {
          setCloudDirtyFlag(true);
          saveCurrentToLocalStorage(appState);
          if (!hasActiveStudentNameChanged() && !(typeof navigator !== 'undefined' && navigator.onLine === false)) {
            if (cloudSaveTimeout) {
              clearTimeout(cloudSaveTimeout);
              cloudSaveTimeout = null;
            }
            cloudSaveTimeout = setTimeout(() => {
              cloudSaveTimeout = null;
              flushCloudSync({ silent: true });
            }, 50);
          }
        }
        updateActiveStudentBarUI();
        renderStudentsModalList();
        populateStudentsCounselorFilter();
        showToast(successMsg, 'success');
        return data;
      };

      if (dupStudent) {
        const updatePayload = buildStudentRowPayload(clean);
        updatePayload.updated_at = getNextSyncTimestamp(dupStudent.updated_at);
        const { data, error } = await withNetworkTimeout(
          sb
            .from('students')
            .update(updatePayload)
            .eq('id', dupStudent.id)
            .select('id, counselor_id, full_name, field_of_study, weeks_passed, school_name, plan_data, updated_at, counselor:profiles(username, display_name)')
            .single(),
          15000
        );

        if (!isSameSession()) return null;
        if (error || !data) throw error || new Error('خطا در به‌روزرسانی پرونده دانش‌آموز در سرور');

        return applySyncedImportResult(data, `برنامه «${data.full_name || studentName}» در سایت به‌روزرسانی و بارگذاری شد.`);
      } else {
        const insertPayload = buildStudentRowPayload(clean, ownerId);
        const { data, error } = await withNetworkTimeout(
          sb
            .from('students')
            .insert(insertPayload)
            .select('id, counselor_id, full_name, field_of_study, weeks_passed, school_name, plan_data, updated_at, counselor:profiles(username, display_name)')
            .single(),
          15000
        );

        if (!isSameSession()) return null;
        if (error || !data) throw error || new Error('خطا در ایجاد پرونده جدید در سرور');

        return applySyncedImportResult(data, `پرونده جدید «${data.full_name || studentName}» در سایت ایجاد و بارگذاری شد.`);
      }
    } catch (err) {
      console.warn('[Sync Imported JSON]', err);
      if (isSameSession()) {
        if (isNetworkOrOfflineError(err)) {
          markServerUnreachable();
          return await saveImportedPlanOffline();
        }
        updateActiveStudentBarUI();
        showToast(
          'برنامه در مرورگر اعمال شد؛ خطا در ذخیره سرور: ' + (err.message || err),
          'warning'
        );
      }
      return null;
    } finally {
      isCreatingCloudStudent = false;
    }
  }

  function deleteCloudStudent(studentId) {
    if (isCreatingCloudStudent || isDeletingCloudStudent || isImportingJson) {
      showToast('لطفاً تا پایان عملیات فعلی صبر کنید.', 'warning');
      return;
    }
    if (isOpeningCloudStudent) {
      return;
    }
    const isLocalOnly = isOfflineLocalStudentId(studentId);
    if (isAppOffline() && !isLocalOnly) {
      showToast('اتصال اینترنت برقرار نیست؛ برای حذف پرونده از سرور ابتدا آنلاین شوید.', 'warning');
      return;
    }
    const item = studentsListCache.find(s => s.id === studentId);
    const label = (item && item.full_name) ? item.full_name : 'این دانش‌آموز';
    showConfirmModal({
      title: `حذف پرونده «${label}»`,
      message: isLocalOnly
        ? ['آیا از حذف کامل پرونده آفلاین ', { strong: `«${label}»` }, ' از این دستگاه اطمینان دارید؟ این عملیات قابل بازگشت نیست.']
        : ['آیا از حذف کامل پرونده ', { strong: `«${label}»` }, ' از سرور اطمینان دارید؟ این عملیات قابل بازگشت نیست.'],
      confirmText: 'بله، حذف شود',
      cancelText: 'انصراف',
      type: 'danger',
      icon: '🗑️',
      onConfirm: async () => {
        if (isCreatingCloudStudent || isOpeningCloudStudent || isDeletingCloudStudent) {
          showToast('لطفاً تا پایان عملیات فعلی صبر کنید.', 'warning');
          return;
        }
        if (isLocalOnly) {
          const authUid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : null;
          studentsListCache = studentsListCache.filter(s => s.id !== studentId);
          if (authUid) {
            saveStudentsListCacheToStorage(studentsListCache, authUid);
            removeStudentSnapshotFromOfflineCache(studentId, authUid);
            removeOfflinePendingStudent(studentId, authUid);
          }
          if (typeof pruneDeletedBatchSelections === 'function') {
            pruneDeletedBatchSelections();
          }
          if (activeStudentId === studentId) {
            cancelPendingSave();
            cloudSyncFailed = false;
            cachedMeasuredHeights = {};
            try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
            appState = getInitialState();
            if (currentUserProfile && currentUserProfile.role === 'counselor' && appState.student) {
              appState.student.counselorName = currentUserProfile.display_name || '';
            }
            setActiveStudentTracking(null);
            renderAll();
          }
          updateActiveStudentBarUI();
          populateStudentsCounselorFilter();
          renderStudentsModalList();
          showToast(`پرونده آفلاین «${label}» حذف شد.`, 'info');
          return;
        }
        if (isAppOffline()) {
          showToast('اتصال اینترنت برقرار نیست؛ برای حذف پرونده از سرور ابتدا آنلاین شوید.', 'warning');
          return;
        }
        const sb = initSupabaseClient();
        if (!sb || !currentAuthSession || !currentAuthSession.user) return;
        const authUid = currentAuthSession.user.id;
        const isSameSession = () => Boolean(currentAuthSession && currentAuthSession.user && currentAuthSession.user.id === authUid);
        isDeletingCloudStudent = true;
        setStudentsModalActionsDisabled(true);
        try {
          if (isAuthSessionTokenExpired(currentAuthSession, 30)) {
            const refreshRes = await ensureFreshAuthSessionIfOnline();
            if (!isSameSession() || (refreshRes && refreshRes.authExpired)) return;
          }
          if (activeStudentId === studentId) {
            cancelPendingSave();
            await waitForInFlightCloudSync();
            if (!isSameSession()) return;
          }
          const { data: deletedRows, error } = await withNetworkTimeout(
            sb
              .from('students')
              .delete()
              .eq('id', studentId)
              .select('id'),
            15000
          );
          if (!isSameSession()) return;
          if (error) throw error;
          if (!Array.isArray(deletedRows) || deletedRows.length === 0) {
            throw new Error('حذف پرونده در سرور تأیید نشد (ممکن است دسترسی کافی نداشته باشید یا پرونده قبلاً حذف شده باشد).');
          }
          markServerReachable();
          studentsListCache = studentsListCache.filter(s => s.id !== studentId);
          saveStudentsListCacheToStorage(studentsListCache, authUid);
          removeStudentSnapshotFromOfflineCache(studentId, authUid);
          removeOfflinePendingStudent(studentId, authUid);
          if (typeof pruneDeletedBatchSelections === 'function') {
            pruneDeletedBatchSelections();
          }
          if (activeStudentId === studentId) {
            cancelPendingSave();
            cloudSyncFailed = false;
            cachedMeasuredHeights = {};
            try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
            appState = getInitialState();
            if (currentUserProfile && currentUserProfile.role === 'counselor' && appState.student) {
              appState.student.counselorName = currentUserProfile.display_name || '';
            }
            setActiveStudentTracking(null);
            renderAll();
          }
          updateActiveStudentBarUI();
          populateStudentsCounselorFilter();
          renderStudentsModalList();
          showToast(`پرونده «${label}» حذف شد.`, 'info');
        } catch (err) {
          if (isSameSession()) {
            if (isNetworkOrOfflineError(err)) {
              markServerUnreachable();
            }
            showToast(formatFriendlyNetworkError(err, 'خطا در حذف دانش‌آموز: '), 'error');
          }
        } finally {
          isDeletingCloudStudent = false;
          setStudentsModalActionsDisabled(false);
        }
      }
    });
  }

