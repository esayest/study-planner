  // ==========================================
  // ۵. کنترلر اصلی واسط کاربری (UI Controller)
  // ==========================================
  let appState = null;
  let activeTab = 'cover';
  let mobileView = 'editor';
  let pcEditorFullscreen = false;
  let pendingFullscreenPreviewTab = null;
  let currentZoom = 0.68;
  let isZoomManuallyLocked = false;
  let cachedMeasuredHeights = {};
  let isCopyMode = false;
  let isMultiSelectMode = false;
  let isYaldaMode = false;
  let isYaldaMessageEditorOpen = false;
  let lastYaldaCoord = null;
  let hasPushedYaldaHistory = false;
  let isRestMode = false;
  let isRestMessageEditorOpen = false;
  let lastRestCoord = null;
  let hasPushedRestHistory = false;
  let hasPushedCopyHistory = false;
  let pendingProgrammaticBacks = 0;

  function silentHistoryBack() {
    if (typeof window !== 'undefined' && window.history && typeof window.history.back === 'function') {
      try {
        pendingProgrammaticBacks++;
        window.history.back();
        setTimeout(() => {
          if (pendingProgrammaticBacks > 0) {
            pendingProgrammaticBacks--;
            if (isCopyMode && !hasPushedCopyHistory) {
              try {
                window.history.pushState({ plannerCopyMode: true }, '');
                hasPushedCopyHistory = true;
              } catch (e) {}
            }
          }
        }, 1000);
      } catch (e) {
        pendingProgrammaticBacks = Math.max(0, pendingProgrammaticBacks - 1);
      }
    }
  }

  function enterCopyMode() {
    if (isYaldaMode && typeof exitYaldaMode === 'function') {
      exitYaldaMode({ skipVisualUpdate: true });
    }
    if (isRestMode && typeof exitRestMode === 'function') {
      exitRestMode({ skipVisualUpdate: true });
    }
    if (!isCopyMode) {
      isCopyMode = true;
      isMultiSelectMode = true;
      if (typeof window !== 'undefined' && window.history && typeof window.history.pushState === 'function') {
        if (pendingProgrammaticBacks === 0) {
          try {
            window.history.pushState({ plannerCopyMode: true }, '');
            hasPushedCopyHistory = true;
          } catch (e) {}
        } else {
          hasPushedCopyHistory = false;
        }
      }
    }
  }
  let selectedParts = new Set();
  let lastSelectedCoord = null;
  let partClipboard = null;
  let lastActivePlannerInput = null;
  const mobileUndoFields = new Set();
  let lastActiveInputInfo = {
    row: null,
    day: null,
    field: null
  };

  function registerActiveInput(input) {
    if (!input) return;
    lastActivePlannerInput = input;
    const row = input.getAttribute('data-row');
    const day = input.getAttribute('data-day');
    const field = input.getAttribute('data-field');
    if (row !== null && day !== null && field !== null) {
      lastActiveInputInfo = {
        row: parseInt(row, 10),
        day: day,
        field: field
      };
    }
  }

  function getMobileFieldUndoAction(field) {
    const panel = document.getElementById('editor-content-panel');
    if (!field || !panel?.contains(field) || field.disabled || field.readOnly) return null;
    if (isHighlightEditableElement(field) && field.getAttribute('contenteditable') !== 'true') return null;
    const history = isHighlightEditableElement(field) ? highlightFieldHistory.get(field) : textInputHistory.get(field);
    if (!history || history.isComposing || history.undoStack.length === 0) return null;
    return { type: 'field', field };
  }

  function getMobileUndoAction() {
    if (typeof document === 'undefined' || document.body?.classList.contains('auth-locked') || isCopyMode || isMultiSelectMode || isYaldaMode || isRestMode) return null;
    // Restore cleared cells together; otherwise match Ctrl+Z in the focused field first.
    const focusedField = findHighlightEditableForNode(document.activeElement) || document.activeElement;
    const focusedHistory = highlightFieldHistory.get(focusedField) || textInputHistory.get(focusedField);
    if (focusedHistory?.isComposing) return null;
    if (activeTab === 'planner' && (lastPlannerUndoAction?.type === 'clear' || lastPlannerUndoAction?.type === 'yalda-remove' || lastPlannerUndoAction?.type === 'rest-remove')) {
      return { type: 'clear' };
    }
    const focusedAction = getMobileFieldUndoAction(focusedField);
    if (focusedAction) return focusedAction;
    if (activeTab === 'planner' && lastPlannerUndoAction?.cells?.length > 0) {
      return { type: 'paste' };
    }

    // Keep earlier fields reachable when the keyboard is dismissed or a field's history runs out.
    const fields = Array.from(mobileUndoFields);
    for (let i = fields.length - 1; i >= 0; i--) {
      const action = getMobileFieldUndoAction(fields[i]);
      if (action) return action;
    }
    return null;
  }

  function updateMobileUndoButton(field = null) {
    if (typeof document === 'undefined') return;
    if (field && document.getElementById('editor-content-panel')?.contains(field)) {
      if (isHighlightEditableElement(field) || textInputHistory.has(field)) {
        mobileUndoFields.delete(field);
        mobileUndoFields.add(field);
      }
    }
    if (!isMobileLayout()) return;
    const button = document.getElementById('btn-mobile-undo');
    if (button) button.disabled = !getMobileUndoAction();
  }

  function handleMobileUndo() {
    const action = getMobileUndoAction();
    if (!action) return false;
    const options = { focus: document.activeElement === action.field };
    let undone = false;
    if (action.type === 'paste' || action.type === 'clear') {
      undone = undoPlannerAction();
    } else if (isHighlightEditableElement(action.field)) {
      undone = undoHighlightEditable(action.field, options);
    } else {
      undone = textInputHistory.get(action.field).undo(options);
    }
    updateMobileUndoButton();
    return undone;
  }

  function getAutoFitZoom() {
    if (typeof window === 'undefined') return 0.85;
    const scrollEl = document.getElementById('pdf-preview-scroll');
    const isDesktop = typeof window.innerWidth === 'number' && window.innerWidth >= 1024;
    const fallbackWinW = typeof window.innerWidth === 'number' ? Math.min(1920, window.innerWidth) : 1200;
    const availW = (scrollEl && scrollEl.clientWidth > 0)
      ? scrollEl.clientWidth - (isDesktop ? 48 : 24)
      : Math.max(300, fallbackWinW - (isDesktop ? 548 : 24));
    const fit = Math.floor((availW / 1122.5) * 100) / 100;
    return Math.max(0.24, Math.min(0.8, fit));
  }

  function updateHorizontalScrollHints() {
    if (typeof document === 'undefined') return;
    if (
      typeof document.getElementsByClassName === 'function' &&
      document.getElementsByClassName('planner-scroll-hint').length === 0 &&
      document.getElementsByClassName('report-scroll-hint').length === 0
    ) {
      return;
    }
    const plannerHints = document.querySelectorAll('.planner-scroll-hint');
    if (plannerHints.length > 0) {
      const plannerScroll = document.getElementById('planner-editor-table-scroll');
      plannerHints.forEach(h => {
        if (!plannerScroll || plannerScroll.clientWidth <= 0) return;
        const needsScroll = plannerScroll.scrollWidth > plannerScroll.clientWidth + 2;
        h.classList.toggle('hidden', !needsScroll);
        if (h.style) h.style.removeProperty('display');
      });
    }

    const reportHints = document.querySelectorAll('.report-scroll-hint');
    if (reportHints.length > 0) {
      const reportTable = document.querySelector(REPORT_EDITOR_TABLE_SELECTOR);
      const reportScroll = reportTable ? reportTable.parentElement : null;
      reportHints.forEach(h => {
        if (!reportScroll || reportScroll.clientWidth <= 0) return;
        const needsScroll = reportScroll.scrollWidth > reportScroll.clientWidth + 2;
        h.classList.toggle('hidden', !needsScroll);
        if (h.style) h.style.removeProperty('display');
      });
    }
  }

  function syncVisibleEditorRowHeights() {
    updateHorizontalScrollHints();
  }

  function isPcLayout() {
    return typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth >= 1024;
  }

  function isPcEditorFullscreen() {
    return Boolean(pcEditorFullscreen && isPcLayout());
  }

  function setPcEditorFullscreen(enabled, options = {}) {
    const isAuthLocked = typeof document !== 'undefined' && document.body && document.body.classList.contains('auth-locked');
    const next = Boolean(enabled) && isPcLayout() && !isAuthLocked;
    const changed = (pcEditorFullscreen !== next);
    pcEditorFullscreen = next;

    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('pc-editor-fullscreen', next);
    }

    const btn = typeof document !== 'undefined' ? document.getElementById('btn-editor-fullscreen') : null;
    const iconExpand = typeof document !== 'undefined' ? document.getElementById('icon-editor-expand') : null;
    const iconCompress = typeof document !== 'undefined' ? document.getElementById('icon-editor-compress') : null;
    const label = typeof document !== 'undefined' ? document.getElementById('btn-editor-fullscreen-label') : null;

    if (btn) {
      btn.setAttribute('aria-pressed', next ? 'true' : 'false');
      const titleText = next ? 'خروج از حالت تمام‌صفحه (Esc)' : 'تمام‌صفحه کردن بخش تنظیمات';
      btn.setAttribute('title', titleText);
      btn.setAttribute('aria-label', titleText);

      if (next) {
        btn.className = 'hidden lg:inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 shadow-sm transition active:scale-95 shrink-0 cursor-pointer whitespace-nowrap';
      } else {
        btn.className = 'hidden lg:inline-flex items-center justify-center gap-1.5 h-8 px-2 rounded-lg bg-white hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 border border-slate-300 hover:border-indigo-300 shadow-sm transition active:scale-95 shrink-0 cursor-pointer whitespace-nowrap';
      }
    }
    if (iconExpand) iconExpand.classList.toggle('hidden', next);
    if (iconCompress) iconCompress.classList.toggle('hidden', !next);
    if (label) label.classList.toggle('hidden', !next);

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(updateHorizontalScrollHints);
    } else {
      updateHorizontalScrollHints();
    }

    if (!changed && !options.forceSync) return;

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(syncVisibleEditorRowHeights);
    } else {
      syncVisibleEditorRowHeights();
    }

    if (!next && isPcLayout()) {
      if (previewIsDirty || pendingPatchPages.size > 0) {
        renderPreviewPages();
        previewIsDirty = false;
        pendingPatchPages.clear();
      } else if (checkAndFixAllDomOverflow({ skipZoom: true })) {
        setZoom(currentZoom);
      }

      if (!isZoomManuallyLocked) {
        setZoom(getAutoFitZoom());
      } else {
        setZoom(currentZoom);
      }

      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          if (!isPcEditorFullscreen() && isPcLayout() && checkAndFixAllDomOverflow({ skipZoom: true })) {
            setZoom(currentZoom);
          }
        });
      }

      if (pendingFullscreenPreviewTab) {
        const tabToPage = {
          cover: 'pdf-page-1',
          planner: 'pdf-page-2',
          student: 'pdf-page-3',
          report: 'pdf-page-4'
        };
        const targetId = tabToPage[pendingFullscreenPreviewTab];
        pendingFullscreenPreviewTab = null;
        if (targetId) {
          jumpToPreviewPage(targetId);
        }
      }
    }
  }

  let mobilePreviewOverflowRaf = null;
  let mobilePreviewOverflowTimer = null;

  function cancelPendingMobilePreviewChecks() {
    if (mobilePreviewOverflowRaf !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(mobilePreviewOverflowRaf);
      mobilePreviewOverflowRaf = null;
    }
    if (mobilePreviewOverflowTimer !== null) {
      clearTimeout(mobilePreviewOverflowTimer);
      mobilePreviewOverflowTimer = null;
    }
  }

  function setMobileView(view) {
    cancelPendingMobilePreviewChecks();
    mobileView = view;
    if (typeof sessionStorage !== 'undefined') {
      try {
        sessionStorage.setItem(STORAGE_KEY_MOBILE_VIEW, view);
      } catch (e) {}
    }
    if (typeof document === 'undefined') return;
    const editor = document.getElementById('editor-panel-wrapper');
    const preview = document.getElementById('preview-panel-wrapper');
    const tabEditor = document.getElementById('mobile-tab-editor');
    const tabPreview = document.getElementById('mobile-tab-preview');

    if (!editor || !preview) return;

    const isMobile = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024;
    if (document.body) {
      document.body.classList.toggle('mobile-view-editor', isMobile && view === 'editor');
      document.body.classList.toggle('mobile-view-preview', isMobile && view === 'preview');
    }

    if (isMobile) {
      if (view === 'editor') {
        editor.style.display = 'flex';
        preview.style.display = 'none';

        if (tabEditor && tabPreview) {
          tabEditor.className = 'h-8 px-3 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer whitespace-nowrap';
          tabPreview.className = 'h-8 px-3 rounded-full text-slate-300 hover:text-white hover:bg-slate-800/80 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap';
        }
        updateMobileUndoButton();

        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(syncVisibleEditorRowHeights);
        } else {
          syncVisibleEditorRowHeights();
        }
      } else {
        hideHighlightToolbar();
        editor.style.display = 'none';
        preview.style.display = 'flex';

        if (tabEditor && tabPreview) {
          tabEditor.className = 'h-8 px-3 rounded-full text-slate-300 hover:text-white hover:bg-slate-800/80 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap';
          tabPreview.className = 'h-8 px-3 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer whitespace-nowrap';
        }

        if (previewIsDirty || pendingPatchPages.size > 0) {
          renderPreviewPages();
          previewIsDirty = false;
          pendingPatchPages.clear();
        }

        if (!isZoomManuallyLocked) {
          setZoom(getAutoFitZoom());
        }

        // اندازه‌گیری دقیق و رفع سرریز بدون تایمرهای تکراری و لغو خودکار هنگام بازگشت به ویرایشگر
        const runMobilePreviewOverflowCheck = () => {
          if (mobileView !== 'preview') return;
          if (checkAndFixAllDomOverflow({ skipZoom: true })) {
            setZoom(currentZoom);
          }
        };
        if (typeof requestAnimationFrame === 'function') {
          mobilePreviewOverflowRaf = requestAnimationFrame(() => {
            mobilePreviewOverflowRaf = null;
            runMobilePreviewOverflowCheck();
          });
        }
        mobilePreviewOverflowTimer = setTimeout(() => {
          mobilePreviewOverflowTimer = null;
          runMobilePreviewOverflowCheck();
        }, 180);
      }
    } else {
      editor.style.display = '';
      preview.style.display = '';
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(syncVisibleEditorRowHeights);
      } else {
        syncVisibleEditorRowHeights();
      }
    }
  }

  function normalizeProgressMatrix(rawMatrix, subjectsMap, truncations = null) {
    if (!isPlainObject(rawMatrix)) {
      return createInitialProgressMatrix(subjectsMap);
    }
    const maxLen = FIELD_MAX_LENGTHS.report.progressCell;
    const hasFiniteLimit = Number.isFinite(maxLen) && maxLen > 0;
    const cellLabel = FIELD_LENGTH_LABELS.progressCell;
    const clonedMatrix = {};
    const gradeKeys = Object.keys(subjectsMap);
    for (let g = 0; g < gradeKeys.length; g++) {
      const gradeKey = gradeKeys[g];
      const gradeObj = rawMatrix[gradeKey];
      const hasGradeObj = isPlainObject(gradeObj);
      const subjects = subjectsMap[gradeKey] || [];
      const clonedGrade = {};
      for (let s = 0; s < subjects.length; s++) {
        const subjId = subjects[s].id;
        const entry = hasGradeObj ? gradeObj[subjId] : null;
        if (!isPlainObject(entry)) {
          clonedGrade[subjId] = { status: '', r1: '', r2: '', r3: '' };
        } else if (!hasFiniteLimit) {
          clonedGrade[subjId] = {
            status: (entry.status === undefined || entry.status === null) ? '' : String(entry.status),
            r1: (entry.r1 === undefined || entry.r1 === null) ? '' : String(entry.r1),
            r2: (entry.r2 === undefined || entry.r2 === null) ? '' : String(entry.r2),
            r3: (entry.r3 === undefined || entry.r3 === null) ? '' : String(entry.r3),
          };
        } else {
          clonedGrade[subjId] = {
            status: truncateWithWarning(entry.status, maxLen, cellLabel, truncations),
            r1: truncateWithWarning(entry.r1, maxLen, cellLabel, truncations),
            r2: truncateWithWarning(entry.r2, maxLen, cellLabel, truncations),
            r3: truncateWithWarning(entry.r3, maxLen, cellLabel, truncations),
          };
        }
      }
      clonedMatrix[gradeKey] = clonedGrade;
    }
    return clonedMatrix;
  }

  function normalizeState(raw, truncations = null) {
    if (!raw || typeof raw !== 'object') {
      return getInitialState();
    }

    const payload = extractImportPayload(raw);
    const rawVersion = Number(payload.meta && payload.meta.schemaVersion);
    // اگر داده از قبل با نسخه فعلی اسکیما باشد، normalizeState تمام زیرساختارها را تازه می‌سازد و نیازی به کلون اضافه نیست
    const migrated = (rawVersion === CURRENT_SCHEMA_VERSION) ? payload : migrateState(payload);

    const hasExistingBlocks = Boolean(
      isPlainObject(migrated.planner) && Array.isArray(migrated.planner.blocks) && migrated.planner.blocks.length > 0
    );
    const hasExistingBooks = Boolean(
      isPlainObject(migrated.report) && Array.isArray(migrated.report.books) && migrated.report.books.length > 0
    );
    const hasExistingDates = Boolean(
      isPlainObject(migrated.meta) && migrated.meta.academicYear &&
      isPlainObject(migrated.student) && migrated.student.timeframe !== undefined && migrated.student.timeframe !== null
    );
    const defaults = getInitialState({
      includeBlocks: !hasExistingBlocks,
      includeProgressMatrices: false,
      includeDefaultBooks: !hasExistingBooks,
      includeDefaultDates: !hasExistingDates,
    });

    // ۱. مشخصات دانش‌آموز (با نگاشت جامع و استخراج نام‌ها و مترادف‌های قدیمی)
    const rawStudent = isPlainObject(migrated.student)
      ? migrated.student
      : (isPlainObject(payload.student) ? payload.student : {});
    const legacyStudent = normalizeLegacyStudent(rawStudent);
    const student = {
      ...defaults.student,
      ...legacyStudent,
    };

    if (isPlainObject(student)) {
      const hasFullName = Boolean(String(student.fullName ?? '').trim());
      STUDENT_STRING_LIMITS.forEach(([prop, maxLen, label]) => {
        const trackTruncations = (hasFullName && (prop === 'firstName' || prop === 'lastName')) ? null : truncations;
        student[prop] = truncateWithWarning(student[prop], maxLen, label, trackTruncations);
      });
    }

    // ۲. جدول برنامه‌ریزی هفتگی (با پشتیبانی از نگاشت جدول، روزها و متون قدیمی)
    const rawPlanner = isPlainObject(migrated.planner)
      ? migrated.planner
      : (isPlainObject(payload.planner) ? payload.planner : {});
    const planner = normalizeLegacyPlanner(rawPlanner, defaults, truncations);

    // ۳. گزارش منابع و مباحث (با پشتیبانی از فیلدهای قدیمی کتاب‌ها)
    const rawReport = isPlainObject(migrated.report)
      ? migrated.report
      : (isPlainObject(payload.report) ? payload.report : {});
    const report = normalizeLegacyReport(rawReport, defaults);

    const seenBookIds = new Set();
    const normalizeBook = (b) => {
      const isObj = isPlainObject(b);
      let bookId = (isObj && b.id !== undefined && b.id !== null) ? String(b.id).trim() : '';
      if (!bookId || seenBookIds.has(bookId)) {
        bookId = generateUniqueBookId();
      }
      seenBookIds.add(bookId);

      return {
        id: bookId,
        name: isObj ? truncateWithWarning(b.name, FIELD_MAX_LENGTHS.report.bookName, FIELD_LENGTH_LABELS.bookName, truncations) : '',
        topicsCovered: isObj ? truncateWithWarning(b.topicsCovered, FIELD_MAX_LENGTHS.report.bookTopicsCovered, FIELD_LENGTH_LABELS.bookTopicsCovered, truncations) : '',
        notes: isObj ? truncateWithWarning(b.notes, FIELD_MAX_LENGTHS.report.bookNotes, FIELD_LENGTH_LABELS.bookNotes, truncations) : '',
      };
    };

    if (!Array.isArray(report.books) || report.books.length === 0) {
      report.books = defaults.report.books.map(normalizeBook);
    } else {
      report.books = report.books.slice(0, MAX_REPORT_BOOKS).map(normalizeBook);
    }

    const seenVideoClassIds = new Set();
    const normalizeVideoClass = (row) => {
      const isObj = isPlainObject(row);
      let rowId = (isObj && row.id !== undefined && row.id !== null) ? String(row.id).trim() : '';
      if (!rowId || seenVideoClassIds.has(rowId)) {
        rowId = generateUniqueVideoClassId();
      }
      seenVideoClassIds.add(rowId);
      return {
        id: rowId,
        subject: isObj ? truncateWithWarning(row.subject, FIELD_MAX_LENGTHS.report.videoClassSubject, FIELD_LENGTH_LABELS.videoClassSubject, truncations) : '',
        source: isObj ? truncateWithWarning(row.source, FIELD_MAX_LENGTHS.report.videoClassSource, FIELD_LENGTH_LABELS.videoClassSource, truncations) : '',
        progress: isObj ? truncateWithWarning(row.progress, FIELD_MAX_LENGTHS.report.videoClassProgress, FIELD_LENGTH_LABELS.videoClassProgress, truncations) : '',
      };
    };

    report.showVideoClasses = Boolean(report.showVideoClasses);
    report.showGrade10 = report.showGrade10 !== false;
    report.showGrade11 = report.showGrade11 !== false;
    report.showGrade12 = report.showGrade12 !== false;
    if (!Array.isArray(report.videoClasses)) {
      report.videoClasses = [];
    } else {
      report.videoClasses = report.videoClasses.slice(0, MAX_VIDEO_CLASSES).map(normalizeVideoClass);
    }

    report.humanitiesProgress = normalizeProgressMatrix(
      report.humanitiesProgress,
      HUMANITIES_SUBJECTS,
      truncations
    );
    report.maarefProgress = normalizeProgressMatrix(
      report.maarefProgress,
      MAAREF_SUBJECTS,
      truncations
    );
    report.tajrobiProgress = normalizeProgressMatrix(
      report.tajrobiProgress,
      TAJROBI_SUBJECTS,
      truncations
    );
    report.riyaziProgress = normalizeProgressMatrix(
      report.riyaziProgress,
      RIYAZI_SUBJECTS,
      truncations
    );
    report.tizhooshanProgress = normalizeProgressMatrix(
      report.tizhooshanProgress,
      TIZHOOSHAN_SUBJECTS,
      truncations
    );

    // ۴. متادیتا
    const rawMetaSrc = isPlainObject(migrated.meta) ? migrated.meta : (isPlainObject(payload.meta) ? payload.meta : {});
    let rawMeta = rawMetaSrc;
    // اگر در مسیر سریع کلون انجام نشده و در متادیتا فیلد شیء تودرتو وجود داشته باشد، آن را ایمن کلون می‌کنیم
    if (migrated === payload && rawMetaSrc) {
      const metaKeys = Object.keys(rawMetaSrc);
      for (let i = 0; i < metaKeys.length; i++) {
        const val = rawMetaSrc[metaKeys[i]];
        if (val && typeof val === 'object') {
          rawMeta = clonePlainData(rawMetaSrc);
          break;
        }
      }
    }
    const academicYear = rawMeta.academicYear || payload.academicYear || payload['سال_تحصیلی'] || defaults.meta.academicYear;
    const theme = normalizeThemeName(rawMeta.theme || payload.theme);
    const rawCoverQuote = rawMeta.coverQuote !== undefined
      ? rawMeta.coverQuote
      : (payload.coverQuote !== undefined ? payload.coverQuote : defaults.meta.coverQuote);
    const rawCoverQuoteAuthor = rawMeta.coverQuoteAuthor !== undefined
      ? rawMeta.coverQuoteAuthor
      : (payload.coverQuoteAuthor !== undefined ? payload.coverQuoteAuthor : defaults.meta.coverQuoteAuthor);
    const coverQuote = truncateWithWarning(
      String(rawCoverQuote ?? ''),
      FIELD_MAX_LENGTHS.meta.coverQuote,
      FIELD_LENGTH_LABELS.coverQuote,
      truncations
    );
    const coverQuoteAuthor = truncateWithWarning(
      String(rawCoverQuoteAuthor ?? ''),
      FIELD_MAX_LENGTHS.meta.coverQuoteAuthor,
      FIELD_LENGTH_LABELS.coverQuoteAuthor,
      truncations
    );
    const showCoverDoodles = rawMeta.showCoverDoodles !== undefined
      ? Boolean(rawMeta.showCoverDoodles)
      : (payload.showCoverDoodles !== undefined ? Boolean(payload.showCoverDoodles) : true);
    const showCoverQuote = rawMeta.showCoverQuote !== undefined
      ? Boolean(rawMeta.showCoverQuote)
      : (payload.showCoverQuote !== undefined ? Boolean(payload.showCoverQuote) : Boolean(coverQuote.trim()));

    const normalized = {
      meta: {
        ...defaults.meta,
        ...rawMeta,
        academicYear: truncateWithWarning(
          String(academicYear || defaults.meta.academicYear).trim(),
          FIELD_MAX_LENGTHS.meta.academicYear,
          FIELD_LENGTH_LABELS.academicYear,
          truncations
        ),
        theme,
        showCoverDoodles,
        showCoverQuote,
        coverQuote,
        coverQuoteAuthor,
        schemaVersion: CURRENT_SCHEMA_VERSION,
      },
      student,
      planner,
      report,
    };

    return normalized;
  }

  function sanitizeMeasuredHeightsCache(raw) {
    const clean = {};
    if (!isPlainObject(raw)) return clean;
    Object.keys(raw).forEach((rowKey) => {
      const bucket = raw[rowKey];
      if (!isPlainObject(bucket)) return;
      const cleanBucket = {};
      Object.keys(bucket).forEach((dayKey) => {
        const entry = bucket[dayKey];
        if (
          isPlainObject(entry) &&
          typeof entry.sig === 'string' &&
          typeof entry.height === 'number' &&
          Number.isFinite(entry.height) &&
          entry.height > 0
        ) {
          cleanBucket[dayKey] = { sig: entry.sig, height: entry.height };
        }
      });
      if (Object.keys(cleanBucket).length > 0) {
        clean[rowKey] = cleanBucket;
      }
    });
    return clean;
  }

  function showCorruptLocalBackupModalIfNeeded() {
    if (!corruptStorageBackupInfo) return false;
    const backupData = corruptStorageBackupInfo;
    corruptStorageBackupInfo = null;
    showConfirmModal({
      title: 'هشدار: آسیب‌دیدگی اطلاعات ذخیره‌شده قبلی',
      message: 'اطلاعات ذخیره‌شده قبلی در مرورگر به دلیل نقص ساختاری قابل بازیابی نبود.',
      subMessage: 'یک نسخه پشتیبان اضطراری از داده‌های خام ذخیره شد. برای جلوگیری از دست رفتن اطلاعات، می‌توانید محتوای خام را دریافت کنید.',
      subMessageType: 'danger',
      confirmText: 'دانلود فایل خام پشتیبان',
      cancelText: 'متوجه شدم (شروع برنامه خام)',
      type: 'danger',
      icon: '⚠️',
      onConfirm: () => {
        try {
          const blob = new Blob(['\uFEFF' + backupData.rawString], { type: 'text/plain;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `emergency_corrupt_backup_${Date.now()}.txt`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => {
            try { URL.revokeObjectURL(url); } catch (e) {}
          }, 1500);
          showToast('فایل پشتیبان اضطراری با موفقیت ذخیره شد.', 'success');
        } catch (err) {
          showToast('خطا در دانلود فایل: ' + err.message, 'error');
        }
      }
    });
    return true;
  }

  function initApp({ deferInitialRender = false } = {}) {
    updateAppVersionBadge();
    try {
      let saved = null;
      if (!deferInitialRender) {
        try {
          const savedHeights = localStorage.getItem(STORAGE_KEY_MEASURED_HEIGHTS);
          if (savedHeights) {
            cachedMeasuredHeights = sanitizeMeasuredHeightsCache(JSON.parse(savedHeights));
          }
        } catch (e) {
          cachedMeasuredHeights = {};
        }
        saved = loadCurrentFromLocalStorage();
      }
      let savedSchemaVersion = null;
      const hadCorruptData = Boolean(corruptStorageBackupInfo);
      if (deferInitialRender) {
        if (!appState || !appState.student) {
          appState = getInitialState();
        }
      } else if (hadCorruptData) {
        appState = getInitialState();
      } else if (saved) {
        savedSchemaVersion = saved.meta && saved.meta.schemaVersion;
        appState = normalizeState(saved);
      } else {
        appState = getInitialState();
      }

      bindGlobalEvents();
      syncHighlightThemeAttribute(appState && appState.meta && appState.meta.theme);
      activeTab = 'cover';
      updateEditorTabButtons('cover');
      resetPlannerBudgets();
      resetStudentBudgets();
      resetReportBudgets();
      resetPlannerCopying();
      if (!deferInitialRender) {
        renderEditorPanel();
        renderPreviewPages();
        if (saved && !hadCorruptData && savedSchemaVersion !== CURRENT_SCHEMA_VERSION) {
          saveCurrentToLocalStorage(appState);
        }
      }

      if (hadCorruptData) {
        showCorruptLocalBackupModalIfNeeded();
      }

      // اطمینان از تنظیم فاوآیکون رسمی برنامه
      try {
        let favicon = document.querySelector('link[rel="icon"]') || document.querySelector('link[rel~="icon"]');
        if (!favicon) {
          favicon = document.createElement('link');
          favicon.rel = 'icon';
          favicon.type = 'image/png';
          document.head.appendChild(favicon);
        }
      } catch (e) {}

      const initialZoom = getAutoFitZoom();
      isZoomManuallyLocked = false;
      setZoom(initialZoom);

      if (typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024) {
        const savedMobileView = (() => { try { return (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(STORAGE_KEY_MOBILE_VIEW)) || 'editor'; } catch (e) { return 'editor'; } })();
        setMobileView(savedMobileView);
      }

      // اطمینان از تنظیم دقیق ابعاد و چندصفحه‌ای بودن پس از بارگذاری کامل فونت‌های فارسی وب
      if (typeof document !== 'undefined' && document.fonts && document.fonts.ready && document.fonts.status !== 'loaded') {
        document.fonts.ready.then(() => {
          invalidateOverflowVerification();
          if (!isPreviewHiddenForUpdates() && checkAndFixAllDomOverflow({ skipZoom: true })) {
            setZoom(currentZoom);
          }
        });
      }
      if (!deferInitialRender) {
        setTimeout(() => {
          if (isPreviewHiddenForUpdates()) return;
          const previewEl = typeof document !== 'undefined' ? document.getElementById('pdf-pages-wrapper') : null;
          if (!previewEl || typeof previewEl.querySelector !== 'function' || !previewEl.querySelector('.a4-page')) return;
          if (checkAndFixAllDomOverflow({ skipZoom: true })) {
            setZoom(currentZoom);
          }
        }, 150);
      }
    } catch (e) {
      console.error('Error during initApp:', e);
      try {
        cachedMeasuredHeights = {};
        appState = getInitialState();
        renderEditorPanel();
        renderPreviewPages();
      } catch (err2) {
        console.error('Fallback render error:', err2);
      }
    }
  }

  function bindGlobalEvents() {
    initHighlightSystem();
    document.getElementById('btn-new-plan')?.addEventListener('click', handleNewPlan);
    document.getElementById('btn-logout')?.addEventListener('click', handleLogout);
    document.getElementById('btn-load-sample')?.addEventListener('click', handleLoadSample);
    document.getElementById('btn-export-json')?.addEventListener('click', handleExportJson);
    document.getElementById('btn-import-json')?.addEventListener('click', () => {
      document.getElementById('file-input-json')?.click();
    });
    document.getElementById('file-input-json')?.addEventListener('change', handleImportJson);

    // دکمه چاپ و ذخیره PDF
    document.getElementById('btn-print-pdf')?.addEventListener('click', handlePrintPdf);

    // کنترل زوم
    document.getElementById('btn-zoom-in')?.addEventListener('click', () => {
      isZoomManuallyLocked = true;
      zoomCenter(0.05);
    });
    document.getElementById('btn-zoom-out')?.addEventListener('click', () => {
      isZoomManuallyLocked = true;
      zoomCenter(-0.05);
    });
    document.getElementById('btn-zoom-reset')?.addEventListener('click', () => {
      isZoomManuallyLocked = false;
      zoomCenter(getAutoFitZoom(), true);
    });

    // زوم لمسی (Pinch-to-zoom) در صفحات لمسی
    setupPinchZoom();

    // سوییچ حالت در موبایل
    document.getElementById('mobile-tab-editor')?.addEventListener('click', () => setMobileView('editor'));
    document.getElementById('mobile-tab-preview')?.addEventListener('click', () => setMobileView('preview'));
    document.getElementById('btn-preview-back-editor')?.addEventListener('click', () => setMobileView('editor'));
    if (typeof bindMobileYaldaBarEvents === 'function') {
      bindMobileYaldaBarEvents();
    }
    if (typeof bindMobileRestBarEvents === 'function') {
      bindMobileRestBarEvents();
    }
    const mobileUndoButton = document.getElementById('btn-mobile-undo');
    const preserveKeyboardFocus = (e) => {
      if (document.body?.classList.contains('keyboard-open') || getMobileFieldUndoAction(document.activeElement)) e.preventDefault();
    };
    mobileUndoButton?.addEventListener('pointerdown', preserveKeyboardFocus);
    mobileUndoButton?.addEventListener('mousedown', preserveKeyboardFocus);
    mobileUndoButton?.addEventListener('click', handleMobileUndo);
    document.addEventListener('focusin', (e) => {
      updateMobileUndoButton(findHighlightEditableForNode(e.target) || e.target);
    });
    document.addEventListener('input', (e) => {
      if (e && e._mobileUndoSynced) return;
      if (isHighlightEditableElement(e.target) || textInputHistory.has(e.target)) {
        updateMobileUndoButton(e.target);
      }
    });
    document.addEventListener('compositionstart', () => updateMobileUndoButton());
    document.addEventListener('compositionend', () => updateMobileUndoButton());

    // منوی سه‌نقطه ابزارهای بیشتر در موبایل و دکمه برنامه جدید موبایل
    document.getElementById('btn-mobile-new-plan')?.addEventListener('click', () => {
      setMobileHeaderMenuOpen(false);
      handleNewPlan();
    });
    document.getElementById('btn-mobile-header-menu')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const panel = document.getElementById('mobile-header-menu-panel');
      const isOpen = Boolean(panel && !panel.classList.contains('hidden'));
      setMobileHeaderMenuOpen(!isOpen);
    });
    document.getElementById('mobile-header-menu-panel')?.addEventListener('click', (e) => {
      const actionBtn = e.target && typeof e.target.closest === 'function'
        ? e.target.closest('[data-mobile-menu-action]')
        : null;
      if (!actionBtn) return;
      const targetId = actionBtn.getAttribute('data-mobile-menu-action');
      setMobileHeaderMenuOpen(false);
      if (targetId) {
        document.getElementById(targetId)?.click();
      }
    });
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('click', (e) => {
        if (!isMobileHeaderMenuOpen) return;
        const wrapper = document.getElementById('mobile-header-menu-wrapper');
        if (!wrapper) return;
        if (!e.target || !wrapper.contains(e.target)) {
          setMobileHeaderMenuOpen(false);
        }
      });
    }

    // دکمه تمام‌صفحه بخش تنظیمات در نمای دسکتاپ
    document.getElementById('btn-editor-fullscreen')?.addEventListener('click', () => {
      setPcEditorFullscreen(!pcEditorFullscreen);
    });

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      let lastHandledLayoutDesktop = isPcLayout();
      let lastHandledViewportWidth = typeof window.innerWidth === 'number' ? window.innerWidth : 0;

      const handleResizeOrOrientation = (isOrientationChange = false) => {
        if (isOrientationChange) {
          updateAppViewportHeight();
        }
        if (typeof document !== 'undefined' && document.body && document.body.classList.contains('is-printing')) {
          return;
        }
        const currentWidth = typeof window.innerWidth === 'number' ? window.innerWidth : 0;
        const isDesktop = currentWidth >= 1024;
        const crossedBreakpoint = isDesktop !== lastHandledLayoutDesktop;
        const widthChanged = lastHandledViewportWidth === 0 || Math.abs(currentWidth - lastHandledViewportWidth) > 40;
        lastHandledLayoutDesktop = isDesktop;
        if (widthChanged || crossedBreakpoint) {
          lastHandledViewportWidth = currentWidth;
        }

        if (isDesktop) {
          setMobileHeaderMenuOpen(false);
          if (document.body) {
            document.body.classList.remove('mobile-view-editor', 'mobile-view-preview');
          }
          const editor = document.getElementById('editor-panel-wrapper');
          const preview = document.getElementById('preview-panel-wrapper');
          if (editor) editor.style.display = '';
          if (preview) preview.style.display = '';
          if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(syncVisibleEditorRowHeights);
          } else {
            syncVisibleEditorRowHeights();
          }
          if (!isPcEditorFullscreen()) {
            if (previewIsDirty || pendingPatchPages.size > 0) {
              renderPreviewPages();
              previewIsDirty = false;
              pendingPatchPages.clear();
            }
            if (!isZoomManuallyLocked) {
              setZoom(getAutoFitZoom());
            }
          }
        } else {
          if (pcEditorFullscreen) {
            setPcEditorFullscreen(false, { silent: true });
          }
          const isAuthLocked = Boolean(typeof document !== 'undefined' && document.body && document.body.classList.contains('auth-locked'));
          const missingMobileClass = Boolean(
            typeof document !== 'undefined' && document.body && !isAuthLocked &&
            !document.body.classList.contains('mobile-view-editor') &&
            !document.body.classList.contains('mobile-view-preview')
          );
          if (crossedBreakpoint || widthChanged || isOrientationChange === true || missingMobileClass) {
            setMobileView(mobileView);
            if (!isZoomManuallyLocked && mobileView === 'preview') {
              setZoom(getAutoFitZoom());
            }
          }
        }
      };

      let resizeLayoutRaf = null;
      const scheduleResizeLayout = () => {
        if (typeof requestAnimationFrame === 'function') {
          if (resizeLayoutRaf !== null) return;
          resizeLayoutRaf = requestAnimationFrame(() => {
            resizeLayoutRaf = null;
            handleResizeOrOrientation(false);
          });
        } else {
          handleResizeOrOrientation(false);
        }
      };

      window.addEventListener('resize', scheduleResizeLayout, { passive: true });
      window.addEventListener('orientationchange', () => {
        handleResizeOrOrientation(true);
        setTimeout(() => handleResizeOrOrientation(true), 80);
        setTimeout(() => handleResizeOrOrientation(true), 250);
      });
      window.addEventListener('beforeprint', () => {
        setMobileHeaderMenuOpen(false);
        hideHighlightToolbar();
        if (typeof document !== 'undefined' && document.body && (document.body.classList.contains('is-printing') || document.body.classList.contains('auth-locked'))) {
          return;
        }
        flushPendingSave();
        const printSnapshot = enterPrintLayoutState();
        const cleanup = attachPrintCleanupHandlers(printSnapshot, {
          armDelayMs: 500,
          fallbackDelayMs: 60000,
          removePrintToast: false,
        });

        try {
          if (previewIsDirty || pendingPatchPages.size > 0) {
            renderPreviewPages();
          } else {
            flushScheduledPagePatches();
            checkAndFixAllDomOverflow();
          }
        } catch (err) {
          console.error('Error preparing print layout in beforeprint:', err);
          cleanup();
        }
      });

      // ذخیره فوری در هنگام خروج، تغییر تب یا معلق شدن مرورگر با keepalive (پشتیبانی کامل موبایل)
      const handleLifecycleFlush = () => {
        flushPendingSave({ forUnload: true });
      };

      window.addEventListener('beforeunload', (e) => {
        const res = flushPendingSave({ forUnload: true });
        const hasUnsavedRename = Boolean(currentAuthSession && activeStudentId && hasActiveStudentNameChanged());
        const hasUnflushableCloudChanges = Boolean(
          currentAuthSession && activeStudentId && pendingCloudSync && (!res || !res.sent)
        );
        if (hasUnsavedRename || hasUnflushableCloudChanges) {
          e.preventDefault();
          e.returnValue = '';
        }
      });
      window.addEventListener('pagehide', handleLifecycleFlush);
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') {
            flushPendingSave({ forUnload: true });
          } else if (document.visibilityState === 'visible') {
            const hasDeferredConflictForActive = Boolean(
              deferredSyncConflictKey && activeStudentId && deferredSyncConflictKey.startsWith(`${activeStudentId}|`)
            );
            if (
              currentAuthSession &&
              activeStudentId &&
              pendingCloudSync &&
              !isCloudSyncInFlight &&
              !isSyncConflictModalOpen &&
              !hasDeferredConflictForActive &&
              !cloudSaveTimeout &&
              !hasActiveStudentNameChanged() &&
              keepaliveInFlightVersion !== localEditVersion &&
              !(typeof navigator !== 'undefined' && navigator.onLine === false)
            ) {
              flushCloudSync({ silent: true });
            }
          }
        });
      }

      // همگام‌سازی بلادرنگ بین چند تب باز در مرورگر (Cross-Tab Synchronization)
      window.addEventListener('storage', (e) => {
        if (!currentAuthSession || (typeof document !== 'undefined' && document.body && document.body.classList.contains('auth-locked'))) {
          return;
        }
        const currentKey = getScopedStorageKey(STORAGE_KEY_CURRENT);
        const activeStudentKey = getActiveStudentStorageKey();
        const activeStudentNameKey = getActiveStudentNameStorageKey();
        const activeStudentCounselorKey = getActiveStudentCounselorStorageKey();
        const dirtyKey = getDirtyCloudStorageKey();

        // ۱. همگام‌سازی تغییر پرونده فعال در تب دیگر
        if (activeStudentKey && e.key === activeStudentKey) {
          cancelPendingSave();
          activeStudentId = e.newValue || null;
          lastKeepaliveEditVersion = -1;
          keepaliveInFlightVersion = -1;
          inFlightCloudSyncVersion = -1;
          lastSyncedEditVersion = -1;
          const cachedStudent = activeStudentId ? studentsListCache.find(s => s.id === activeStudentId) : null;
          let storedCounselorId = null;
          try {
            storedCounselorId = activeStudentCounselorKey ? (localStorage.getItem(activeStudentCounselorKey) || null) : null;
          } catch (err) {}
          activeStudentCounselorId = activeStudentId
            ? (storedCounselorId || (cachedStudent ? (cachedStudent.counselor_id || null) : null) || (currentUserProfile ? currentUserProfile.id : null))
            : null;
          try {
            activeStudentOriginalName = activeStudentNameKey ? (localStorage.getItem(activeStudentNameKey) || null) : null;
          } catch (err) {}
          const activeStudentUpdatedAtKey = getActiveStudentUpdatedAtStorageKey();
          try {
            activeStudentUpdatedAt = activeStudentUpdatedAtKey ? (localStorage.getItem(activeStudentUpdatedAtKey) || null) : null;
          } catch (err) {}
          if (dirtyKey) {
            try {
              pendingCloudSync = localStorage.getItem(dirtyKey) === '1';
              lastPersistedDirtyCloudKey = dirtyKey;
              lastPersistedDirtyCloudVal = pendingCloudSync;
            } catch (err) {}
          }
          updateActiveStudentBarUI();
          return;
        }

        // ۱.۰. همگام‌سازی شناسه مشاور پرونده فعال در تب دیگر
        if (activeStudentCounselorKey && e.key === activeStudentCounselorKey) {
          activeStudentCounselorId = e.newValue || null;
          return;
        }

        // ۱.۱. همگام‌سازی نام اصلی پرونده فعال در تب دیگر
        if (activeStudentNameKey && e.key === activeStudentNameKey) {
          activeStudentOriginalName = e.newValue || null;
          updateActiveStudentBarUI();
          return;
        }

        // ۱.۲. همگام‌سازی زمان آخرین نسخه همگام‌شده پرونده فعال در تب دیگر
        const activeStudentUpdatedAtKey = getActiveStudentUpdatedAtStorageKey();
        if (activeStudentUpdatedAtKey && e.key === activeStudentUpdatedAtKey) {
          activeStudentUpdatedAt = e.newValue || null;
          return;
        }

        // ۲. همگام‌سازی پرچم تغییرات ابری در تب دیگر
        if (dirtyKey && e.key === dirtyKey) {
          pendingCloudSync = e.newValue === '1';
          lastPersistedDirtyCloudKey = dirtyKey;
          lastPersistedDirtyCloudVal = pendingCloudSync;
          if (!pendingCloudSync && cloudSaveTimeout) {
            clearTimeout(cloudSaveTimeout);
            cloudSaveTimeout = null;
          }
          updateActiveStudentBarUI();
          return;
        }

        // ۳. همگام‌سازی محتوای برنامه مطالعاتی جاری
        if (e.key !== currentKey || !e.newValue) return;
        try {
          const remoteData = JSON.parse(e.newValue);
          if (!isPlainObject(remoteData)) return;

          const prevActiveStudentId = activeStudentId;
          let nextActiveStudentId = activeStudentId;
          if (activeStudentKey) {
            try {
              nextActiveStudentId = localStorage.getItem(activeStudentKey) || null;
            } catch (err) {}
          }

          const localUpdated = appState?.meta?.updatedAt || '';
          const remoteUpdated = remoteData?.meta?.updatedAt || '';
          if (remoteUpdated && localUpdated && nextActiveStudentId === prevActiveStudentId) {
            if (remoteUpdated === localUpdated) return;
            const remoteMs = Date.parse(remoteUpdated);
            const localMs = Date.parse(localUpdated);
            if (Number.isFinite(remoteMs) && Number.isFinite(localMs) && remoteMs < localMs) {
              return;
            }
          }

          cancelPendingSave();

          // بازخوانی همزمان پرونده فعال و پرچم ابری جهت جلوگیری از بازنویسی اشتباه دانش‌آموز دیگر
          if (activeStudentKey) {
            try {
              activeStudentId = nextActiveStudentId;
              const cachedStudent = activeStudentId ? studentsListCache.find(s => s.id === activeStudentId) : null;
              const storedCounselorId = activeStudentCounselorKey ? (localStorage.getItem(activeStudentCounselorKey) || null) : null;
              activeStudentCounselorId = activeStudentId
                ? (storedCounselorId || (cachedStudent ? (cachedStudent.counselor_id || null) : null) || (currentUserProfile ? currentUserProfile.id : null))
                : null;
            } catch (err) {}
          }
          if (activeStudentId !== prevActiveStudentId) {
            deferredSyncConflictKey = '';
            lastKeepaliveEditVersion = -1;
            keepaliveInFlightVersion = -1;
            inFlightCloudSyncVersion = -1;
            lastSyncedEditVersion = -1;
          }
          if (activeStudentNameKey) {
            try { activeStudentOriginalName = localStorage.getItem(activeStudentNameKey) || null; } catch (err) {}
          }
          if (activeStudentUpdatedAtKey) {
            try { activeStudentUpdatedAt = localStorage.getItem(activeStudentUpdatedAtKey) || null; } catch (err) {}
          }
          if (dirtyKey) {
            try {
              pendingCloudSync = localStorage.getItem(dirtyKey) === '1';
              lastPersistedDirtyCloudKey = dirtyKey;
              lastPersistedDirtyCloudVal = pendingCloudSync;
            } catch (err) {}
          }

          if (typeof exitYaldaMode === 'function') {
            exitYaldaMode({ skipVisualUpdate: true });
          }
          if (typeof exitRestMode === 'function') {
            exitRestMode({ skipVisualUpdate: true });
          }
          resetPlannerCopying();
          resetPlannerBudgets();
          resetStudentBudgets();
          resetReportBudgets();
          cachedMeasuredHeights = {};
          try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
          appState = normalizeState(remoteData);
          localEditVersion++;
          // تب مبدأ خودش مسئول همگام‌سازی این ویرایش است؛ از ارسال keepalive تکراری در این تب جلوگیری می‌کنیم
          if (pendingCloudSync) {
            lastKeepaliveEditVersion = localEditVersion;
          }
          renderEditorPanel(true);
          renderPreviewPages();
          updateActiveStudentBarUI();
        } catch (err) {
          console.warn('خطا در همگام‌سازی بین تب‌ها:', err);
        }
      });

      // خروج از حالت کپی با Escape و بازگردانی جای‌گذاری یا پاک‌سازی با Ctrl+Z / Cmd+Z
      window.addEventListener('keydown', (e) => {
        if (!currentAuthSession || (typeof document !== 'undefined' && document.body && document.body.classList.contains('auth-locked'))) {
          return;
        }
        // رهگیری میانبر چاپ مرورگر (Ctrl+P / Cmd+P) و هدایت مستقیم به handlePrintPdf (در نبود دیالوگ باز)
        if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'p' || e.key === 'P' || e.code === 'KeyP')) {
          e.preventDefault();
          const hasBlockingModal = Boolean(
            document.querySelector('#app-confirm-modal-overlay, #admin-reset-pass-modal-overlay, #sync-conflict-modal-overlay, #push-optin-popup-overlay')
          );
          if (!hasBlockingModal) {
            handlePrintPdf();
          }
          return;
        }

        // رهگیری میانبر ذخیره مرورگر (Ctrl+S / Cmd+S) برای ذخیره فوری محلی و همگام‌سازی با سایت
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 's' || e.key === 'S' || e.code === 'KeyS')) {
          e.preventDefault();
          const hasOpenModal = Boolean(
            document.querySelector('#app-confirm-modal-overlay, #admin-reset-pass-modal-overlay, #sync-conflict-modal-overlay') ||
            (document.getElementById('admin-counselors-modal') && !document.getElementById('admin-counselors-modal').classList.contains('hidden'))
          );
          if (!hasOpenModal) {
            cancelPendingSave();
            saveCurrentToLocalStorage(appState);
            saveCurrentPlanAsStudent();
          }
          return;
        }

        // بازگردانی محتوای جای‌گذاری‌شده یا پاک‌شده با Ctrl+Z / Cmd+Z (در تب برنامه و بدون مودال باز)
        const isUndoShortcut = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'z' || e.key === 'Z' || e.code === 'KeyZ');
        const isEscapeKey = e.key === 'Escape';
        if (!isUndoShortcut && !isEscapeKey) return;

        if (isUndoShortcut) {
          if (activeTab !== 'planner' || !lastPlannerUndoAction || isCopyMode || isMultiSelectMode || isYaldaMode || isRestMode) {
            return;
          }
          const activeEl = document.activeElement;
          const isInputFocused = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable);
          if (isInputFocused) return;
          const adminModalEl = document.getElementById('admin-counselors-modal');
          const studentsModalEl = document.getElementById('students-manager-modal');
          const hasOpenModal = Boolean(
            (adminModalEl && !adminModalEl.classList.contains('hidden')) ||
            (studentsModalEl && !studentsModalEl.classList.contains('hidden')) ||
            document.querySelector('#app-confirm-modal-overlay, #admin-reset-pass-modal-overlay, #sync-conflict-modal-overlay')
          );
          if (!hasOpenModal) {
            e.preventDefault();
            undoPlannerAction();
            return;
          }
          return;
        }

        if (isEscapeKey) {
          const mobileMenuPanel = document.getElementById('mobile-header-menu-panel');
          if (mobileMenuPanel && !mobileMenuPanel.classList.contains('hidden')) {
            e.preventDefault();
            setMobileHeaderMenuOpen(false);
            return;
          }

          if (document.querySelector('#app-confirm-modal-overlay, #admin-reset-pass-modal-overlay, #sync-conflict-modal-overlay')) return;

          const adminModalEl = document.getElementById('admin-counselors-modal');
          if (adminModalEl && !adminModalEl.classList.contains('hidden')) {
            e.preventDefault();
            closeAdminCounselorsModal();
            return;
          }

          const studentsModalEl = document.getElementById('students-manager-modal');
          if (studentsModalEl && !studentsModalEl.classList.contains('hidden')) {
            e.preventDefault();
            closeStudentsModal();
            return;
          }

          if (isRestMode) {
            e.preventDefault();
            if (isRestMessageEditorOpen && typeof setRestMessageEditorOpen === 'function') {
              setRestMessageEditorOpen(false);
            } else if (typeof exitRestMode === 'function') {
              exitRestMode();
            }
            return;
          }

          if (isYaldaMode) {
            e.preventDefault();
            if (isYaldaMessageEditorOpen && typeof setYaldaMessageEditorOpen === 'function') {
              setYaldaMessageEditorOpen(false);
            } else if (typeof exitYaldaMode === 'function') {
              exitYaldaMode();
            }
            return;
          }

          if (isCopyMode || isMultiSelectMode) {
            e.preventDefault();
            resetPlannerCopying();
            return;
          }

          if (isPcEditorFullscreen()) {
            e.preventDefault();
            setPcEditorFullscreen(false);
          }
        }
      });

      // خروج از حالت کپی یا یلدا در صورت لمس دکمه یا ژست بازگشت در موبایل (Back gesture / Back button on mobile)
      window.addEventListener('popstate', (e) => {
        if (pendingProgrammaticBacks > 0) {
          pendingProgrammaticBacks--;
          if (isCopyMode && !hasPushedCopyHistory) {
            if (typeof window !== 'undefined' && window.history && typeof window.history.pushState === 'function') {
              try {
                window.history.pushState({ plannerCopyMode: true }, '');
                hasPushedCopyHistory = true;
              } catch (err) {}
            }
          } else if (isYaldaMode && !hasPushedYaldaHistory) {
            if (typeof window !== 'undefined' && window.history && typeof window.history.pushState === 'function') {
              try {
                window.history.pushState({ plannerYaldaMode: true }, '');
                hasPushedYaldaHistory = true;
              } catch (err) {}
            }
          } else if (isRestMode && !hasPushedRestHistory) {
            if (typeof window !== 'undefined' && window.history && typeof window.history.pushState === 'function') {
              try {
                window.history.pushState({ plannerRestMode: true }, '');
                hasPushedRestHistory = true;
              } catch (err) {}
            }
          }
          return;
        }

        if (isRestMode) {
          hasPushedRestHistory = false;
          if (typeof exitRestMode === 'function') {
            exitRestMode();
          }
          return;
        }

        if (isYaldaMode) {
          hasPushedYaldaHistory = false;
          if (typeof exitYaldaMode === 'function') {
            exitYaldaMode();
          }
          return;
        }

        if (isCopyMode || isMultiSelectMode) {
          hasPushedCopyHistory = false;
          resetPlannerCopying();
        }
      });
    }

    // تب‌ها
    const tabToPreviewPage = { cover: 'pdf-page-1', planner: 'pdf-page-2', student: 'pdf-page-3', report: 'pdf-page-4' };
    document.querySelectorAll('.editor-tab-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const tab = e.currentTarget.getAttribute('data-tab');
        if (tab && tab === activeTab && renderedTab === tab) {
          if (tabToPreviewPage[tab] && isPcLayout() && !isPcEditorFullscreen()) {
            jumpToPreviewPage(tabToPreviewPage[tab]);
          }
          return;
        }
        switchTab(tab);
      });
    });

    // ناوبری به صفحات با اسکرول هماهنگ با مقیاس زوم
    document.querySelectorAll('.page-jump-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const pageId = btn.getAttribute('data-page-target') || e.currentTarget?.getAttribute('data-page-target');
        jumpToPreviewPage(pageId);
      });
    });

    // هشدار تنها هنگام جای‌گذاری (Paste) متن طولانی‌تر از حد مجاز در فیلدهای ویرایشگر
    const editorPanel = document.getElementById('editor-content-panel');
    if (editorPanel) {
      editorPanel.addEventListener('paste', (e) => {
        const target = e.target;
        if (isHighlightEditableElement(target)) return;
        const info = getInputMaxLengthInfo(target);
        if (!info || target.readOnly || target.disabled) return;
        const clipText = e.clipboardData && typeof e.clipboardData.getData === 'function'
          ? (e.clipboardData.getData('text/plain') || e.clipboardData.getData('text') || '')
          : '';
        if (!clipText) return;
        const normalizedPaste = clipText.replace(/\r\n?/g, '\n');
        const currentVal = typeof target.value === 'string' ? target.value : '';
        const hasSelection = typeof target.selectionStart === 'number' && typeof target.selectionEnd === 'number';
        const selectedLen = hasSelection ? Math.max(0, target.selectionEnd - target.selectionStart) : 0;
        const projectedLen = currentVal.length - selectedLen + normalizedPaste.length;
        if (projectedLen > info.maxLen) {
          lastPasteCheckEl = target;
          lastPasteCheckAt = Date.now();
          showFieldLengthToast(info.label, info.maxLen, true, target);
        }
      });

      editorPanel.addEventListener('beforeinput', (e) => {
        const target = e.target;
        if (isHighlightEditableElement(target)) return;
        const info = getInputMaxLengthInfo(target);
        if (!info || target.readOnly || target.disabled) return;
        const inputType = e.inputType || '';
        if (inputType !== 'insertFromPaste') return;
        if (target === lastPasteCheckEl && (Date.now() - lastPasteCheckAt) < 100) {
          return;
        }

        let insertText = '';
        if (typeof e.data === 'string') {
          insertText = e.data;
        } else if (e.dataTransfer && typeof e.dataTransfer.getData === 'function') {
          insertText = e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('text') || '';
        }
        const normalizedInsert = insertText.replace(/\r\n?/g, '\n');
        if (!normalizedInsert) return;

        const currentVal = typeof target.value === 'string' ? target.value : '';
        const hasSelection = typeof target.selectionStart === 'number' && typeof target.selectionEnd === 'number';
        const selectedLen = hasSelection ? Math.max(0, target.selectionEnd - target.selectionStart) : 0;
        const projectedLen = currentVal.length - selectedLen + normalizedInsert.length;
        if (projectedLen > info.maxLen) {
          showFieldLengthToast(info.label, info.maxLen, true, target);
        }
      });
    }
  }
