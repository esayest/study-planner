  let appState = null;
  let activeTab = 'cover';
  let mobileView = 'editor';
  let pcEditorFullscreen = false;
  let editorDarkMode = false;

  function getSystemPrefersDark() {
    try {
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
        if (darkQuery && darkQuery.matches) return true;
        const lightQuery = window.matchMedia('(prefers-color-scheme: light)');
        if (lightQuery && lightQuery.matches) return false;
      }
    } catch (e) {}
    return false;
  }

  function readSavedThemePreference() {
    try {
      if (typeof localStorage === 'undefined') return null;
      const val = localStorage.getItem(STORAGE_KEY_EDITOR_DARK_MODE);
      if (val === 'dark' || val === 'light') return val;
    } catch (e) {}
    return null;
  }

  function readSavedEditorDarkMode() {
    const saved = readSavedThemePreference();
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return getSystemPrefersDark();
  }

  function syncThemeSurfaceClasses(enabled = editorDarkMode) {
    if (typeof document === 'undefined') return;
    const isDark = Boolean(enabled);
    const isLight = !isDark;
    const isLocked = Boolean(document.body && document.body.classList && document.body.classList.contains('auth-locked'));
    const overlay = document.getElementById('auth-login-overlay');
    const metaThemeColor = typeof document.querySelector === 'function'
      ? document.querySelector('meta[name="theme-color"]')
      : null;

    if (overlay && overlay.classList) {
      overlay.classList.toggle('auth-light', isLight);
    }
    if (document.body && document.body.classList) {
      document.body.classList.toggle('auth-light', isLocked && isLight);
    }
    if (document.documentElement && document.documentElement.classList) {
      document.documentElement.classList.toggle('auth-locked', isLocked);
      document.documentElement.classList.toggle('auth-locked-light', isLocked && isLight);
    }
    if (metaThemeColor && typeof metaThemeColor.setAttribute === 'function') {
      metaThemeColor.setAttribute('content', (isLocked && isLight) ? '#f1f5f9' : '#0f172a');
    }
  }

  function syncEditorDarkModeUI(enabled = editorDarkMode) {
    const next = Boolean(enabled);
    if (typeof document === 'undefined') return;
    if (document.documentElement) {
      if (document.documentElement.classList) {
        document.documentElement.classList.toggle('editor-dark', next);
      }
      if (typeof document.documentElement.setAttribute === 'function') {
        document.documentElement.setAttribute('data-editor-theme', next ? 'dark' : 'light');
      }
    }
    if (document.body && document.body.classList) {
      document.body.classList.toggle('editor-dark', next);
    }
    const darkStylesEl = typeof document.getElementById === 'function' ? document.getElementById('editor-dark-mode-styles') : null;
    if (darkStylesEl) {
      darkStylesEl.disabled = !next;
      if (typeof darkStylesEl.setAttribute === 'function') {
        darkStylesEl.setAttribute('media', next ? 'screen' : 'not all');
      } else {
        darkStylesEl.media = next ? 'screen' : 'not all';
      }
    }
    syncThemeSurfaceClasses(next);

    const pcBtn = document.getElementById('btn-editor-dark-mode');
    if (pcBtn) {
      pcBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
      pcBtn.setAttribute('title', next ? 'حالت روشن' : 'حالت تاریک');
      pcBtn.setAttribute('aria-label', next ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک');
      if (pcBtn.classList) {
        pcBtn.classList.toggle('border-amber-400/40', next);
        pcBtn.classList.toggle('hover:border-amber-400/60', next);
        pcBtn.classList.toggle('border-slate-700', !next);
        pcBtn.classList.toggle('hover:border-slate-600', !next);
        pcBtn.classList.toggle('text-amber-300', next);
        pcBtn.classList.toggle('text-slate-300', !next);
      }
    }
    const pcMoon = document.getElementById('icon-editor-theme-moon');
    const pcSun = document.getElementById('icon-editor-theme-sun');
    if (pcMoon && pcMoon.classList) pcMoon.classList.toggle('hidden', next);
    if (pcSun && pcSun.classList) pcSun.classList.toggle('hidden', !next);

    const mobileThemeGroup = document.getElementById('mobile-menu-editor-dark-mode');
    const mobileLightBtn = document.getElementById('mobile-menu-theme-light');
    const mobileDarkBtn = document.getElementById('mobile-menu-theme-dark');
    if (mobileThemeGroup && mobileThemeGroup.classList) {
      mobileThemeGroup.classList.toggle('is-dark', next);
    }
    if (mobileLightBtn) {
      mobileLightBtn.setAttribute('aria-checked', next ? 'false' : 'true');
      if (mobileLightBtn.classList) mobileLightBtn.classList.toggle('is-selected', !next);
    }
    if (mobileDarkBtn) {
      mobileDarkBtn.setAttribute('aria-checked', next ? 'true' : 'false');
      if (mobileDarkBtn.classList) mobileDarkBtn.classList.toggle('is-selected', next);
    }
  }

  function setEditorDarkMode(enabled, { persist = true } = {}) {
    const next = Boolean(enabled);
    editorDarkMode = next;
    if (persist) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(STORAGE_KEY_EDITOR_DARK_MODE, next ? 'dark' : 'light');
        }
      } catch (e) {}
    }
    syncEditorDarkModeUI(next);
    return next;
  }

  function toggleEditorDarkMode() {
    return setEditorDarkMode(!editorDarkMode);
  }

  function isEditorDarkMode() {
    return editorDarkMode;
  }

  function handleSystemColorSchemeChange() {
    if (readSavedThemePreference() !== null) return;
    setEditorDarkMode(getSystemPrefersDark(), { persist: false });
  }

  function handleThemeStorageEvent(e) {
    if (!e || (e.key !== STORAGE_KEY_EDITOR_DARK_MODE && e.key !== null)) return false;
    const nextDark = e.key === null
      ? readSavedEditorDarkMode()
      : (e.newValue === 'dark' ? true : (e.newValue === 'light' ? false : getSystemPrefersDark()));
    setEditorDarkMode(nextDark, { persist: false });
    return e.key === STORAGE_KEY_EDITOR_DARK_MODE;
  }

  let boundDarkMediaQuery = null;
  function bindSystemThemeListeners() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    try {
      const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
      if (!darkQuery) return;
      if (boundDarkMediaQuery) {
        if (typeof boundDarkMediaQuery.removeEventListener === 'function') {
          boundDarkMediaQuery.removeEventListener('change', handleSystemColorSchemeChange);
        } else if (typeof boundDarkMediaQuery.removeListener === 'function') {
          boundDarkMediaQuery.removeListener(handleSystemColorSchemeChange);
        }
      }
      boundDarkMediaQuery = darkQuery;
      if (typeof darkQuery.addEventListener === 'function') {
        darkQuery.addEventListener('change', handleSystemColorSchemeChange);
      } else if (typeof darkQuery.addListener === 'function') {
        darkQuery.addListener(handleSystemColorSchemeChange);
      }
    } catch (e) {}
  }

  // Apply saved preference or device/browser color scheme immediately to avoid theme flash
  setEditorDarkMode(readSavedEditorDarkMode(), { persist: false });
  let pendingFullscreenPreviewTab = null;
  let currentZoom = 0.68;
  let isZoomManuallyLocked = false;
  let cachedMeasuredHeights = {};
  let isCopyMode = false;
  let isMultiSelectMode = false;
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

  function enterCopyMode(options = {}) {
    const isCrossStudent = Boolean(options && options.crossStudent);
    if (isRestMode && typeof exitRestMode === 'function') {
      exitRestMode({ skipVisualUpdate: true });
    }
    if (!isCopyMode) {
      isCopyMode = true;
      isMultiSelectMode = !isCrossStudent;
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
    } else {
      isMultiSelectMode = !isCrossStudent;
    }
  }
  let selectedParts = new Set();
  let lastSelectedCoord = null;
  let partClipboard = null;
  let lastActivePlannerInput = null;
  const mobileUndoFields = new Set();
  let lastTrackedMobileUndoField = null;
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
    if (!field || field.disabled || field.readOnly) return null;
    const isHl = isHighlightEditableElement(field);
    if (isHl && field.getAttribute('contenteditable') !== 'true') return null;
    const history = isHl ? highlightFieldHistory.get(field) : textInputHistory.get(field);
    if (!history || history.isComposing || history.undoStack.length === 0) return null;
    const panel = document.getElementById('editor-content-panel');
    if (!panel?.contains(field)) return null;
    return { type: 'field', field };
  }

  function getMobileUndoAction() {
    if (typeof document === 'undefined' || document.body?.classList.contains('auth-locked') || isCopyMode || isMultiSelectMode || isRestMode) return null;
    // Restore cleared cells together; otherwise match Ctrl+Z in the focused field first.
    const focusedField = findHighlightEditableForNode(document.activeElement) || document.activeElement;
    const focusedHistory = highlightFieldHistory.get(focusedField) || textInputHistory.get(focusedField);
    if (focusedHistory?.isComposing) return null;
    if (
      (activeTab === 'planner' && (lastPlannerUndoAction?.type === 'clear' || lastPlannerUndoAction?.type === 'rest-remove' || lastPlannerUndoAction?.type === 'ai-generate' || lastPlannerUndoAction?.type === 'ai-report-only')) ||
      (activeTab === 'report' && lastPlannerUndoAction?.type === 'ai-report-only')
    ) {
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
    if (field && field !== lastTrackedMobileUndoField) {
      if (document.getElementById('editor-content-panel')?.contains(field)) {
        if (isHighlightEditableElement(field) || textInputHistory.has(field)) {
          mobileUndoFields.delete(field);
          mobileUndoFields.add(field);
          lastTrackedMobileUndoField = field;
        }
      }
    }
    if (!isMobileLayout()) return;
    const button = document.getElementById('btn-mobile-undo');
    if (button) {
      const nextDisabled = !getMobileUndoAction();
      if (button.disabled !== nextDisabled) button.disabled = nextDisabled;
    }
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
          if (!isPcEditorFullscreen() && isPcLayout() && checkAndFixAllDomOverflow({ skipZoom: true, onlyUnverified: true })) {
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

        const runMobilePreviewOverflowCheck = () => {
          if (mobileView !== 'preview') return;
          if (checkAndFixAllDomOverflow({ skipZoom: true, onlyUnverified: true })) {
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

