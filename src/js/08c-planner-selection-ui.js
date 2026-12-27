  function getPlannerCellEmptyUnitWarningByCoord(dayKey, r) {
    if (!appState || !appState.planner || !Array.isArray(appState.planner.blocks)) return null;
    const block = appState.planner.blocks[r];
    const item = block && block[dayKey];
    if (!item) return null;
    return getPlannerCellEmptyUnitWarning(item);
  }

  function getPlannerCardClasses(defaultClasses, isSelected, hasWarning, specialType = null) {
    const baseDefault = (defaultClasses || '').trim();
    const resolvedSpecial = specialType === 'rest' ? 'rest' : null;
    if (isSelected) {
      return 'planner-editor-card bg-indigo-50/95 border-2 border-indigo-600 ring-2 ring-indigo-500/20 shadow-md rounded-xl p-2 flex flex-col gap-1.5 transition';
    }
    if (resolvedSpecial === 'rest') {
      return 'planner-editor-card planner-card-rest rounded-xl p-2 flex flex-col gap-1.5 transition shadow-sm';
    }
    if (hasWarning) {
      return 'planner-editor-card planner-card-empty-unit-warning bg-red-100/90 border-2 border-red-500 ring-2 ring-red-500/20 shadow-sm rounded-xl p-2 flex flex-col gap-1.5 transition';
    }
    return ('planner-editor-card ' + baseDefault + ' rounded-xl p-2 flex flex-col gap-1.5 transition shadow-sm hover:border-indigo-300').trim();
  }

  function buildPartCardHeaderKey(specialType, isSelected, hasAnySelected, warningSig, isCrossPaste = false) {
    if (isRestMode) return specialType === 'rest' ? 'R1' : 'R0';
    if (isCopyMode) {
      if (isCrossPaste) return 'CP';
      if (isSelected) return 'C1';
      return hasAnySelected ? 'C0P1' : 'C0P0';
    }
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

    if (!isCopyMode && !isRestMode) {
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
    const restStr = specialType === 'rest' ? 'true' : 'false';
    const nextClassName = getPlannerCardClasses(defaultClasses, isSelected, hasWarning, specialType);

    if (card.getAttribute('data-empty-unit-warning') !== warnStr) {
      card.setAttribute('data-empty-unit-warning', warnStr);
    }
    if (card.getAttribute('data-empty-unit-sig') !== sigStr) {
      card.setAttribute('data-empty-unit-sig', sigStr);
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
        const isCrossPaste = Boolean(isCopyMode && isCrossStudentPasteMode());
        const headerKey = buildPartCardHeaderKey(specialType, isSelected, hasAnySelected, sigStr, isCrossPaste);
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
    const isLocked = Boolean(isCopyMode || isMultiSelectMode || isRestMode);
    const tableContainer = document.getElementById('planner-editor-table-scroll');
    if (tableContainer) {
      tableContainer.classList.toggle('mode-interactive-locked', isLocked);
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

    // Skip rewriting input attributes when table and lock state are unchanged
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

  // Patch only affected cards/slots during copy selection changes
  function updatePlannerSelectionPartial(changedCoords, affectedDays = null, affectedRows = null) {
    if (typeof document !== 'undefined' && appState && appState.planner) {
      const tableContainer = document.getElementById('planner-editor-table-scroll');
      const rowCount = appState.planner.rowCount;
      const hasNight = Boolean(appState.planner.hasNightRoutine);
      const selectedCount = selectedParts.size;
      const hasAnySelected = selectedCount > 0;
      const passOpts = { updateHeader: true, rowCount, hasNight, selectedCount, hasAnySelected };
      const root = (tableContainer && typeof tableContainer.querySelector === 'function') ? tableContainer : document;

      if (Array.isArray(changedCoords) && changedCoords.length > 0 && typeof root.querySelector === 'function') {
        for (let i = 0; i < changedCoords.length; i++) {
          const c = changedCoords[i];
          const card = root.querySelector(`.planner-editor-card[data-day="${c.dayKey}"][data-row="${c.r}"]`);
          if (card) {
            syncPlannerCardVisualAndHeader(card, passOpts);
          }
        }
      }

      if (affectedDays) {
        const hiddenDays = Array.isArray(appState.planner.hiddenDays) ? appState.planner.hiddenDays : [];
        affectedDays.forEach(dk => {
          const slot = typeof root.querySelector === 'function'
            ? root.querySelector(`.planner-day-actions-slot[data-day="${dk}"]`)
            : null;
          if (slot) syncSingleDayActionSlot(slot, rowCount, hiddenDays);
        });
      } else {
        updateAllDayActionSlots();
      }

      if (affectedRows) {
        const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
        affectedRows.forEach(r => {
          const slot = typeof root.querySelector === 'function'
            ? root.querySelector(`.planner-col-actions-slot[data-row="${r}"]`)
            : null;
          if (slot) syncSingleColActionSlot(slot, orderedDays);
        });
      } else {
        updateAllColumnActionSlots();
      }
    }
    updateClipboardBar();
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
    const specialType = (specialTypeOverride === 'rest' || specialTypeOverride === null)
      ? specialTypeOverride
      : getPlannerCellSpecialType(appState?.planner?.blocks?.[r]?.[dayKey]);
    const isRest = specialType === 'rest';

    if (isRestMode) {
      if (isRest) {
        return `<div class="flex items-center justify-center pb-0.5 min-h-[28px]"><button type="button" class="btn-toggle-rest-part w-full h-7 px-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white border border-teal-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer shadow-2xs" data-day="${dayKey}" data-row="${r}" title="لغو پارت استراحت"><svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><use href="#sp-ico-check"/></svg><span>پارت استراحت</span></button></div>`;
      }
      return `<div class="flex items-center justify-center pb-0.5 min-h-[28px]"><button type="button" class="btn-toggle-rest-part w-full h-7 px-2 rounded-lg bg-white hover:bg-teal-50 text-teal-800 border border-teal-300/90 text-[11px] font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs" data-day="${dayKey}" data-row="${r}" title="انتخاب این پارت برای استراحت (Shift+کلیک برای انتخاب بازه‌ای)">${renderRestMiniIconSvg('w-3.5 h-3.5 shrink-0')}<span>انتخاب استراحت</span></button></div>`;
    }

    if (isCopy) {
      if (isCrossStudentPasteMode()) {
        return `<div class="flex items-center justify-center pb-0.5 min-h-[28px] w-full"><button type="button" class="btn-paste-part w-full h-7 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-700/80 text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer shadow-2xs" data-day="${dayKey}" data-row="${r}" title="جای‌گذاری در این پارت"><svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><use href="#sp-ico-paste"/></svg><span>جای‌گذاری</span></button></div>`;
      }
      if (isSel) {
        return `<div class="flex items-center justify-center pb-0.5 min-h-[28px]"><button type="button" class="btn-toggle-part-tick w-full h-7 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white border border-indigo-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer shadow-2xs" data-day="${dayKey}" data-row="${r}" title="لغو انتخاب این پارت"><svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><use href="#sp-ico-check"/></svg><span>انتخاب شد</span></button></div>`;
      }

      const canPaste = selCount > 0;
      const pasteCls = canPaste
        ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs cursor-pointer'
        : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed opacity-40 pointer-events-none';
      return `<div class="flex items-center gap-1.5 pb-0.5 min-h-[28px] w-full"><button type="button" class="btn-toggle-part-tick h-7 px-1.5 rounded-lg bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-300 text-[10px] font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs shrink-0" data-day="${dayKey}" data-row="${r}" title="انتخاب این پارت برای کپی گروهی"><span class="w-3.5 h-3.5 rounded border border-slate-400 bg-slate-50 inline-block shrink-0"></span><span>انتخاب</span></button><button type="button" ${canPaste ? '' : 'disabled '}class="btn-paste-part flex-1 min-w-0 h-7 px-1.5 rounded-lg text-[10px] font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 ${pasteCls}" data-day="${dayKey}" data-row="${r}" title="${canPaste ? 'جای‌گذاری در این پارت' : 'پارتی برای جای‌گذاری انتخاب نشده است'}"><svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><use href="#sp-ico-paste"/></svg><span class="truncate">جای‌گذاری</span></button></div>`;
    }

    if (isRest) {
      return `<div class="flex items-center justify-between gap-1.5 pb-0.5 min-h-[28px] w-full" dir="rtl"><span class="inline-flex items-center gap-1 text-[11px] font-bold text-teal-900 min-w-0 truncate">${renderRestMiniIconSvg('w-4 h-4 shrink-0')}<span class="truncate">پارت استراحت</span></span><button type="button" class="btn-remove-rest-part shrink-0 h-7 px-2 rounded-lg bg-white hover:bg-teal-600 hover:text-white text-teal-700 hover:border-teal-600 border border-teal-300 text-[11px] font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs" data-day="${dayKey}" data-row="${r}" title="حذف حالت استراحت و بازگشت به پارت عادی" aria-label="حذف پارت استراحت"><svg class="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><use href="#sp-ico-x"/></svg><span>حذف</span></button></div>`;
    }

    const warning = (warningInfo !== undefined) ? warningInfo : getPlannerCellEmptyUnitWarningByCoord(dayKey, r);
    if (warning) {
      const safeWarningMsg = sanitizeHtml(warning.message);
      return `<div class="flex items-center gap-1.5 pb-0.5 min-h-[28px] w-full" dir="rtl"><button type="button" class="btn-empty-unit-warning flex-1 min-w-0 h-7 px-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white border border-red-700 text-[11px] font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs overflow-visible" data-day="${dayKey}" data-row="${r}" data-warning-message="${safeWarningMsg}" title="${safeWarningMsg}" aria-label="${safeWarningMsg}"><svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><use href="#sp-ico-warn"/></svg><span class="whitespace-nowrap overflow-visible">درس آزاد</span></button><button type="button" class="btn-clear-single-part shrink-0 h-7 px-2 rounded-lg bg-white hover:bg-rose-600 hover:text-white text-red-700 hover:border-rose-600 border border-red-300 text-xs font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs overflow-visible" data-day="${dayKey}" data-row="${r}" title="حذف محتوای این پارت" aria-label="حذف پارت"><svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><use href="#sp-ico-trash"/></svg><span class="whitespace-nowrap overflow-visible">حذف</span></button></div>`;
    }

    return `<div class="flex items-center gap-1.5 pb-0.5 min-h-[28px] w-full" dir="rtl"><button type="button" class="btn-copy-single-part flex-1 min-w-0 h-7 px-1.5 rounded-lg bg-white hover:bg-indigo-600 hover:text-white text-slate-700 border border-slate-300 text-xs font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs overflow-visible" data-day="${dayKey}" data-row="${r}" title="کپی این پارت" aria-label="کپی پارت"><svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><use href="#sp-ico-copy"/></svg><span class="whitespace-nowrap overflow-visible">کپی</span></button><button type="button" class="btn-clear-single-part flex-1 min-w-0 h-7 px-1.5 rounded-lg bg-white hover:bg-rose-600 hover:text-white text-slate-700 hover:border-rose-600 border border-slate-300 text-xs font-bold inline-flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs overflow-visible" data-day="${dayKey}" data-row="${r}" title="حذف محتوای این پارت" aria-label="حذف پارت"><svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><use href="#sp-ico-trash"/></svg><span class="whitespace-nowrap overflow-visible">حذف</span></button></div>`;
  }

  function renderDayActionsSlotHtml(dayKey, dayLabel, allDaySelected) {
    const isCrossPaste = Boolean(isCopyMode && isCrossStudentPasteMode());
    const isSel = Boolean(allDaySelected) && !isCrossPaste;
    const hiddenDays = Array.isArray(appState && appState.planner && appState.planner.hiddenDays)
      ? appState.planner.hiddenDays
      : [];
    const isHidden = hiddenDays.includes(dayKey);
    const copyCls = isCrossPaste
      ? 'bg-slate-100 text-slate-400 border-slate-200 opacity-50 cursor-not-allowed pointer-events-none'
      : (isSel
          ? 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-700 shadow-xs cursor-pointer'
          : 'bg-white hover:bg-indigo-600 hover:text-white text-slate-500 border-slate-300 cursor-pointer');
    const copyDisabledAttr = isCrossPaste ? 'disabled ' : '';
    const copyTitle = isCrossPaste
      ? 'در حالت جای‌گذاری از برنامه دانش‌آموز دیگر غیرفعال است'
      : `کپی / انتخاب کل روز ${dayLabel}`;
    const hideCls = isHidden
      ? 'bg-slate-200 hover:bg-slate-300 text-slate-700 border-slate-400'
      : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-300';
    const eyeIcon = isHidden
      ? '<svg class="w-3.5 h-3.5 shrink-0 text-slate-700" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><use href="#sp-ico-eye-off"/></svg>'
      : '<svg class="w-3.5 h-3.5 shrink-0 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><use href="#sp-ico-eye"/></svg>';
    return `<div class="flex flex-col items-center gap-1 w-full px-1"><button type="button" ${copyDisabledAttr}class="btn-copy-day-row btn-toggle-select-day w-full py-0.5 px-1.5 rounded-md border text-[10px] font-bold text-center inline-flex items-center justify-center shadow-2xs transition active:scale-95 ${copyCls}" data-day="${dayKey}" data-day-label="${dayLabel}" title="${copyTitle}">${isSel ? '✓ کپی روز' : 'کپی روز'}</button><button type="button" class="btn-clear-day w-full py-0.5 px-1.5 rounded-md bg-white hover:bg-rose-600 hover:text-white text-slate-500 border border-slate-300 text-[10px] font-bold text-center inline-flex items-center justify-center shadow-2xs transition active:scale-95 cursor-pointer" data-day="${dayKey}" data-day-label="${dayLabel}" title="پاک‌سازی کامل روز ${dayLabel}">پاکسازی</button><button type="button" class="btn-toggle-hide-day w-full py-0.5 px-1.5 rounded-md border text-[10px] font-bold text-center inline-flex items-center justify-center gap-1 shadow-2xs transition active:scale-95 cursor-pointer ${hideCls}" data-day="${dayKey}" data-day-label="${dayLabel}" title="${isHidden ? 'روز تعطیل است (مخفی در پیش‌نمایش). برای نمایش مجدد کلیک کنید' : 'مخفی‌سازی روز ' + dayLabel + ' در پیش‌نمایش PDF (روز تعطیل)'}" aria-label="${isHidden ? 'نمایش مجدد روز ' + dayLabel : 'مخفی‌سازی روز ' + dayLabel}">${eyeIcon}<span class="text-[9.5px] leading-none">${isHidden ? 'روز تعطیل' : 'نمایش'}</span></button></div>`;
  }

  function renderColActionsSlotHtml(partIdx, partTitle, allColSelected) {
    const isCrossPaste = Boolean(isCopyMode && isCrossStudentPasteMode());
    const isSel = Boolean(allColSelected) && !isCrossPaste;
    const copyCls = isCrossPaste
      ? 'bg-white/5 text-white/40 border-white/10 opacity-50 cursor-not-allowed pointer-events-none'
      : (isSel
          ? 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-400 shadow-xs cursor-pointer'
          : 'bg-white/10 hover:bg-white/20 text-white/90 hover:text-white border-white/20 cursor-pointer');
    const copyDisabledAttr = isCrossPaste ? 'disabled ' : '';
    const copyTitle = isCrossPaste
      ? 'در حالت جای‌گذاری از برنامه دانش‌آموز دیگر غیرفعال است'
      : `کپی / انتخاب کل ستون ${partTitle} در تمام روزها`;
    return `<button type="button" ${copyDisabledAttr}class="btn-copy-part-col btn-toggle-part-col-copy px-2 py-0.5 rounded text-[10px] font-bold transition shrink-0 active:scale-95 border ${copyCls}" data-row="${partIdx}" data-part-title="${partTitle}" title="${copyTitle}">${isSel ? '✓ کپی پارت' : 'کپی پارت'}</button><button type="button" class="btn-clear-column px-1.5 py-0.5 rounded bg-white/10 hover:bg-rose-600 text-white/80 hover:text-white border border-white/20 hover:border-rose-500 text-[10px] font-bold transition cursor-pointer shrink-0 active:scale-95" data-row="${partIdx}" data-part-title="${partTitle}" title="پاک‌سازی کامل ستون ${partTitle} در تمام روزها">پاکسازی</button>`;
  }

  function updateAllCardHeaders(cards = null) {
    if (!appState || !appState.planner) return;
    const rowCount = appState.planner.rowCount;
    const hasNight = Boolean(appState.planner && appState.planner.hasNightRoutine);
    const selectedCount = selectedParts.size;
    const hasAnySelected = selectedCount > 0;
    const cardList = cards || document.querySelectorAll('.planner-editor-card');

    const isCrossPaste = Boolean(isCopyMode && isCrossStudentPasteMode());
    for (let i = 0; i < cardList.length; i++) {
      const card = cardList[i];
      const dayKey = card.getAttribute('data-day');
      const r = parseInt(card.getAttribute('data-row'), 10);
      const isNight = Boolean(hasNight && r === rowCount - 1);
      const isSelected = isCopyMode && !isCrossPaste && selectedParts.has(makePartKey(dayKey, r));
      const cellItem = appState.planner.blocks?.[r]?.[dayKey];
      const specialType = getPlannerCellSpecialType(cellItem);
      const warning = specialType ? null : getPlannerCellEmptyUnitWarning(cellItem);
      const sigStr = warning ? warning.signature : '';
      const slot = card.querySelector('.planner-card-header-slot');
      if (slot) {
        const headerKey = buildPartCardHeaderKey(specialType, isSelected, hasAnySelected, sigStr, isCrossPaste);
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

  function syncSingleDayActionSlot(slot, rowCount, hiddenDays) {
    const dayKey = slot.getAttribute('data-day');
    const dayLabel = slot.getAttribute('data-day-label') || getDayLabel(dayKey) || dayKey;
    const isCrossPaste = Boolean(isCopyMode && isCrossStudentPasteMode());
    let count = 0;
    if (isCopyMode && !isCrossPaste) {
      for (let r = 0; r < rowCount; r++) {
        if (selectedParts.has(makePartKey(dayKey, r))) count++;
      }
    }
    const allSelected = isCopyMode && !isCrossPaste && count === rowCount;
    const isHidden = hiddenDays.includes(dayKey);
    const stateKey = (allSelected ? '1' : '0') + '|' + (isHidden ? '1' : '0') + '|' + (isCrossPaste ? '1' : '0');
    if (slot._lastDaySlotKey === stateKey) return;
    const nextHtml = renderDayActionsSlotHtml(dayKey, dayLabel, allSelected);
    if (slot._lastRenderedHtml !== nextHtml) {
      slot.innerHTML = nextHtml;
      slot._lastRenderedHtml = nextHtml;
    }
    slot._lastDaySlotKey = stateKey;
  }

  function updateAllDayActionSlots() {
    if (!appState || !appState.planner) return;
    const rowCount = appState.planner.rowCount;
    const hiddenDays = Array.isArray(appState.planner.hiddenDays) ? appState.planner.hiddenDays : [];
    const slots = document.querySelectorAll('.planner-day-actions-slot');
    for (let i = 0; i < slots.length; i++) {
      syncSingleDayActionSlot(slots[i], rowCount, hiddenDays);
    }
  }

  function syncSingleColActionSlot(slot, orderedDays) {
    const r = parseInt(slot.getAttribute('data-row'), 10);
    const title = slot.getAttribute('data-part-title') || ('پارت ' + toPersianDigits(r + 1));
    const isCrossPaste = Boolean(isCopyMode && isCrossStudentPasteMode());
    let count = 0;
    if (isCopyMode && !isCrossPaste) {
      for (let d = 0; d < orderedDays.length; d++) {
        if (selectedParts.has(makePartKey(orderedDays[d].key, r))) count++;
      }
    }
    const allSelected = isCopyMode && !isCrossPaste && count === orderedDays.length;
    const stateKey = (allSelected ? '1' : '0') + '|' + (isCrossPaste ? '1' : '0');
    if (slot._lastColSlotKey === stateKey) return;
    const nextHtml = renderColActionsSlotHtml(r, title, allSelected);
    if (slot._lastRenderedHtml !== nextHtml) {
      slot.innerHTML = nextHtml;
      slot._lastRenderedHtml = nextHtml;
    }
    slot._lastColSlotKey = stateKey;
  }

  function updateAllColumnActionSlots() {
    if (!appState || !appState.planner) return;
    const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
    const slots = document.querySelectorAll('.planner-col-actions-slot');
    for (let i = 0; i < slots.length; i++) {
      syncSingleColActionSlot(slots[i], orderedDays);
    }
  }

