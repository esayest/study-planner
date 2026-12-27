
  const STORAGE_KEY_CURRENT = 'forootan_kia_current_plan';
  const STORAGE_KEY_MEASURED_HEIGHTS = 'forootan_kia_measured_heights_v3';
  const STORAGE_KEY_MOBILE_VIEW = 'forootan_kia_mobile_view';
  const STORAGE_KEY_EDITOR_DARK_MODE = 'forootan_kia_editor_dark_mode';
  const STORAGE_KEY_CORRUPT_BACKUP_PREFIX = 'forootan_kia_corrupt_backup_';
  const STORAGE_KEY_ACTIVE_STUDENT_PREFIX = 'forootan_kia_active_student_';
  const STORAGE_KEY_ACTIVE_STUDENT_NAME_PREFIX = 'forootan_kia_active_student_name_';
  const STORAGE_KEY_ACTIVE_STUDENT_COUNSELOR_PREFIX = 'forootan_kia_active_student_counselor_';
  const STORAGE_KEY_ACTIVE_STUDENT_UPDATED_AT_PREFIX = 'forootan_kia_active_student_updated_at_';
  const STORAGE_KEY_PLANNER_CLIPBOARD_PREFIX = 'forootan_kia_planner_clipboard_';
  let lastKeepaliveEditVersion = -1;
  let keepaliveInFlightVersion = -1;
  let inFlightCloudSyncVersion = -1;
  let lastSyncedEditVersion = -1;
  const STORAGE_KEY_PROFILE_PREFIX = 'forootan_kia_profile_';
  const STORAGE_KEY_DIRTY_CLOUD_PREFIX = 'forootan_kia_dirty_cloud_';

  const SUPABASE_URL = 'https://ovdkgboxpiretvhfeuzq.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_KMo98gJWgfFIyg7ZydErAw_VSmZ2FJr';
  const SUPABASE_EMAIL_DOMAIN = 'forootan.local';
  const AUTH_PERSIST_MODE_KEY = 'forootan_auth_persist_mode';
  const VAPID_PUBLIC_KEY = 'BHcMwA95DZ5LzD4psd2avv3CY9S3_8XJPWIRNHmLWqR8FByVHPEiqO1uJnbp0W_OMT0ywmdvOuT69snMvepEDy8';

  let supabaseClient = null;
  let currentAuthSession = null;
  let currentUserProfile = null;
  let activeStudentId = null;
  let activeStudentCounselorId = null;
  let activeStudentOriginalName = null;
  let activeStudentUpdatedAt = null;
  let isSyncConflictModalOpen = false;
  let studentsListCache = [];
  let pendingCloudSync = false;
  let lastPersistedDirtyCloudKey = '';
  let lastPersistedDirtyCloudVal = null;
  let cloudSaveTimeout = null;
  let isCloudSyncInFlight = false;
  let cloudSyncInFlightPromise = null;
  let isCreatingCloudStudent = false;
  let isOpeningCloudStudent = false;
  let isDeletingCloudStudent = false;
  let isImportingJson = false;
  let openStudentRequestSeq = 0;
  let authTransitionSeq = 0;
  let isManualLoginInFlight = false;
  let studentsFetchSeq = 0;
  let adminCounselorsFetchSeq = 0;
  let cloudSyncFailed = false;
  let deferredSyncConflictKey = '';
  let lastStudentsFetchSucceeded = false;
  let localEditVersion = 0;
  let authReadyPromise = Promise.resolve();
  let isStudentsListLoading = false;
  let adminCounselorsCache = [];
  let isAdminCounselorsLoading = false;
  let adminCounselorsError = '';
  let isAdminCreatePanelOpen = false;

  async function waitForInFlightCloudSync() {
    while (cloudSyncInFlightPromise) {
      try {
        await cloudSyncInFlightPromise;
      } catch (e) {}
    }
  }

  function getScopedStorageKey(baseKey) {
    const uid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : '';
    return uid ? `${baseKey}_${uid}` : baseKey;
  }

  function getActiveStudentStorageKey() {
    const uid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : '';
    return uid ? `${STORAGE_KEY_ACTIVE_STUDENT_PREFIX}${uid}` : '';
  }

  function getActiveStudentNameStorageKey() {
    const uid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : '';
    return uid ? `${STORAGE_KEY_ACTIVE_STUDENT_NAME_PREFIX}${uid}` : '';
  }

  function persistActiveStudentOriginalName(name) {
    const key = getActiveStudentNameStorageKey();
    if (!key) return;
    try {
      if (name) {
        localStorage.setItem(key, name);
      } else {
        localStorage.removeItem(key);
      }
    } catch (e) {}
  }

  function getActiveStudentOriginalName() {
    if (!activeStudentId) return '';
    if (activeStudentOriginalName) return activeStudentOriginalName;
    const cachedRow = studentsListCache.find(s => s.id === activeStudentId);
    return cachedRow && cachedRow.full_name ? cachedRow.full_name : '';
  }

  let cachedUnnamedStudentNameKey = null;
  let cachedOriginalNameRaw = null;
  let cachedOriginalNameKey = '';
  let cachedLiveNameRaw = null;
  let cachedLiveNameKey = '';

  function getUnnamedStudentNameKey() {
    if (cachedUnnamedStudentNameKey === null) {
      cachedUnnamedStudentNameKey = normalizeStudentNameKey('دانش‌آموز بدون نام');
    }
    return cachedUnnamedStudentNameKey;
  }

  function hasActiveStudentNameChanged() {
    if (!activeStudentId) return false;
    const rawOriginal = getActiveStudentOriginalName();
    if (rawOriginal !== cachedOriginalNameRaw) {
      cachedOriginalNameRaw = rawOriginal;
      cachedOriginalNameKey = normalizeStudentNameKey(rawOriginal);
    }
    const originalKey = cachedOriginalNameKey;
    if (!originalKey || originalKey === getUnnamedStudentNameKey()) return false;
    const liveName = appState && appState.student ? getStudentFullName(appState.student) : '';
    const effectiveName = liveName || 'دانش‌آموز بدون نام';
    if (effectiveName !== cachedLiveNameRaw) {
      cachedLiveNameRaw = effectiveName;
      cachedLiveNameKey = normalizeStudentNameKey(effectiveName);
    }
    return cachedLiveNameKey !== originalKey;
  }

  function getDirtyCloudStorageKey() {
    const uid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : '';
    return uid ? `${STORAGE_KEY_DIRTY_CLOUD_PREFIX}${uid}` : '';
  }

  function getActiveStudentCounselorStorageKey() {
    const uid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : '';
    return uid ? `${STORAGE_KEY_ACTIVE_STUDENT_COUNSELOR_PREFIX}${uid}` : '';
  }

  function persistActiveStudentCounselorId(counselorId) {
    const key = getActiveStudentCounselorStorageKey();
    if (!key) return;
    try {
      if (counselorId) {
        localStorage.setItem(key, counselorId);
      } else {
        localStorage.removeItem(key);
      }
    } catch (e) {}
  }

  function getActiveStudentUpdatedAtStorageKey() {
    const uid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : '';
    return uid ? `${STORAGE_KEY_ACTIVE_STUDENT_UPDATED_AT_PREFIX}${uid}` : '';
  }

  function getPlannerClipboardStorageKey(uidOverride = null) {
    const uid = uidOverride !== null
      ? String(uidOverride || '')
      : (currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : '');
    return uid ? `${STORAGE_KEY_PLANNER_CLIPBOARD_PREFIX}${uid}` : `${STORAGE_KEY_PLANNER_CLIPBOARD_PREFIX}local`;
  }

  function persistActiveStudentUpdatedAt(updatedAt) {
    const key = getActiveStudentUpdatedAtStorageKey();
    if (!key) return;
    try {
      if (updatedAt) {
        localStorage.setItem(key, String(updatedAt));
      } else {
        localStorage.removeItem(key);
      }
    } catch (e) {}
  }

  function extractFractionalMicros(isoStr) {
    const match = String(isoStr || '').match(/\.(\d+)/);
    if (!match) return '000000';
    return match[1].slice(0, 6).padEnd(6, '0');
  }

  function hasRemoteTimestampChanged(remoteIso, localBaseIso) {
    if (!remoteIso || !localBaseIso) return false;
    const remoteTrimmed = String(remoteIso).trim();
    const localTrimmed = String(localBaseIso).trim();
    if (!remoteTrimmed || !localTrimmed || remoteTrimmed === localTrimmed) return false;
    const remoteMs = Date.parse(remoteTrimmed);
    const localMs = Date.parse(localTrimmed);
    if (!Number.isFinite(remoteMs) || !Number.isFinite(localMs)) {
      return remoteTrimmed !== localTrimmed;
    }
    if (remoteMs !== localMs) return true;
    return extractFractionalMicros(remoteTrimmed) !== extractFractionalMicros(localTrimmed);
  }

  function isRemoteTimestampNewer(remoteIso, localBaseIso) {
    return hasRemoteTimestampChanged(remoteIso, localBaseIso);
  }

  function isAuthSessionTokenExpired(session, skewSeconds = 10) {
    if (!session || !session.access_token) return true;
    const skewMs = Math.max(0, Number(skewSeconds) || 0) * 1000;
    if (typeof session.expires_at === 'number' && Number.isFinite(session.expires_at)) {
      const expMs = session.expires_at > 1e12 ? session.expires_at : session.expires_at * 1000;
      return Date.now() >= (expMs - skewMs);
    }
    const token = String(session.access_token || '');
    const parts = token.split('.');
    if (parts.length === 3 && typeof atob === 'function') {
      try {
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
        const payload = JSON.parse(atob(padded));
        if (payload && typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
          return Date.now() >= (payload.exp * 1000 - skewMs);
        }
      } catch (e) {}
    }
    return false;
  }

  function getNextSyncTimestamp(previousUpdatedAt) {
    const nowMs = Date.now();
    const prevMs = previousUpdatedAt ? Date.parse(previousUpdatedAt) : NaN;
    if (Number.isFinite(prevMs) && nowMs <= prevMs) {
      return new Date(prevMs + 1).toISOString();
    }
    return new Date(nowMs).toISOString();
  }

  let cachedConflictTimestampFormatter = undefined;

  function formatConflictTimestamp(isoStr) {
    if (!isoStr) return 'نامشخص';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return 'نامشخص';
    try {
      if (cachedConflictTimestampFormatter === undefined) {
        cachedConflictTimestampFormatter = new Intl.DateTimeFormat('fa-IR', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
      }
      if (cachedConflictTimestampFormatter) {
        return cachedConflictTimestampFormatter.format(d);
      }
    } catch (e) {
      cachedConflictTimestampFormatter = null;
    }
    return toPersianDigits(d.toLocaleString());
  }

  function setActiveStudentTracking(studentId, counselorId = null, originalName = null, updatedAt = null) {
    activeStudentId = studentId || null;
    deferredSyncConflictKey = '';
    lastKeepaliveEditVersion = -1;
    keepaliveInFlightVersion = -1;
    inFlightCloudSyncVersion = -1;
    lastSyncedEditVersion = -1;
    if (activeStudentId) {
      const cachedRow = studentsListCache.find(s => s.id === activeStudentId);
      activeStudentCounselorId = counselorId || (cachedRow && cachedRow.counselor_id) || (currentUserProfile ? currentUserProfile.id : null);
      activeStudentOriginalName = String(
        originalName || (cachedRow && cachedRow.full_name) || ''
      ).trim() || null;
      activeStudentUpdatedAt = String(
        updatedAt || (cachedRow && cachedRow.updated_at) || ''
      ).trim() || null;
    } else {
      activeStudentCounselorId = null;
      activeStudentOriginalName = null;
      activeStudentUpdatedAt = null;
    }
    persistActiveStudentCounselorId(activeStudentCounselorId);
    persistActiveStudentOriginalName(activeStudentOriginalName);
    persistActiveStudentUpdatedAt(activeStudentUpdatedAt);
    const key = getActiveStudentStorageKey();
    if (key) {
      try {
        if (activeStudentId) {
          localStorage.setItem(key, activeStudentId);
        } else {
          localStorage.removeItem(key);
        }
      } catch (e) {}
    }
    if (!activeStudentId) {
      setCloudDirtyFlag(false);
    }
    updateActiveStudentBarUI();
  }

  function setCloudDirtyFlag(dirty) {
    const nextDirty = Boolean(dirty);
    const prevDirty = pendingCloudSync;
    const prevFailed = cloudSyncFailed;
    pendingCloudSync = nextDirty;
    if (!nextDirty) {
      cloudSyncFailed = false;
    }
    const stateChanged = (nextDirty !== prevDirty) || (cloudSyncFailed !== prevFailed);
    const key = getDirtyCloudStorageKey();
    if (key && (lastPersistedDirtyCloudKey !== key || lastPersistedDirtyCloudVal !== nextDirty)) {
      try {
        if (nextDirty) {
          localStorage.setItem(key, '1');
        } else {
          localStorage.removeItem(key);
        }
        lastPersistedDirtyCloudKey = key;
        lastPersistedDirtyCloudVal = nextDirty;
      } catch (e) {}
    }
    if (stateChanged) {
      updateActiveStudentBarUI();
    }
    return stateChanged;
  }

  let corruptStorageBackupInfo = null;
  let lastQuotaWarningTime = 0;

  function pruneStorageBackups(keepCount = 2) {
    try {
      const backupKeys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(STORAGE_KEY_CORRUPT_BACKUP_PREFIX)) {
          backupKeys.push(k);
        }
      }
      if (backupKeys.length > keepCount) {
        backupKeys.sort();
        const toRemove = backupKeys.slice(0, backupKeys.length - keepCount);
        toRemove.forEach(k => {
          try { localStorage.removeItem(k); } catch (e) {}
        });
      }
    } catch (e) {}
  }

  function saveCurrentToLocalStorage(state) {
    if (!state) return false;
    const targetKey = getScopedStorageKey(STORAGE_KEY_CURRENT);
    try {
      if (state.meta) {
        state.meta.updatedAt = new Date().toISOString();
      }
      const serialized = JSON.stringify(state);
      localStorage.setItem(targetKey, serialized);
      return true;
    } catch (err) {
      console.warn('خطا در ذخیره‌سازی اولیه محلی:', err);
      // Quota fallback: drop measured heights cache and prune old backups
      try {
        cancelPendingMeasuredHeightsSave();
        localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS);
        pruneStorageBackups(1);
        const serialized = JSON.stringify(state);
        localStorage.setItem(targetKey, serialized);
        console.info('پس از آزادسازی حافظه کش موقت، ذخیره‌سازی محلی با موفقیت انجام شد.');
        return true;
      } catch (retryErr) {
        console.error('خطای بحرانی پر شدن حافظه محلی (Quota Exceeded):', retryErr);
        const now = Date.now();
        if (now - lastQuotaWarningTime > 15000) {
          lastQuotaWarningTime = now;
          if (typeof showToast === 'function') {
            showToast('خطای ذخیره‌سازی: حافظه محلی مرورگر پر است! لطفاً از بخش «خروجی JSON» برنامه را ذخیره کنید.', 'error');
          }
        }
        return false;
      }
    }
  }

  let saveStorageTimeout = null;

  function cancelPendingSave() {
    if (saveStorageTimeout) {
      clearTimeout(saveStorageTimeout);
      saveStorageTimeout = null;
    }
    if (cloudSaveTimeout) {
      clearTimeout(cloudSaveTimeout);
      cloudSaveTimeout = null;
    }
  }

  function debouncedSaveToLocalStorage(state, delay = 400) {
    localEditVersion++;
    if (saveStorageTimeout) {
      clearTimeout(saveStorageTimeout);
    }
    saveStorageTimeout = setTimeout(() => {
      saveStorageTimeout = null;
      saveCurrentToLocalStorage(appState);
    }, delay);

    if (activeStudentId && currentAuthSession) {
      const clearedSyncFailure = cloudSyncFailed;
      cloudSyncFailed = false;
      deferredSyncConflictKey = '';
      const dirtyChanged = setCloudDirtyFlag(true);
      if (clearedSyncFailure && !dirtyChanged) {
        updateActiveStudentBarUI();
      }
      if (cloudSaveTimeout) {
        clearTimeout(cloudSaveTimeout);
        cloudSaveTimeout = null;
      }
      // Skip cloud autosave if student was renamed to avoid overwriting original record
      if (!hasActiveStudentNameChanged()) {
        cloudSaveTimeout = setTimeout(() => {
          cloudSaveTimeout = null;
          flushCloudSync({ silent: true });
        }, 1200);
      }
    }
  }

  const KEEPALIVE_TEXT_ENCODER = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

  function flushCloudSyncKeepalive() {
    if (!activeStudentId || !pendingCloudSync || !currentAuthSession || !currentAuthSession.access_token) {
      return { sent: false, reason: 'none' };
    }
    if (isAuthSessionTokenExpired(currentAuthSession)) {
      return { sent: false, reason: 'tokenExpired' };
    }
    if (hasActiveStudentNameChanged()) {
      return { sent: false, reason: 'nameChanged' };
    }
    const hasDeferredConflictForActive = Boolean(
      deferredSyncConflictKey && activeStudentId && deferredSyncConflictKey.startsWith(`${activeStudentId}|`)
    );
    if (isSyncConflictModalOpen || hasDeferredConflictForActive) {
      return { sent: false, reason: 'conflict' };
    }
    if (cloudSyncFailed) {
      return { sent: false, reason: 'syncFailed' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { sent: false, reason: 'offline' };
    }
    if (lastSyncedEditVersion === localEditVersion) {
      return { sent: true, reason: 'alreadySynced' };
    }
    if (lastKeepaliveEditVersion === localEditVersion) {
      return { sent: true, reason: 'alreadySent' };
    }
    if (isCloudSyncInFlight || cloudSyncInFlightPromise) {
      return { sent: false, reason: 'inFlight' };
    }

    try {
      const syncStudentId = activeStudentId;
      const syncVersion = localEditVersion;
      const payload = buildStudentRowPayload(appState);
      const ownerId = activeStudentCounselorId || (currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : null);
      const dupStudent = findDuplicateStudentByName(payload.full_name, { excludeStudentId: syncStudentId, counselorId: ownerId });
      if (dupStudent) {
        return { sent: false, reason: 'duplicateName' };
      }

      const expectedUpdatedAt = activeStudentUpdatedAt;
      payload.updated_at = getNextSyncTimestamp(expectedUpdatedAt);
      const bodyStr = JSON.stringify(payload);
      const byteLen = KEEPALIVE_TEXT_ENCODER
        ? KEEPALIVE_TEXT_ENCODER.encode(bodyStr).length
        : bodyStr.length * 2;
      if (byteLen > 60000) {
        return { sent: false, reason: 'tooLarge' };
      }

      const conflictFilter = expectedUpdatedAt ? `&updated_at=eq.${encodeURIComponent(expectedUpdatedAt)}` : '';
      const url = `${SUPABASE_URL}/rest/v1/students?id=eq.${encodeURIComponent(syncStudentId)}${conflictFilter}&select=id,full_name,updated_at`;
      const fetchPromise = fetch(url, {
        method: 'PATCH',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_PUBLISHABLE_KEY,
          'Authorization': `Bearer ${currentAuthSession.access_token}`,
          'Prefer': 'return=representation',
        },
        body: bodyStr,
      });

      let syncSettled = false;
      let needsRetry = false;
      let shouldFlushNewerLocalEdits = false;
      lastKeepaliveEditVersion = syncVersion;
      keepaliveInFlightVersion = syncVersion;
      isCloudSyncInFlight = true;
      inFlightCloudSyncVersion = syncVersion;
      updateActiveStudentBarUI();

      const scheduleRetryIfVisible = () => {
        if (lastKeepaliveEditVersion === syncVersion) {
          lastKeepaliveEditVersion = -1;
        }
        const hasDeferredConflictNow = Boolean(
          deferredSyncConflictKey && activeStudentId && deferredSyncConflictKey.startsWith(`${activeStudentId}|`)
        );
        if (
          activeStudentId === syncStudentId &&
          pendingCloudSync &&
          !isCloudSyncInFlight &&
          !isSyncConflictModalOpen &&
          !hasDeferredConflictNow &&
          !cloudSyncFailed &&
          !cloudSaveTimeout &&
          !hasActiveStudentNameChanged() &&
          typeof document !== 'undefined' &&
          document.visibilityState === 'visible' &&
          !(typeof navigator !== 'undefined' && navigator.onLine === false)
        ) {
          cloudSaveTimeout = setTimeout(() => {
            cloudSaveTimeout = null;
            flushCloudSync({ silent: true });
          }, 400);
        }
      };

      const keepaliveExecution = (async () => {
        try {
          const res = await fetchPromise;
          if (keepaliveInFlightVersion === syncVersion) {
            keepaliveInFlightVersion = -1;
          }
          if (res && res.ok) {
            const rows = await res.json().catch(() => null);
            if (Array.isArray(rows) && rows.length > 0) {
              const updatedRow = rows[0];
              if (syncVersion >= lastSyncedEditVersion) {
                const idx = studentsListCache.findIndex(item => item.id === syncStudentId);
                if (idx >= 0) {
                  studentsListCache[idx] = {
                    ...studentsListCache[idx],
                    full_name: updatedRow.full_name || payload.full_name,
                    field_of_study: payload.field_of_study,
                    weeks_passed: payload.weeks_passed,
                    school_name: payload.school_name,
                    updated_at: updatedRow.updated_at || payload.updated_at,
                  };
                }
                const isUnnamedOriginal = normalizeStudentNameKey(activeStudentOriginalName) === getUnnamedStudentNameKey();
                if (activeStudentId === syncStudentId && !isUnnamedOriginal && (updatedRow.full_name || payload.full_name)) {
                  activeStudentOriginalName = updatedRow.full_name || payload.full_name;
                  persistActiveStudentOriginalName(activeStudentOriginalName);
                }
                if (activeStudentId === syncStudentId && (updatedRow.updated_at || payload.updated_at)) {
                  activeStudentUpdatedAt = updatedRow.updated_at || payload.updated_at;
                  persistActiveStudentUpdatedAt(activeStudentUpdatedAt);
                }
              }
              if (activeStudentId === syncStudentId) {
                lastSyncedEditVersion = Math.max(lastSyncedEditVersion, syncVersion);
                if (localEditVersion === syncVersion || lastSyncedEditVersion >= localEditVersion) {
                  setCloudDirtyFlag(false);
                } else {
                  setCloudDirtyFlag(true);
                  shouldFlushNewerLocalEdits = true;
                }
              }
              return { ok: true, data: updatedRow };
            }
          }
          if (lastKeepaliveEditVersion === syncVersion) {
            lastKeepaliveEditVersion = -1;
          }
          needsRetry = true;
          return { ok: false };
        } catch (err) {
          if (keepaliveInFlightVersion === syncVersion) {
            keepaliveInFlightVersion = -1;
          }
          if (lastKeepaliveEditVersion === syncVersion) {
            lastKeepaliveEditVersion = -1;
          }
          needsRetry = true;
          return { ok: false };
        } finally {
          syncSettled = true;
          if (cloudSyncInFlightPromise === keepaliveExecution) {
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
            } else if (!cloudSaveTimeout) {
              cloudSaveTimeout = setTimeout(() => {
                cloudSaveTimeout = null;
                flushCloudSync({ silent: true });
              }, 50);
            }
          } else if (needsRetry) {
            scheduleRetryIfVisible();
          }
        }
      })();

      if (!syncSettled) {
        cloudSyncInFlightPromise = keepaliveExecution;
      } else {
        isCloudSyncInFlight = false;
        if (cloudSyncInFlightPromise === keepaliveExecution) {
          cloudSyncInFlightPromise = null;
        }
        inFlightCloudSyncVersion = -1;
        updateActiveStudentBarUI();
      }

      return { sent: true, reason: 'dispatched' };
    } catch (err) {
      console.warn('[Keepalive Cloud Sync]', err);
      return { sent: false, reason: 'error' };
    }
  }

  function flushPendingSave({ forUnload = false } = {}) {
    const hadPendingLocalSave = saveStorageTimeout !== null;
    const hadPendingCloudTimer = cloudSaveTimeout !== null;
    cancelPendingSave();
    if (hadPendingLocalSave) {
      saveCurrentToLocalStorage(appState);
    }
    if (activeStudentId && pendingCloudSync && currentAuthSession) {
      if (forUnload) {
        const res = flushCloudSyncKeepalive();
        if (!res.sent && res.reason === 'tooLarge') {
          flushCloudSync({ silent: true });
        }
        return res;
      }
      if (hadPendingCloudTimer || hadPendingLocalSave) {
        flushCloudSync({ silent: true });
      }
    }
    return { sent: false, reason: 'none' };
  }

  function loadCurrentFromLocalStorage() {
    try {
      const targetKey = getScopedStorageKey(STORAGE_KEY_CURRENT);
      const raw = localStorage.getItem(targetKey);
      if (!raw || !raw.trim()) return null;
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          corruptStorageBackupInfo = null;
          return parsed;
        }
        throw new Error('محتوای ذخیره‌شده شیء معتبر برنامه نیست.');
      } catch (parseErr) {
        if (corruptStorageBackupInfo && corruptStorageBackupInfo.rawString === raw) {
          return null;
        }
        pruneStorageBackups(2);
        const timestamp = Date.now();
        const backupKey = STORAGE_KEY_CORRUPT_BACKUP_PREFIX + timestamp;
        try {
          localStorage.setItem(backupKey, raw);
        } catch (backupErr) {
          console.warn('امکان ثبت نسخه پشتیبان در localStorage نبود:', backupErr);
        }
        corruptStorageBackupInfo = {
          backupKey,
          rawString: raw,
          errorMessage: parseErr.message,
          timestamp: new Date().toISOString()
        };
        console.error('داده‌های آسیب‌دیده شناسایی شدند و پشتیبان اضطراری ایجاد شد:', corruptStorageBackupInfo);
        return null;
      }
    } catch (err) {
      console.warn('خطا در دسترسی به localStorage:', err);
      return null;
    }
  }

