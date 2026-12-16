  // ==================== عملیات ذخیره، نمونه و خروجی‌ها ====================
  // پرچم جلوگیری از اجرای هم‌زمان خروج از حساب
  let isLoggingOut = false;

  function resetWorkspaceOnSignOut() {
    authTransitionSeq++;
    studentsFetchSeq++;
    adminCounselorsFetchSeq++;
    cancelActivePrintSession();
    // ذخیره فوری آخرین ویرایش‌های در صف دیبونس قبل از پاک کردن نشست تا تغییرات ۴۰۰ میلی‌ثانیه آخر از دست نرود
    if (saveStorageTimeout && appState && appState.student) {
      try { saveCurrentToLocalStorage(appState); } catch (e) {}
    }
    currentAuthSession = null;
    currentUserProfile = null;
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
    isImportingJson = false;
    openStudentRequestSeq++;
    cancelPendingSave();
    if (typeof exitYaldaMode === 'function') {
      exitYaldaMode({ skipVisualUpdate: true });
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

    showConfirmModal({
      title: 'خروج از حساب کاربری',
      message: displayName
        ? ['آیا از خروج از حساب کاربری ', { strong: `«${displayName}»` }, ' اطمینان دارید؟']
        : 'آیا از خروج از حساب کاربری خود اطمینان دارید؟',
      subMessage: 'برای دسترسی مجدد به سامانه نیاز به وارد کردن نام کاربری و رمز عبور خواهید داشت.',
      subMessageType: 'info',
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
            !(typeof navigator !== 'undefined' && navigator.onLine === false)
          ) {
            try {
              await flushCloudSync({ silent: true });
              await waitForInFlightCloudSync();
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
                await cleanupPushSubscriptionOnLogout();
              } catch (pushErr) {
                console.warn('[Logout Push Cleanup]', pushErr);
              }
            }

            const sb = initSupabaseClient();
            if (sb && sb.auth) {
              const { error } = await sb.auth.signOut();
              if (error) {
                console.warn('[Logout] signOut error, falling back to local sign-out:', error);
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

  // پرچم جلوگیری از اجرای هم‌زمان بازنشانی برنامه
  let isResettingPlan = false;

  // پیش از پاک‌کردن برنامه، تغییرات ذخیره‌نشده دانش‌آموز فعال را به سرور می‌فرستیم
  async function flushActiveStudentBeforeReset() {
    const hadPendingLocalSave = Boolean(saveStorageTimeout);
    cancelPendingSave();
    if (hadPendingLocalSave) {
      saveCurrentToLocalStorage(appState);
    }
    if (currentAuthSession && activeStudentId && (pendingCloudSync || isCloudSyncInFlight || cloudSyncInFlightPromise)) {
      try {
        let syncRes = await flushCloudSync({ silent: true });
        await waitForInFlightCloudSync();
        if (syncRes && syncRes.ok && activeStudentId && pendingCloudSync) {
          syncRes = await flushCloudSync({ silent: true });
          await waitForInFlightCloudSync();
        }
        const nameChangedSkip = Boolean(syncRes && syncRes.nameChanged);
        if (!nameChangedSkip && activeStudentId && (pendingCloudSync || (syncRes && !syncRes.ok && !syncRes.skipped && !syncRes.notFound))) {
          if (syncRes && syncRes.offline) {
            showToast('اتصال اینترنت برقرار نیست؛ تغییرات دانش‌آموز فعلی هنوز در سرور ذخیره نشده است. برای جلوگیری از حذف تغییرات، ابتدا آنلاین شوید یا خروجی JSON بگیرید.', 'warning');
          } else if (!(syncRes && syncRes.duplicateName)) {
            showToast('ذخیره تغییرات دانش‌آموز فعلی در سرور ناموفق بود؛ برای جلوگیری از از دست رفتن اطلاعات، برنامه فعلی پاک نشد.', 'error');
          }
          return false;
        }
      } catch (err) {
        console.warn('[Reset Flush]', err);
        showToast('خطا در ذخیره تغییرات دانش‌آموز فعلی روی سرور؛ برای جلوگیری از از دست رفتن اطلاعات، برنامه فعلی پاک نشد.', 'error');
        return false;
      }
    }
    return true;
  }

  function handleNewPlan() {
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
        if (isResettingPlan || isImportingJson) return;
        isResettingPlan = true;
        try {
          const canProceed = await flushActiveStudentBeforeReset();
          if (!canProceed) return;
          cancelPendingSave();
          cachedMeasuredHeights = {};
          resetPlannerBudgets();
          resetStudentBudgets();
          resetReportBudgets();
          try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
          resetPlannerCopying();
          appState = getInitialState();
          if (currentUserProfile && currentUserProfile.role === 'counselor' && appState.student) {
            appState.student.counselorName = currentUserProfile.display_name || '';
          }
          setActiveStudentTracking(null);
          renderAll();
          showToast('برنامه مطالعاتی جدید ایجاد شد.', 'info');
        } finally {
          isResettingPlan = false;
        }
      }
    });
  }

  function handleLoadSample() {
    if (!currentUserProfile || currentUserProfile.role !== 'admin') return;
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
        if (isResettingPlan || isImportingJson) return;
        isResettingPlan = true;
        try {
          const canProceed = await flushActiveStudentBeforeReset();
          if (!canProceed) return;
          cancelPendingSave();
          cachedMeasuredHeights = {};
          resetPlannerBudgets();
          resetStudentBudgets();
          resetReportBudgets();
          try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
          resetPlannerCopying();
          appState = normalizeState(getSampleState());
          setActiveStudentTracking(null);
          renderAll();
          showToast('برنامه نمونه آزمایشی با موفقیت بارگذاری شد.', 'success');
        } finally {
          isResettingPlan = false;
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

    // محدودیت حجم فایل (حداکثر ۲ مگابایت جهت جلوگیری از حملات DoS و پر شدن حافظه)
    const MAX_FILE_SIZE = 2 * 1024 * 1024;
    if (file.size > MAX_FILE_SIZE) {
      showToast('خطا: حجم فایل انتخاب‌شده بیش از حد مجاز (حداکثر ۲ مگابایت) است.', 'error');
      return;
    }

    if (isCreatingCloudStudent || isOpeningCloudStudent || isDeletingCloudStudent || isResettingPlan || isImportingJson) {
      showToast('لطفاً تا پایان عملیات فعلی صبر کنید.', 'warning');
      return;
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const text = (event.target.result || '').replace(/^\uFEFF/, '').trim();
        if (!text) {
          throw new Error('فایل انتخاب‌شده خالی است.');
        }

        // محدودیت تعداد کاراکتر متن JSON
        if (text.length > 2000000) {
          throw new Error('حجم محتوای فایل بیش از حد مجاز است.');
        }

        let data;
        try {
          // محافظت در برابر Prototype Pollution با حذف کلیدهای مخرب در فرآیند Parse
          data = JSON.parse(text, (key, value) => {
            if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
              return undefined;
            }
            return value;
          });
        } catch (jsonErr) {
          throw new Error('ساختار فایل JSON معتبر نیست.');
        }

                // پشتیبانی از فایل‌های حاوی آرایه (مانند خروجی لیست دانش‌آموزان)
        if (Array.isArray(data)) {
          data = data.find(item => item && typeof item === 'object') || null;
        }

        if (!data || typeof data !== 'object') {
          throw new Error('محتوای فایل JSON معتبر نیست.');
        }

        // استخراج و کپسوله‌سازی هوشمند اطلاعات فرمت‌های قدیمی
        data = extractImportPayload(data);

        // پالایش عمیق کلیدهای شیء برای تضمین امنیت کامل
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

        // تنها در صورتی که فایل ورودی فاقد جدول برنامه باشد و متعلق به همان دانش‌آموز فعلی (یا فرم بی‌نام) باشد،
        // کپی عمیق جدول فعلی حفظ می‌شود تا برنامه یک دانش‌آموز به دانش‌آموز دیگری نشت نکند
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
          if (isCreatingCloudStudent || isOpeningCloudStudent || isDeletingCloudStudent || isResettingPlan || isImportingJson) {
            showToast('لطفاً تا پایان عملیات قبلی صبر کنید.', 'warning');
            return;
          }
          isImportingJson = true;
          try {
            // اگر تغییراتی روی دانش‌آموز قبلی در صف بوده ابتدا با اطلاعات همان دانش‌آموز ذخیره شود
            const canProceed = await flushActiveStudentBeforeReset();
            if (!canProceed) return;
            cancelPendingSave();
            setActiveStudentTracking(null);
            cachedMeasuredHeights = {};
            resetPlannerBudgets();
            resetStudentBudgets();
            resetReportBudgets();
            try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
            resetPlannerCopying();
            const truncations = [];
            appState = normalizeState(data, truncations);
            renderAll();
            saveCurrentToLocalStorage(appState);
            if (truncations.length > 0) {
              showToast(formatTruncationWarning(truncations, true), 'warning');
            }
            const val = validateState(appState);
            if (!val.isValid) {
              showToast('برنامه بارگذاری شد، اما توجه: ' + val.errors[0], 'warning');
            }

            // همگام‌سازی ابری هوشمند با تأیید پیش از بازنویسی پرونده موجود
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
            showToast('خطا در بارگذاری فایل: ' + (commitErr && commitErr.message ? commitErr.message : commitErr), 'error');
          } finally {
            isImportingJson = false;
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
