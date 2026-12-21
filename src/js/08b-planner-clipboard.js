  // ==================== توابع مدیریت حافظه موقت (Clipboard)، انتخاب چندگانه و تاریخچه تغییرات پارت‌ها ====================
  function makePartKey(dayKey, r) {
    return dayKey + ':' + r;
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

  // به‌روزرسانی جراحی فقط کارت‌های تغییریافته جدول برنامه بدون بازسازی کل جدول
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
    const yaldaMsg = getPlannerYaldaMessage(appState.planner);
    const restMsg = getPlannerRestMessage(appState.planner);
    const isLocked = Boolean(isCopyMode || isMultiSelectMode || isYaldaMode || isRestMode);

    for (let i = 0; i < targets.length; i++) {
      const { card, dayKey, r } = targets[i];
      if (typeof card.querySelectorAll === 'function' && typeof mobileUndoFields !== 'undefined') {
        const oldInputs = card.querySelectorAll('.planner-input-topic, .planner-input-tests');
        for (let j = 0; j < oldInputs.length; j++) {
          mobileUndoFields.delete(oldInputs[j]);
        }
      }
      const block = appState.planner.blocks[r] || createEmptyBlock();
      if (!appState.planner.blocks[r]) appState.planner.blocks[r] = block;
      if (!block[dayKey]) block[dayKey] = { topic: '', tests: '' };
      const item = block[dayKey];
      const specialType = getPlannerCellSpecialType(item);
      const isYalda = specialType === 'yalda';
      const isRest = specialType === 'rest';
      const emptyUnitWarning = specialType ? null : getPlannerCellEmptyUnitWarning(item);
      const hasEmptyUnitWarning = Boolean(emptyUnitWarning);
      const isNight = Boolean(hasNightRoutine && r === rowCount - 1);
      const isSelected = isCopyMode && selectedParts.has(makePartKey(dayKey, r));
      const defaultCardClasses = (card.getAttribute('data-default-classes') || '').trim();

      card.setAttribute('data-yalda', isYalda ? 'true' : 'false');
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
        yaldaMsg,
        restMsg,
        isLocked
      });

      if (!isYalda && !isRest && typeof bindPlannerCardInputs === 'function') {
        bindPlannerCardInputs(card);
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
            yalda: specialType === 'yalda',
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
      yalda: Boolean(item.yalda),
      rest: Boolean(item.rest)
    }));
  }

  function startCopySinglePart(dayKey, partIdx) {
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
    if (selectedParts.size === 0) {
      showToast('ابتدا حداقل یک پارت را برای کپی انتخاب کنید.', 'warning');
      return;
    }

    const payload = getSelectedPartsPayload();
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
        const prevYalda = prevSpecial === 'yalda';
        const prevRest = prevSpecial === 'rest';
        const nextYalda = Boolean(item.yalda);
        const nextRest = !nextYalda && Boolean(item.rest);
        const cellSpecialChanged = prevYalda !== nextYalda || prevRest !== nextRest;
        const cellSpecialCardNeedsPatch = cellSpecialChanged || nextYalda || nextRest;
        if (cellSpecialCardNeedsPatch) {
          anySpecialChanged = true;
          specialChangedCoords.push({ dayKey: destDayKey, r: destRow });
        }
        previousCells.push({
          destRow,
          destDayKey,
          prevTopic: currentCell.topic || '',
          prevTests: currentCell.tests || '',
          prevYalda,
          prevRest,
          newTopic: item.topic || '',
          newTests: item.tests || '',
          newYalda: nextYalda,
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
        if (nextYalda) {
          appState.planner.blocks[destRow][destDayKey].yalda = true;
          delete appState.planner.blocks[destRow][destDayKey].rest;
        } else if (nextRest) {
          appState.planner.blocks[destRow][destDayKey].rest = true;
          delete appState.planner.blocks[destRow][destDayKey].yalda;
        } else {
          delete appState.planner.blocks[destRow][destDayKey].yalda;
          delete appState.planner.blocks[destRow][destDayKey].rest;
        }
        touchedDays.add(destDayKey);
        pastedCount++;

        // به‌روزرسانی جراحی و مستقیم مقادیر اینپوت‌ها بدون بازسازی DOM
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

    // ریست کردن فرآیند کپی پس از جای‌گذاری و حفظ امکان بازگردانی محتوا
    resetPlannerCopying(true);
    if (anySpecialChanged) {
      if (!patchPlannerEditorCardsInPlace(specialChangedCoords)) {
        refreshPlannerEditorPreservingScroll();
      }
      updateMobileYaldaControls();
      updateDesktopYaldaSetupChip();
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
    if (!isCopyMode) {
      startCopySinglePart(dayKey, partIdx);
      return;
    }

    const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
    const dayIdx = orderedDays.findIndex(d => d.key === dayKey);
    if (dayIdx === -1) return;

    if (isShift && lastSelectedCoord) {
      const prevDayIdx = (lastSelectedCoord.dayIndex !== undefined) ? lastSelectedCoord.dayIndex : (lastSelectedCoord.dayIdx !== undefined ? lastSelectedCoord.dayIdx : 0);
      const prevRowIdx = (lastSelectedCoord.rowIndex !== undefined) ? lastSelectedCoord.rowIndex : (lastSelectedCoord.r !== undefined ? lastSelectedCoord.r : 0);
      const minDay = Math.min(prevDayIdx, dayIdx);
      const maxDay = Math.max(prevDayIdx, dayIdx);
      const minRow = Math.min(prevRowIdx, partIdx);
      const maxRow = Math.max(prevRowIdx, partIdx);

      for (let d = minDay; d <= maxDay; d++) {
        const dKey = orderedDays[d].key;
        for (let r = minRow; r <= maxRow; r++) {
          selectedParts.add(makePartKey(dKey, r));
        }
      }
    } else {
      const key = makePartKey(dayKey, partIdx);
      if (selectedParts.has(key)) {
        selectedParts.delete(key);
      } else {
        selectedParts.add(key);
      }
      lastSelectedCoord = { dayIndex: dayIdx, rowIndex: partIdx, dayKey, dayIdx, r: partIdx };
    }

    // اگر تعداد پارت‌های انتخابی صفر شد، خودکار از حالت انتخاب خارج شو
    if (selectedParts.size === 0) {
      resetPlannerCopying();
      return;
    }

    updatePlannerInteractionModeVisuals();
  }

  function toggleDaySelection(dayKey) {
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

    if (!isCopyMode) {
      enterCopyMode();
    }

    for (let r = 0; r < rowCount; r++) {
      const key = makePartKey(dayKey, r);
      if (allSelected) {
        selectedParts.delete(key);
      } else {
        selectedParts.add(key);
      }
    }

    if (!allSelected && dayIdx !== -1) {
      lastSelectedCoord = { dayIndex: dayIdx, rowIndex: 0, dayKey, dayIdx, r: 0 };
    }

    // اگر تعداد پارت‌های انتخابی صفر شد، خودکار از حالت انتخاب خارج شو
    if (selectedParts.size === 0) {
      resetPlannerCopying();
      return;
    }

    updatePlannerInteractionModeVisuals();
  }

  function togglePartColumnSelection(partIdx) {
    const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);

    let allSelected = true;
    for (const d of orderedDays) {
      if (!selectedParts.has(makePartKey(d.key, partIdx))) {
        allSelected = false;
        break;
      }
    }

    if (!isCopyMode) {
      enterCopyMode();
    }

    for (const d of orderedDays) {
      const key = makePartKey(d.key, partIdx);
      if (allSelected) {
        selectedParts.delete(key);
      } else {
        selectedParts.add(key);
      }
    }

    if (!allSelected && orderedDays.length > 0) {
      lastSelectedCoord = { dayIndex: 0, rowIndex: partIdx, dayKey: orderedDays[0].key, dayIdx: 0, r: partIdx };
    }

    // اگر تعداد پارت‌های انتخابی صفر شد، خودکار از حالت انتخاب خارج شو
    if (selectedParts.size === 0) {
      resetPlannerCopying();
      return;
    }

    updatePlannerInteractionModeVisuals();
  }

  function getPlannerCellEmptyUnitWarningByCoord(dayKey, r) {
    if (!appState || !appState.planner || !Array.isArray(appState.planner.blocks)) return null;
    const block = appState.planner.blocks[r];
    const item = block && block[dayKey];
    if (!item) return null;
    return getPlannerCellEmptyUnitWarning(item);
  }

  function getPlannerCardClasses(defaultClasses, isSelected, hasWarning, specialTypeOrYalda = false) {
    const baseDefault = (defaultClasses || '').trim();
    const specialType = specialTypeOrYalda === true
      ? 'yalda'
      : ((specialTypeOrYalda === 'yalda' || specialTypeOrYalda === 'rest') ? specialTypeOrYalda : null);
    if (isSelected) {
      return 'planner-editor-card bg-indigo-50/95 border-2 border-indigo-600 ring-2 ring-indigo-500/20 shadow-md rounded-xl p-2 flex flex-col gap-1.5 transition';
    }
    if (specialType === 'yalda') {
      return 'planner-editor-card planner-card-yalda rounded-xl p-2 flex flex-col gap-1.5 transition shadow-sm';
    }
    if (specialType === 'rest') {
      return 'planner-editor-card planner-card-rest rounded-xl p-2 flex flex-col gap-1.5 transition shadow-sm';
    }
    if (hasWarning) {
      return 'planner-editor-card planner-card-empty-unit-warning bg-red-100/90 border-2 border-red-500 ring-2 ring-red-500/20 shadow-sm rounded-xl p-2 flex flex-col gap-1.5 transition';
    }
    return ('planner-editor-card ' + baseDefault + ' rounded-xl p-2 flex flex-col gap-1.5 transition shadow-sm hover:border-indigo-300').trim();
  }

  function buildPartCardHeaderKey(specialType, isSelected, hasAnySelected, warningSig) {
    if (isRestMode) return specialType === 'rest' ? 'R1' : 'R0';
    if (isYaldaMode) return specialType === 'yalda' ? 'Y1' : 'Y0';
    if (isCopyMode) {
      if (isSelected) return 'C1';
      return hasAnySelected ? 'C0P1' : 'C0P0';
    }
    if (specialType === 'yalda') return 'NY';
    if (specialType === 'rest') return 'NR';
    if (warningSig) return 'NW:' + warningSig;
    return 'N0';
  }

  function syncPlannerCardEmptyUnitWarning(dayKey, r, cardEl = null) {
    if (typeof document === 'undefined') return;
    const card = cardEl || document.querySelector(`.planner-editor-card[data-day="${dayKey}"][data-row="${r}"]`);
    if (!card) return;
    const cellItem = appState?.planner?.blocks?.[r]?.[dayKey];
    const specialType = getPlannerCellSpecialType(cellItem);
    const warning = specialType ? null : getPlannerCellEmptyUnitWarning(cellItem);
    const hasWarning = Boolean(warning);
    const nextSig = warning ? warning.signature : '';
    const prevSig = card.getAttribute('data-empty-unit-sig') || '';
    const prevFlag = card.getAttribute('data-empty-unit-warning') === 'true';
    if (nextSig === prevSig && hasWarning === prevFlag) return;

    card.setAttribute('data-empty-unit-warning', hasWarning ? 'true' : 'false');
    card.setAttribute('data-empty-unit-sig', nextSig);

    const isSelected = isCopyMode && selectedParts.has(makePartKey(dayKey, r));
    const defaultClasses = (card.getAttribute('data-default-classes') || '').trim();
    card.className = getPlannerCardClasses(defaultClasses, isSelected, hasWarning, specialType);

    if (!isCopyMode && !isYaldaMode && !isRestMode) {
      const slot = card.querySelector('.planner-card-header-slot');
      if (slot) {
        const rowCount = (appState && appState.planner && appState.planner.rowCount) || 6;
        const hasNight = Boolean(appState && appState.planner && appState.planner.hasNightRoutine);
        const isNight = Boolean(hasNight && r === rowCount - 1);
        const nextHtml = renderPartCardHeaderHtml(dayKey, r, isNight, false, false, selectedParts.size, warning, specialType);
        slot.innerHTML = nextHtml;
        slot._lastRenderedHtml = nextHtml;
        slot._lastHeaderKey = buildPartCardHeaderKey(specialType, false, selectedParts.size > 0, nextSig);
      }
    }
  }

  function syncPlannerCardVisualAndHeader(card, { updateHeader = false, rowCount = 6, hasNight = false, selectedCount = 0, hasAnySelected = false } = {}) {
    const dayKey = card.getAttribute('data-day');
    const partIdx = parseInt(card.getAttribute('data-row'), 10);
    const isSelected = isCopyMode && selectedParts.has(makePartKey(dayKey, partIdx));
    const defaultClasses = (card.getAttribute('data-default-classes') || '').trim();
    const cellItem = appState?.planner?.blocks?.[partIdx]?.[dayKey];
    const specialType = getPlannerCellSpecialType(cellItem);
    const warning = specialType ? null : getPlannerCellEmptyUnitWarning(cellItem);
    const hasWarning = Boolean(warning);
    const warnStr = hasWarning ? 'true' : 'false';
    const sigStr = warning ? warning.signature : '';
    const yaldaStr = specialType === 'yalda' ? 'true' : 'false';
    const restStr = specialType === 'rest' ? 'true' : 'false';
    const nextClassName = getPlannerCardClasses(defaultClasses, isSelected, hasWarning, specialType);

    if (card.getAttribute('data-empty-unit-warning') !== warnStr) {
      card.setAttribute('data-empty-unit-warning', warnStr);
    }
    if (card.getAttribute('data-empty-unit-sig') !== sigStr) {
      card.setAttribute('data-empty-unit-sig', sigStr);
    }
    if (card.getAttribute('data-yalda') !== yaldaStr) {
      card.setAttribute('data-yalda', yaldaStr);
    }
    if (card.getAttribute('data-rest') !== restStr) {
      card.setAttribute('data-rest', restStr);
    }
    if (card.className !== nextClassName) {
      card.className = nextClassName;
    }

    if (updateHeader) {
      const slot = card.querySelector('.planner-card-header-slot');
      if (slot) {
        const headerKey = buildPartCardHeaderKey(specialType, isSelected, hasAnySelected, sigStr);
        if (slot._lastHeaderKey !== headerKey) {
          const isNight = Boolean(hasNight && partIdx === rowCount - 1);
          const nextHtml = renderPartCardHeaderHtml(dayKey, partIdx, isNight, isSelected, isCopyMode, selectedCount, warning, specialType);
          if (slot._lastRenderedHtml !== nextHtml) {
            slot.innerHTML = nextHtml;
            slot._lastRenderedHtml = nextHtml;
          }
          slot._lastHeaderKey = headerKey;
        }
      }
    }
  }

  function updatePlannerSelectionVisuals({ skipClipboardBar = false, cards = null } = {}) {
    const cardList = cards || document.querySelectorAll('.planner-editor-card');
    for (let i = 0; i < cardList.length; i++) {
      syncPlannerCardVisualAndHeader(cardList[i], { updateHeader: false });
    }

    if (!skipClipboardBar) {
      updateClipboardBar();
    }
  }

  let lastInputLockTableEl = null;
  let lastInputLockState = null;

  function updateCardInputLockStates() {
    const isLocked = Boolean(isCopyMode || isMultiSelectMode || isYaldaMode || isRestMode);
    const tableContainer = document.getElementById('planner-editor-table-scroll');
    if (tableContainer) {
      tableContainer.classList.toggle('mode-interactive-locked', isLocked);
      tableContainer.classList.toggle('planner-yalda-mode-active', Boolean(isYaldaMode));
      tableContainer.classList.toggle('planner-rest-mode-active', Boolean(isRestMode));
    }

    if (isLocked && typeof hideHighlightToolbar === 'function') {
      hideHighlightToolbar();
    }
    if (isLocked && typeof document !== 'undefined' && document.activeElement) {
      const activeEl = document.activeElement;
      const inPlannerTable = Boolean(
        (tableContainer && typeof tableContainer.contains === 'function' && tableContainer.contains(activeEl)) ||
        (typeof activeEl.closest === 'function' && activeEl.closest('.planner-input-topic, .planner-input-tests'))
      );
      if (inPlannerTable && typeof activeEl.blur === 'function') {
        activeEl.blur();
      }
    }

    // اگر جدول تغییر نکرده و وضعیت قفل دقیقاً یکسان مانده، نیازی به بازنویسی صفات صدها فیلد نیست
    if (tableContainer && tableContainer === lastInputLockTableEl && lastInputLockState === isLocked) {
      return;
    }
    lastInputLockTableEl = tableContainer || null;
    lastInputLockState = isLocked;

    const queryRoot = (tableContainer && typeof tableContainer.querySelectorAll === 'function')
      ? tableContainer
      : document;
    const inputs = queryRoot.querySelectorAll('.planner-input-topic, .planner-input-tests');
    for (let i = 0; i < inputs.length; i++) {
      const inp = inputs[i];
      if (isLocked) {
        inp.classList.add('pointer-events-none');
        inp.setAttribute('tabindex', '-1');
        if (isHighlightEditableElement(inp)) {
          inp.setAttribute('contenteditable', 'false');
        } else {
          inp.setAttribute('readonly', 'true');
        }
      } else {
        inp.classList.remove('pointer-events-none');
        inp.removeAttribute('tabindex');
        if (isHighlightEditableElement(inp)) {
          inp.setAttribute('contenteditable', 'true');
        } else {
          inp.removeAttribute('readonly');
        }
      }
    }
  }

  function updatePlannerInteractionModeVisuals() {
    updateCardInputLockStates();
    if (appState && appState.planner) {
      const cards = document.querySelectorAll('.planner-editor-card');
      const rowCount = appState.planner.rowCount;
      const hasNight = Boolean(appState.planner.hasNightRoutine);
      const selectedCount = selectedParts.size;
      const hasAnySelected = selectedCount > 0;
      const passOpts = { updateHeader: true, rowCount, hasNight, selectedCount, hasAnySelected };
      for (let i = 0; i < cards.length; i++) {
        syncPlannerCardVisualAndHeader(cards[i], passOpts);
      }
    }
    updateAllDayActionSlots();
    updateAllColumnActionSlots();
    updateClipboardBar();
  }

  function renderPartCardHeaderHtml(dayKey, r, isNight, isSelected, copyMode, count, warningInfo, specialTypeOverride) {
    const isCopy = (typeof copyMode === 'boolean') ? copyMode : isCopyMode;
    const selCount = (typeof count === 'number') ? count : selectedParts.size;
    const isSel = (typeof isSelected === 'boolean') ? isSelected : (isCopy && selectedParts.has(makePartKey(dayKey, r)));
    const specialType = (typeof specialTypeOverride === 'boolean')
      ? (specialTypeOverride ? 'yalda' : null)
      : ((specialTypeOverride === 'yalda' || specialTypeOverride === 'rest' || specialTypeOverride === null)
          ? specialTypeOverride
          : getPlannerCellSpecialType(appState?.planner?.blocks?.[r]?.[dayKey]));
    const isYalda = specialType === 'yalda';
    const isRest = specialType === 'rest';

    if (isRestMode) {
      if (isRest) {
        return `
          <div class="flex items-center justify-center pb-0.5 min-h-[28px]">
            <button
              type="button"
              class="btn-toggle-rest-part w-full h-7 px-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white border border-teal-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer shadow-2xs"
              data-day="${dayKey}"
              data-row="${r}"
              title="لغو پارت استراحت"
            >
              <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>
              <span>پارت استراحت</span>
            </button>
          </div>
        `;
      }
      return `
        <div class="flex items-center justify-center pb-0.5 min-h-[28px]">
          <button
            type="button"
            class="btn-toggle-rest-part w-full h-7 px-2 rounded-lg bg-white hover:bg-teal-50 text-teal-800 border border-teal-300/90 text-[11px] font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs"
            data-day="${dayKey}"
            data-row="${r}"
            title="انتخاب این پارت برای استراحت (Shift+کلیک برای انتخاب بازه‌ای)"
          >
            ${renderRestMiniIconSvg('w-3.5 h-3.5 shrink-0')}
            <span>انتخاب استراحت</span>
          </button>
        </div>
      `;
    }

    if (isYaldaMode) {
      if (isYalda) {
        return `
          <div class="flex items-center justify-center pb-0.5 min-h-[28px]">
            <button
              type="button"
              class="btn-toggle-yalda-part w-full h-7 px-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white border border-rose-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer shadow-2xs"
              data-day="${dayKey}"
              data-row="${r}"
              title="لغو پارت یلدا"
            >
              <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>
              <span>پارت یلدا</span>
            </button>
          </div>
        `;
      }
      return `
        <div class="flex items-center justify-center pb-0.5 min-h-[28px]">
          <button
            type="button"
            class="btn-toggle-yalda-part w-full h-7 px-2 rounded-lg bg-white hover:bg-rose-50 text-rose-800 border border-rose-300/90 text-[11px] font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs"
            data-day="${dayKey}"
            data-row="${r}"
            title="انتخاب این پارت برای شب یلدا (Shift+کلیک برای انتخاب بازه‌ای)"
          >
            ${renderYaldaMiniIconSvg('w-3.5 h-3.5 shrink-0')}
            <span>انتخاب یلدا</span>
          </button>
        </div>
      `;
    }

    if (isCopy) {
      if (isSel) {
        // پارت انتخاب‌شده برای کپی (تیک پر - ✔ filled)
        return `
          <div class="flex items-center justify-center pb-0.5 min-h-[28px]">
            <button
              type="button"
              class="btn-toggle-part-tick w-full h-7 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white border border-indigo-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer shadow-2xs"
              data-day="${dayKey}"
              data-row="${r}"
              title="لغو انتخاب این پارت"
            >
              <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>
              <span>انتخاب شد</span>
            </button>
          </div>
        `;
      }

      // سایر پارت‌ها (تیک خالی - ☐ unchecked + دکمه جای‌گذاری)
      const canPaste = selCount > 0;
      return `
        <div class="flex items-center gap-1.5 pb-0.5 min-h-[28px] w-full">
          <button
            type="button"
            class="btn-toggle-part-tick h-7 px-1.5 rounded-lg bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-300 text-[10px] font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs shrink-0"
            data-day="${dayKey}"
            data-row="${r}"
            title="انتخاب این پارت برای کپی گروهی"
          >
            <span class="w-3.5 h-3.5 rounded border border-slate-400 bg-slate-50 inline-block shrink-0"></span>
            <span>انتخاب</span>
          </button>
          <button
            type="button"
            ${canPaste ? '' : 'disabled'}
            class="btn-paste-part flex-1 min-w-0 h-7 px-1.5 rounded-lg text-[10px] font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 ${
              canPaste
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs cursor-pointer'
                : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed opacity-40 pointer-events-none'
            }"
            data-day="${dayKey}"
            data-row="${r}"
            title="${canPaste ? 'جای‌گذاری در این پارت' : 'پارتی برای جای‌گذاری انتخاب نشده است'}"
          >
            <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/></svg>
            <span class="truncate">جای‌گذاری</span>
          </button>
        </div>
      `;
    }

    if (isYalda) {
      return `
        <div class="flex items-center justify-between gap-1.5 pb-0.5 min-h-[28px] w-full" dir="rtl">
          <span class="inline-flex items-center gap-1 text-[11px] font-bold text-rose-900 min-w-0 truncate">
            ${renderYaldaMiniIconSvg('w-4 h-4 shrink-0')}
            <span class="truncate">پارت یلدا</span>
          </span>
          <button
            type="button"
            class="btn-remove-yalda-part shrink-0 h-7 px-2 rounded-lg bg-white hover:bg-rose-600 hover:text-white text-rose-700 hover:border-rose-600 border border-rose-300 text-[11px] font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs"
            data-day="${dayKey}"
            data-row="${r}"
            title="حذف حالت یلدا و بازگشت به پارت عادی"
            aria-label="حذف پارت یلدا"
          >
            <svg class="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.4" d="M6 18L18 6M6 6l12 12"/></svg>
            <span>حذف</span>
          </button>
        </div>
      `;
    }

    if (isRest) {
      return `
        <div class="flex items-center justify-between gap-1.5 pb-0.5 min-h-[28px] w-full" dir="rtl">
          <span class="inline-flex items-center gap-1 text-[11px] font-bold text-teal-900 min-w-0 truncate">
            ${renderRestMiniIconSvg('w-4 h-4 shrink-0')}
            <span class="truncate">پارت استراحت</span>
          </span>
          <button
            type="button"
            class="btn-remove-rest-part shrink-0 h-7 px-2 rounded-lg bg-white hover:bg-teal-600 hover:text-white text-teal-700 hover:border-teal-600 border border-teal-300 text-[11px] font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs"
            data-day="${dayKey}"
            data-row="${r}"
            title="حذف حالت استراحت و بازگشت به پارت عادی"
            aria-label="حذف پارت استراحت"
          >
            <svg class="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.4" d="M6 18L18 6M6 6l12 12"/></svg>
            <span>حذف</span>
          </button>
        </div>
      `;
    }

    const warning = (warningInfo !== undefined) ? warningInfo : getPlannerCellEmptyUnitWarningByCoord(dayKey, r);
    if (warning) {
      const safeWarningMsg = sanitizeHtml(warning.message);
      return `
        <div class="flex items-center gap-1.5 pb-0.5 min-h-[28px] w-full" dir="rtl">
          <button
            type="button"
            class="btn-empty-unit-warning flex-1 min-w-0 h-7 px-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white border border-red-700 text-[11px] font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs overflow-visible"
            data-day="${dayKey}"
            data-row="${r}"
            data-warning-message="${safeWarningMsg}"
            title="${safeWarningMsg}"
            aria-label="${safeWarningMsg}"
          >
            <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
            <span class="whitespace-nowrap overflow-visible">درس آزاد</span>
          </button>
          <button
            type="button"
            class="btn-clear-single-part shrink-0 h-7 px-2 rounded-lg bg-white hover:bg-rose-600 hover:text-white text-red-700 hover:border-rose-600 border border-red-300 text-xs font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs overflow-visible"
            data-day="${dayKey}"
            data-row="${r}"
            title="حذف محتوای این پارت"
            aria-label="حذف پارت"
          >
            <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
            <span class="whitespace-nowrap overflow-visible">حذف</span>
          </button>
        </div>
      `;
    }

    // حالت عادی (پیش از کپی): دکمه «کپی» و دکمه «حذف» در کنار هم
    return `
      <div class="flex items-center gap-1.5 pb-0.5 min-h-[28px] w-full" dir="rtl">
        <button
          type="button"
          class="btn-copy-single-part flex-1 min-w-0 h-7 px-1.5 rounded-lg bg-white hover:bg-indigo-600 hover:text-white text-slate-700 border border-slate-300 text-xs font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs overflow-visible"
          data-day="${dayKey}"
          data-row="${r}"
          title="کپی این پارت"
          aria-label="کپی پارت"
        >
          <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
          <span class="whitespace-nowrap overflow-visible">کپی</span>
        </button>
        <button
          type="button"
          class="btn-clear-single-part flex-1 min-w-0 h-7 px-1.5 rounded-lg bg-white hover:bg-rose-600 hover:text-white text-slate-700 hover:border-rose-600 border border-slate-300 text-xs font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs overflow-visible"
          data-day="${dayKey}"
          data-row="${r}"
          title="حذف محتوای این پارت"
          aria-label="حذف پارت"
        >
          <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
          <span class="whitespace-nowrap overflow-visible">حذف</span>
        </button>
      </div>
    `;
  }

  function renderDayActionsSlotHtml(dayKey, dayLabel, allDaySelected) {
    const isSel = Boolean(allDaySelected);
    const hiddenDays = Array.isArray(appState && appState.planner && appState.planner.hiddenDays)
      ? appState.planner.hiddenDays
      : [];
    const isHidden = hiddenDays.includes(dayKey);
    return `
      <div class="flex flex-col items-center gap-1 w-full px-1">
        <button
          type="button"
          class="btn-copy-day-row btn-toggle-select-day w-full py-0.5 px-1.5 rounded-md border text-[10px] font-bold text-center inline-flex items-center justify-center shadow-2xs transition active:scale-95 cursor-pointer ${
            isSel
              ? 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-700 shadow-xs'
              : 'bg-white hover:bg-indigo-600 hover:text-white text-slate-500 border-slate-300'
          }"
          data-day="${dayKey}"
          data-day-label="${dayLabel}"
          title="کپی / انتخاب کل روز ${dayLabel}"
        >
          ${isSel ? '✓ کپی روز' : 'کپی روز'}
        </button>
        <button 
          type="button" 
          class="btn-clear-day w-full py-0.5 px-1.5 rounded-md bg-white hover:bg-rose-600 hover:text-white text-slate-500 border border-slate-300 text-[10px] font-bold text-center inline-flex items-center justify-center shadow-2xs transition active:scale-95 cursor-pointer" 
          data-day="${dayKey}" 
          data-day-label="${dayLabel}" 
          title="پاک‌سازی کامل روز ${dayLabel}"
        >
          پاکسازی
        </button>
        <button
          type="button"
          class="btn-toggle-hide-day w-full py-0.5 px-1.5 rounded-md border text-[10px] font-bold text-center inline-flex items-center justify-center gap-1 shadow-2xs transition active:scale-95 cursor-pointer ${
            isHidden
              ? 'bg-slate-200 hover:bg-slate-300 text-slate-700 border-slate-400'
              : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-300'
          }"
          data-day="${dayKey}"
          data-day-label="${dayLabel}"
          title="${isHidden ? 'روز تعطیل است (مخفی در پیش‌نمایش). برای نمایش مجدد کلیک کنید' : 'مخفی‌سازی روز ' + dayLabel + ' در پیش‌نمایش PDF (روز تعطیل)'}"
          aria-label="${isHidden ? 'نمایش مجدد روز ' + dayLabel : 'مخفی‌سازی روز ' + dayLabel}"
        >
          ${isHidden
            ? `<svg class="w-3.5 h-3.5 shrink-0 text-slate-700" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18"/></svg>`
            : `<svg class="w-3.5 h-3.5 shrink-0 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>`
          }
          <span class="text-[9.5px] leading-none">${isHidden ? 'روز تعطیل' : 'نمایش'}</span>
        </button>
      </div>
    `;
  }

  function renderColActionsSlotHtml(partIdx, partTitle, allColSelected) {
    const isSel = Boolean(allColSelected);
    return `
      <button
        type="button"
        class="btn-copy-part-col btn-toggle-part-col-copy px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer shrink-0 active:scale-95 border ${
          isSel
            ? 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-400 shadow-xs'
            : 'bg-white/10 hover:bg-white/20 text-white/90 hover:text-white border-white/20'
        }"
        data-row="${partIdx}"
        data-part-title="${partTitle}"
        title="کپی / انتخاب کل ستون ${partTitle} در تمام روزها"
      >
        ${isSel ? '✓ کپی پارت' : 'کپی پارت'}
      </button>
      <button
        type="button"
        class="btn-clear-column px-1.5 py-0.5 rounded bg-white/10 hover:bg-rose-600 text-white/80 hover:text-white border border-white/20 hover:border-rose-500 text-[10px] font-bold transition cursor-pointer shrink-0 active:scale-95"
        data-row="${partIdx}"
        data-part-title="${partTitle}"
        title="پاک‌سازی کامل ستون ${partTitle} در تمام روزها"
      >
        پاکسازی
      </button>
    `;
  }

  function updateAllCardHeaders(cards = null) {
    if (!appState || !appState.planner) return;
    const rowCount = appState.planner.rowCount;
    const hasNight = Boolean(appState.planner && appState.planner.hasNightRoutine);
    const selectedCount = selectedParts.size;
    const hasAnySelected = selectedCount > 0;
    const cardList = cards || document.querySelectorAll('.planner-editor-card');

    for (let i = 0; i < cardList.length; i++) {
      const card = cardList[i];
      const dayKey = card.getAttribute('data-day');
      const r = parseInt(card.getAttribute('data-row'), 10);
      const isNight = Boolean(hasNight && r === rowCount - 1);
      const isSelected = isCopyMode && selectedParts.has(makePartKey(dayKey, r));
      const cellItem = appState.planner.blocks?.[r]?.[dayKey];
      const specialType = getPlannerCellSpecialType(cellItem);
      const warning = specialType ? null : getPlannerCellEmptyUnitWarning(cellItem);
      const sigStr = warning ? warning.signature : '';
      const slot = card.querySelector('.planner-card-header-slot');
      if (slot) {
        const headerKey = buildPartCardHeaderKey(specialType, isSelected, hasAnySelected, sigStr);
        if (slot._lastHeaderKey !== headerKey) {
          const nextHtml = renderPartCardHeaderHtml(dayKey, r, isNight, isSelected, isCopyMode, selectedCount, warning, specialType);
          if (slot._lastRenderedHtml !== nextHtml) {
            slot.innerHTML = nextHtml;
            slot._lastRenderedHtml = nextHtml;
          }
          slot._lastHeaderKey = headerKey;
        }
      }
    }
  }

  function updateAllDayActionSlots() {
    if (!appState || !appState.planner) return;
    const rowCount = appState.planner.rowCount;
    const hiddenDays = Array.isArray(appState.planner.hiddenDays) ? appState.planner.hiddenDays : [];
    const slots = document.querySelectorAll('.planner-day-actions-slot');
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const dayKey = slot.getAttribute('data-day');
      const dayLabel = slot.getAttribute('data-day-label') || getDayLabel(dayKey) || dayKey;
      let count = 0;
      if (isCopyMode) {
        for (let r = 0; r < rowCount; r++) {
          if (selectedParts.has(makePartKey(dayKey, r))) count++;
        }
      }
      const allSelected = isCopyMode && count === rowCount;
      const isHidden = hiddenDays.includes(dayKey);
      const stateKey = (allSelected ? '1' : '0') + '|' + (isHidden ? '1' : '0');
      if (slot._lastDaySlotKey === stateKey) continue;
      const nextHtml = renderDayActionsSlotHtml(dayKey, dayLabel, allSelected);
      if (slot._lastRenderedHtml !== nextHtml) {
        slot.innerHTML = nextHtml;
        slot._lastRenderedHtml = nextHtml;
      }
      slot._lastDaySlotKey = stateKey;
    }
  }

  function updateAllColumnActionSlots() {
    if (!appState || !appState.planner) return;
    const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
    const slots = document.querySelectorAll('.planner-col-actions-slot');
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const r = parseInt(slot.getAttribute('data-row'), 10);
      const title = slot.getAttribute('data-part-title') || ('پارت ' + toPersianDigits(r + 1));
      let count = 0;
      if (isCopyMode) {
        for (let d = 0; d < orderedDays.length; d++) {
          if (selectedParts.has(makePartKey(orderedDays[d].key, r))) count++;
        }
      }
      const allSelected = isCopyMode && count === orderedDays.length;
      const stateKey = allSelected ? '1' : '0';
      if (slot._lastColSlotKey === stateKey) continue;
      const nextHtml = renderColActionsSlotHtml(r, title, allSelected);
      if (slot._lastRenderedHtml !== nextHtml) {
        slot.innerHTML = nextHtml;
        slot._lastRenderedHtml = nextHtml;
      }
      slot._lastColSlotKey = stateKey;
    }
  }

  let lastPlannerUndoAction = null;

  function clearPlannerUndoAction(updateBar = true) {
    if (!lastPlannerUndoAction) return;
    lastPlannerUndoAction = null;
    if (updateBar && typeof document !== 'undefined') {
      updateClipboardBar();
    }
  }

  function undoPlannerAction() {
    if (!lastPlannerUndoAction || !Array.isArray(lastPlannerUndoAction.cells) || lastPlannerUndoAction.cells.length === 0) {
      showToast('عملیات اخیری برای بازگردانی وجود ندارد.', 'info');
      return false;
    }

    const action = lastPlannerUndoAction;
    lastPlannerUndoAction = null;
    const touchedDays = new Set();
    let lastRestoredInput = null;
    let anySpecialChanged = false;
    const specialChangedCoords = [];
    const restoreInput = (input, value) => {
      if (!input) return;
      setEditableFieldValue(input, value);
      // Restoring the whole action consumes this checkpoint; the next Undo should reach an earlier edit.
      const history = highlightFieldHistory.get(input);
      while (history?.undoStack.length && history.undoStack[history.undoStack.length - 1].raw === value) {
        history.undoStack.pop();
      }
      autoResizePlannerInput(input);
      lastRestoredInput = input;
    };

    action.cells.forEach(item => {
      const { destRow, destDayKey, prevTopic, prevTests, prevYalda, prevRest } = item;
      if (!appState.planner.blocks[destRow]) {
        appState.planner.blocks[destRow] = createEmptyBlock();
      }
      if (!appState.planner.blocks[destRow][destDayKey]) {
        appState.planner.blocks[destRow][destDayKey] = { topic: '', tests: '' };
      }
      const prevSpecialNow = getPlannerCellSpecialType(appState.planner.blocks[destRow][destDayKey]);
      const hadYalda = prevSpecialNow === 'yalda';
      const hadRest = prevSpecialNow === 'rest';
      const nextYalda = Boolean(prevYalda);
      const nextRest = !nextYalda && Boolean(prevRest);
      const cellSpecialChanged = hadYalda !== nextYalda || hadRest !== nextRest;
      const cellSpecialCardNeedsPatch = cellSpecialChanged || nextYalda || nextRest;
      if (cellSpecialCardNeedsPatch) {
        anySpecialChanged = true;
        specialChangedCoords.push({ dayKey: destDayKey, r: destRow });
      }
      appState.planner.blocks[destRow][destDayKey].topic = prevTopic || '';
      appState.planner.blocks[destRow][destDayKey].tests = prevTests || '';
      if (nextYalda) {
        appState.planner.blocks[destRow][destDayKey].yalda = true;
        delete appState.planner.blocks[destRow][destDayKey].rest;
      } else if (nextRest) {
        appState.planner.blocks[destRow][destDayKey].rest = true;
        delete appState.planner.blocks[destRow][destDayKey].yalda;
      } else {
        delete appState.planner.blocks[destRow][destDayKey].yalda;
        delete appState.planner.blocks[destRow][destDayKey].rest;
      }
      touchedDays.add(destDayKey);

      // به‌روزرسانی جراحی و مستقیم مقادیر اینپوت‌ها بدون بازسازی DOM
      if (!cellSpecialChanged) {
        const topicInp = document.querySelector(`.planner-input-topic[data-row="${destRow}"][data-day="${destDayKey}"]`);
        restoreInput(topicInp, prevTopic || '');
        const testsInp = document.querySelector(`.planner-input-tests[data-row="${destRow}"][data-day="${destDayKey}"]`);
        restoreInput(testsInp, prevTests || '');
        syncPlannerCardEmptyUnitWarning(destDayKey, destRow);
      }
    });

    if (lastRestoredInput) {
      registerActiveInput(lastRestoredInput);
    }

    touchedDays.forEach(dayKey => {
      if (cachedMeasuredHeights[appState.planner.rowCount]) {
        delete cachedMeasuredHeights[appState.planner.rowCount][dayKey];
      }
    });

    if (anySpecialChanged) {
      if (!patchPlannerEditorCardsInPlace(specialChangedCoords)) {
        refreshPlannerEditorPreservingScroll();
      }
      updateDesktopYaldaSetupChip();
      updateDesktopRestSetupChip();
    }
    updateClipboardBar();
    resetPlannerBudgets();
    syncPlannerDayRowHeights();
    patchPreviewPage('planner');
    debouncedSaveToLocalStorage(appState);
    return true;
  }

  function undoPastedContent() {
    if (lastPlannerUndoAction?.type !== 'paste') {
      showToast('عملیات جای‌گذاری اخیری برای بازگردانی وجود ندارد.', 'info');
      return false;
    }
    return undoPlannerAction();
  }

  function bindClipboardBarEvents() {
    const bar = document.getElementById('planner-clipboard-bar-container');
    if (!bar) return;
    const btnClose = bar.querySelector('#btn-clipboard-close');
    if (btnClose) {
      btnClose.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        resetPlannerCopying();
      });
    }
    const btnUndo = bar.querySelector('#btn-clipboard-undo');
    if (btnUndo) {
      btnUndo.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        undoPlannerAction();
      });
    }
    const btnDismiss = bar.querySelector('#btn-dismiss-undo-bar');
    if (btnDismiss) {
      btnDismiss.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        clearPlannerUndoAction();
      });
    }
    const btnYaldaDone = bar.querySelector('#btn-yalda-mode-done');
    if (btnYaldaDone) {
      btnYaldaDone.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        exitYaldaMode();
      });
    }
    const btnYaldaTextToggle = bar.querySelector('#btn-desktop-yalda-text-toggle');
    if (btnYaldaTextToggle) {
      btnYaldaTextToggle.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setYaldaMessageEditorOpen(!isYaldaMessageEditorOpen);
      });
    }
    bar.querySelectorAll('.btn-desktop-yalda-preset').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const presetId = btn.getAttribute('data-yalda-preset');
        const preset = YALDA_MESSAGE_PRESETS.find(p => p.id === presetId);
        if (preset) {
          applyPlannerYaldaMessage({ title: preset.title, subtitle: preset.subtitle }, { source: 'preset' });
        }
      });
    });
    const desktopTitleInp = bar.querySelector('#desktop-yalda-title-input');
    if (desktopTitleInp) {
      desktopTitleInp.addEventListener('input', (e) => {
        applyPlannerYaldaMessage({ title: e.target.value }, { source: 'desktop' });
      });
    }
    const desktopSubInp = bar.querySelector('#desktop-yalda-subtitle-input');
    if (desktopSubInp) {
      desktopSubInp.addEventListener('input', (e) => {
        applyPlannerYaldaMessage({ subtitle: e.target.value }, { source: 'desktop' });
      });
    }
    const btnRestDone = bar.querySelector('#btn-rest-mode-done');
    if (btnRestDone) {
      btnRestDone.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        exitRestMode();
      });
    }
    const btnRestTextToggle = bar.querySelector('#btn-desktop-rest-text-toggle');
    if (btnRestTextToggle) {
      btnRestTextToggle.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setRestMessageEditorOpen(!isRestMessageEditorOpen);
      });
    }
    bar.querySelectorAll('.btn-desktop-rest-preset').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const presetId = btn.getAttribute('data-rest-preset');
        const preset = REST_MESSAGE_PRESETS.find(p => p.id === presetId);
        if (preset) {
          applyPlannerRestMessage({ title: preset.title, subtitle: preset.subtitle }, { source: 'preset' });
        }
      });
    });
    const desktopRestTitleInp = bar.querySelector('#desktop-rest-title-input');
    if (desktopRestTitleInp) {
      desktopRestTitleInp.addEventListener('input', (e) => {
        applyPlannerRestMessage({ title: e.target.value }, { source: 'desktop' });
      });
    }
    const desktopRestSubInp = bar.querySelector('#desktop-rest-subtitle-input');
    if (desktopRestSubInp) {
      desktopRestSubInp.addEventListener('input', (e) => {
        applyPlannerRestMessage({ subtitle: e.target.value }, { source: 'desktop' });
      });
    }
  }

  function renderPlannerClipboardBarHtml() {
    // ۰-الف. در حالت انتخاب پارت‌های استراحت (در دسکتاپ)
    if (isRestMode) {
      const restCount = countActiveRestParts(appState && appState.planner);
      const msg = getPlannerRestMessage(appState && appState.planner);
      const countText = restCount > 0
        ? `${toPersianDigits(restCount)} پارت استراحت فعال`
        : 'پارت‌های استراحت را انتخاب کنید';
      return `
        <div id="planner-clipboard-bar" class="w-full bg-teal-50/95 border border-teal-300/90 text-teal-950 px-3 py-2 rounded-xl shadow-2xs hidden lg:flex flex-col gap-2 animate-fade-in mb-2 select-none" dir="rtl">
          <div class="flex items-center justify-between gap-3 w-full">
            <div class="flex items-center gap-2 min-w-0">
              ${renderRestMiniIconSvg('w-4 h-4 shrink-0')}
              <span class="text-xs font-bold text-teal-950 whitespace-nowrap">${countText}</span>
              <span class="text-[11px] text-teal-700/85 font-medium truncate">(روی هر پارت کلیک کنید؛ Shift+کلیک برای انتخاب بازه‌ای)</span>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                id="btn-desktop-rest-text-toggle"
                class="h-6 px-2.5 rounded-lg ${isRestMessageEditorOpen ? 'bg-teal-700 text-white border-teal-800' : 'bg-white hover:bg-teal-100 text-teal-800 border-teal-300'} border text-[11px] font-bold inline-flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs"
                title="ویرایش متن پارت استراحت"
              >
                <span>متن استراحت</span>
              </button>
              <button
                type="button"
                id="btn-rest-mode-done"
                class="h-6 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-700 text-[11px] font-bold inline-flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs"
                title="اتمام حالت استراحت (Esc)"
              >
                <span>✓ اتمام</span>
              </button>
            </div>
          </div>
          ${isRestMessageEditorOpen ? `
            <div class="pt-2 border-t border-teal-200/80 flex flex-col gap-2">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-[10.5px] font-bold text-teal-800 ml-1">متن آماده:</span>
                ${REST_MESSAGE_PRESETS.map(p => {
                  const isActive = msg.title === p.title && msg.subtitle === p.subtitle;
                  return `<button type="button" class="btn-desktop-rest-preset px-2.5 py-0.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${isActive ? 'bg-teal-700 text-white border-teal-800 shadow-2xs' : 'bg-white hover:bg-teal-100 text-teal-800 border-teal-200'}" data-rest-preset="${p.id}">${p.label}</button>`;
                }).join('')}
              </div>
              <div class="grid grid-cols-12 gap-2">
                <input
                  type="text"
                  id="desktop-rest-title-input"
                  maxlength="${FIELD_MAX_LENGTHS.planner.restTitle}"
                  data-maxlength-label="${FIELD_LENGTH_LABELS.restTitle}"
                  value="${sanitizeHtml(msg.title)}"
                  placeholder="عنوان استراحت (مثلاً استراحت)"
                  class="col-span-4 h-8 px-2.5 rounded-lg border border-teal-300 bg-white text-xs font-bold text-teal-950 focus:border-teal-500 focus:ring-1 focus:ring-teal-400 focus:outline-none"
                />
                <input
                  type="text"
                  id="desktop-rest-subtitle-input"
                  maxlength="${FIELD_MAX_LENGTHS.planner.restSubtitle}"
                  data-maxlength-label="${FIELD_LENGTH_LABELS.restSubtitle}"
                  value="${sanitizeHtml(msg.subtitle)}"
                  placeholder="متن زیرعنوان استراحت (اختیاری)"
                  class="col-span-8 h-8 px-2.5 rounded-lg border border-teal-300 bg-white text-xs text-slate-800 focus:border-teal-500 focus:ring-1 focus:ring-teal-400 focus:outline-none"
                />
              </div>
            </div>
          ` : ''}
        </div>
      `;
    }

    // ۰. در حالت انتخاب پارت‌های شب یلدا (در دسکتاپ)
    if (isYaldaMode) {
      const yaldaCount = countActiveYaldaParts(appState && appState.planner);
      const msg = getPlannerYaldaMessage(appState && appState.planner);
      const countText = yaldaCount > 0
        ? `${toPersianDigits(yaldaCount)} پارت یلدا فعال`
        : 'پارت‌های شب یلدا را انتخاب کنید';
      return `
        <div id="planner-clipboard-bar" class="w-full bg-rose-50/95 border border-rose-300/90 text-rose-950 px-3 py-2 rounded-xl shadow-2xs hidden lg:flex flex-col gap-2 animate-fade-in mb-2 select-none" dir="rtl">
          <div class="flex items-center justify-between gap-3 w-full">
            <div class="flex items-center gap-2 min-w-0">
              ${renderYaldaMiniIconSvg('w-4 h-4 shrink-0')}
              <span class="text-xs font-bold text-rose-950 whitespace-nowrap">${countText}</span>
              <span class="text-[11px] text-rose-700/85 font-medium truncate">(روی هر پارت کلیک کنید؛ Shift+کلیک برای انتخاب بازه‌ای)</span>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                id="btn-desktop-yalda-text-toggle"
                class="h-6 px-2.5 rounded-lg ${isYaldaMessageEditorOpen ? 'bg-rose-700 text-white border-rose-800' : 'bg-white hover:bg-rose-100 text-rose-800 border-rose-300'} border text-[11px] font-bold inline-flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs"
                title="ویرایش متن تبریک یلدا"
              >
                <span>متن تبریک</span>
              </button>
              <button
                type="button"
                id="btn-yalda-mode-done"
                class="h-6 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-700 text-[11px] font-bold inline-flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs"
                title="اتمام حالت یلدا (Esc)"
              >
                <span>✓ اتمام</span>
              </button>
            </div>
          </div>
          ${isYaldaMessageEditorOpen ? `
            <div class="pt-2 border-t border-rose-200/80 flex flex-col gap-2">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-[10.5px] font-bold text-rose-800 ml-1">متن آماده:</span>
                ${YALDA_MESSAGE_PRESETS.map(p => {
                  const isActive = msg.title === p.title && msg.subtitle === p.subtitle;
                  return `<button type="button" class="btn-desktop-yalda-preset px-2.5 py-0.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${isActive ? 'bg-rose-700 text-white border-rose-800 shadow-2xs' : 'bg-white hover:bg-rose-100 text-rose-800 border-rose-200'}" data-yalda-preset="${p.id}">${p.label}</button>`;
                }).join('')}
              </div>
              <div class="grid grid-cols-12 gap-2">
                <input
                  type="text"
                  id="desktop-yalda-title-input"
                  maxlength="${FIELD_MAX_LENGTHS.planner.yaldaTitle}"
                  data-maxlength-label="${FIELD_LENGTH_LABELS.yaldaTitle}"
                  value="${sanitizeHtml(msg.title)}"
                  placeholder="عنوان تبریک (مثلاً شب یلدا مبارک)"
                  class="col-span-4 h-8 px-2.5 rounded-lg border border-rose-300 bg-white text-xs font-bold text-rose-950 focus:border-rose-500 focus:ring-1 focus:ring-rose-400 focus:outline-none"
                />
                <input
                  type="text"
                  id="desktop-yalda-subtitle-input"
                  maxlength="${FIELD_MAX_LENGTHS.planner.yaldaSubtitle}"
                  data-maxlength-label="${FIELD_LENGTH_LABELS.yaldaSubtitle}"
                  value="${sanitizeHtml(msg.subtitle)}"
                  placeholder="متن زیرعنوان تبریک (اختیاری)"
                  class="col-span-8 h-8 px-2.5 rounded-lg border border-rose-300 bg-white text-xs text-slate-800 focus:border-rose-500 focus:ring-1 focus:ring-rose-400 focus:outline-none"
                />
              </div>
            </div>
          ` : ''}
        </div>
      `;
    }

    // ۱. در حالت کپی و انتخاب پارت‌ها: ساختار فشرده، استاندارد و شکیل مطابق طراحی سیستم
    if (isCopyMode && selectedParts.size > 0) {
      const count = selectedParts.size;
      return `
        <div id="planner-clipboard-bar" class="w-full bg-indigo-50/90 border border-indigo-200/90 text-indigo-950 px-2.5 sm:px-3 py-1.5 rounded-xl shadow-2xs hidden lg:flex items-center justify-between gap-2 sm:gap-3 animate-fade-in mb-2 select-none" dir="rtl">
          <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <span class="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-indigo-600 animate-pulse shrink-0"></span>
            <span id="clipboard-selected-counter" class="text-[10.5px] sm:text-xs font-bold text-indigo-950 whitespace-nowrap">${toPersianDigits(count)} پارت انتخاب شده</span>
            <span class="text-[11px] text-indigo-600/80 font-medium hidden sm:inline truncate">(روی «جای‌گذاری» در پارت مقصد کلیک کنید)</span>
          </div>

          <button 
            type="button" 
            id="btn-clipboard-close" 
            class="h-6 px-2 sm:px-2.5 rounded-lg bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-slate-300/80 hover:border-rose-300 text-xs font-bold inline-flex items-center gap-1 sm:gap-1.5 transition active:scale-95 cursor-pointer shadow-2xs shrink-0" 
            title="لغو کپی و بازگشت به ویرایش (Esc)"
            aria-label="لغو کپی"
          >
            <span class="text-xs font-bold leading-none">✕</span>
            <span class="text-[10px] sm:text-[11px]">لغو کپی</span>
          </button>
        </div>
      `;
    }

    // ۲. نوار بازگردانی محتوای جای‌گذاری‌شده یا پاک‌شده (Undo)
    if (!isCopyMode && lastPlannerUndoAction?.cells?.length > 0) {
      const isClear = lastPlannerUndoAction.type === 'clear';
      const isYaldaRemove = lastPlannerUndoAction.type === 'yalda-remove';
      const isRestRemove = lastPlannerUndoAction.type === 'rest-remove';
      const count = lastPlannerUndoAction.pastedCount || lastPlannerUndoAction.cells.length;
      const message = isYaldaRemove
        ? '✓ پارت یلدا حذف شد.'
        : (isRestRemove
            ? '✓ پارت استراحت حذف شد.'
            : (isClear
                ? `✓ ${toPersianDigits(count)} پارت پاک‌سازی شد.`
                : `✓ ${toPersianDigits(count)} پارت با موفقیت جای‌گذاری شد.`));
      const undoTitle = (isClear || isYaldaRemove || isRestRemove) ? 'بازگردانی محتوای پاک‌شده (Undo / Ctrl+Z)' : 'بازگردانی محتوای کپی‌شده (Undo / Ctrl+Z)';
      return `
        <div id="planner-clipboard-bar" class="w-full bg-emerald-50/90 border border-emerald-200/90 text-emerald-950 px-2.5 sm:px-3 py-1.5 rounded-xl shadow-2xs hidden lg:flex items-center justify-between gap-1.5 sm:gap-3 animate-fade-in mb-2 select-none" dir="rtl">
          <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <span class="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-600 animate-pulse shrink-0"></span>
            <span class="text-[10px] sm:text-xs font-bold text-emerald-950 whitespace-nowrap">${message}</span>
          </div>

          <div class="flex items-center gap-1 sm:gap-1.5 shrink-0" dir="ltr">
            <button 
              type="button" 
              id="btn-dismiss-undo-bar" 
              class="w-6 h-6 rounded-lg bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-800 border border-slate-300 text-xs font-bold inline-flex items-center justify-center transition active:scale-95 cursor-pointer shadow-2xs" 
              title="بستن این پیام"
              aria-label="بستن"
            >
              ✕
            </button>
            <button 
              type="button" 
              id="btn-clipboard-undo" 
              class="h-6 px-2 sm:px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1 sm:gap-1.5 shadow-2xs transition active:scale-95 cursor-pointer" 
              title="${undoTitle}"
            >
              <svg class="w-3.5 h-3.5 text-slate-950 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M3 10h10a5 5 0 015 5v2m-15-7l4-4m-4 4l4 4"></path></svg>
              <span class="text-[10px] sm:text-[11px] whitespace-nowrap">بازگردانی (Undo)</span>
            </button>
          </div>
        </div>
      `;
    }

    return '';
  }

  function updateMobileCopyControls() {
    const bar = document.getElementById('mobile-view-toggle-bar');
    const actions = bar?.firstElementChild;
    if (!actions) return;
    let controls = document.getElementById('mobile-copy-controls');
    if (!controls) {
      controls = document.createElement('div');
      controls.id = 'mobile-copy-controls';
      controls.className = 'items-center';
      controls.innerHTML = `
        <span id="mobile-copy-selected-count" role="status" aria-live="polite"></span>
        <button type="button" id="btn-mobile-cancel-copy" title="لغو کپی" aria-label="لغو کپی">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M7 7l10 10M7 17L17 7"></path></svg>
        </button>
      `;
      const cancelButton = controls.querySelector('#btn-mobile-cancel-copy');
      cancelButton?.addEventListener('click', () => resetPlannerCopying());
      actions.appendChild(controls);
    }
    const copying = activeTab === 'planner' && (isCopyMode || isMultiSelectMode);
    bar.setAttribute('data-copy-mode', String(copying));
    const counter = controls.querySelector('#mobile-copy-selected-count');
    const label = `${toPersianDigits(selectedParts.size)} پارت انتخاب شده`;
    if (counter && counter.textContent !== label) counter.textContent = label;
  }

  function updateClipboardBar() {
    updateMobileCopyControls();
    updateMobileYaldaControls();
    updateMobileRestControls();
    updateMobileUndoButton();
    const container = document.getElementById('planner-clipboard-bar-container');
    if (!container) return;
    const nextHtml = renderPlannerClipboardBarHtml();
    if (container._lastRenderedHtml === nextHtml) return;
    container.innerHTML = nextHtml;
    container._lastRenderedHtml = nextHtml;
    bindClipboardBarEvents();
  }

  function clearPlannerCells(cells) {
    const previousCells = [];
    const specialClearedCoords = [];
    const touchedDays = new Set();
    let anySpecialCleared = false;
    cells.forEach(({ dayKey, r }) => {
      const current = appState.planner.blocks?.[r]?.[dayKey];
      const prevSpecial = getPlannerCellSpecialType(current);
      const prevYalda = prevSpecial === 'yalda';
      const prevRest = prevSpecial === 'rest';
      if (!current || (!current.topic && !current.tests && !prevYalda && !prevRest)) return;
      if (prevYalda || prevRest) {
        anySpecialCleared = true;
        specialClearedCoords.push({ dayKey, r });
      }
      previousCells.push({
        destRow: r,
        destDayKey: dayKey,
        prevTopic: current.topic || '',
        prevTests: current.tests || '',
        prevYalda,
        prevRest
      });
      appState.planner.blocks[r][dayKey] = { topic: '', tests: '' };
      touchedDays.add(dayKey);

      if (!prevYalda && !prevRest) {
        const topicInp = document.querySelector(`.planner-input-topic[data-row="${r}"][data-day="${dayKey}"]`);
        const testsInp = document.querySelector(`.planner-input-tests[data-row="${r}"][data-day="${dayKey}"]`);
        if (topicInp) { setEditableFieldValue(topicInp, '', { recordUndo: true }); autoResizePlannerInput(topicInp); }
        if (testsInp) { setEditableFieldValue(testsInp, '', { recordUndo: true }); autoResizePlannerInput(testsInp); }
        syncPlannerCardEmptyUnitWarning(dayKey, r);
      }
    });
    if (previousCells.length === 0) return;

    if (typeof hideHighlightToolbar === 'function') {
      hideHighlightToolbar();
    }
    if (typeof document !== 'undefined' && document.activeElement) {
      const activeEl = document.activeElement;
      const tableContainer = document.getElementById('planner-editor-table-scroll');
      const inPlannerTable = Boolean(
        (tableContainer && typeof tableContainer.contains === 'function' && tableContainer.contains(activeEl)) ||
        (typeof activeEl.closest === 'function' && activeEl.closest('.planner-input-topic, .planner-input-tests'))
      );
      if (inPlannerTable && typeof activeEl.blur === 'function') {
        activeEl.blur();
      }
    }

    touchedDays.forEach(dayKey => {
      if (cachedMeasuredHeights[appState.planner.rowCount]) {
        delete cachedMeasuredHeights[appState.planner.rowCount][dayKey];
      }
    });
    resetPlannerBudgets();
    lastPlannerUndoAction = {
      type: 'clear',
      cells: previousCells,
      timestamp: Date.now()
    };
    if (isCopyMode || isMultiSelectMode) {
      resetPlannerCopying(true);
    } else {
      updateClipboardBar();
    }
    if (anySpecialCleared) {
      if (!patchPlannerEditorCardsInPlace(specialClearedCoords)) {
        refreshPlannerEditorPreservingScroll();
      }
      updateDesktopYaldaSetupChip();
      updateDesktopRestSetupChip();
      updateClipboardBar();
    }
    syncPlannerDayRowHeights();

    patchPreviewPage('planner');
    debouncedSaveToLocalStorage(appState);
  }

  function handleClearSinglePart(dayKey, r) {
    clearPlannerCells([{ dayKey, r }]);
  }

  function handleClearDay(dayKey) {
    clearPlannerCells(Array.from({ length: appState.planner.rowCount }, (_, r) => ({ dayKey, r })));
  }

  // مخفی‌سازی / نمایش روز در جدول برنامه و پیش‌نمایش PDF (روز تعطیل)
  function toggleDayVisibility(dayKey, dayLabel) {
    if (!dayKey) return;
    if (!appState.planner) {
      appState.planner = {};
    }
    if (!Array.isArray(appState.planner.hiddenDays)) {
      appState.planner.hiddenDays = [];
    }

    const idx = appState.planner.hiddenDays.indexOf(dayKey);
    const isNowHidden = (idx === -1);
    const formattedDayLabel = getDayLabel(dayKey) || dayLabel || dayKey;

    if (isNowHidden) {
      const orderedDays = getOrderedDays(appState.planner.startDay || 'sat', appState.planner.dayCount || 7);
      const remainingVisible = orderedDays.filter(d => d.key !== dayKey && !appState.planner.hiddenDays.includes(d.key));
      if (remainingVisible.length === 0) {
        showToast('حداقل یک روز باید در برنامه و پیش‌نمایش فعال باقی بماند.', 'warning');
        return;
      }
      appState.planner.hiddenDays.push(dayKey);
    } else {
      appState.planner.hiddenDays.splice(idx, 1);
    }

    // به‌روزرسانی سطر در جدول ویرایشگر (Page 2 setup)
    const row = document.querySelector('#planner-editor-table-scroll tr[data-day="' + dayKey + '"]');
    if (row) {
      row.classList.toggle('planner-day-row-hidden', isNowHidden);
      const badge = row.querySelector('.day-badge-pill');
      if (badge) {
        const theme = getDayTheme({ key: dayKey });
        if (isNowHidden) {
          badge.className = 'day-badge-pill inline-block px-3.5 py-1.5 rounded-xl bg-slate-300 text-slate-600 border border-slate-400 font-bold text-xs shadow-none tracking-wide';
        } else {
          badge.className = 'day-badge-pill inline-block px-3.5 py-1.5 rounded-xl ' + theme.badge + ' font-bold text-xs shadow-xs tracking-wide';
        }
      }
    }

    // به‌روزرسانی اسلات دکمه‌های اکشن روز
    const slot = document.querySelector('.planner-day-actions-slot[data-day="' + dayKey + '"]');
    if (slot) {
      const rowCount = appState.planner.rowCount || 6;
      let count = 0;
      if (isCopyMode) {
        for (let r = 0; r < rowCount; r++) {
          if (selectedParts.has(makePartKey(dayKey, r))) count++;
        }
      }
      const allSelected = isCopyMode && count === rowCount;
      const nextHtml = renderDayActionsSlotHtml(dayKey, formattedDayLabel, allSelected);
      slot.innerHTML = nextHtml;
      slot._lastRenderedHtml = nextHtml;
      slot._lastDaySlotKey = (allSelected ? '1' : '0') + '|' + (isNowHidden ? '1' : '0');
    }

    // ریست بودجه و به‌روزرسانی آنی پیش‌نمایش PDF
    resetPlannerBudgets();
    patchPreviewPage('planner');
    debouncedSaveToLocalStorage(appState);
  }

  function handleClearPartColumn(partIdx) {
    const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
    clearPlannerCells(orderedDays.map(d => ({ dayKey: d.key, r: partIdx })));
  }

  function resetPlannerCopying(keepUndo) {
    isCopyMode = false;
    isMultiSelectMode = false;
    selectedParts.clear();
    lastSelectedCoord = null;
    partClipboard = null;
    if (!keepUndo) {
      lastPlannerUndoAction = null;
    }
    if (typeof document !== 'undefined') {
      updatePlannerInteractionModeVisuals();
    }
    if (hasPushedCopyHistory) {
      hasPushedCopyHistory = false;
      silentHistoryBack();
    }
  }

  // ==================== مدیریت حالت انتخاب پارت یلدا ====================
  function updateDesktopYaldaSetupChip() {
    if (typeof document === 'undefined') return;
    const chip = document.getElementById('btn-desktop-yalda-mode');
    if (!chip) return;
    const yaldaCount = countActiveYaldaParts(appState && appState.planner);
    const active = Boolean(isYaldaMode);
    chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    chip.className = active
      ? 'hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-600 bg-rose-700 text-white shadow-xs transition cursor-pointer select-none shrink-0 text-[11px] font-bold leading-none active:scale-95'
      : (yaldaCount > 0
          ? 'hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-300 bg-rose-50/90 text-rose-900 hover:bg-rose-100/90 transition cursor-pointer select-none shrink-0 text-[11px] font-bold leading-none active:scale-95'
          : 'hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-rose-300 hover:bg-rose-50/70 hover:text-rose-900 transition cursor-pointer select-none shrink-0 text-[11px] font-bold leading-none active:scale-95');
    const countBadge = chip.querySelector('.desktop-yalda-count-badge');
    if (countBadge) {
      if (yaldaCount > 0) {
        countBadge.textContent = toPersianDigits(yaldaCount);
        countBadge.classList.remove('hidden');
      } else {
        countBadge.textContent = '';
        countBadge.classList.add('hidden');
      }
    }
  }

  function syncMobileYaldaPopoverUI() {
    if (typeof document === 'undefined') return;
    const popover = document.getElementById('mobile-yalda-message-popover');
    const textBtn = document.getElementById('btn-mobile-yalda-text');
    const shouldShow = Boolean(
      isYaldaMode &&
      isYaldaMessageEditorOpen &&
      activeTab === 'planner'
    );
    if (textBtn) {
      textBtn.setAttribute('aria-expanded', shouldShow ? 'true' : 'false');
    }
    if (!popover) return;
    popover.classList.toggle('hidden', !shouldShow);
    if (!shouldShow) return;

    const msg = getPlannerYaldaMessage(appState && appState.planner);
    const titleInput = document.getElementById('mobile-yalda-title-input');
    const subtitleInput = document.getElementById('mobile-yalda-subtitle-input');
    if (titleInput && document.activeElement !== titleInput && titleInput.value !== msg.title) {
      titleInput.value = msg.title;
    }
    if (subtitleInput && document.activeElement !== subtitleInput && subtitleInput.value !== msg.subtitle) {
      subtitleInput.value = msg.subtitle;
    }
    popover.querySelectorAll('.btn-yalda-preset').forEach(btn => {
      const pid = btn.getAttribute('data-yalda-preset');
      const preset = YALDA_MESSAGE_PRESETS.find(p => p.id === pid);
      const isMatch = Boolean(preset && preset.title === msg.title && preset.subtitle === msg.subtitle);
      btn.classList.toggle('bg-rose-600', isMatch);
      btn.classList.toggle('border-rose-300', isMatch);
      btn.classList.toggle('bg-rose-900/60', !isMatch);
    });
  }

  function updateMobileYaldaControls() {
    if (typeof document === 'undefined') return;
    const bar = document.getElementById('mobile-view-toggle-bar');
    const isPlannerTab = Boolean(activeTab === 'planner');
    const yaldaAvailable = Boolean(isPlannerTab && isSpecialPartEnabledInToolbar('yalda'));
    const yaldaActive = Boolean(isPlannerTab && isYaldaMode);
    if (bar) {
      bar.setAttribute('data-yalda-available', String(yaldaAvailable));
      bar.setAttribute('data-yalda-mode', String(yaldaActive));
    }
    const counter = document.getElementById('mobile-yalda-count');
    if (counter) {
      const count = countActiveYaldaParts(appState && appState.planner);
      const label = count > 0 ? `${toPersianDigits(count)} پارت یلدا` : 'انتخاب یلدا';
      if (counter.textContent !== label) counter.textContent = label;
    }
    syncMobileYaldaPopoverUI();
  }

  function enterYaldaMode() {
    if (activeTab !== 'planner') return false;
    if (isRestMode) {
      exitRestMode({ skipVisualUpdate: true });
    }
    if (isCopyMode || isMultiSelectMode) {
      resetPlannerCopying(true);
    }
    if (!isYaldaMode) {
      isYaldaMode = true;
      lastYaldaCoord = null;
      lastPlannerUndoAction = null;
      if (typeof window !== 'undefined' && window.history && typeof window.history.pushState === 'function') {
        if (pendingProgrammaticBacks === 0) {
          try {
            window.history.pushState({ plannerYaldaMode: true }, '');
            hasPushedYaldaHistory = true;
          } catch (e) {}
        } else {
          hasPushedYaldaHistory = false;
        }
      }
    }
    if (typeof document !== 'undefined') {
      updatePlannerInteractionModeVisuals();
      updateMobileYaldaControls();
      updateDesktopYaldaSetupChip();
    }
    return true;
  }

  function exitYaldaMode({ skipVisualUpdate = false } = {}) {
    const wasActive = Boolean(isYaldaMode || isYaldaMessageEditorOpen);
    isYaldaMode = false;
    isYaldaMessageEditorOpen = false;
    lastYaldaCoord = null;
    if (hasPushedYaldaHistory) {
      hasPushedYaldaHistory = false;
      silentHistoryBack();
    }
    if (typeof document !== 'undefined') {
      if (wasActive && !skipVisualUpdate) {
        updatePlannerInteractionModeVisuals();
        updateDesktopYaldaSetupChip();
      }
      updateMobileYaldaControls();
    }
    return wasActive;
  }

  function setYaldaMessageEditorOpen(open) {
    isYaldaMessageEditorOpen = Boolean(open) && isYaldaMode;
    syncMobileYaldaPopoverUI();
    updateClipboardBar();
    return isYaldaMessageEditorOpen;
  }

  function applyPlannerYaldaMessage({ title, subtitle } = {}, { source = '' } = {}) {
    if (!appState || !appState.planner) return false;
    setPlannerYaldaMessage(appState, { title, subtitle });
    const msg = getPlannerYaldaMessage(appState.planner);

    const rowCount = appState.planner.rowCount || 6;
    if (cachedMeasuredHeights[rowCount]) {
      const orderedDays = getOrderedDays(appState.planner.startDay || 'sat', appState.planner.dayCount || 7);
      orderedDays.forEach(d => {
        for (let r = 0; r < rowCount; r++) {
          if (isPlannerCellYalda(appState.planner.blocks?.[r]?.[d.key])) {
            delete cachedMeasuredHeights[rowCount][d.key];
            break;
          }
        }
      });
    }
    resetPlannerBudgets();

    if (typeof document !== 'undefined') {
      document.querySelectorAll('.planner-yalda-editor-title').forEach(el => {
        el.textContent = toPersianDigits(msg.title);
      });
      if (source !== 'mobile') {
        const mobTitle = document.getElementById('mobile-yalda-title-input');
        const mobSub = document.getElementById('mobile-yalda-subtitle-input');
        if (mobTitle && mobTitle.value !== msg.title) mobTitle.value = msg.title;
        if (mobSub && mobSub.value !== msg.subtitle) mobSub.value = msg.subtitle;
        syncMobileYaldaPopoverUI();
      }
      if (source !== 'desktop') {
        const deskTitle = document.getElementById('desktop-yalda-title-input');
        const deskSub = document.getElementById('desktop-yalda-subtitle-input');
        if (deskTitle && deskTitle.value !== msg.title) deskTitle.value = msg.title;
        if (deskSub && deskSub.value !== msg.subtitle) deskSub.value = msg.subtitle;
      }
      document.querySelectorAll('.btn-desktop-yalda-preset').forEach(btn => {
        const pid = btn.getAttribute('data-yalda-preset');
        const preset = YALDA_MESSAGE_PRESETS.find(p => p.id === pid);
        const isActive = Boolean(preset && preset.title === msg.title && preset.subtitle === msg.subtitle);
        btn.className = `btn-desktop-yalda-preset px-2.5 py-0.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${isActive ? 'bg-rose-700 text-white border-rose-800 shadow-2xs' : 'bg-white hover:bg-rose-100 text-rose-800 border-rose-200'}`;
      });
      if (source === 'preset') {
        updateClipboardBar();
        syncMobileYaldaPopoverUI();
      }
    }

    patchPreviewPage('planner');
    debouncedSaveToLocalStorage(appState);
    return true;
  }

  function togglePlannerCellYalda(dayKey, partIdx, isShift = false) {
    if (!appState || !appState.planner) return false;
    const rowCount = appState.planner.rowCount || 6;
    const orderedDays = getOrderedDays(appState.planner.startDay || 'sat', appState.planner.dayCount || 7);
    const dayIdx = orderedDays.findIndex(d => d.key === dayKey);
    if (dayIdx === -1 || !Number.isInteger(partIdx) || partIdx < 0 || partIdx >= rowCount) return false;

    const clickedCell = appState.planner.blocks?.[partIdx]?.[dayKey];
    const touchedDays = new Set();
    const changedCoords = [];
    let appliedState = !isPlannerCellYalda(clickedCell);
    let anyChanged = false;

    if (isShift && lastYaldaCoord) {
      appliedState = typeof lastYaldaCoord.appliedState === 'boolean'
        ? lastYaldaCoord.appliedState
        : !isPlannerCellYalda(clickedCell);
      const minDay = Math.min(lastYaldaCoord.dayIndex, dayIdx);
      const maxDay = Math.max(lastYaldaCoord.dayIndex, dayIdx);
      const minRow = Math.min(lastYaldaCoord.rowIndex, partIdx);
      const maxRow = Math.max(lastYaldaCoord.rowIndex, partIdx);
      for (let d = minDay; d <= maxDay; d++) {
        const dKey = orderedDays[d].key;
        for (let r = minRow; r <= maxRow; r++) {
          if (setPlannerCellYalda(appState, dKey, r, appliedState)) {
            anyChanged = true;
            touchedDays.add(dKey);
            changedCoords.push({ dayKey: dKey, r });
          }
        }
      }
    } else {
      if (setPlannerCellYalda(appState, dayKey, partIdx, appliedState)) {
        anyChanged = true;
        touchedDays.add(dayKey);
        changedCoords.push({ dayKey, r: partIdx });
      }
    }

    lastYaldaCoord = { dayIndex: dayIdx, rowIndex: partIdx, appliedState };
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
    updateDesktopYaldaSetupChip();
    updateDesktopRestSetupChip();
    updateClipboardBar();
    patchPreviewPage('planner');
    debouncedSaveToLocalStorage(appState);
    return true;
  }

  function removeYaldaSinglePart(dayKey, partIdx) {
    if (!appState || !appState.planner || !dayKey) return false;
    const cell = appState.planner.blocks?.[partIdx]?.[dayKey];
    if (!isPlannerCellYalda(cell)) return false;

    lastPlannerUndoAction = {
      type: 'yalda-remove',
      cells: [{
        destRow: partIdx,
        destDayKey: dayKey,
        prevTopic: cell.topic || '',
        prevTests: cell.tests || '',
        prevYalda: true
      }],
      timestamp: Date.now()
    };

    delete cell.yalda;
    const rowCount = appState.planner.rowCount || 6;
    if (cachedMeasuredHeights[rowCount]) {
      delete cachedMeasuredHeights[rowCount][dayKey];
    }
    resetPlannerBudgets();
    if (!patchPlannerEditorCardsInPlace([{ dayKey, r: partIdx }])) {
      refreshPlannerEditorPreservingScroll();
    }
    updateDesktopYaldaSetupChip();
    updateClipboardBar();
    patchPreviewPage('planner');
    debouncedSaveToLocalStorage(appState);
    return true;
  }

  function bindMobileYaldaBarEvents() {
    if (bindMobileYaldaBarEvents._bound || typeof document === 'undefined') return;
    bindMobileYaldaBarEvents._bound = true;

    document.getElementById('btn-mobile-yalda')?.addEventListener('click', () => {
      if (isYaldaMode) {
        exitYaldaMode();
      } else {
        enterYaldaMode();
      }
    });
    document.getElementById('btn-mobile-yalda-done')?.addEventListener('click', () => {
      exitYaldaMode();
    });
    document.getElementById('btn-mobile-yalda-text')?.addEventListener('click', () => {
      setYaldaMessageEditorOpen(!isYaldaMessageEditorOpen);
    });
    document.getElementById('btn-mobile-yalda-popover-close')?.addEventListener('click', () => {
      setYaldaMessageEditorOpen(false);
    });
    document.getElementById('mobile-yalda-presets')?.addEventListener('click', (e) => {
      const btn = e.target && typeof e.target.closest === 'function' ? e.target.closest('.btn-yalda-preset') : null;
      if (!btn) return;
      const presetId = btn.getAttribute('data-yalda-preset');
      const preset = YALDA_MESSAGE_PRESETS.find(p => p.id === presetId);
      if (preset) {
        applyPlannerYaldaMessage({ title: preset.title, subtitle: preset.subtitle }, { source: 'preset' });
      }
    });
    document.getElementById('mobile-yalda-title-input')?.addEventListener('input', (e) => {
      applyPlannerYaldaMessage({ title: e.target.value }, { source: 'mobile' });
    });
    document.getElementById('mobile-yalda-subtitle-input')?.addEventListener('input', (e) => {
      applyPlannerYaldaMessage({ subtitle: e.target.value }, { source: 'mobile' });
    });
  }

  // ==================== مدیریت حالت انتخاب پارت استراحت ====================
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
    if (counter) {
      const count = countActiveRestParts(appState && appState.planner);
      const label = count > 0 ? `${toPersianDigits(count)} پارت استراحت` : 'انتخاب استراحت';
      if (counter.textContent !== label) counter.textContent = label;
    }
    syncMobileRestPopoverUI();
  }

  function enterRestMode() {
    if (activeTab !== 'planner') return false;
    if (isYaldaMode) {
      exitYaldaMode({ skipVisualUpdate: true });
    }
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
    updateDesktopYaldaSetupChip();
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

