  // IndexedDB L2 offline snapshot vault (unlimited per-counselor student snapshots; graceful no-op fallback when unavailable)
  const OFFLINE_VAULT_DB_NAME = 'forootan_kia_offline_vault_v1';
  const OFFLINE_VAULT_DB_VERSION = 1;
  const OFFLINE_VAULT_STORE = 'student_snapshots';

  let offlineVaultDbPromise = null;
  let offlineVaultHydrateSeq = 0;

  function isOfflineVaultSupported() {
    try {
      return typeof indexedDB !== 'undefined' && Boolean(indexedDB) && typeof indexedDB.open === 'function';
    } catch (e) {
      return false;
    }
  }

  function makeOfflineVaultKey(uid, studentId) {
    return `${String(uid || '')}:${String(studentId || '')}`;
  }

  function openOfflineVaultDb() {
    if (!isOfflineVaultSupported()) return Promise.resolve(null);
    if (offlineVaultDbPromise) return offlineVaultDbPromise;
    offlineVaultDbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(OFFLINE_VAULT_DB_NAME, OFFLINE_VAULT_DB_VERSION);
        req.onupgradeneeded = (ev) => {
          try {
            const db = ev && ev.target ? ev.target.result : req.result;
            if (db && !db.objectStoreNames.contains(OFFLINE_VAULT_STORE)) {
              const store = db.createObjectStore(OFFLINE_VAULT_STORE, { keyPath: 'storageKey' });
              store.createIndex('uid', 'uid', { unique: false });
            }
          } catch (upgradeErr) {
            console.warn('[Offline Vault] Upgrade failed:', upgradeErr);
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          if (!db) {
            offlineVaultDbPromise = null;
            resolve(null);
            return;
          }
          db.onversionchange = () => {
            try { db.close(); } catch (e) {}
            offlineVaultDbPromise = null;
          };
          db.onclose = () => {
            offlineVaultDbPromise = null;
          };
          resolve(db);
        };
        req.onerror = () => {
          offlineVaultDbPromise = null;
          resolve(null);
        };
        req.onblocked = () => {
          offlineVaultDbPromise = null;
          resolve(null);
        };
      } catch (e) {
        offlineVaultDbPromise = null;
        resolve(null);
      }
    });
    return offlineVaultDbPromise;
  }

  function normalizeOfflineSnapshotRecord(row) {
    if (!row || typeof row !== 'object' || !row.id || !row.plan_data) return null;
    return {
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
      cachedAt: Number(row.cachedAt) || Date.now(),
    };
  }

  async function putStudentSnapshotsBatchInVault(rows, uidOverride = null) {
    const uid = resolveOfflineCacheUid(uidOverride);
    if (!uid || !Array.isArray(rows) || rows.length === 0) return 0;
    const normalizedRecords = [];
    for (let i = 0; i < rows.length; i++) {
      const rec = normalizeOfflineSnapshotRecord(rows[i]);
      if (rec) normalizedRecords.push(rec);
    }
    if (normalizedRecords.length === 0) return 0;
    const db = await openOfflineVaultDb();
    if (!db) return 0;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(OFFLINE_VAULT_STORE, 'readwrite');
        const store = tx.objectStore(OFFLINE_VAULT_STORE);
        for (let i = 0; i < normalizedRecords.length; i++) {
          const rec = normalizedRecords[i];
          store.put({
            storageKey: makeOfflineVaultKey(uid, rec.id),
            uid,
            id: rec.id,
            updated_at: rec.updated_at || null,
            cachedAt: rec.cachedAt,
            record: rec,
          });
        }
        tx.oncomplete = () => {
          if (uid === resolveOfflineCacheUid()) {
            for (let i = 0; i < normalizedRecords.length; i++) {
              const rec = normalizedRecords[i];
              offlineVaultSnapshotIdsCache.add(rec.id);
              offlineSnapshotUpdatedAtCache.set(rec.id, rec.updated_at || '');
            }
          }
          resolve(normalizedRecords.length);
        };
        tx.onerror = () => resolve(0);
        tx.onabort = () => resolve(0);
      } catch (e) {
        resolve(0);
      }
    });
  }

  async function putStudentSnapshotInVault(row, uidOverride = null) {
    const written = await putStudentSnapshotsBatchInVault([row], uidOverride);
    return written > 0;
  }

  async function getStudentSnapshotFromVault(studentId, uidOverride = null) {
    const uid = resolveOfflineCacheUid(uidOverride);
    if (!uid || !studentId) return null;
    const db = await openOfflineVaultDb();
    if (!db) return null;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(OFFLINE_VAULT_STORE, 'readonly');
        const store = tx.objectStore(OFFLINE_VAULT_STORE);
        const req = store.get(makeOfflineVaultKey(uid, studentId));
        req.onsuccess = () => {
          const item = req.result;
          const rec = item && item.record && item.record.plan_data ? item.record : null;
          resolve(rec);
        };
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  }

  async function deleteStudentSnapshotFromVault(studentId, uidOverride = null) {
    const uid = resolveOfflineCacheUid(uidOverride);
    if (!uid || !studentId) return false;
    if (uid === resolveOfflineCacheUid()) {
      offlineVaultSnapshotIdsCache.delete(studentId);
    }
    const db = await openOfflineVaultDb();
    if (!db) return false;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(OFFLINE_VAULT_STORE, 'readwrite');
        const store = tx.objectStore(OFFLINE_VAULT_STORE);
        store.delete(makeOfflineVaultKey(uid, studentId));
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  }

  async function pruneStudentSnapshotsInVault(validIdsSet, uidOverride = null) {
    const uid = resolveOfflineCacheUid(uidOverride);
    if (!uid || !(validIdsSet instanceof Set)) return 0;
    if (uid === resolveOfflineCacheUid()) {
      for (const id of Array.from(offlineVaultSnapshotIdsCache)) {
        if (!validIdsSet.has(id)) {
          offlineVaultSnapshotIdsCache.delete(id);
          if (!offlineSnapshotIdsCache.has(id)) {
            offlineSnapshotUpdatedAtCache.delete(id);
          }
        }
      }
    }
    const db = await openOfflineVaultDb();
    if (!db) return 0;

    return new Promise((resolve) => {
      let deleted = 0;
      try {
        const tx = db.transaction(OFFLINE_VAULT_STORE, 'readwrite');
        const store = tx.objectStore(OFFLINE_VAULT_STORE);
        const index = store.index('uid');
        const range = typeof IDBKeyRange !== 'undefined' && typeof IDBKeyRange.only === 'function'
          ? IDBKeyRange.only(uid)
          : uid;
        const cursorReq = index.openCursor(range);
        cursorReq.onsuccess = (ev) => {
          const cursor = ev && ev.target ? ev.target.result : cursorReq.result;
          if (!cursor) return;
          const val = cursor.value;
          if (val && val.id && !validIdsSet.has(val.id)) {
            cursor.delete();
            deleted++;
          }
          cursor.continue();
        };
        tx.oncomplete = () => resolve(deleted);
        tx.onerror = () => resolve(deleted);
        tx.onabort = () => resolve(deleted);
      } catch (e) {
        resolve(deleted);
      }
    });
  }

  async function hydrateOfflineVaultIds(uidOverride = null) {
    const uid = resolveOfflineCacheUid(uidOverride);
    const seq = ++offlineVaultHydrateSeq;
    if (!uid) {
      offlineVaultSnapshotIdsCache.clear();
      return 0;
    }
    if (uid === resolveOfflineCacheUid() && offlineCachesHydratedUid !== uid) {
      // Hydrate synchronous L1 sets first so ensureOfflineCacheIdSetsSynced() never later clears L2 vault IDs
      offlineSnapshotIdsCache.clear();
      offlinePendingIdsCache.clear();
      const snapMap = loadStudentSnapshotsMapFromStorage(uid);
      Object.entries(snapMap).forEach(([id, val]) => {
        offlineSnapshotIdsCache.add(id);
        offlineSnapshotUpdatedAtCache.set(id, (val && val.updated_at) || '');
      });
      const pendingMap = loadOfflinePendingMapFromStorage(uid);
      Object.keys(pendingMap).forEach((id) => offlinePendingIdsCache.add(id));
      offlineCachesHydratedUid = uid;
    }
    const db = await openOfflineVaultDb();
    if (!db || seq !== offlineVaultHydrateSeq || uid !== resolveOfflineCacheUid()) {
      return offlineVaultSnapshotIdsCache.size;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(OFFLINE_VAULT_STORE, 'readonly');
        const store = tx.objectStore(OFFLINE_VAULT_STORE);
        const index = store.index('uid');
        const range = typeof IDBKeyRange !== 'undefined' && typeof IDBKeyRange.only === 'function'
          ? IDBKeyRange.only(uid)
          : uid;
        const foundIds = new Set();
        const foundUpdatedAt = new Map();
        const finish = () => {
          if (seq !== offlineVaultHydrateSeq || uid !== resolveOfflineCacheUid()) {
            resolve(0);
            return;
          }
          offlineVaultSnapshotIdsCache.clear();
          foundIds.forEach((id) => {
            offlineVaultSnapshotIdsCache.add(id);
            if (!offlineSnapshotUpdatedAtCache.has(id) || !offlineSnapshotUpdatedAtCache.get(id)) {
              offlineSnapshotUpdatedAtCache.set(id, foundUpdatedAt.get(id) || '');
            }
          });
          if (typeof renderStudentsModalList === 'function') {
            renderStudentsModalList();
          }
          resolve(foundIds.size);
        };
        const cursorReq = index.openCursor(range);
        cursorReq.onsuccess = (ev) => {
          const cursor = ev && ev.target ? ev.target.result : cursorReq.result;
          if (!cursor) {
            finish();
            return;
          }
          const val = cursor.value;
          if (val && val.id) {
            foundIds.add(val.id);
            foundUpdatedAt.set(val.id, val.updated_at || (val.record && val.record.updated_at) || '');
          }
          cursor.continue();
        };
        cursorReq.onerror = () => resolve(0);
      } catch (e) {
        resolve(0);
      }
    });
  }

  async function getStudentSnapshotFromOfflineCacheAsync(studentId, uidOverride = null) {
    if (!studentId) return null;
    const l1 = getStudentSnapshotFromOfflineCache(studentId, uidOverride);
    if (l1 && l1.plan_data) return l1;
    const l2 = await getStudentSnapshotFromVault(studentId, uidOverride);
    if (l2 && l2.plan_data) return l2;
    return null;
  }

  function getOfflineReadinessStats(list = studentsListCache) {
    ensureOfflineCacheIdSetsSynced();
    const items = Array.isArray(list) ? list : [];
    const missingIds = [];
    const staleIds = [];
    let ready = 0;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item || !item.id) continue;
      const id = item.id;
      const isLocal = isOfflineLocalStudentId(id);
      const isPending = hasStudentOfflinePending(id);
      const isCurrent = id === activeStudentId && Boolean(appState && appState.student);
      const hasSnap = offlineSnapshotIdsCache.has(id) || offlineVaultSnapshotIdsCache.has(id);

      if (isCurrent || isPending || hasSnap || isLocal) {
        ready++;
      } else {
        missingIds.push(id);
      }

      if (!isLocal && !isPending) {
        if (!hasSnap) {
          // Already listed in missingIds
        } else if (item.updated_at) {
          const cachedTs = offlineSnapshotUpdatedAtCache.get(id) || '';
          if (!cachedTs || hasRemoteTimestampChanged(item.updated_at, cachedTs)) {
            staleIds.push(id);
          }
        }
      }
    }

    return {
      total: items.length,
      ready,
      missingIds,
      staleIds,
      syncNeededIds: missingIds.concat(staleIds),
    };
  }
