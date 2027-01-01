  function initApp({ deferInitialRender = false } = {}) {
    updateAppVersionBadge();
    syncEditorThemeUI(editorTheme);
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
      resetPlannerCopying(false, { preserveCrossStudent: true });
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

      // Re-verify A4 overflow after web fonts finish loading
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
          if (checkAndFixAllDomOverflow({ skipZoom: true, onlyUnverified: true })) {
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
    bindSystemThemeListeners();
    syncEditorThemeUI(editorTheme);
    document.getElementById('btn-new-plan')?.addEventListener('click', handleNewPlan);
    const desktopThemeSwitcher = document.getElementById('desktop-editor-theme-switcher');
    desktopThemeSwitcher?.addEventListener('click', (e) => {
      const themeBtn = e.target && typeof e.target.closest === 'function'
        ? e.target.closest('[data-editor-theme-mode]')
        : null;
      if (!themeBtn) return;
      const mode = normalizeEditorTheme(themeBtn.getAttribute('data-editor-theme-mode'));
      if (mode) setEditorTheme(mode);
    });
    desktopThemeSwitcher?.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const idx = EDITOR_THEME_MODES.indexOf(editorTheme);
      if (idx < 0) return;
      e.preventDefault();
      // RTL order: right-to-left is light (0) -> comfort (1) -> dark (2)
      const delta = e.key === 'ArrowLeft' ? 1 : -1;
      const nextMode = EDITOR_THEME_MODES[(idx + delta + EDITOR_THEME_MODES.length) % EDITOR_THEME_MODES.length];
      setEditorTheme(nextMode);
      document.getElementById(`desktop-theme-${nextMode}`)?.focus();
    });
    document.getElementById('btn-logout')?.addEventListener('click', handleLogout);
    document.getElementById('btn-load-sample')?.addEventListener('click', handleLoadSample);
    document.getElementById('btn-export-json')?.addEventListener('click', handleExportJson);
    document.getElementById('btn-import-json')?.addEventListener('click', () => {
      document.getElementById('file-input-json')?.click();
    });
    document.getElementById('file-input-json')?.addEventListener('change', handleImportJson);

    document.getElementById('btn-print-pdf')?.addEventListener('click', handlePrintPdf);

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

    setupPinchZoom();

    document.getElementById('mobile-tab-editor')?.addEventListener('click', () => setMobileView('editor'));
    document.getElementById('mobile-tab-preview')?.addEventListener('click', () => setMobileView('preview'));
    document.getElementById('btn-preview-back-editor')?.addEventListener('click', () => setMobileView('editor'));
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
      const themeBtn = e.target && typeof e.target.closest === 'function'
        ? e.target.closest('[data-mobile-theme-mode]')
        : null;
      if (themeBtn) {
        const mode = normalizeEditorTheme(themeBtn.getAttribute('data-mobile-theme-mode'));
        if (mode) {
          setEditorTheme(mode);
        }
        return;
      }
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

      // Flush via keepalive on pagehide/visibilitychange for mobile reliability
      const handleLifecycleFlush = () => {
        flushPendingSave({ forUnload: true });
      };

      window.addEventListener('beforeunload', (e) => {
        const res = flushPendingSave({ forUnload: true });
        const hasUnsavedRename = Boolean(currentAuthSession && activeStudentId && hasActiveStudentNameChanged());
        const savedSafelyOffline = Boolean(
          isEffectivelyOffline() ||
          (res && (res.reason === 'offline' || res.reason === 'offlineLocal'))
        );
        const hasUnflushableCloudChanges = Boolean(
          currentAuthSession && activeStudentId && pendingCloudSync && (!res || !res.sent) && !savedSafelyOffline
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

      // Cross-tab localStorage sync
      window.addEventListener('storage', (e) => {
        if (handleThemeStorageEvent(e)) return;
        if (!currentAuthSession || (typeof document !== 'undefined' && document.body && document.body.classList.contains('auth-locked'))) {
          return;
        }
        const currentKey = getScopedStorageKey(STORAGE_KEY_CURRENT);
        const activeStudentKey = getActiveStudentStorageKey();
        const activeStudentNameKey = getActiveStudentNameStorageKey();
        const activeStudentCounselorKey = getActiveStudentCounselorStorageKey();
        const dirtyKey = getDirtyCloudStorageKey();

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

        if (activeStudentCounselorKey && e.key === activeStudentCounselorKey) {
          activeStudentCounselorId = e.newValue || null;
          return;
        }

        if (activeStudentNameKey && e.key === activeStudentNameKey) {
          activeStudentOriginalName = e.newValue || null;
          updateActiveStudentBarUI();
          return;
        }

        const activeStudentUpdatedAtKey = getActiveStudentUpdatedAtStorageKey();
        if (activeStudentUpdatedAtKey && e.key === activeStudentUpdatedAtKey) {
          activeStudentUpdatedAt = e.newValue || null;
          return;
        }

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

          if (typeof exitRestMode === 'function') {
            exitRestMode({ skipVisualUpdate: true });
          }
          resetPlannerCopying(false, { preserveCrossStudent: true });
          resetPlannerBudgets();
          resetStudentBudgets();
          resetReportBudgets();
          cachedMeasuredHeights = {};
          try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
          appState = normalizeState(remoteData);
          localEditVersion++;
          // Source tab handles syncing its own edit; prevent duplicate keepalive here
          if (pendingCloudSync) {
            lastKeepaliveEditVersion = localEditVersion;
          }
          if (isCrossStudentPasteMode() && activeTab === 'planner') {
            enterCopyMode({ crossStudent: true });
          }
          renderEditorPanel(true);
          renderPreviewPages();
          updateActiveStudentBarUI();
        } catch (err) {
          console.warn('خطا در همگام‌سازی بین تب‌ها:', err);
        }
      });

      window.addEventListener('keydown', (e) => {
        if (!currentAuthSession || (typeof document !== 'undefined' && document.body && document.body.classList.contains('auth-locked'))) {
          return;
        }
        if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'p' || e.key === 'P' || e.code === 'KeyP')) {
          e.preventDefault();
          const hasBlockingModal = Boolean(
            document.querySelector('#app-confirm-modal-overlay, #admin-reset-pass-modal-overlay, #sync-conflict-modal-overlay, #push-optin-popup-overlay, #batch-pdf-modal-overlay')
          );
          if (!hasBlockingModal) {
            handlePrintPdf();
          }
          return;
        }

        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 's' || e.key === 'S' || e.code === 'KeyS')) {
          e.preventDefault();
          const hasOpenModal = Boolean(
            document.querySelector('#app-confirm-modal-overlay, #admin-reset-pass-modal-overlay, #sync-conflict-modal-overlay, #batch-pdf-modal-overlay') ||
            (document.getElementById('admin-counselors-modal') && !document.getElementById('admin-counselors-modal').classList.contains('hidden'))
          );
          if (!hasOpenModal) {
            cancelPendingSave();
            saveCurrentToLocalStorage(appState);
            saveCurrentPlanAsStudent();
          }
          return;
        }

        const isUndoShortcut = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'z' || e.key === 'Z' || e.code === 'KeyZ');
        const isEscapeKey = e.key === 'Escape';
        if (!isUndoShortcut && !isEscapeKey) return;

        if (isUndoShortcut) {
          const canUndoReportOnly = activeTab === 'report' && lastPlannerUndoAction?.type === 'ai-report-only';
          if ((activeTab !== 'planner' && !canUndoReportOnly) || !lastPlannerUndoAction || isCopyMode || isMultiSelectMode || isRestMode) {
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
            document.querySelector('#app-confirm-modal-overlay, #admin-reset-pass-modal-overlay, #sync-conflict-modal-overlay, #batch-pdf-modal-overlay, #planner-ai-modal-overlay')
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

          if (document.getElementById('batch-pdf-modal-overlay')) {
            e.preventDefault();
            if (typeof isBatchPdfGenerating !== 'undefined' && !isBatchPdfGenerating && typeof closeBatchPdfModal === 'function') {
              closeBatchPdfModal();
            }
            return;
          }

          const adminModalEl = document.getElementById('admin-counselors-modal');
          if (adminModalEl && !adminModalEl.classList.contains('hidden')) {
            e.preventDefault();
            closeAdminCounselorsModal();
            return;
          }

          const studentsModalEl = document.getElementById('students-manager-modal');
          if (studentsModalEl && !studentsModalEl.classList.contains('hidden')) {
            e.preventDefault();
            if (typeof isStudentsBatchSelectMode !== 'undefined' && isStudentsBatchSelectMode && typeof setStudentsBatchSelectMode === 'function') {
              setStudentsBatchSelectMode(false, { clearSelection: true });
            } else {
              closeStudentsModal();
            }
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

      // Exit copy/rest mode on mobile hardware back gesture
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

        if (isCopyMode || isMultiSelectMode) {
          hasPushedCopyHistory = false;
          resetPlannerCopying();
        }
      });
    }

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

    document.querySelectorAll('.page-jump-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const pageId = btn.getAttribute('data-page-target') || e.currentTarget?.getAttribute('data-page-target');
        jumpToPreviewPage(pageId);
      });
    });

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
