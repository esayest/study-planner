  function patchPreviewPage(pageKey) {
    pendingPatchPages.delete(pageKey);
    invalidateOverflowVerification(pageKey);
    invalidatePreviewDomCache(pageKey);
    if (pageKey === 'planner') {
      pendingDirectPlannerDays.clear();
      pendingPlannerHeaderOverflowCheck = false;
    } else if (pageKey === 'student') {
      pendingDirectStudentOverflowCheck = false;
      cancelPendingStudentNotesDirectPatch();
    } else if (pageKey === 'report') {
      pendingDirectReportRows.forEach(tr => {
        if (tr) delete tr._prevDirectRowH;
      });
      pendingDirectReportRows.clear();
    }
    if (pendingPatchPages.size === 0 && !pendingPlannerHeaderOverflowCheck && !pendingDirectStudentOverflowCheck && !pendingStudentNotesDirectPatch && pendingDirectPlannerDays.size === 0 && pendingDirectReportRows.size === 0) {
      cancelScheduledPagePatch();
    }

    // Defer A4 DOM rebuild until visible when preview is hidden
    if (isPreviewDomHidden()) {
      previewIsDirty = true;
      if (pageKey === 'student') {
        updateDossierNotesCounter();
      }
      return;
    }

    const container = document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelectorAll !== 'function') return;

    if (!container.querySelector('.a4-page')) {
      renderPreviewPages();
      return;
    }

    let newHtml = '';
    let selector = '';

    switch (pageKey) {
      case 'cover':
        newHtml = renderCoverPreviewPage(appState);
        selector = '.page-cover';
        break;
      case 'planner':
        newHtml = renderPlannerPreviewPage(appState);
        selector = '.page-planner';
        break;
      case 'student':
        newHtml = renderStudentPreviewPage(appState);
        selector = '.page-student';
        break;
      case 'report':
        newHtml = renderReportPreviewPage(appState);
        selector = '.page-report';
        break;
      default:
        renderPreviewPages();
        return;
    }

    const existingPages = Array.from(container.querySelectorAll(selector));
    const temp = document.createElement('div');
    temp.innerHTML = newHtml;
    const newPages = Array.from(temp.children);

    if (existingPages.length === 0) {
      if (newPages.length === 0) return;
      renderPreviewPages();
      return;
    }

    if (newPages.length === 0) {
      if (pageKey !== 'report') return;
      existingPages.forEach(el => el.remove());
    } else {
      const firstExisting = existingPages[0];
      newPages.forEach(newPage => {
        container.insertBefore(newPage, firstExisting);
      });
      existingPages.forEach(el => el.remove());
    }

    let overflowChangedDom = false;
    if (pageKey === 'planner') {
      overflowChangedDom = checkAndFixPlannerDomOverflow(0, null, null, true);
    } else if (pageKey === 'student') {
      overflowChangedDom = checkAndFixStudentDomOverflow(0, null, true);
    } else if (pageKey === 'report') {
      overflowChangedDom = checkAndFixReportDomOverflow(0, true);
    }

    if (isPreviewDomHidden()) {
      previewIsDirty = true;
    }

    const currentPages = Array.from(container.querySelectorAll(selector));
    if (overflowChangedDom || newPages.length !== existingPages.length || currentPages.length !== existingPages.length) {
      setZoom(currentZoom);
    }
    if (pageKey === 'student') {
      updateDossierNotesCounter();
    }
  }

  function requestPagePatch(pageKey, options = {}) {
    pendingPatchPages.add(pageKey);

    if (isPreviewHiddenForUpdates()) {
      previewIsDirty = true;
      cancelScheduledPagePatch();
      return;
    }

    const immediate = Boolean(options && options.immediate);
    const delayMs = (options && typeof options.delay === 'number') ? options.delay : DEFAULT_PATCH_THROTTLE_MS;

    const scheduleRafFlush = () => {
      if (patchRafId) return;
      const executeBatch = () => {
        patchRafId = null;
        patchBurstDeadline = 0;
        if (patchDebounceTimer) {
          clearTimeout(patchDebounceTimer);
          patchDebounceTimer = null;
        }
        if (pendingPatchPages.size === 0) return;
        const pagesToPatch = Array.from(pendingPatchPages);
        pendingPatchPages.clear();
        for (const key of pagesToPatch) {
          patchPreviewPage(key);
        }
      };
      if (typeof requestAnimationFrame === 'function') {
        patchRafId = requestAnimationFrame(executeBatch);
      } else {
        patchRafId = setTimeout(executeBatch, 16);
      }
    };

    if (immediate || delayMs <= 0) {
      if (patchDebounceTimer) {
        clearTimeout(patchDebounceTimer);
        patchDebounceTimer = null;
      }
      patchBurstDeadline = 0;
      scheduleRafFlush();
      return;
    }

    // Throttled debounce so continuous typing still updates preview periodically
    const now = Date.now();
    if (!patchBurstDeadline) {
      patchBurstDeadline = now + delayMs;
    }
    const remainingMs = Math.max(0, patchBurstDeadline - now);
    if (remainingMs === 0) {
      if (patchDebounceTimer) {
        clearTimeout(patchDebounceTimer);
        patchDebounceTimer = null;
      }
      patchBurstDeadline = 0;
      scheduleRafFlush();
      return;
    }

    if (patchDebounceTimer) {
      clearTimeout(patchDebounceTimer);
    }
    patchDebounceTimer = setTimeout(() => {
      patchDebounceTimer = null;
      patchBurstDeadline = 0;
      scheduleRafFlush();
    }, remainingMs);
  }

  function renderPreviewPages() {
    cancelScheduledPagePatch();
    invalidateOverflowVerification();
    invalidatePreviewDomCache();
    previewIsDirty = false;
    pendingPatchPages.clear();
    const container = document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelectorAll !== 'function') return;

    const themeName = normalizeThemeName(appState.meta && appState.meta.theme);
    syncHighlightThemeAttribute(themeName);
    container.setAttribute('data-theme', themeName);
    container.classList.remove('theme-navy', 'theme-pink', 'theme-autumn', 'theme-winter');
    container.classList.add(`theme-${themeName}`);

    if (isPreviewDomHidden()) {
      previewIsDirty = true;
      return;
    }

    container.innerHTML = `
      ${renderCoverPreviewPage(appState)}
      ${renderPlannerPreviewPage(appState)}
      ${renderStudentPreviewPage(appState)}
      ${renderReportPreviewPage(appState)}
    `;
    checkAndFixAllDomOverflow({ skipZoom: true });
    setZoom(currentZoom);
  }

