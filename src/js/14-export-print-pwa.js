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
    isSyncConflictModalOpen = false;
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
    cloudSyncFailed = false;
    cloudSyncRetryCount = 0;
    isCreatingCloudStudent = false;
    isOpeningCloudStudent = false;
    isDeletingCloudStudent = false;
    openStudentRequestSeq++;
    cancelPendingSave();
    resetPlannerCopying();
    lastActivePlannerInput = null;
    lastActiveInputInfo = { row: null, day: null, field: null };
    cachedMeasuredHeights = {};
    resetPlannerBudgets();
    resetStudentBudgets();
    resetReportBudgets();
    if (patchRafId) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(patchRafId);
      } else {
        clearTimeout(patchRafId);
      }
      patchRafId = null;
    }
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

          try {
            sessionStorage.removeItem(AUTH_PERSIST_MODE_KEY);
            localStorage.removeItem(AUTH_PERSIST_MODE_KEY);
          } catch (e) {}

          const sb = initSupabaseClient();
          if (sb && sb.auth) {
            const { error } = await sb.auth.signOut();
            if (error) {
              console.warn('[Logout] signOut error, falling back to local sign-out:', error);
            }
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
        if (isResettingPlan) return;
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
        if (isResettingPlan) return;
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
      URL.revokeObjectURL(url);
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

    if (isCreatingCloudStudent || isDeletingCloudStudent) {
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

        const hasAnyValidData = Boolean(
          data.student || data.planner || data.report ||
          data.fullName || data.firstName || data.lastName || data.name ||
          data.schoolName || data.school || data.fieldOfStudy || data.field || data.major ||
          data.phone || data.counselorName || data.counselor || data.supervisorCounselor || data.supervisor ||
          data['نام'] || data['نام خانوادگی'] || data['نام و نام خانوادگی'] || data['رشته'] || data['مدرسه']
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
          try {
            if (isCreatingCloudStudent || isOpeningCloudStudent || isDeletingCloudStudent) {
              showToast('لطفاً تا پایان عملیات قبلی صبر کنید.', 'warning');
              return;
            }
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

  function getSuggestedPdfTitle() {
    const student = (appState && appState.student) || {};
    const studentName = getStudentFullName(student) || 'برنامه مطالعاتی';
    const rawWeek = (student.weeksPassed || '').trim();
    const latinWeek = toLatinDigits(rawWeek).replace(/[^0-9]/g, '').trim();
    const weekSuffix = latinWeek || rawWeek;
    const rawTitle = weekSuffix ? `${studentName} ${weekSuffix}` : studentName;
    return rawTitle.replace(/[\\/:*?"<>|]/g, '').trim();
  }

  function enterPrintLayoutState() {
    const pagesWrapper = document.getElementById('pdf-pages-wrapper');
    const previewWrapper = document.getElementById('preview-panel-wrapper');
    const editorWrapper = document.getElementById('editor-panel-wrapper');
    const parentContainer = document.getElementById('pdf-preview-container');
    const snapshot = {
      prevZoom: currentZoom,
      prevMobileView: mobileView,
      prevPreviewDisplay: previewWrapper ? previewWrapper.style.display : '',
      prevEditorDisplay: editorWrapper ? editorWrapper.style.display : '',
      originalTitle: document.title,
    };

    const pdfName = getSuggestedPdfTitle();
    if (pdfName) {
      document.title = pdfName;
    }

    document.documentElement.classList.add('is-printing');
    document.body.classList.add('is-printing');
    if (pagesWrapper) {
      pagesWrapper.style.transform = 'none';
      pagesWrapper.style.position = '';
      pagesWrapper.style.top = '';
      pagesWrapper.style.left = '';
      pagesWrapper.style.transformOrigin = '';
      pagesWrapper.style.width = '';
      pagesWrapper.style.height = '';
    }
    if (parentContainer) {
      parentContainer.style.width = '';
      parentContainer.style.height = '';
      parentContainer.style.position = '';
      parentContainer.style.margin = '';
    }
    if (previewWrapper) {
      previewWrapper.style.display = 'block';
    }
    return snapshot;
  }

  function restorePrintLayoutState(snapshot) {
    if (!snapshot) return;
    const previewWrapper = document.getElementById('preview-panel-wrapper');
    const editorWrapper = document.getElementById('editor-panel-wrapper');

    document.documentElement.classList.remove('is-printing');
    document.body.classList.remove('is-printing');
    document.title = snapshot.originalTitle;

    const isMobileNow = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024;
    if (isMobileNow) {
      if (previewWrapper) {
        previewWrapper.style.display = snapshot.prevPreviewDisplay || (snapshot.prevMobileView === 'editor' ? 'none' : 'flex');
      }
      if (editorWrapper) {
        editorWrapper.style.display = snapshot.prevEditorDisplay || (snapshot.prevMobileView === 'editor' ? 'flex' : 'none');
      }
    } else {
      if (previewWrapper) {
        previewWrapper.style.display = '';
      }
      if (editorWrapper) {
        editorWrapper.style.display = '';
      }
    }
    setZoom(snapshot.prevZoom);
  }

  let activePrintCleanup = null;
  let activePrintDelayTimer = null;

  function cancelActivePrintSession() {
    if (activePrintDelayTimer) {
      clearTimeout(activePrintDelayTimer);
      activePrintDelayTimer = null;
    }
    if (typeof activePrintCleanup === 'function') {
      const fn = activePrintCleanup;
      activePrintCleanup = null;
      fn();
    }
  }

  function attachPrintCleanupHandlers(printSnapshot, { armDelayMs = 500, fallbackDelayMs = 60000, removePrintToast = false } = {}) {
    let cleanedUp = false;
    let fallbackTimer = null;
    let armInteractionTimer = null;
    let printMql = null;
    let interactionArmed = false;

    const onPrintMediaChange = (e) => {
      if (!e.matches) {
        cleanup();
      }
    };

    const onUserInteraction = () => {
      if (!interactionArmed) return;
      if (printMql && printMql.matches) return;
      cleanup();
    };

    const scheduleFallbackCleanup = (delayMs) => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      fallbackTimer = setTimeout(() => {
        fallbackTimer = null;
        if (cleanedUp) return;
        if (printMql && printMql.matches) {
          scheduleFallbackCleanup(5000);
          return;
        }
        cleanup();
      }, delayMs);
    };

    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      if (activePrintCleanup === cleanup) {
        activePrintCleanup = null;
      }
      if (activePrintDelayTimer) {
        clearTimeout(activePrintDelayTimer);
        activePrintDelayTimer = null;
      }
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (armInteractionTimer) {
        clearTimeout(armInteractionTimer);
        armInteractionTimer = null;
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('afterprint', cleanup);
        if (printMql) {
          if (typeof printMql.removeEventListener === 'function') {
            printMql.removeEventListener('change', onPrintMediaChange);
          } else if (typeof printMql.removeListener === 'function') {
            printMql.removeListener(onPrintMediaChange);
          }
        }
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('pointerdown', onUserInteraction, true);
        document.removeEventListener('keydown', onUserInteraction, true);
        if (removePrintToast) {
          const toastContainer = document.getElementById('toast-container');
          if (toastContainer) {
            toastContainer.querySelectorAll('.toast').forEach((t) => {
              if ((t.textContent || '').includes('پنجره چاپ و ذخیره PDF')) {
                t.remove();
              }
            });
          }
        }
      }

      restorePrintLayoutState(printSnapshot);
    };

    activePrintCleanup = cleanup;

    if (typeof window !== 'undefined') {
      window.addEventListener('afterprint', cleanup, { once: true });
      if (typeof window.matchMedia === 'function') {
        try {
          printMql = window.matchMedia('print');
          if (printMql) {
            if (typeof printMql.addEventListener === 'function') {
              printMql.addEventListener('change', onPrintMediaChange);
            } else if (typeof printMql.addListener === 'function') {
              printMql.addListener(onPrintMediaChange);
            }
          }
        } catch (e) {}
      }
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('pointerdown', onUserInteraction, true);
      document.addEventListener('keydown', onUserInteraction, true);
    }

    // در مرورگرهای بدون پشتیبانی کامل از afterprint، اولین تعامل کاربر پس از بسته شدن دیالوگ چاپ یا مهلت ایمنی طولانی پاک‌سازی را انجام می‌دهد
    armInteractionTimer = setTimeout(() => {
      interactionArmed = true;
    }, armDelayMs);
    scheduleFallbackCleanup(fallbackDelayMs);

    return cleanup;
  }

  // خروجی چاپ و ذخیره فایل PDF از طریق پنجره استاندارد مرورگر
  function handlePrintPdf() {
    if (document.body.classList.contains('is-printing')) {
      return;
    }
    flushPendingSave();
    const val = validateState(appState);
    if (!val.isValid) {
      showToast('خطا در اعتبارسنجی: ' + val.errors[0], 'error');
      return;
    }
    if (Array.isArray(val.warnings) && val.warnings.length > 0) {
      showToast(val.warnings[0], 'warning');
    }

    // ۱–۳. ذخیره وضعیت فعلی، تغییر عنوان سند برای Save as PDF و فعال‌سازی حالت چاپ
    const printSnapshot = enterPrintLayoutState();
    const cleanup = attachPrintCleanupHandlers(printSnapshot, {
      armDelayMs: 850,
      fallbackDelayMs: 60000,
      removePrintToast: true,
    });

    // ۴. رندر کامل و محاسبه دقیق سرریز DOM روی ابعاد واقعی و بدون مقیاس A4
    try {
      renderPreviewPages();
    } catch (err) {
      console.error('Error rendering preview for print:', err);
      cleanup();
      showToast('خطا در آماده‌سازی چاپ. لطفاً دوباره تلاش کنید.', 'error');
      return;
    }

    // ۵–۶. فراخوانی پنجره استاندارد پرینت با مهلت کافی جهت محاسبه لی‌آوت و فونت‌ها توسط مرورگر
    activePrintDelayTimer = setTimeout(() => {
      activePrintDelayTimer = null;
      if (activePrintCleanup !== cleanup) return;

      try {
        checkAndFixAllDomOverflow();
      } catch (err) {
        console.error('Error checking DOM overflow before print:', err);
        cleanup();
        showToast('خطا در تنظیم صفحه‌بندی چاپ. لطفاً دوباره تلاش کنید.', 'error');
        return;
      }

      try {
        window.print();
      } catch (err) {
        console.error('Error during window.print:', err);
        cleanup();
      }
    }, 350);
  }

  // شناسنامه و مشخصات نرم‌افزار
  if (typeof window !== 'undefined') {
    window.StudyPlannerApp = {
      name: 'Dr. Forootan Kia Study Planner',
      version: APP_VERSION,
      author: 'Mohammad Shakiba',
      getState: () => appState,
      setState: (s) => {
        cachedMeasuredHeights = {};
        resetPlannerBudgets();
        resetStudentBudgets();
        resetReportBudgets();
        try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
        appState = normalizeState(s);
        resetPlannerCopying();
        renderAll();
      },
      renderAll: () => renderAll(),
      validateState: function (s) { return validateState(arguments.length > 0 ? s : appState); },
      normalizeState: (s, t) => normalizeState(s, t),
      fieldMaxLengths: FIELD_MAX_LENGTHS,
      sanitizeObjectKeys: (o, m) => sanitizeObjectKeys(o, m),
      patchPreviewPage: (p) => patchPreviewPage(p),
      switchTab: (t) => switchTab(t),
      flushPendingSave: () => flushPendingSave(),
      cancelPendingSave: () => cancelPendingSave(),
      getActiveStudentOriginalName: () => getActiveStudentOriginalName(),
      hasActiveStudentNameChanged: () => hasActiveStudentNameChanged(),
      getCorruptBackupInfo: () => (corruptStorageBackupInfo ? { ...corruptStorageBackupInfo } : null),
      saveCurrentToLocalStorage: (s) => saveCurrentToLocalStorage(s || appState),
      pruneStorageBackups: (keep) => pruneStorageBackups(keep),
      get officialLogo() { return getOfficialLogoUri(); },
      darkLogo: DARK_LOGO_SRC,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      migrateState: (s) => migrateState(s),
      showToast: (m, t, d) => showToast(m, t, d),
      checkAndFixPlannerDomOverflow: (pass) => checkAndFixPlannerDomOverflow(pass),
      checkAndFixStudentDomOverflow: (pass) => checkAndFixStudentDomOverflow(pass),
      checkAndFixReportDomOverflow: (pass) => checkAndFixReportDomOverflow(pass),
      checkAndFixAllDomOverflow: () => checkAndFixAllDomOverflow(),
      updateDossierNotesCounter: () => updateDossierNotesCounter(),
      resetPlannerBudgets: () => resetPlannerBudgets(),
      resetStudentBudgets: () => resetStudentBudgets(),
      resetReportBudgets: () => resetReportBudgets(),
      getStudentBudgets: () => ({
        firstPage: getStudentPageBudget(0),
        continuation: getStudentPageBudget(1),
        pageBudgets: { ...studentPageBudgets }
      }),
      getStudentPageBudget: (pIdx) => getStudentPageBudget(pIdx),
      setStudentPageBudget: (pIdx, v) => setStudentPageBudget(pIdx, v),
      getReportBudgets: () => ({ humanities: humanitiesPageBudget, general: generalReportBodyBudget }),
      setBudgetsForTest: (s, r) => {
        if (s) {
          if (s.firstPage !== undefined) {
            defaultStudentFirstPageBudget = s.firstPage;
            setStudentPageBudget(0, s.firstPage);
          }
          if (s.continuation !== undefined) {
            defaultStudentContinuationBudget = s.continuation;
            setStudentPageBudget(1, s.continuation);
          }
        }
        if (r) {
          if (r.humanities !== undefined) {
            humanitiesPageBudget = r.humanities;
            defaultHumanitiesPageBudget = r.humanities;
            humanitiesPageBudgets = {};
          }
          if (r.general !== undefined) {
            generalReportBodyBudget = r.general;
            defaultGeneralReportBodyBudget = r.general;
            generalReportPageBudgets = {};
          }
        }
      },
      partitionStudentNotes: (t, m1, m2) => partitionStudentNotes(t, m1, m2),
      estimateNoteItemHeight: (t, c, u) => estimateNoteItemHeight(t, c, u),
      isFarhangianEnabled: () => isFarhangianEnabled(appState),
      partitionHumanitiesReport: (p, b = 640, f = true) => partitionReportByStream('humanities', p, b, f),
      shouldSplitHumanitiesReport: (p, f = true) => partitionReportByStream('humanities', p, humanitiesPageBudget, f).length > 1,
      estimateHumanitiesGradeHeight: (p, g) => estimateStreamReportGradeHeight('humanities', p, g),
      estimateFarhangianHeight: (p) => estimateFarhangianHeight(p),
      toPersianDigits: (i, p) => toPersianDigits(i, p),
      toLatinDigits: (i) => toLatinDigits(i),
      sanitizeHtml: (s) => sanitizeHtml(s),
      generateUniqueBookId: () => generateUniqueBookId(),
      addBookToReport: (s) => addBookToReport(s),
      isZoomManuallyLocked: () => isZoomManuallyLocked,
      setZoomManuallyLocked: (val) => { isZoomManuallyLocked = Boolean(val); },
      getAutoFitZoom: () => getAutoFitZoom(),
      zoomCenter: (d, a) => zoomCenter(d, a),
      zoomAtPoint: (x, y, z) => zoomAtPoint(x, y, z),
      setZoom: (z) => setZoom(z),
      showConfirmModal: (opts) => showConfirmModal(opts),
      renderModalBody: (c, m, s, st) => renderModalBody(c, m, s, st),
      getSampleState: () => getSampleState(),
      getInitialState: () => getInitialState(),
      partitionPlannerDays: (d, p, r, s) => partitionPlannerDays(d, p, r, s),
      getCachedMeasuredHeights: () => cachedMeasuredHeights,
      copySinglePart: (d, r) => copySinglePart(d, r),
      pasteClipboardAt: (d, r) => pasteClipboardAt(d, r),
      togglePartSelection: (d, r, s) => togglePartSelection(d, r, s),
      toggleDaySelection: (d) => toggleDaySelection(d),
      togglePartColumnSelection: (r) => togglePartColumnSelection(r),
      toggleDayCopy: (d) => toggleDaySelection(d),
      togglePartColCopy: (r) => togglePartColumnSelection(r),
      copySelectedParts: (keys) => copySelectedParts(keys),
      pasteSinglePartToSelected: (d, r) => pasteSinglePartToSelected(d, r),
      pasteToSelectedParts: (d, r) => pasteToSelectedParts(d, r),
      getDayLabel: (k) => getDayLabel(k),
      getPartClipboard: () => ({ count: selectedParts.size, items: getSelectedPartsPayload() }),
      isCopyMode: () => isCopyMode,
      hasPushedCopyHistory: () => hasPushedCopyHistory,
      resetPlannerCopying: () => resetPlannerCopying(),
      updateClipboardBar: () => updateClipboardBar(),
      undoPastedContent: () => undoPastedContent(),
      getLastPastedUndoAction: () => (lastPastedUndoAction ? { ...lastPastedUndoAction } : null),
      getSelectedParts: () => Array.from(selectedParts),
      isMultiSelectMode: () => isMultiSelectMode,
      setMultiSelectMode: (v) => {
        const next = Boolean(v);
        if (!next) {
          resetPlannerCopying();
          return;
        }
        isMultiSelectMode = true;
        selectedParts.clear();
        lastSelectedCoord = null;
        updatePlannerInteractionModeVisuals();
      },
      clearDay: (dayKey, dayLabel) => handleClearDay(dayKey, dayLabel),
      toggleDayVisibility: (dayKey, dayLabel) => toggleDayVisibility(dayKey, dayLabel),
      isDayHidden: (dayKey) => Array.isArray(appState.planner && appState.planner.hiddenDays) && appState.planner.hiddenDays.includes(dayKey),
      clearPartColumn: (r, title) => handleClearPartColumn(r, title),
      clearSinglePart: (dayKey, r) => handleClearSinglePart(dayKey, r),
      isPcEditorFullscreen: () => isPcEditorFullscreen(),
      setPcEditorFullscreen: (v) => setPcEditorFullscreen(v),
      getLastActivePlannerInput: () => lastActivePlannerInput,
      getLastActiveInputInfo: () => ({ ...lastActiveInputInfo }),
      getAuthReadyPromise: () => authReadyPromise,
      getCurrentUserProfile: () => (currentUserProfile ? { ...currentUserProfile } : null),
      getActiveStudentId: () => activeStudentId,
      getStudentsList: () => studentsListCache.slice(),
      openStudentsModal: () => openStudentsModal(),
      createNewStudent: (opts) => createNewCloudStudent(opts),
      openStudentById: (id, opts) => openStudentById(id, opts),
      flushCloudSync: (opts) => flushCloudSync(opts),
      syncImportedJsonWithServer: (s, opts) => syncImportedJsonWithServer(s, opts)
    };
  }

    // ==================== پشتیبانی از Progressive Web App (PWA) ====================
  function initPWA() {
    if (initPWA._initialized) return;
    initPWA._initialized = true;

    if ('serviceWorker' in navigator && typeof window !== 'undefined' && window.location) {
      const hostname = window.location.hostname || '';
      const isLocalhost = Boolean(
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname === '[::1]' ||
        hostname.endsWith('.localhost')
      );
      const isHttps = window.location.protocol === 'https:';

      if (isHttps || isLocalhost) {
        const hadExistingController = Boolean(navigator.serviceWorker.controller);
        let updateToastShown = false;
        const notifySwUpdateReady = () => {
          if (updateToastShown) return;
          updateToastShown = true;
          if (typeof showToast === 'function') {
            showToast('نسخه جدید سامانه آماده شد؛ برای اعمال تغییرات صفحه را تازه‌سازی کنید.', 'info');
          }
        };

        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (hadExistingController) {
            notifySwUpdateReady();
          }
        });

        const registerSW = () => {
          navigator.serviceWorker.register('./sw.js')
            .then((reg) => {
              console.log('[PWA] Service Worker registered with scope:', reg.scope);
              if (reg.waiting && navigator.serviceWorker.controller) {
                notifySwUpdateReady();
              }
              reg.addEventListener('updatefound', () => {
                const newWorker = reg.installing;
                if (!newWorker) return;
                newWorker.addEventListener('statechange', () => {
                  if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                    notifySwUpdateReady();
                  }
                });
              });
            })
            .catch((err) => {
              console.warn('[PWA] Service Worker registration failed:', err);
            });
        };

        if (document.readyState === 'complete') {
          registerSW();
        } else {
          window.addEventListener('load', registerSW);
        }
      }
    }

    let deferredPrompt = null;
    const pwaInstallBtn = document.getElementById('btn-pwa-install');
    const mobilePwaInstallBtn = document.getElementById('mobile-menu-pwa-install');
    const mobilePwaDot = document.getElementById('mobile-menu-pwa-dot');
    const setPwaInstallVisible = (visible) => {
      if (pwaInstallBtn) {
        pwaInstallBtn.classList.toggle('hidden', !visible);
        pwaInstallBtn.classList.toggle('flex', Boolean(visible));
      }
      if (mobilePwaInstallBtn) {
        mobilePwaInstallBtn.classList.toggle('hidden', !visible);
        mobilePwaInstallBtn.classList.toggle('flex', Boolean(visible));
      }
      if (mobilePwaDot) {
        mobilePwaDot.classList.toggle('hidden', !visible);
      }
    };

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      setPwaInstallVisible(true);
    });

    if (pwaInstallBtn) {
      pwaInstallBtn.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        const promptEvent = deferredPrompt;
        try {
          await promptEvent.prompt();
          const choiceResult = await promptEvent.userChoice;
          if (choiceResult && choiceResult.outcome === 'accepted') {
            console.log('[PWA] User accepted the install prompt');
          } else {
            console.log('[PWA] User dismissed the install prompt');
          }
        } catch (err) {
          console.warn('[PWA] Install prompt failed:', err);
        } finally {
          deferredPrompt = null;
          setPwaInstallVisible(false);
        }
      });
    }

    window.addEventListener('appinstalled', () => {
      console.log('[PWA] Study Planner installed successfully');
      deferredPrompt = null;
      setPwaInstallVisible(false);
    });
  }


