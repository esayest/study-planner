  function updateDesktopRestSetupChip() {
    if (typeof document === 'undefined') return;
    const chip = document.getElementById('btn-desktop-rest-mode');
    if (!chip) return;
    const restCount = countActiveRestParts(appState && appState.planner);
    const active = Boolean(isRestMode);
    chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    chip.className = active
      ? 'hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-teal-600 bg-teal-700 text-white shadow-xs transition cursor-pointer select-none shrink-0 text-[11px] font-bold leading-none active:scale-95'
      : (restCount > 0
          ? 'hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-teal-300 bg-teal-50/90 text-teal-900 hover:bg-teal-100/90 transition cursor-pointer select-none shrink-0 text-[11px] font-bold leading-none active:scale-95'
          : 'hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-teal-300 hover:bg-teal-50/70 hover:text-teal-900 transition cursor-pointer select-none shrink-0 text-[11px] font-bold leading-none active:scale-95');
    const countBadge = chip.querySelector('.desktop-rest-count-badge');
    if (countBadge) {
      if (restCount > 0) {
        countBadge.textContent = toPersianDigits(restCount);
        countBadge.classList.remove('hidden');
      } else {
        countBadge.textContent = '';
        countBadge.classList.add('hidden');
      }
    }
  }

  function syncMobileRestPopoverUI() {
    if (typeof document === 'undefined') return;
    const popover = document.getElementById('mobile-rest-message-popover');
    const textBtn = document.getElementById('btn-mobile-rest-text');
    const shouldShow = Boolean(
      isRestMode &&
      isRestMessageEditorOpen &&
      activeTab === 'planner'
    );
    if (textBtn) {
      textBtn.setAttribute('aria-expanded', shouldShow ? 'true' : 'false');
    }
    if (!popover) return;
    popover.classList.toggle('hidden', !shouldShow);
    if (!shouldShow) return;

    const msg = getPlannerRestMessage(appState && appState.planner);
    const titleInput = document.getElementById('mobile-rest-title-input');
    const subtitleInput = document.getElementById('mobile-rest-subtitle-input');
    if (titleInput && document.activeElement !== titleInput && titleInput.value !== msg.title) {
      titleInput.value = msg.title;
    }
    if (subtitleInput && document.activeElement !== subtitleInput && subtitleInput.value !== msg.subtitle) {
      subtitleInput.value = msg.subtitle;
    }
    popover.querySelectorAll('.btn-rest-preset').forEach(btn => {
      const pid = btn.getAttribute('data-rest-preset');
      const preset = REST_MESSAGE_PRESETS.find(p => p.id === pid);
      const isMatch = Boolean(preset && preset.title === msg.title && preset.subtitle === msg.subtitle);
      btn.classList.toggle('bg-teal-600', isMatch);
      btn.classList.toggle('border-teal-300', isMatch);
      btn.classList.toggle('bg-teal-900/60', !isMatch);
    });
  }

  function updateMobileRestControls() {
    if (typeof document === 'undefined') return;
    const bar = document.getElementById('mobile-view-toggle-bar');
    const isPlannerTab = Boolean(activeTab === 'planner');
    const restAvailable = Boolean(isPlannerTab && isSpecialPartEnabledInToolbar('rest'));
    const restActive = Boolean(isPlannerTab && isRestMode);
    if (bar) {
      bar.setAttribute('data-rest-available', String(restAvailable));
      bar.setAttribute('data-rest-mode', String(restActive));
    }
    const counter = document.getElementById('mobile-rest-count');
    if (counter && isPlannerTab) {
      const count = countActiveRestParts(appState && appState.planner);
      const label = count > 0 ? `${toPersianDigits(count)} پارت استراحت` : 'انتخاب استراحت';
      if (counter.textContent !== label) counter.textContent = label;
    }
    syncMobileRestPopoverUI();
  }

  function enterRestMode() {
    if (activeTab !== 'planner') return false;
    if (isCopyMode || isMultiSelectMode) {
      resetPlannerCopying(true);
    }
    if (!isRestMode) {
      isRestMode = true;
      lastRestCoord = null;
      lastPlannerUndoAction = null;
      if (typeof window !== 'undefined' && window.history && typeof window.history.pushState === 'function') {
        if (pendingProgrammaticBacks === 0) {
          try {
            window.history.pushState({ plannerRestMode: true }, '');
            hasPushedRestHistory = true;
          } catch (e) {}
        } else {
          hasPushedRestHistory = false;
        }
      }
    }
    if (typeof document !== 'undefined') {
      updatePlannerInteractionModeVisuals();
      updateMobileRestControls();
      updateDesktopRestSetupChip();
    }
    return true;
  }

  function exitRestMode({ skipVisualUpdate = false } = {}) {
    const wasActive = Boolean(isRestMode || isRestMessageEditorOpen);
    isRestMode = false;
    isRestMessageEditorOpen = false;
    lastRestCoord = null;
    if (hasPushedRestHistory) {
      hasPushedRestHistory = false;
      silentHistoryBack();
    }
    if (typeof document !== 'undefined') {
      if (wasActive && !skipVisualUpdate) {
        updatePlannerInteractionModeVisuals();
        updateDesktopRestSetupChip();
      }
      updateMobileRestControls();
    }
    return wasActive;
  }

  function setRestMessageEditorOpen(open) {
    isRestMessageEditorOpen = Boolean(open) && isRestMode;
    syncMobileRestPopoverUI();
    updateClipboardBar();
    return isRestMessageEditorOpen;
  }

  function applyPlannerRestMessage({ title, subtitle } = {}, { source = '' } = {}) {
    if (!appState || !appState.planner) return false;
    setPlannerRestMessage(appState, { title, subtitle });
    const msg = getPlannerRestMessage(appState.planner);

    const rowCount = appState.planner.rowCount || 6;
    if (cachedMeasuredHeights[rowCount]) {
      const orderedDays = getOrderedDays(appState.planner.startDay || 'sat', appState.planner.dayCount || 7);
      orderedDays.forEach(d => {
        for (let r = 0; r < rowCount; r++) {
          if (getPlannerCellSpecialType(appState.planner.blocks?.[r]?.[d.key]) === 'rest') {
            delete cachedMeasuredHeights[rowCount][d.key];
            break;
          }
        }
      });
    }
    resetPlannerBudgets();

    if (typeof document !== 'undefined') {
      document.querySelectorAll('.planner-rest-editor-title').forEach(el => {
        el.textContent = toPersianDigits(msg.title);
      });
      if (source !== 'mobile') {
        const mobTitle = document.getElementById('mobile-rest-title-input');
        const mobSub = document.getElementById('mobile-rest-subtitle-input');
        if (mobTitle && mobTitle.value !== msg.title) mobTitle.value = msg.title;
        if (mobSub && mobSub.value !== msg.subtitle) mobSub.value = msg.subtitle;
        syncMobileRestPopoverUI();
      }
      if (source !== 'desktop') {
        const deskTitle = document.getElementById('desktop-rest-title-input');
        const deskSub = document.getElementById('desktop-rest-subtitle-input');
        if (deskTitle && deskTitle.value !== msg.title) deskTitle.value = msg.title;
        if (deskSub && deskSub.value !== msg.subtitle) deskSub.value = msg.subtitle;
      }
      document.querySelectorAll('.btn-desktop-rest-preset').forEach(btn => {
        const pid = btn.getAttribute('data-rest-preset');
        const preset = REST_MESSAGE_PRESETS.find(p => p.id === pid);
        const isActive = Boolean(preset && preset.title === msg.title && preset.subtitle === msg.subtitle);
        btn.className = `btn-desktop-rest-preset px-2.5 py-0.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${isActive ? 'bg-teal-700 text-white border-teal-800 shadow-2xs' : 'bg-white hover:bg-teal-100 text-teal-800 border-teal-200'}`;
      });
      if (source === 'preset') {
        updateClipboardBar();
        syncMobileRestPopoverUI();
      }
    }

    patchPreviewPage('planner');
    debouncedSaveToLocalStorage(appState);
    return true;
  }

  function togglePlannerCellRest(dayKey, partIdx, isShift = false) {
    if (!appState || !appState.planner) return false;
    const rowCount = appState.planner.rowCount || 6;
    const orderedDays = getOrderedDays(appState.planner.startDay || 'sat', appState.planner.dayCount || 7);
    const dayIdx = orderedDays.findIndex(d => d.key === dayKey);
    if (dayIdx === -1 || !Number.isInteger(partIdx) || partIdx < 0 || partIdx >= rowCount) return false;

    const clickedCell = appState.planner.blocks?.[partIdx]?.[dayKey];
    const touchedDays = new Set();
    const changedCoords = [];
    let appliedState = getPlannerCellSpecialType(clickedCell) !== 'rest';
    let anyChanged = false;

    if (isShift && lastRestCoord) {
      appliedState = typeof lastRestCoord.appliedState === 'boolean'
        ? lastRestCoord.appliedState
        : (getPlannerCellSpecialType(clickedCell) !== 'rest');
      const minDay = Math.min(lastRestCoord.dayIndex, dayIdx);
      const maxDay = Math.max(lastRestCoord.dayIndex, dayIdx);
      const minRow = Math.min(lastRestCoord.rowIndex, partIdx);
      const maxRow = Math.max(lastRestCoord.rowIndex, partIdx);
      for (let d = minDay; d <= maxDay; d++) {
        const dKey = orderedDays[d].key;
        for (let r = minRow; r <= maxRow; r++) {
          if (setPlannerCellRest(appState, dKey, r, appliedState)) {
            anyChanged = true;
            touchedDays.add(dKey);
            changedCoords.push({ dayKey: dKey, r });
          }
        }
      }
    } else {
      if (setPlannerCellRest(appState, dayKey, partIdx, appliedState)) {
        anyChanged = true;
        touchedDays.add(dayKey);
        changedCoords.push({ dayKey, r: partIdx });
      }
    }

    lastRestCoord = { dayIndex: dayIdx, rowIndex: partIdx, appliedState };
    if (!anyChanged) return false;

    lastPlannerUndoAction = null;
    touchedDays.forEach(dKey => {
      if (cachedMeasuredHeights[rowCount]) {
        delete cachedMeasuredHeights[rowCount][dKey];
      }
    });
    resetPlannerBudgets();
    if (!patchPlannerEditorCardsInPlace(changedCoords)) {
      refreshPlannerEditorPreservingScroll();
    }
    updateDesktopRestSetupChip();
    updateClipboardBar();
    patchPreviewPage('planner');
    debouncedSaveToLocalStorage(appState);
    return true;
  }

  function removeRestSinglePart(dayKey, partIdx) {
    if (!appState || !appState.planner || !dayKey) return false;
    const cell = appState.planner.blocks?.[partIdx]?.[dayKey];
    if (getPlannerCellSpecialType(cell) !== 'rest') return false;

    lastPlannerUndoAction = {
      type: 'rest-remove',
      cells: [{
        destRow: partIdx,
        destDayKey: dayKey,
        prevTopic: cell.topic || '',
        prevTests: cell.tests || '',
        prevRest: true
      }],
      timestamp: Date.now()
    };

    delete cell.rest;
    const rowCount = appState.planner.rowCount || 6;
    if (cachedMeasuredHeights[rowCount]) {
      delete cachedMeasuredHeights[rowCount][dayKey];
    }
    resetPlannerBudgets();
    if (!patchPlannerEditorCardsInPlace([{ dayKey, r: partIdx }])) {
      refreshPlannerEditorPreservingScroll();
    }
    updateDesktopRestSetupChip();
    updateClipboardBar();
    patchPreviewPage('planner');
    debouncedSaveToLocalStorage(appState);
    return true;
  }

  function bindMobileRestBarEvents() {
    if (bindMobileRestBarEvents._bound || typeof document === 'undefined') return;
    bindMobileRestBarEvents._bound = true;

    document.getElementById('btn-mobile-rest')?.addEventListener('click', () => {
      if (isRestMode) {
        exitRestMode();
      } else {
        enterRestMode();
      }
    });
    document.getElementById('btn-mobile-rest-done')?.addEventListener('click', () => {
      exitRestMode();
    });
    document.getElementById('btn-mobile-rest-text')?.addEventListener('click', () => {
      setRestMessageEditorOpen(!isRestMessageEditorOpen);
    });
    document.getElementById('btn-mobile-rest-popover-close')?.addEventListener('click', () => {
      setRestMessageEditorOpen(false);
    });
    document.getElementById('mobile-rest-presets')?.addEventListener('click', (e) => {
      const btn = e.target && typeof e.target.closest === 'function' ? e.target.closest('.btn-rest-preset') : null;
      if (!btn) return;
      const presetId = btn.getAttribute('data-rest-preset');
      const preset = REST_MESSAGE_PRESETS.find(p => p.id === presetId);
      if (preset) {
        applyPlannerRestMessage({ title: preset.title, subtitle: preset.subtitle }, { source: 'preset' });
      }
    });
    document.getElementById('mobile-rest-title-input')?.addEventListener('input', (e) => {
      applyPlannerRestMessage({ title: e.target.value }, { source: 'mobile' });
    });
    document.getElementById('mobile-rest-subtitle-input')?.addEventListener('input', (e) => {
      applyPlannerRestMessage({ subtitle: e.target.value }, { source: 'mobile' });
    });
  }

