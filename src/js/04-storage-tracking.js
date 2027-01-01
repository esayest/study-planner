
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
  const STORAGE_KEY_STUDENTS_CACHE_PREFIX = 'forootan_kia_students_cache_';
  const STORAGE_KEY_STUDENT_SNAPSHOTS_PREFIX = 'forootan_kia_student_snapshots_';
  const STORAGE_KEY_OFFLINE_PENDING_PREFIX = 'forootan_kia_offline_pending_';
  const OFFLINE_SNAPSHOT_MAX_ITEMS = 25;
  const OFFLINE_SNAPSHOT_MAX_BYTES = 1200000;
  const OFFLINE_LOCAL_STUDENT_PREFIX = 'offline_';

  function isOfflineLocalStudentId(id) {
    return typeof id === 'string' && id.startsWith(OFFLINE_LOCAL_STUDENT_PREFIX);
  }

  function generateOfflineLocalStudentId() {
    return `${OFFLINE_LOCAL_STUDENT_PREFIX}${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  const SUPABASE_URL = 'https://ovdkgboxpiretvhfeuzq.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_KMo98gJWgfFIyg7ZydErAw_VSmZ2FJr';
  const SUPABASE_EMAIL_DOMAIN = 'forootan.local';
  const AUTH_PERSIST_MODE_KEY = 'forootan_auth_persist_mode';
  const VAPID_PUBLIC_KEY = 'BHcMwA95DZ5LzD4psd2avv3CY9S3_8XJPWIRNHmLWqR8FByVHPEiqO1uJnbp0W_OMT0ywmdvOuT69snMvepEDy8';

  let supabaseClient = null;
  let currentAuthSession = null;
  let currentUserProfile = null;
  let needsOnlineAuthVerification = false;
  let offlinePendingDrainPromise = null;
  const offlineSnapshotIdsCache = new Set();
  const offlineVaultSnapshotIdsCache = new Set();
  const offlineSnapshotUpdatedAtCache = new Map();
  const offlinePendingIdsCache = new Set();
  let offlineCachesHydratedUid = '';
  const SERVER_UNREACHABLE_COOLDOWN_MS = 20000;
  let serverUnreachableUntil = 0;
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

  function isAppOffline() {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  }

  function isServerTemporarilyUnreachable() {
    return serverUnreachableUntil > Date.now();
  }

  function isEffectivelyOffline() {
    return isAppOffline() || isServerTemporarilyUnreachable();
  }

  function markServerUnreachable(cooldownMs = SERVER_UNREACHABLE_COOLDOWN_MS) {
    const duration = Math.max(1000, Number(cooldownMs) || SERVER_UNREACHABLE_COOLDOWN_MS);
    const wasUnreachable = isServerTemporarilyUnreachable();
    const nextUntil = Date.now() + duration;
    if (nextUntil > serverUnreachableUntil) {
      serverUnreachableUntil = nextUntil;
    }
    if (!wasUnreachable) {
      if (typeof updateActiveStudentBarUI === 'function') updateActiveStudentBarUI();
      if (typeof updateStudentsModalOfflineBanner === 'function') updateStudentsModalOfflineBanner();
    }
  }

  function markServerReachable() {
    const hadCooldown = serverUnreachableUntil > 0;
    serverUnreachableUntil = 0;
    if (hadCooldown) {
      if (typeof updateActiveStudentBarUI === 'function') updateActiveStudentBarUI();
      if (typeof updateStudentsModalOfflineBanner === 'function') updateStudentsModalOfflineBanner();
    }
  }

  function withNetworkTimeout(promise, timeoutMs, timeoutCode = 'OFFLINE_TIMEOUT') {
    if (!timeoutMs || timeoutMs <= 0) return Promise.resolve(promise);
    return new Promise((resolve, reject) => {
      let settled = false;
      const timerId = setTimeout(() => {
        if (settled) return;
        settled = true;
        const err = new Error('زمان انتظار ارتباط با سرور به پایان رسید.');
        err.code = timeoutCode;
        err.name = 'TimeoutError';
        reject(err);
      }, timeoutMs);
      Promise.resolve(promise).then(
        (val) => {
          if (settled) return;
          settled = true;
          clearTimeout(timerId);
          resolve(val);
        },
        (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timerId);
          reject(err);
        }
      );
    });
  }

  function isNetworkOrOfflineError(err) {
    if (isAppOffline()) return true;
    if (!err) return false;
    if (
      typeof window !== 'undefined' &&
      window.supabase &&
      typeof window.supabase.isAuthRetryableFetchError === 'function' &&
      window.supabase.isAuthRetryableFetchError(err)
    ) {
      return true;
    }
    const code = String(err.code || '').toUpperCase();
    if (code === 'OFFLINE_TIMEOUT' || code === 'ECONNABORTED' || code === 'ENOTFOUND' || code === 'NETWORK_ERROR') {
      return true;
    }
    const name = String(err.name || '').toLowerCase();
    if (name === 'authretryablefetcherror' || name === 'timeouterror' || name === 'aborterror' || name === 'typeerror') {
      return true;
    }
    const status = Number(err.status || err.statusCode) || 0;
    const msg = String(err.message || err || '').toLowerCase();
    if (status === 0 && /failed to fetch|load failed|networkerror|network request failed|network|fetch|offline|timeout|timed out|abort|internet|err_internet|err_name_not_resolved/.test(msg)) {
      return true;
    }
    return /failed to fetch|load failed|networkerror|network request failed|err_internet_disconnected|err_name_not_resolved|offline/.test(msg);
  }

  function isDefinitiveAuthError(err) {
    if (!err) return false;
    if (isNetworkOrOfflineError(err)) return false;
    const name = String(err.name || '').toLowerCase();
    const rawMsg = String(err.message || err || '').toLowerCase();
    // National firewall / captive-portal HTML responses cause JSON parse failures or AuthUnknownError
    if (name === 'authunknownerror' || /<!doctype|<html|unexpected token\s*['"]?</i.test(rawMsg)) {
      return false;
    }
    const status = Number(err.status || err.statusCode) || 0;
    if (status >= 500 && status < 600) return false;
    if (status === 401 || status === 403) return true;
    if (status === 400) {
      const code = String(err.code || err.error_description || err.message || '').toLowerCase();
      return code.includes('invalid') || code.includes('expired') || code.includes('not_found') || code.includes('token') || code.includes('jwt') || code.includes('grant');
    }
    return false;
  }

  function formatFriendlyNetworkError(err, prefix = '') {
    if (isAppOffline() || isNetworkOrOfflineError(err)) {
      return 'اتصال اینترنت برقرار نیست یا سرور در دسترس نیست. لطفاً اتصال اینترنت خود را بررسی کنید.';
    }
    const rawMsg = (err && err.message) ? String(err.message) : String(err || '');
    return prefix ? `${prefix}${rawMsg}` : rawMsg;
  }

  function resolveOfflineCacheUid(uidOverride = null) {
    return uidOverride !== null
      ? String(uidOverride || '')
      : (currentAuthSession && currentAuthSession.user ? String(currentAuthSession.user.id || '') : '');
  }

  function getStudentsCacheStorageKey(uidOverride = null) {
    const uid = resolveOfflineCacheUid(uidOverride);
    return uid ? `${STORAGE_KEY_STUDENTS_CACHE_PREFIX}${uid}` : '';
  }

  function getStudentSnapshotsStorageKey(uidOverride = null) {
    const uid = resolveOfflineCacheUid(uidOverride);
    return uid ? `${STORAGE_KEY_STUDENT_SNAPSHOTS_PREFIX}${uid}` : '';
  }

  function getOfflinePendingStorageKey(uidOverride = null) {
    const uid = resolveOfflineCacheUid(uidOverride);
    return uid ? `${STORAGE_KEY_OFFLINE_PENDING_PREFIX}${uid}` : '';
  }

  function syncOfflineCacheIdSets(uidOverride = null) {
    const uid = resolveOfflineCacheUid(uidOverride);
    offlineSnapshotIdsCache.clear();
    offlineVaultSnapshotIdsCache.clear();
    offlineSnapshotUpdatedAtCache.clear();
    offlinePendingIdsCache.clear();
    offlineCachesHydratedUid = uid;
    if (!uid) return;
    const snapMap = loadStudentSnapshotsMapFromStorage(uid);
    Object.entries(snapMap).forEach(([id, val]) => {
      offlineSnapshotIdsCache.add(id);
      offlineSnapshotUpdatedAtCache.set(id, (val && val.updated_at) || '');
    });
    const pendingMap = loadOfflinePendingMapFromStorage(uid);
    Object.keys(pendingMap).forEach((id) => offlinePendingIdsCache.add(id));
    if (typeof hydrateOfflineVaultIds === 'function') {
      hydrateOfflineVaultIds(uid).catch(() => {});
    }
  }

  function ensureOfflineCacheIdSetsSynced() {
    const uid = resolveOfflineCacheUid();
    if (uid !== offlineCachesHydratedUid) {
      syncOfflineCacheIdSets(uid);
    }
  }

  function loadStudentsListCacheFromStorage(uidOverride = null) {
    const key = getStudentsCacheStorageKey(uidOverride);
    if (!key) return [];
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((item) => item && typeof item === 'object' && item.id);
    } catch (e) {
      return [];
    }
  }

  function saveStudentsListCacheToStorage(list, uidOverride = null) {
    const key = getStudentsCacheStorageKey(uidOverride);
    if (!key || !Array.isArray(list)) return false;
    try {
      const compact = list
        .filter((item) => item && typeof item === 'object' && item.id)
        .map((item) => ({
          id: item.id,
          counselor_id: item.counselor_id || null,
          full_name: item.full_name || '',
          field_of_study: item.field_of_study || '',
          weeks_passed: item.weeks_passed || '',
          school_name: item.school_name || '',
          updated_at: item.updated_at || null,
          ...(item.counselor && typeof item.counselor === 'object'
            ? {
                counselor: {
                  username: item.counselor.username || '',
                  display_name: item.counselor.display_name || '',
                },
              }
            : {}),
        }));
      localStorage.setItem(key, JSON.stringify(compact));
      return true;
    } catch (e) {
      return false;
    }
  }

  function loadStudentSnapshotsMapFromStorage(uidOverride = null) {
    const key = getStudentSnapshotsStorageKey(uidOverride);
    if (!key) return {};
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      return parsed;
    } catch (e) {
      return {};
    }
  }

  function persistStudentSnapshotsMap(map, uidOverride = null) {
    const uid = resolveOfflineCacheUid(uidOverride);
    const key = getStudentSnapshotsStorageKey(uid);
    if (!key) return false;
    const entries = Object.entries(map || {}).filter(([, val]) => val && typeof val === 'object' && val.id && val.plan_data);
    entries.sort((a, b) => (Number(b[1].cachedAt) || 0) - (Number(a[1].cachedAt) || 0));
    const trimmed = entries.slice(0, OFFLINE_SNAPSHOT_MAX_ITEMS);
    let working = trimmed.slice();
    while (working.length > 0) {
      const obj = Object.fromEntries(working);
      let serialized = '';
      try {
        serialized = JSON.stringify(obj);
      } catch (e) {
        return false;
      }
      if (serialized.length <= OFFLINE_SNAPSHOT_MAX_BYTES || working.length === 1) {
        try {
          localStorage.setItem(key, serialized);
          if (uid === resolveOfflineCacheUid()) {
            offlineSnapshotIdsCache.clear();
            working.forEach(([id]) => offlineSnapshotIdsCache.add(id));
            offlineCachesHydratedUid = uid;
          }
          return true;
        } catch (err) {
          // Drop oldest entry on quota pressure
          working.pop();
          continue;
        }
      }
      working.pop();
    }
    try {
      localStorage.removeItem(key);
      if (uid === resolveOfflineCacheUid()) {
        offlineSnapshotIdsCache.clear();
        offlineCachesHydratedUid = uid;
      }
    } catch (e) {}
    return false;
  }

  function saveStudentSnapshotToOfflineCache(row, uidOverride = null, { vaultOnly = false } = {}) {
    if (!row || typeof row !== 'object' || !row.id || !row.plan_data) return false;
    const uid = resolveOfflineCacheUid(uidOverride);
    if (!uid) return false;
    const record = {
      id: row.id,
      counselor_id: row.counselor_id || null,
      full_name: row.full_name || '',
      field_of_study: row.field_of_study || '',
      weeks_passed: row.weeks_passed || '',
      school_name: row.school_name || '',
      updated_at: row.updated_at || null,
      ...(row.counselor && typeof row.counselor === 'object'
        ? {
            counselor: {
              username: row.counselor.username || '',
              display_name: row.counselor.display_name || '',
            },
          }
        : {}),
      plan_data: row.plan_data,
      cachedAt: Date.now(),
    };
    if (uid === resolveOfflineCacheUid()) {
      offlineSnapshotUpdatedAtCache.set(row.id, record.updated_at || '');
    }
    if (typeof putStudentSnapshotInVault === 'function' && typeof isOfflineVaultSupported === 'function' && isOfflineVaultSupported()) {
      putStudentSnapshotInVault(record, uid).catch(() => {});
      if (vaultOnly) return true;
    }
    const map = loadStudentSnapshotsMapFromStorage(uid);
    map[row.id] = record;
    return persistStudentSnapshotsMap(map, uid);
  }

  function getStudentSnapshotFromOfflineCache(studentId, uidOverride = null) {
    if (!studentId) return null;
    const map = loadStudentSnapshotsMapFromStorage(uidOverride);
    const snap = map[studentId];
    return (snap && typeof snap === 'object' && snap.plan_data) ? snap : null;
  }

  function hasStudentOfflineSnapshot(studentId) {
    if (!studentId) return false;
    ensureOfflineCacheIdSetsSynced();
    return offlineSnapshotIdsCache.has(studentId) ||
      offlineVaultSnapshotIdsCache.has(studentId) ||
      offlinePendingIdsCache.has(studentId);
  }

  function removeStudentSnapshotFromOfflineCache(studentId, uidOverride = null) {
    if (!studentId) return;
    const uid = resolveOfflineCacheUid(uidOverride);
    if (!uid) return;
    if (uid === resolveOfflineCacheUid()) {
      offlineVaultSnapshotIdsCache.delete(studentId);
      offlineSnapshotUpdatedAtCache.delete(studentId);
    }
    if (typeof deleteStudentSnapshotFromVault === 'function') {
      deleteStudentSnapshotFromVault(studentId, uid).catch(() => {});
    }
    const map = loadStudentSnapshotsMapFromStorage(uid);
    if (Object.prototype.hasOwnProperty.call(map, studentId)) {
      delete map[studentId];
      persistStudentSnapshotsMap(map, uid);
    }
  }

  function pruneStudentSnapshotsCache(validIdsSet, uidOverride = null) {
    if (!(validIdsSet instanceof Set)) return;
    const uid = resolveOfflineCacheUid(uidOverride);
    if (!uid) return;
    if (typeof pruneStudentSnapshotsInVault === 'function') {
      pruneStudentSnapshotsInVault(validIdsSet, uid).catch(() => {});
    }
    const map = loadStudentSnapshotsMapFromStorage(uid);
    let changed = false;
    Object.keys(map).forEach((id) => {
      if (!validIdsSet.has(id)) {
        delete map[id];
        if (uid === resolveOfflineCacheUid()) {
          offlineSnapshotUpdatedAtCache.delete(id);
        }
        changed = true;
      }
    });
    if (changed) {
      persistStudentSnapshotsMap(map, uid);
    }
  }

  function loadOfflinePendingMapFromStorage(uidOverride = null) {
    const key = getOfflinePendingStorageKey(uidOverride);
    if (!key) return {};
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      return parsed;
    } catch (e) {
      return {};
    }
  }

  function saveOfflinePendingMapToStorage(map, uidOverride = null) {
    const uid = resolveOfflineCacheUid(uidOverride);
    const key = getOfflinePendingStorageKey(uid);
    if (!key) return false;
    const cleanEntries = Object.entries(map || {}).filter(([, val]) => val && typeof val === 'object' && val.id && val.plan_data);
    try {
      if (cleanEntries.length === 0) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, JSON.stringify(Object.fromEntries(cleanEntries)));
      }
      if (uid === resolveOfflineCacheUid()) {
        offlinePendingIdsCache.clear();
        cleanEntries.forEach(([id]) => offlinePendingIdsCache.add(id));
        offlineCachesHydratedUid = uid;
      }
      return true;
    } catch (e) {
      // Retry after freeing non-dirty offline caches
      try {
        localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS);
        const snapKey = getStudentSnapshotsStorageKey(uid);
        if (snapKey) localStorage.removeItem(snapKey);
        if (uid === resolveOfflineCacheUid()) offlineSnapshotIdsCache.clear();
        pruneStorageBackups(1);
        localStorage.setItem(key, JSON.stringify(Object.fromEntries(cleanEntries)));
        if (uid === resolveOfflineCacheUid()) {
          offlinePendingIdsCache.clear();
          cleanEntries.forEach(([id]) => offlinePendingIdsCache.add(id));
          offlineCachesHydratedUid = uid;
        }
        return true;
      } catch (retryErr) {
        return false;
      }
    }
  }

  function hasStudentOfflinePending(studentId) {
    if (!studentId) return false;
    ensureOfflineCacheIdSetsSynced();
    return offlinePendingIdsCache.has(studentId);
  }

  function getOfflinePendingCount({ excludeStudentId = null } = {}) {
    ensureOfflineCacheIdSetsSynced();
    if (!excludeStudentId) return offlinePendingIdsCache.size;
    return offlinePendingIdsCache.has(excludeStudentId)
      ? Math.max(0, offlinePendingIdsCache.size - 1)
      : offlinePendingIdsCache.size;
  }

  function getOfflinePendingStudent(studentId, uidOverride = null) {
    if (!studentId) return null;
    const map = loadOfflinePendingMapFromStorage(uidOverride);
    const item = map[studentId];
    return (item && typeof item === 'object' && item.plan_data) ? item : null;
  }

  function removeOfflinePendingStudent(studentId, uidOverride = null) {
    if (!studentId) return false;
    const uid = resolveOfflineCacheUid(uidOverride);
    if (!uid) return false;
    const map = loadOfflinePendingMapFromStorage(uid);
    if (!Object.prototype.hasOwnProperty.call(map, studentId)) return false;
    delete map[studentId];
    return saveOfflinePendingMapToStorage(map, uid);
  }

  function stashStudentToOfflinePendingQueue({ id, counselorId, originalName, baseUpdatedAt, planData, isNewLocal = false }) {
    if (!id || !planData) return false;
    const uid = resolveOfflineCacheUid();
    if (!uid) return false;
    const clean = normalizeState(planData);
    const liveName = getStudentFullName(clean.student) || originalName || 'دانش‌آموز بدون نام';
    const localNewFlag = Boolean(isNewLocal || isOfflineLocalStudentId(id));
    const map = loadOfflinePendingMapFromStorage(uid);
    map[id] = {
      id,
      counselor_id: counselorId || uid,
      originalName: String(originalName || liveName).trim() || liveName,
      baseUpdatedAt: localNewFlag ? null : (baseUpdatedAt || null),
      isNewLocal: localNewFlag,
      plan_data: clean,
      savedAt: Date.now(),
    };
    const saved = saveOfflinePendingMapToStorage(map, uid);
    if (!saved) return false;
    const existingMeta = studentsListCache.find((s) => s.id === id);
    const nextMeta = {
      ...(existingMeta || {}),
      id,
      counselor_id: counselorId || (existingMeta && existingMeta.counselor_id) || uid,
      full_name: liveName,
      field_of_study: (clean.student && clean.student.fieldOfStudy ? String(clean.student.fieldOfStudy) : '').trim(),
      weeks_passed: (clean.student && clean.student.weeksPassed ? String(clean.student.weeksPassed) : '').trim(),
      school_name: (clean.student && clean.student.schoolName ? String(clean.student.schoolName) : '').trim(),
      updated_at: localNewFlag ? null : (baseUpdatedAt || (existingMeta && existingMeta.updated_at) || null),
    };
    const idx = studentsListCache.findIndex((s) => s.id === id);
    if (idx >= 0) {
      studentsListCache[idx] = nextMeta;
    } else {
      studentsListCache = [nextMeta, ...studentsListCache];
    }
    saveStudentsListCacheToStorage(studentsListCache, uid);
    saveStudentSnapshotToOfflineCache({ ...nextMeta, plan_data: clean }, uid);
    return true;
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
      // Quota fallback: drop measured heights cache, evict non-dirty offline snapshots, and prune old backups
      try {
        cancelPendingMeasuredHeightsSave();
        localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS);
        const snapKey = getStudentSnapshotsStorageKey();
        if (snapKey) {
          localStorage.removeItem(snapKey);
          offlineSnapshotIdsCache.clear();
        }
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
      // Skip immediate cloud autosave if offline, server is in Lie-Fi cooldown, or student was renamed
      if (!isAppOffline() && !hasActiveStudentNameChanged()) {
        const autosaveDelay = isServerTemporarilyUnreachable()
          ? Math.max(2500, serverUnreachableUntil - Date.now() + 500)
          : 1200;
        cloudSaveTimeout = setTimeout(() => {
          cloudSaveTimeout = null;
          flushCloudSync({ silent: true });
        }, autosaveDelay);
      }
    }
  }

  const KEEPALIVE_TEXT_ENCODER = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

  function flushCloudSyncKeepalive() {
    if (!activeStudentId || !pendingCloudSync || !currentAuthSession || !currentAuthSession.access_token) {
      return { sent: false, reason: 'none' };
    }
    if (isOfflineLocalStudentId(activeStudentId)) {
      return { sent: false, reason: 'offlineLocal' };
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
    if (isEffectivelyOffline()) {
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
                  saveStudentsListCacheToStorage(studentsListCache);
                }
                saveStudentSnapshotToOfflineCache({
                  ...(idx >= 0 ? studentsListCache[idx] : {}),
                  id: syncStudentId,
                  counselor_id: ownerId,
                  full_name: updatedRow.full_name || payload.full_name,
                  field_of_study: payload.field_of_study,
                  weeks_passed: payload.weeks_passed,
                  school_name: payload.school_name,
                  updated_at: updatedRow.updated_at || payload.updated_at,
                  plan_data: payload.plan_data,
                });
                removeOfflinePendingStudent(syncStudentId);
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
        if (isOfflineLocalStudentId(activeStudentId)) {
          stashStudentToOfflinePendingQueue({
            id: activeStudentId,
            counselorId: activeStudentCounselorId,
            originalName: activeStudentOriginalName,
            baseUpdatedAt: null,
            planData: appState,
            isNewLocal: true,
          });
        } else if (isEffectivelyOffline()) {
          // Keep offline snapshot in sync on close while active dirty draft remains persisted in STORAGE_KEY_CURRENT
          const cachedMeta = studentsListCache.find((s) => s.id === activeStudentId);
          saveStudentSnapshotToOfflineCache({
            ...(cachedMeta || {}),
            id: activeStudentId,
            counselor_id: activeStudentCounselorId || (cachedMeta && cachedMeta.counselor_id) || resolveOfflineCacheUid(),
            full_name: getStudentFullName(appState && appState.student) || activeStudentOriginalName || (cachedMeta && cachedMeta.full_name) || '',
            field_of_study: (appState && appState.student && appState.student.fieldOfStudy) || '',
            weeks_passed: (appState && appState.student && appState.student.weeksPassed) || '',
            school_name: (appState && appState.student && appState.student.schoolName) || '',
            updated_at: activeStudentUpdatedAt || (cachedMeta && cachedMeta.updated_at) || null,
            plan_data: appState,
          });
        }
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

