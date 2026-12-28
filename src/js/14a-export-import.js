  let isLoggingOut = false;

  function resetWorkspaceOnSignOut() {
    authTransitionSeq++;
    studentsFetchSeq++;
    adminCounselorsFetchSeq++;
    cancelActivePrintSession();
    // Flush debounced local edits before clearing session
    if (saveStorageTimeout && appState && appState.student) {
      try { saveCurrentToLocalStorage(appState); } catch (e) {}
    }
    const prevUid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : '';
    if (typeof clearCrossStudentClipboard === 'function') {
      clearCrossStudentClipboard(prevUid);
    }
    currentAuthSession = null;
    currentUserProfile = null;
    needsOnlineAuthVerification = false;
    offlineSnapshotIdsCache.clear();
    offlinePendingIdsCache.clear();
    offlineCachesHydratedUid = '';
    activeStudentId = null;
    activeStudentCounselorId = null;
    activeStudentOriginalName = null;
    activeStudentUpdatedAt = null;
    deferredSyncConflictKey = '';
    if (typeof closeSyncConflictModal === 'function') {
      closeSyncConflictModal(true);
    } else {
      isSyncConflictModalOpen = false;
    }
    lastKeepaliveEditVersion = -1;
    keepaliveInFlightVersion = -1;
    inFlightCloudSyncVersion = -1;
    lastSyncedEditVersion = -1;
    studentsListCache = [];
    isStudentsListLoading = false;
    adminCounselorsCache = [];
    isAdminCounselorsLoading = false;
    adminCounselorsError = '';
    isAdminCreatePanelOpen = false;
    lastStudentsFetchSucceeded = false;
    pendingCloudSync = false;
    lastPersistedDirtyCloudKey = '';
    lastPersistedDirtyCloudVal = null;
    cloudSyncFailed = false;
    cloudSyncRetryCount = 0;
    isCreatingCloudStudent = false;
    isOpeningCloudStudent = false;
    isDeletingCloudStudent = false;
    isResettingPlan = false;
    isImportingJson = false;
    openStudentRequestSeq++;
    cancelPendingSave();
    if (typeof exitRestMode === 'function') {
      exitRestMode({ skipVisualUpdate: true });
    }
    resetPlannerCopying();
    lastActivePlannerInput = null;
    lastActiveInputInfo = { row: null, day: null, field: null };
    cancelPendingMeasuredHeightsSave();
    cachedMeasuredHeights = {};
    resetPlannerBudgets();
    resetStudentBudgets();
    resetReportBudgets();
    cancelScheduledPagePatch();
    pendingPatchPages.clear();
    previewIsDirty = false;
    activeTab = 'cover';
    renderedTab = null;
    updateEditorTabButtons('cover');
    isZoomManuallyLocked = false;
    resetStreamEditorActiveGrades();
    appState = getInitialState();
    const pdfWrapper = document.getElementById('pdf-pages-wrapper');
    if (pdfWrapper) pdfWrapper.innerHTML = '';
    const editorPanel = document.getElementById('editor-content-panel');
    if (editorPanel) editorPanel.innerHTML = '';
    const counselorFilter = document.getElementById('students-counselor-filter');
    if (counselorFilter) {
      counselorFilter.classList.add('hidden');
      counselorFilter.innerHTML = '<option value="">همه مشاوران</option>';
      counselorFilter._lastOptionsHtml = '<option value="">همه مشاوران</option>';
      counselorFilter.value = '';
    }
    const studentsSearchInput = document.getElementById('students-search-input');
    if (studentsSearchInput) studentsSearchInput.value = '';
    const clearStudentsSearchBtn = document.getElementById('btn-clear-students-search');
    if (clearStudentsSearchBtn) clearStudentsSearchBtn.classList.add('hidden');
    const studentsCountBadge = document.getElementById('students-count-badge');
    if (studentsCountBadge) {
      studentsCountBadge.classList.add('hidden');
      studentsCountBadge.textContent = '';
    }
    const studentsModalList = document.getElementById('students-modal-list');
    if (studentsModalList) {
      studentsModalList.innerHTML = '';
      studentsModalList._lastRenderedHtml = '';
    }
    if (typeof updateStudentsModalCopyBanner === 'function') {
      updateStudentsModalCopyBanner();
    }
    if (typeof resetStudentsBatchShareState === 'function') {
      resetStudentsBatchShareState();
    }
    ['btn-create-new-student', 'btn-save-current-as-student', 'btn-save-student-cloud', 'btn-toggle-students-batch-mode'].forEach((id) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
    });
    ['btn-refresh-students', 'btn-refresh-counselors'].forEach((id) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.disabled = false;
      const svg = typeof btn.querySelector === 'function' ? btn.querySelector('svg') : null;
      if (svg && svg.classList) svg.classList.remove('animate-spin');
    });
    const adminSearchInput = document.getElementById('admin-counselors-search-input');
    if (adminSearchInput) adminSearchInput.value = '';
    const clearAdminSearchBtn = document.getElementById('btn-clear-admin-search');
    if (clearAdminSearchBtn) clearAdminSearchBtn.classList.add('hidden');
    const adminCountBadge = document.getElementById('admin-counselors-count-badge');
    if (adminCountBadge) {
      adminCountBadge.classList.add('hidden');
      adminCountBadge.textContent = '';
    }
    const adminList = document.getElementById('admin-counselors-list');
    if (adminList) {
      adminList.innerHTML = '';
      adminList._lastRenderedHtml = '';
    }
    const adminCreateForm = document.getElementById('admin-create-counselor-form');
    if (adminCreateForm && typeof adminCreateForm.reset === 'function') {
      adminCreateForm.reset();
    } else {
      ['new-counselor-username', 'new-counselor-display', 'new-counselor-password'].forEach((id) => {
        const inp = document.getElementById(id);
        if (inp) inp.value = '';
      });
      const roleSelect = document.getElementById('new-counselor-role');
      if (roleSelect) roleSelect.value = 'counselor';
    }
    const newCounselorPassInput = document.getElementById('new-counselor-password');
    if (newCounselorPassInput) newCounselorPassInput.type = 'password';
    const newPassToggleBtn = document.getElementById('btn-toggle-new-counselor-pass');
    if (newPassToggleBtn && typeof newPassToggleBtn.querySelector === 'function') {
      const eyeShow = newPassToggleBtn.querySelector('.icon-eye-show');
      const eyeHide = newPassToggleBtn.querySelector('.icon-eye-hide');
      if (eyeShow && eyeShow.classList) eyeShow.classList.remove('hidden');
      if (eyeHide && eyeHide.classList) eyeHide.classList.add('hidden');
    }
    if (typeof setAdminCreatePanelOpen === 'function') {
      setAdminCreatePanelOpen(false, { skipFocus: true });
    }
    if (typeof isPushSubscribedLocal !== 'undefined') {
      if (typeof pushInitSeq !== 'undefined') pushInitSeq++;
      isPushSubscribedLocal = false;
      if (typeof hasPushInitCompleted !== 'undefined') hasPushInitCompleted = false;
      if (typeof pendingPushOnlineSync !== 'undefined') pendingPushOnlineSync = false;
      if (typeof queuedPushNavigationTarget !== 'undefined') queuedPushNavigationTarget = null;
      if (typeof closePushOptInPopup === 'function') closePushOptInPopup();
    }
    applyLockedUI();
  }

  function handleLogout() {
    if (isLoggingOut) return;
    setMobileHeaderMenuOpen(false);
    const displayName = (currentUserProfile && (currentUserProfile.display_name || currentUserProfile.username)) || '';
    const offlineNow = isAppOffline();
    const hasUnsyncedChanges = Boolean(
      (activeStudentId && pendingCloudSync) || getOfflinePendingCount() > 0
    );
    const logoutSubMessage = offlineNow
      ? (hasUnsyncedChanges
          ? 'در حال حاضر آفلاین هستید: تغییرات ذخیره‌نشده شما روی همین دستگاه محفوظ می‌ماند، اما برای ورود مجدد به سامانه و همگام‌سازی به اتصال اینترنت نیاز خواهید داشت.'
          : 'در حال حاضر آفلاین هستید؛ در صورت خروج، برای ورود مجدد به سامانه به اتصال اینترنت نیاز خواهید داشت.')
      : 'برای دسترسی مجدد به سامانه نیاز به وارد کردن نام کاربری و رمز عبور خواهید داشت.';

    showConfirmModal({
      title: 'خروج از حساب کاربری',
      message: displayName
        ? ['آیا از خروج از حساب کاربری ', { strong: `«${displayName}»` }, ' اطمینان دارید؟']
        : 'آیا از خروج از حساب کاربری خود اطمینان دارید؟',
      subMessage: logoutSubMessage,
      subMessageType: offlineNow ? 'warning' : 'info',
      confirmText: 'خروج از حساب',
      cancelText: 'انصراف',
      type: 'danger',
      icon: '🚪',
      onConfirm: async () => {
        if (isLoggingOut) return;
        isLoggingOut = true;
        try {
          cancelPendingSave();
          saveCurrentToLocalStorage(appState);

          if (
            currentAuthSession &&
            activeStudentId &&
            (pendingCloudSync || isCloudSyncInFlight || cloudSyncInFlightPromise) &&
            !hasActiveStudentNameChanged() &&
            !isAppOffline()
          ) {
            try {
              await withNetworkTimeout(flushCloudSync({ silent: true }), 5000);
              await withNetworkTimeout(waitForInFlightCloudSync(), 5000);
            } catch (syncErr) {
              console.warn('[Logout Sync]', syncErr);
            }
          }

          let logoutTabMode = null;
          try {
            logoutTabMode = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(AUTH_PERSIST_MODE_KEY) : null;
          } catch (e) {}

          try {
            if (typeof cleanupPushSubscriptionOnLogout === 'function') {
              try {
                await withNetworkTimeout(cleanupPushSubscriptionOnLogout(), 4000);
              } catch (pushErr) {
                console.warn('[Logout Push Cleanup]', pushErr);
              }
            }

            const sb = initSupabaseClient();
            if (sb && sb.auth) {
              const isOffline = isAppOffline();
              if (isOffline) {
                try {
                  await sb.auth.signOut({ scope: 'local' });
                } catch (localSignOutErr) {
                  console.warn('[Logout] offline local signOut error:', localSignOutErr);
                }
              } else {
                let needsLocalSignOut = false;
                try {
                  const { error } = await withNetworkTimeout(sb.auth.signOut(), 5000);
                  if (error) {
                    needsLocalSignOut = true;
                    console.warn('[Logout] signOut error, falling back to local sign-out:', error);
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
              }
            }
          } finally {
            try {
              if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(AUTH_PERSIST_MODE_KEY);
              if (logoutTabMode !== 'session' && typeof localStorage !== 'undefined') {
                localStorage.removeItem(AUTH_PERSIST_MODE_KEY);
              }
            } catch (e) {}
          }

          if (currentAuthSession) {
            resetWorkspaceOnSignOut();
          }
          showToast('با موفقیت از حساب کاربری خارج شدید.', 'info');
        } catch (err) {
          console.error('[Logout Error]', err);
          showToast('خطا در خروج از حساب کاربری: ' + (err.message || err), 'error');
        } finally {
          isLoggingOut = false;
        }
      },
    });
  }

  let isResettingPlan = false;

  async function flushActiveStudentBeforeReset() {
    const startAuthSeq = authTransitionSeq;
    const startUid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : null;
    const isSameSession = () => Boolean(
      authTransitionSeq === startAuthSeq &&
      (!startUid || (currentAuthSession && currentAuthSession.user && currentAuthSession.user.id === startUid))
    );
    const hadPendingLocalSave = Boolean(saveStorageTimeout);
    cancelPendingSave();
    if (hadPendingLocalSave) {
      saveCurrentToLocalStorage(appState);
    }
    if (currentAuthSession && activeStudentId && (pendingCloudSync || isCloudSyncInFlight || cloudSyncInFlightPromise)) {
      try {
        let syncRes = await flushCloudSync({ silent: true });
        await waitForInFlightCloudSync();
        if (!isSameSession()) return false;
        if (syncRes && syncRes.ok && activeStudentId && pendingCloudSync) {
          syncRes = await flushCloudSync({ silent: true });
          await waitForInFlightCloudSync();
          if (!isSameSession()) return false;
        }
        const nameChangedSkip = Boolean(syncRes && syncRes.nameChanged);
        if (!nameChangedSkip && activeStudentId && (pendingCloudSync || (syncRes && !syncRes.ok && !syncRes.skipped && !syncRes.notFound))) {
          if (syncRes && syncRes.offline) {
            const stashed = stashStudentToOfflinePendingQueue({
              id: activeStudentId,
              counselorId: activeStudentCounselorId,
              originalName: activeStudentOriginalName,
              baseUpdatedAt: activeStudentUpdatedAt,
              planData: appState,
            });
            if (stashed) {
              setCloudDirtyFlag(false);
              showToast('تغییرات پرونده فعلی به‌صورت آفلاین ذخیره شد و پس از اتصال به سرور ارسال می‌شود.', 'info');
              return isSameSession();
            }
            showToast('اتصال اینترنت برقرار نیست؛ تغییرات دانش‌آموز فعلی هنوز در سرور ذخیره نشده است. برای جلوگیری از حذف تغییرات، ابتدا آنلاین شوید یا خروجی JSON بگیرید.', 'warning');
          } else if (!(syncRes && syncRes.duplicateName)) {
            showToast('ذخیره تغییرات دانش‌آموز فعلی در سرور ناموفق بود؛ برای جلوگیری از از دست رفتن اطلاعات، برنامه فعلی پاک نشد.', 'error');
          }
          return false;
        }
      } catch (err) {
        if (!isSameSession()) return false;
        console.warn('[Reset Flush]', err);
        showToast('خطا در ذخیره تغییرات دانش‌آموز فعلی روی سرور؛ برای جلوگیری از از دست رفتن اطلاعات، برنامه فعلی پاک نشد.', 'error');
        return false;
      }
    }
    return isSameSession();
  }

  function handleNewPlan() {
    const modalAuthSeq = authTransitionSeq;
    const modalUid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : null;
    const hasUnsavedRename = Boolean(activeStudentId && hasActiveStudentNameChanged());
    const renamedName = hasUnsavedRename && appState && appState.student
      ? (getStudentFullName(appState.student).trim() || 'دانش‌آموز بدون نام')
      : '';
    showConfirmModal({
      title: hasUnsavedRename ? 'ایجاد برنامه جدید (تغییر نام ذخیره‌نشده)' : 'ایجاد برنامه جدید',
      message: hasUnsavedRename
        ? [
            'نام دانش‌آموز به ',
            { strong: `«${renamedName}»` },
            ' تغییر کرده و هنوز در سایت ذخیره نشده است. آیا از ایجاد برنامه جدید و کنار گذاشتن تغییرات فعلی اطمینان دارید؟',
          ]
        : 'آیا مایل به ایجاد برنامه مطالعاتی جدید هستید؟',
      subMessage: hasUnsavedRename
        ? 'پرونده اصلی قبلی در سرور بدون تغییر می‌ماند، اما تغییرات و نام جدید فعلی پاک خواهند شد.'
        : 'کلیه اطلاعات و پارت‌های فعلی پاک و فرم خام جایگزین خواهد شد.',
      subMessageType: 'danger',
      confirmText: hasUnsavedRename ? 'ادامه و ایجاد برنامه جدید' : 'ایجاد برنامه جدید',
      cancelText: 'انصراف',
      type: 'warning',
      icon: hasUnsavedRename ? '⚠️' : '📄',
      onConfirm: async () => {
        const isSameSession = () => Boolean(
          authTransitionSeq === modalAuthSeq &&
          (!modalUid || (currentAuthSession && currentAuthSession.user && currentAuthSession.user.id === modalUid))
        );
        if (!isSameSession()) return;
        if (isResettingPlan || isImportingJson || isCreatingCloudStudent || isOpeningCloudStudent || isDeletingCloudStudent) return;
        isResettingPlan = true;
        try {
          const canProceed = await flushActiveStudentBeforeReset();
          if (!canProceed || !isSameSession()) return;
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
          setActiveStudentTracking(null);
          renderAll({ preserveCrossStudentClipboard: preserveCross });
          showToast('برنامه مطالعاتی جدید ایجاد شد.', 'info');
        } finally {
          if (authTransitionSeq === modalAuthSeq) {
            isResettingPlan = false;
          }
        }
      }
    });
  }

  function handleLoadSample() {
    if (!currentUserProfile || currentUserProfile.role !== 'admin') return;
    const modalAuthSeq = authTransitionSeq;
    const modalUid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : null;
    const hasUnsavedRename = Boolean(activeStudentId && hasActiveStudentNameChanged());
    const renamedName = hasUnsavedRename && appState && appState.student
      ? (getStudentFullName(appState.student).trim() || 'دانش‌آموز بدون نام')
      : '';
    showConfirmModal({
      title: hasUnsavedRename ? 'بارگذاری داده‌های نمونه (تغییر نام ذخیره‌نشده)' : 'بارگذاری داده‌های نمونه',
      message: hasUnsavedRename
        ? [
            'نام دانش‌آموز به ',
            { strong: `«${renamedName}»` },
            ' تغییر کرده و هنوز در سایت ذخیره نشده است. آیا از جایگزینی برنامه فعلی با داده‌های نمونه اطمینان دارید؟',
          ]
        : 'آیا مایل به بارگذاری اطلاعات نمونه آزمایشی هستید؟',
      subMessage: hasUnsavedRename
        ? 'پرونده اصلی قبلی در سرور بدون تغییر می‌ماند، اما تغییرات و نام جدید فعلی پاک خواهند شد.'
        : 'اطلاعات برنامه فعلی با داده‌های نمونه جایگزین خواهند شد.',
      subMessageType: hasUnsavedRename ? 'danger' : 'warning',
      confirmText: hasUnsavedRename ? 'ادامه و بارگذاری نمونه' : 'بارگذاری نمونه',
      cancelText: 'انصراف',
      type: hasUnsavedRename ? 'warning' : 'info',
      icon: hasUnsavedRename ? '⚠️' : '✨',
      onConfirm: async () => {
        const isSameSession = () => Boolean(
          authTransitionSeq === modalAuthSeq &&
          currentUserProfile &&
          currentUserProfile.role === 'admin' &&
          (!modalUid || (currentAuthSession && currentAuthSession.user && currentAuthSession.user.id === modalUid))
        );
        if (!isSameSession()) return;
        if (isResettingPlan || isImportingJson || isCreatingCloudStudent || isOpeningCloudStudent || isDeletingCloudStudent) return;
        isResettingPlan = true;
        try {
          const canProceed = await flushActiveStudentBeforeReset();
          if (!canProceed || !isSameSession()) return;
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
          appState = normalizeState(getSampleState());
          setActiveStudentTracking(null);
          renderAll({ preserveCrossStudentClipboard: preserveCross });
          showToast('برنامه نمونه آزمایشی با موفقیت بارگذاری شد.', 'success');
        } finally {
          if (authTransitionSeq === modalAuthSeq) {
            isResettingPlan = false;
          }
        }
      }
    });
  }

  function handleExportJson() {
    flushPendingSave();
    try {
      const truncations = [];
      appState = normalizeState(appState, truncations);
      if (truncations.length > 0) {
        saveCurrentToLocalStorage(appState);
        renderEditorPanel(true);
        renderPreviewPages();
        showToast(formatTruncationWarning(truncations, true), 'warning', 4500);
      }
      const val = validateState(appState);
      if (!val.isValid) {
        showToast('توجه: ' + val.errors[0], 'warning');
      }
      appState.meta.updatedAt = new Date().toISOString();

      const jsonStr = JSON.stringify(appState, null, 2);
      const blob = new Blob(['\uFEFF' + jsonStr], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');

      const studentName = getStudentFullName(appState.student) || 'دانش‌آموز';
      const week = (appState.student.weeksPassed || '').trim();
      const parts = [studentName];
      if (week) {
        parts.push(week.startsWith('هفته') ? week : `هفته ${week}`);
      }
      const fileName = parts.join(' - ').replace(/[\\/:*?"<>|]/g, '').trim() || 'برنامه_مطالعاتی';

      a.href = url;
      a.download = `${fileName}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => {
        try { URL.revokeObjectURL(url); } catch (e) {}
      }, 1500);
      showToast('فایل JSON با موفقیت دریافت و ذخیره شد.', 'success');
    } catch (err) {
      showToast('خطا در دریافت فایل JSON: ' + err.message, 'error');
    }
  }

  function sanitizeObjectKeys(obj, maxDepth = 30) {
    if (!obj || typeof obj !== 'object') return;
    const dangerous = ['__proto__', 'constructor', 'prototype'];
    const stack = [{ node: obj, depth: 1 }];
    const seen = new Set();

    while (stack.length > 0) {
      const { node, depth } = stack.pop();
      if (!node || typeof node !== 'object') continue;

      if (depth > maxDepth) {
        throw new Error('ساختار فایل JSON بیش از حد مجاز تودرتو است (حداکثر عمق ۳۰).');
      }

      if (seen.has(node)) continue;
      seen.add(node);

      for (const key of Object.getOwnPropertyNames(node)) {
        if (dangerous.includes(key)) {
          try {
            delete node[key];
          } catch (e) {
            try { node[key] = undefined; } catch (e2) {}
          }
        } else {
          const val = node[key];
          if (val && typeof val === 'object') {
            stack.push({ node: val, depth: depth + 1 });
          }
        }
      }
    }
  }

  function handleImportJson(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    // Cap JSON import size at 2 MB
    const MAX_FILE_SIZE = 2 * 1024 * 1024;
    if (file.size > MAX_FILE_SIZE) {
      showToast('خطا: حجم فایل انتخاب‌شده بیش از حد مجاز (حداکثر ۲ مگابایت) است.', 'error');
      return;
    }

    if (isCreatingCloudStudent || isOpeningCloudStudent || isDeletingCloudStudent || isResettingPlan || isImportingJson) {
      showToast('لطفاً تا پایان عملیات فعلی صبر کنید.', 'warning');
      return;
    }

    const importAuthSeq = authTransitionSeq;
    const importUid = currentAuthSession && currentAuthSession.user ? currentAuthSession.user.id : null;
    const isSameImportSession = () => Boolean(
      authTransitionSeq === importAuthSeq &&
      (!importUid || (currentAuthSession && currentAuthSession.user && currentAuthSession.user.id === importUid))
    );

    const reader = new FileReader();
    reader.onload = async (event) => {
      if (!isSameImportSession()) return;
      try {
        const text = (event.target.result || '').replace(/^\uFEFF/, '').trim();
        if (!text) {
          throw new Error('فایل انتخاب‌شده خالی است.');
        }

        if (text.length > 2000000) {
          throw new Error('حجم محتوای فایل بیش از حد مجاز است.');
        }

        let data;
        try {
          // Strip prototype-pollution keys during JSON.parse
          data = JSON.parse(text, (key, value) => {
            if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
              return undefined;
            }
            return value;
          });
        } catch (jsonErr) {
          throw new Error('ساختار فایل JSON معتبر نیست.');
        }

        if (Array.isArray(data)) {
          data = data.find(item => item && typeof item === 'object') || null;
        }

        if (!data || typeof data !== 'object') {
          throw new Error('محتوای فایل JSON معتبر نیست.');
        }

        data = extractImportPayload(data);

        sanitizeObjectKeys(data);

        const hasNonEmptyStringField = (obj, keys) => keys.some(
          (k) => typeof obj[k] === 'string' && obj[k].trim().length > 0
        );
        const hasAnyValidData = Boolean(
          (isPlainObject(data.student) && Object.keys(data.student).length > 0) ||
          (isPlainObject(data.planner) && Object.keys(data.planner).length > 0) ||
          (isPlainObject(data.report) && Object.keys(data.report).length > 0) ||
          hasNonEmptyStringField(data, [
            'fullName', 'firstName', 'lastName', 'name',
            'schoolName', 'school', 'fieldOfStudy', 'field', 'major',
            'phone', 'counselorName', 'counselor', 'supervisorCounselor', 'supervisor',
            'نام', 'نام خانوادگی', 'نام و نام خانوادگی', 'رشته', 'مدرسه',
          ])
        );

        if (!hasAnyValidData) {
          throw new Error('فایل انتخاب‌شده حاوی اطلاعات مشخصات دانش‌آموز یا برنامه مطالعاتی نیست.');
        }

        // Preserve current planner only when import lacks planner and belongs to the same/unnamed student
        const currentOpenName = normalizeStudentNameKey(getStudentFullName(appState && appState.student));
        const importedPreviewStudent = normalizeLegacyStudent(isPlainObject(data.student) ? data.student : {});
        const importedStudentName = normalizeStudentNameKey(getStudentFullName(importedPreviewStudent));
        const isSameStudentProfile = Boolean(
          !currentOpenName || (importedStudentName && currentOpenName === importedStudentName)
        );
        if (!data.planner && isSameStudentProfile && isPlainObject(appState.planner) && Array.isArray(appState.planner.blocks) && appState.planner.blocks.length > 0) {
          data.planner = JSON.parse(JSON.stringify(appState.planner));
        }

        const commitImport = async () => {
          if (!isSameImportSession()) return;
          if (isCreatingCloudStudent || isOpeningCloudStudent || isDeletingCloudStudent || isResettingPlan || isImportingJson) {
            showToast('لطفاً تا پایان عملیات قبلی صبر کنید.', 'warning');
            return;
          }
          isImportingJson = true;
          try {
            const canProceed = await flushActiveStudentBeforeReset();
            if (!canProceed || !isSameImportSession()) return;
            openStudentRequestSeq++;
            localEditVersion++;
            cancelPendingSave();
            setActiveStudentTracking(null);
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
            const truncations = [];
            appState = normalizeState(data, truncations);
            renderAll({ preserveCrossStudentClipboard: preserveCross });
            saveCurrentToLocalStorage(appState);
            if (truncations.length > 0) {
              showToast(formatTruncationWarning(truncations, true), 'warning');
            }
            const val = validateState(appState);
            if (!val.isValid) {
              showToast('برنامه بارگذاری شد، اما توجه: ' + val.errors[0], 'warning');
            }

            if (currentAuthSession && currentAuthSession.user) {
              await syncImportedJsonWithServer(appState);
            } else {
              setActiveStudentTracking(null);
              updateActiveStudentBarUI();
              if (val.isValid) {
                showToast('برنامه با موفقیت از فایل بارگذاری و اعمال شد.', 'success');
              }
            }
          } catch (commitErr) {
            if (isSameImportSession()) {
              showToast('خطا در بارگذاری فایل: ' + (commitErr && commitErr.message ? commitErr.message : commitErr), 'error');
            }
          } finally {
            if (authTransitionSeq === importAuthSeq) {
              isImportingJson = false;
            }
          }
        };

        if (confirmDiscardUnsavedRenameIfNeeded(() => { commitImport(); })) {
          return;
        }
        await commitImport();
      } catch (err) {
        showToast('خطا در بارگذاری فایل: ' + err.message, 'error');
      }
    };
    reader.onerror = () => {
      showToast('خطا در خواندن فایل انتخاب‌شده.', 'error');
    };
    reader.readAsText(file, 'utf-8');
  }
