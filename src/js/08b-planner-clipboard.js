  function makePartKey(dayKey, r) {
    return dayKey + ':' + r;
  }

  function isCrossStudentPasteMode() {
    return Boolean(partClipboard && Array.isArray(partClipboard.items) && partClipboard.items.length > 0);
  }

  function getCurrentStudentDisplayNameForCopy() {
    const liveName = appState && appState.student && typeof getStudentFullName === 'function'
      ? getStudentFullName(appState.student).trim()
      : '';
    if (liveName) return liveName;
    if (typeof getActiveStudentOriginalName === 'function') {
      const orig = String(getActiveStudentOriginalName() || '').trim();
      if (orig) return orig;
    }
    return 'دانش‌آموز بدون نام';
  }

  function sanitizeCrossStudentClipboardData(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (raw.version !== 1 || !Array.isArray(raw.items) || raw.items.length === 0) return null;
    const maxItems = 14 * 11;
    const maxTopic = (typeof FIELD_MAX_LENGTHS !== 'undefined' && FIELD_MAX_LENGTHS?.planner?.topic) || 400;
    const maxTests = (typeof FIELD_MAX_LENGTHS !== 'undefined' && FIELD_MAX_LENGTHS?.planner?.tests) || 200;
    const cleanItems = [];
    const seenOffsets = new Set();

    for (let i = 0; i < raw.items.length && cleanItems.length < maxItems; i++) {
      const entry = raw.items[i];
      if (!entry || typeof entry !== 'object') continue;
      const dayOffset = parseInt(entry.dayOffset, 10);
      const rowOffset = parseInt(entry.rowOffset, 10);
      if (!Number.isInteger(dayOffset) || dayOffset < 0 || dayOffset >= 14) continue;
      if (!Number.isInteger(rowOffset) || rowOffset < 0 || rowOffset >= 11) continue;
      const offsetKey = `${dayOffset}:${rowOffset}`;
      if (seenOffsets.has(offsetKey)) continue;
      seenOffsets.add(offsetKey);
      const rest = Boolean(entry.rest);
      let topic = rest ? '' : String(entry.topic || '');
      let tests = rest ? '' : String(entry.tests || '');
      if (!rest && typeof truncateHighlightedText === 'function') {
        topic = truncateHighlightedText(topic, maxTopic);
        tests = truncateHighlightedText(tests, maxTests);
      } else if (!rest) {
        topic = topic.slice(0, maxTopic);
        tests = tests.slice(0, maxTests);
      }
      cleanItems.push({ dayOffset, rowOffset, topic, tests, rest });
    }
    if (cleanItems.length === 0) return null;
    const sourceStudentName = String(raw.sourceStudentName || '').trim().slice(0, 120) || 'دانش‌آموز بدون نام';
    const sourceStudentId = raw.sourceStudentId ? String(raw.sourceStudentId) : null;
    const createdAt = Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : Date.now();
    return {
      version: 1,
      sourceStudentId,
      sourceStudentName,
      items: cleanItems,
      createdAt
    };
  }

  function persistCrossStudentClipboard(clipboard) {
    if (typeof sessionStorage === 'undefined' || typeof getPlannerClipboardStorageKey !== 'function') return;
    const key = getPlannerClipboardStorageKey();
    if (!key) return;
    try {
      if (clipboard && Array.isArray(clipboard.items) && clipboard.items.length > 0) {
        sessionStorage.setItem(key, JSON.stringify(clipboard));
      } else {
        sessionStorage.removeItem(key);
      }
    } catch (e) {}
  }

  function clearCrossStudentClipboard(uidOverride = null) {
    partClipboard = null;
    if (typeof sessionStorage !== 'undefined' && typeof getPlannerClipboardStorageKey === 'function') {
      try {
        const key = getPlannerClipboardStorageKey(uidOverride);
        if (key) sessionStorage.removeItem(key);
        if (uidOverride !== null) {
          const fallbackKey = getPlannerClipboardStorageKey('');
          if (fallbackKey && fallbackKey !== key) sessionStorage.removeItem(fallbackKey);
        }
      } catch (e) {}
    }
    if (typeof updateStudentsModalCopyBanner === 'function') {
      updateStudentsModalCopyBanner();
    }
  }

  function restoreCrossStudentClipboardFromSession() {
    if (typeof sessionStorage === 'undefined' || typeof getPlannerClipboardStorageKey !== 'function') return null;
    const key = getPlannerClipboardStorageKey();
    if (!key) return null;
    try {
      const rawStr = sessionStorage.getItem(key);
      if (!rawStr) return null;
      const parsed = JSON.parse(rawStr);
      const clean = sanitizeCrossStudentClipboardData(parsed);
      if (!clean) {
        sessionStorage.removeItem(key);
        partClipboard = null;
        return null;
      }
      partClipboard = clean;
      return clean;
    } catch (e) {
      try { sessionStorage.removeItem(key); } catch (e2) {}
      partClipboard = null;
      return null;
    }
  }

  function snapshotSelectionToCrossStudentClipboard() {
    if (selectedParts.size === 0) return null;
    const rawItems = getSelectedPartsPayload();
    if (rawItems.length === 0) return null;
    const items = rawItems.map(item => ({
      dayOffset: item.dayOffset,
      rowOffset: item.rowOffset,
      topic: item.rest ? '' : (item.topic || ''),
      tests: item.rest ? '' : (item.tests || ''),
      rest: Boolean(item.rest)
    }));
    const snapshot = sanitizeCrossStudentClipboardData({
      version: 1,
      sourceStudentId: (typeof activeStudentId !== 'undefined' && activeStudentId) ? activeStudentId : null,
      sourceStudentName: getCurrentStudentDisplayNameForCopy(),
      items,
      createdAt: Date.now()
    });
    if (!snapshot) return null;
    partClipboard = snapshot;
    persistCrossStudentClipboard(snapshot);
    return snapshot;
  }

  function getCrossStudentClipboardPayload() {
    if (!isCrossStudentPasteMode()) return [];
    return partClipboard.items.map(item => ({
      dayOffset: item.dayOffset,
      rowOffset: item.rowOffset,
      topic: item.rest ? '' : (item.topic || ''),
      tests: item.rest ? '' : (item.tests || ''),
      rest: Boolean(item.rest)
    }));
  }

  function pauseCrossStudentPasteModeForTabSwitch() {
    isCopyMode = false;
    isMultiSelectMode = false;
    if (hasPushedCopyHistory) {
      hasPushedCopyHistory = false;
      silentHistoryBack();
    }
    if (typeof updateMobileCopyControls === 'function') {
      updateMobileCopyControls();
    }
    if (typeof updateMobileUndoButton === 'function') {
      updateMobileUndoButton();
    }
  }

  function parsePartKey(key) {
    const parts = String(key).split(':');
    return {
      dayKey: parts[0],
      r: parseInt(parts[1], 10) || 0
    };
  }

  function getDayLabel(dayKey) {
    if (!dayKey) return '';
    if (typeof appState !== 'undefined' && appState.planner) {
      const ordered = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
      const found = ordered.find(d => d.key === dayKey);
      if (found && found.label) return found.label;
    }
    const isWeek2 = String(dayKey).endsWith('_2');
    const baseKey = String(dayKey).replace(/_2$/, '');
    const baseDay = DAYS_OF_WEEK.find(d => d.key === baseKey);
    if (!baseDay) return String(dayKey);
    return isWeek2 ? `${baseDay.label} (هفته ۲)` : baseDay.label;
  }

  function refreshPlannerEditorPreservingScroll() {
    if (activeTab === 'planner') {
      renderEditorPanel(true);
    }
  }

  // Surgically patch only modified planner cards without full table rebuild
  function patchPlannerEditorCardsInPlace(coords) {
    if (
      activeTab !== 'planner' ||
      typeof document === 'undefined' ||
      !Array.isArray(coords) ||
      coords.length === 0 ||
      !appState ||
      !appState.planner ||
      typeof renderPlannerEditorCardInnerHtml !== 'function'
    ) {
      return false;
    }
    const tableContainer = document.getElementById('planner-editor-table-scroll');
    if (!tableContainer || typeof tableContainer.querySelector !== 'function') {
      return false;
    }

    const targets = [];
    const seen = new Set();
    for (let i = 0; i < coords.length; i++) {
      const c = coords[i];
      if (!c || !c.dayKey) continue;
      const r = Number.isInteger(c.r) ? c.r : parseInt(c.r, 10);
      if (!Number.isInteger(r) || r < 0) continue;
      const key = makePartKey(c.dayKey, r);
      if (seen.has(key)) continue;
      seen.add(key);
      const card = tableContainer.querySelector(`.planner-editor-card[data-day="${c.dayKey}"][data-row="${r}"]`);
      if (!card) return false;
      targets.push({ card, dayKey: c.dayKey, r });
    }
    if (targets.length === 0) return false;

    const rowCount = appState.planner.rowCount || 6;
    const hasNightRoutine = Boolean(appState.planner.hasNightRoutine);
    const restMsg = getPlannerRestMessage(appState.planner);
    const isLocked = Boolean(isCopyMode || isMultiSelectMode || isRestMode);

    for (let i = 0; i < targets.length; i++) {
      const { card, dayKey, r } = targets[i];
      if (typeof card.querySelectorAll === 'function' && typeof mobileUndoFields !== 'undefined') {
        const oldInputs = card.querySelectorAll('.planner-input-topic, .planner-input-tests');
        for (let j = 0; j < oldInputs.length; j++) {
          mobileUndoFields.delete(oldInputs[j]);
          if (typeof lastTrackedMobileUndoField !== 'undefined' && lastTrackedMobileUndoField === oldInputs[j]) {
            lastTrackedMobileUndoField = null;
          }
        }
      }
      const block = appState.planner.blocks[r] || createEmptyBlock();
      if (!appState.planner.blocks[r]) appState.planner.blocks[r] = block;
      if (!block[dayKey]) block[dayKey] = { topic: '', tests: '' };
      const item = block[dayKey];
      const specialType = getPlannerCellSpecialType(item);
      const isRest = specialType === 'rest';
      const emptyUnitWarning = specialType ? null : getPlannerCellEmptyUnitWarning(item);
      const hasEmptyUnitWarning = Boolean(emptyUnitWarning);
      const isNight = Boolean(hasNightRoutine && r === rowCount - 1);
      const isSelected = isCopyMode && selectedParts.has(makePartKey(dayKey, r));
      const defaultCardClasses = (card.getAttribute('data-default-classes') || '').trim();

      card.setAttribute('data-rest', isRest ? 'true' : 'false');
      card.setAttribute('data-empty-unit-warning', hasEmptyUnitWarning ? 'true' : 'false');
      card.setAttribute('data-empty-unit-sig', emptyUnitWarning ? emptyUnitWarning.signature : '');
      card.className = getPlannerCardClasses(defaultCardClasses, isSelected, hasEmptyUnitWarning, specialType);

      card.innerHTML = renderPlannerEditorCardInnerHtml({
        dayKey,
        dayLabel: getDayLabel(dayKey),
        rowIndex: r,
        item,
        isNight,
        isSelected,
        specialType,
        emptyUnitWarning,
        restMsg,
        isLocked
      });

      if (!isRest && typeof bindPlannerCardInputs === 'function') {
        const delegated = Boolean(tableContainer._hasDelegatedCardInputs && typeof tableContainer.contains === 'function' && tableContainer.contains(card));
        if (!delegated) {
          bindPlannerCardInputs(card);
        }
      }
    }
    return true;
  }

  function getSelectedPartsPayload() {
    if (selectedParts.size === 0) return [];
    const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
    const rowCount = appState.planner.rowCount;

    const list = [];
    let minDayIdx = Infinity;
    let minRowIdx = Infinity;

    orderedDays.forEach((d, dayIdx) => {
      for (let r = 0; r < rowCount; r++) {
        const key = makePartKey(d.key, r);
        if (selectedParts.has(key)) {
          const block = appState.planner.blocks[r] || {};
          const item = block[d.key] || { topic: '', tests: '' };
          if (dayIdx < minDayIdx) minDayIdx = dayIdx;
          if (r < minRowIdx) minRowIdx = r;
          const specialType = getPlannerCellSpecialType(item);
          list.push({
            dayIdx,
            dayKey: d.key,
            r,
            topic: item.topic || '',
            tests: item.tests || '',
            rest: specialType === 'rest'
          });
        }
      }
    });

    if (list.length === 0) return [];

    return list.map(item => ({
      dayOffset: item.dayIdx - minDayIdx,
      rowOffset: item.r - minRowIdx,
      topic: item.topic,
      tests: item.tests,
      rest: Boolean(item.rest)
    }));
  }

  function startCopySinglePart(dayKey, partIdx) {
    clearCrossStudentClipboard();
    enterCopyMode();
    selectedParts.clear();
    const initKey = makePartKey(dayKey, partIdx);
    lastPlannerUndoAction = null;
    selectedParts.add(initKey);

    const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
    const dayIdx = orderedDays.findIndex(d => d.key === dayKey);
    lastSelectedCoord = { dayIndex: dayIdx, rowIndex: partIdx, dayKey, dayIdx, r: partIdx };

    const targetInput = document.querySelector(`.planner-input-topic[data-row="${partIdx}"][data-day="${dayKey}"]`) ||
                        document.querySelector(`.planner-input-tests[data-row="${partIdx}"][data-day="${dayKey}"]`);
    if (targetInput) {
      registerActiveInput(targetInput);
    } else {
      lastActiveInputInfo = { row: partIdx, day: dayKey, field: 'topic' };
    }

    updatePlannerInteractionModeVisuals();
  }

  const copySinglePart = startCopySinglePart;

  function copySelectedParts(keys) {
    clearCrossStudentClipboard();
    if (Array.isArray(keys) && keys.length > 0) {
      selectedParts.clear();
      keys.forEach(k => selectedParts.add(k));
    }
    if (selectedParts.size === 0) return [];
    enterCopyMode();
    lastPlannerUndoAction = null;
    if (typeof document !== 'undefined') {
      updatePlannerInteractionModeVisuals();
    }
    return getSelectedPartsPayload();
  }

  function pasteSelectedPartsAt(targetDayKey, targetPartIdx) {
    const isCrossStudent = isCrossStudentPasteMode();
    if (!isCrossStudent && selectedParts.size === 0) {
      showToast('ابتدا حداقل یک پارت را برای کپی انتخاب کنید.', 'warning');
      return;
    }

    const payload = isCrossStudent ? getCrossStudentClipboardPayload() : getSelectedPartsPayload();
    if (payload.length === 0) return;

    const rowCount = appState.planner.rowCount;
    const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
    if (!targetDayKey && lastActiveInputInfo && lastActiveInputInfo.day) {
      targetDayKey = lastActiveInputInfo.day;
      if (targetPartIdx === undefined || targetPartIdx === null) {
        targetPartIdx = lastActiveInputInfo.row;
      }
    }
    const targetDayIdx = orderedDays.findIndex(d => d.key === targetDayKey);

    if (targetDayIdx === -1) return;

    let pastedCount = 0;
    const totalItems = payload.length;
    const touchedDays = new Set();
    let lastPastedInput = null;
    const previousCells = [];
    const specialChangedCoords = [];
    let anySpecialChanged = false;

    payload.forEach(item => {
      const destDayIdx = targetDayIdx + item.dayOffset;
      const destRow = targetPartIdx + item.rowOffset;

      if (destDayIdx >= 0 && destDayIdx < orderedDays.length && destRow >= 0 && destRow < rowCount) {
        const destDayKey = orderedDays[destDayIdx].key;
        const currentBlock = appState.planner.blocks[destRow] || {};
        const currentCell = currentBlock[destDayKey] || {};
        const prevSpecial = getPlannerCellSpecialType(currentCell);
        const prevRest = prevSpecial === 'rest';
        const nextRest = Boolean(item.rest);
        const cellSpecialChanged = prevRest !== nextRest;
        const cellSpecialCardNeedsPatch = cellSpecialChanged || nextRest;
        if (cellSpecialCardNeedsPatch) {
          anySpecialChanged = true;
          specialChangedCoords.push({ dayKey: destDayKey, r: destRow });
        }
        previousCells.push({
          destRow,
          destDayKey,
          prevTopic: currentCell.topic || '',
          prevTests: currentCell.tests || '',
          prevRest,
          newTopic: item.topic || '',
          newTests: item.tests || '',
          newRest: nextRest
        });
        if (!appState.planner.blocks[destRow]) {
          appState.planner.blocks[destRow] = createEmptyBlock();
        }
        if (!appState.planner.blocks[destRow][destDayKey]) {
          appState.planner.blocks[destRow][destDayKey] = { topic: '', tests: '' };
        }
        appState.planner.blocks[destRow][destDayKey].topic = item.topic || '';
        appState.planner.blocks[destRow][destDayKey].tests = item.tests || '';
        if (nextRest) {
          appState.planner.blocks[destRow][destDayKey].rest = true;
        } else {
          delete appState.planner.blocks[destRow][destDayKey].rest;
        }
        touchedDays.add(destDayKey);
        pastedCount++;

        if (!cellSpecialChanged) {
          const topicInp = document.querySelector(`.planner-input-topic[data-row="${destRow}"][data-day="${destDayKey}"]`);
          if (topicInp) {
            setEditableFieldValue(topicInp, item.topic || '', { recordUndo: true });
            autoResizePlannerInput(topicInp);
            lastPastedInput = topicInp;
          }
          const testsInp = document.querySelector(`.planner-input-tests[data-row="${destRow}"][data-day="${destDayKey}"]`);
          if (testsInp) {
            setEditableFieldValue(testsInp, item.tests || '', { recordUndo: true });
            autoResizePlannerInput(testsInp);
            lastPastedInput = testsInp;
          }
          syncPlannerCardEmptyUnitWarning(destDayKey, destRow);
        }
      }
    });

    if (lastPastedInput) {
      registerActiveInput(lastPastedInput);
    } else {
      lastActiveInputInfo = { row: targetPartIdx, day: targetDayKey, field: 'topic' };
    }

    touchedDays.forEach(dayKey => {
      if (cachedMeasuredHeights[appState.planner.rowCount]) {
        delete cachedMeasuredHeights[appState.planner.rowCount][dayKey];
      }
    });

    if (isCrossStudent && pastedCount === 0) {
      showToast('هیچ پارتی جای‌گذاری نشد؛ تمامی پارت‌های انتخابی خارج از محدوده جدول قرار می‌گیرند.', 'warning');
      return;
    }

    if (pastedCount > 0) {
      lastPlannerUndoAction = {
        type: 'paste',
        cells: previousCells,
        pastedCount: pastedCount,
        timestamp: Date.now()
      };
    } else {
      lastPlannerUndoAction = null;
    }

    resetPlannerCopying(true);
    if (anySpecialChanged) {
      if (!patchPlannerEditorCardsInPlace(specialChangedCoords)) {
        refreshPlannerEditorPreservingScroll();
      }
      updateMobileRestControls();
      updateDesktopRestSetupChip();
    }
    resetPlannerBudgets();
    syncPlannerDayRowHeights();
    patchPreviewPage('planner');
    debouncedSaveToLocalStorage(appState);

    const droppedCount = totalItems - pastedCount;
    if (droppedCount > 0) {
      if (pastedCount === 0) {
        showToast('هیچ پارتی جای‌گذاری نشد؛ تمامی پارت‌های انتخابی خارج از محدوده جدول قرار می‌گیرند.', 'warning');
      } else {
        showToast('هشدار: از مجموع ' + toPersianDigits(totalItems) + ' پارت، ' + toPersianDigits(pastedCount) + ' پارت جای‌گذاری شد و ' + toPersianDigits(droppedCount) + ' پارت به دلیل قرارگیری در لبه جدول جای‌گذاری نشد.', 'warning');
      }
    }
  }

  const pasteClipboardAt = pasteSelectedPartsAt;
  const pasteToSelectedParts = pasteSelectedPartsAt;
  const pasteSinglePartToSelected = pasteSelectedPartsAt;

  function togglePartSelection(dayKey, partIdx, isShift) {
    if (isCrossStudentPasteMode()) return;
    if (!isCopyMode) {
      startCopySinglePart(dayKey, partIdx);
      return;
    }

    const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
    const dayIdx = orderedDays.findIndex(d => d.key === dayKey);
    if (dayIdx === -1) return;

    const changedCoords = [];
    const affectedDays = new Set();
    const affectedRows = new Set();

    if (isShift && lastSelectedCoord) {
      const prevDayIdx = (lastSelectedCoord.dayIndex !== undefined) ? lastSelectedCoord.dayIndex : (lastSelectedCoord.dayIdx !== undefined ? lastSelectedCoord.dayIdx : 0);
      const prevRowIdx = (lastSelectedCoord.rowIndex !== undefined) ? lastSelectedCoord.rowIndex : (lastSelectedCoord.r !== undefined ? lastSelectedCoord.r : 0);
      const minDay = Math.min(prevDayIdx, dayIdx);
      const maxDay = Math.max(prevDayIdx, dayIdx);
      const minRow = Math.min(prevRowIdx, partIdx);
      const maxRow = Math.max(prevRowIdx, partIdx);

      for (let d = minDay; d <= maxDay; d++) {
        const dKey = orderedDays[d].key;
        affectedDays.add(dKey);
        for (let r = minRow; r <= maxRow; r++) {
          const key = makePartKey(dKey, r);
          if (!selectedParts.has(key)) {
            selectedParts.add(key);
            changedCoords.push({ dayKey: dKey, r });
            affectedRows.add(r);
          }
        }
      }
    } else {
      const key = makePartKey(dayKey, partIdx);
      if (selectedParts.has(key)) {
        selectedParts.delete(key);
      } else {
        selectedParts.add(key);
      }
      changedCoords.push({ dayKey, r: partIdx });
      affectedDays.add(dayKey);
      affectedRows.add(partIdx);
      lastSelectedCoord = { dayIndex: dayIdx, rowIndex: partIdx, dayKey, dayIdx, r: partIdx };
    }

    if (selectedParts.size === 0) {
      resetPlannerCopying();
      return;
    }

    updatePlannerSelectionPartial(changedCoords, affectedDays, affectedRows);
  }

  function toggleDaySelection(dayKey) {
    if (isCrossStudentPasteMode()) return;
    const rowCount = appState.planner.rowCount;
    const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
    const dayIdx = orderedDays.findIndex(d => d.key === dayKey);

    let allSelected = true;
    for (let r = 0; r < rowCount; r++) {
      if (!selectedParts.has(makePartKey(dayKey, r))) {
        allSelected = false;
        break;
      }
    }

    const wasCopyMode = isCopyMode;
    if (!wasCopyMode) {
      enterCopyMode();
    }

    const changedCoords = [];
    for (let r = 0; r < rowCount; r++) {
      const key = makePartKey(dayKey, r);
      if (allSelected) {
        if (selectedParts.delete(key)) changedCoords.push({ dayKey, r });
      } else if (!selectedParts.has(key)) {
        selectedParts.add(key);
        changedCoords.push({ dayKey, r });
      }
    }

    if (!allSelected && dayIdx !== -1) {
      lastSelectedCoord = { dayIndex: dayIdx, rowIndex: 0, dayKey, dayIdx, r: 0 };
    }

    if (selectedParts.size === 0) {
      resetPlannerCopying();
      return;
    }

    if (wasCopyMode) {
      updatePlannerSelectionPartial(changedCoords, new Set([dayKey]), null);
    } else {
      updatePlannerInteractionModeVisuals();
    }
  }

  function togglePartColumnSelection(partIdx) {
    if (isCrossStudentPasteMode()) return;
    const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);

    let allSelected = true;
    for (const d of orderedDays) {
      if (!selectedParts.has(makePartKey(d.key, partIdx))) {
        allSelected = false;
        break;
      }
    }

    const wasCopyMode = isCopyMode;
    if (!wasCopyMode) {
      enterCopyMode();
    }

    const changedCoords = [];
    for (const d of orderedDays) {
      const key = makePartKey(d.key, partIdx);
      if (allSelected) {
        if (selectedParts.delete(key)) changedCoords.push({ dayKey: d.key, r: partIdx });
      } else if (!selectedParts.has(key)) {
        selectedParts.add(key);
        changedCoords.push({ dayKey: d.key, r: partIdx });
      }
    }

    if (!allSelected && orderedDays.length > 0) {
      lastSelectedCoord = { dayIndex: 0, rowIndex: partIdx, dayKey: orderedDays[0].key, dayIdx: 0, r: partIdx };
    }

    if (selectedParts.size === 0) {
      resetPlannerCopying();
      return;
    }

    if (wasCopyMode) {
      updatePlannerSelectionPartial(changedCoords, null, new Set([partIdx]));
    } else {
      updatePlannerInteractionModeVisuals();
    }
  }

