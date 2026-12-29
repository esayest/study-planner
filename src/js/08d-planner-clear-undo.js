  let lastPlannerUndoAction = null;

  function clearPlannerUndoAction(updateBar = true) {
    if (!lastPlannerUndoAction) return;
    lastPlannerUndoAction = null;
    if (updateBar && typeof document !== 'undefined') {
      updateClipboardBar();
    }
  }

  function hasPlannerUndoAction(action = lastPlannerUndoAction) {
    if (!action) return false;
    if (Array.isArray(action.cells) && action.cells.length > 0) return true;
    if (action.prevPlannerSnapshot) return true;
    if (action.type === 'ai-report-only' && (action.prevReportPatch || action.prevStudentMeta)) return true;
    return false;
  }

  function undoPlannerAction() {
    if (!hasPlannerUndoAction(lastPlannerUndoAction)) {
      showToast('عملیات اخیری برای بازگردانی وجود ندارد.', 'info');
      return false;
    }

    const action = lastPlannerUndoAction;
    lastPlannerUndoAction = null;
    const actionCells = Array.isArray(action.cells) ? action.cells : [];
    const touchedDays = new Set();
    let lastRestoredInput = null;
    let anySpecialChanged = false;
    let layoutRestored = false;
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

    if (action.prevPlannerSnapshot && appState && appState.planner) {
      const snap = action.prevPlannerSnapshot;
      appState.planner.rowCount = snap.rowCount;
      appState.planner.dayCount = snap.dayCount;
      appState.planner.startDay = snap.startDay;
      appState.planner.hasNightRoutine = Boolean(snap.hasNightRoutine);
      appState.planner.hiddenDays = Array.isArray(snap.hiddenDays) ? snap.hiddenDays.slice() : [];
      appState.planner.blocks = Array.isArray(snap.blocks)
        ? snap.blocks.map((row) => {
            const copy = createEmptyBlock();
            ALL_PLANNER_DAY_KEYS.forEach((k) => {
              const c = row && row[k];
              if (c && typeof c === 'object') {
                copy[k] = c.rest === true
                  ? { topic: c.topic || '', tests: c.tests || '', rest: true }
                  : { topic: c.topic || '', tests: c.tests || '' };
              }
            });
            return copy;
          })
        : [];
      cachedMeasuredHeights = {};
      layoutRestored = true;
    } else {
      actionCells.forEach(item => {
      const { destRow, destDayKey, prevTopic, prevTests, prevRest } = item;
      if (!appState.planner.blocks[destRow]) {
        appState.planner.blocks[destRow] = createEmptyBlock();
      }
      if (!appState.planner.blocks[destRow][destDayKey]) {
        appState.planner.blocks[destRow][destDayKey] = { topic: '', tests: '' };
      }
      const prevSpecialNow = getPlannerCellSpecialType(appState.planner.blocks[destRow][destDayKey]);
      const hadRest = prevSpecialNow === 'rest';
      const nextRest = Boolean(prevRest);
      const cellSpecialChanged = hadRest !== nextRest;
      const cellSpecialCardNeedsPatch = cellSpecialChanged || nextRest;
      if (cellSpecialCardNeedsPatch) {
        anySpecialChanged = true;
        specialChangedCoords.push({ dayKey: destDayKey, r: destRow });
      }
      appState.planner.blocks[destRow][destDayKey].topic = prevTopic || '';
      appState.planner.blocks[destRow][destDayKey].tests = prevTests || '';
      if (nextRest) {
        appState.planner.blocks[destRow][destDayKey].rest = true;
      } else {
        delete appState.planner.blocks[destRow][destDayKey].rest;
      }
      touchedDays.add(destDayKey);

      if (!cellSpecialChanged) {
        const topicInp = document.querySelector(`.planner-input-topic[data-row="${destRow}"][data-day="${destDayKey}"]`);
        restoreInput(topicInp, prevTopic || '');
        const testsInp = document.querySelector(`.planner-input-tests[data-row="${destRow}"][data-day="${destDayKey}"]`);
        restoreInput(testsInp, prevTests || '');
        syncPlannerCardEmptyUnitWarning(destDayKey, destRow);
      }
      });
    }

    if (lastRestoredInput) {
      registerActiveInput(lastRestoredInput);
    }

    if (!layoutRestored) {
      touchedDays.forEach(dayKey => {
        if (cachedMeasuredHeights[appState.planner.rowCount]) {
          delete cachedMeasuredHeights[appState.planner.rowCount][dayKey];
        }
      });
    }

    if (layoutRestored) {
      if (typeof document !== 'undefined' && activeTab === 'planner' && typeof renderEditorPanel === 'function') {
        renderEditorPanel();
      }
      updateDesktopRestSetupChip();
    } else if (anySpecialChanged) {
      if (!patchPlannerEditorCardsInPlace(specialChangedCoords)) {
        refreshPlannerEditorPreservingScroll();
      }
      updateDesktopRestSetupChip();
    }
    let studentMetaRestored = false;
    if (action.prevStudentMeta && appState && appState.student) {
      if (action.prevStudentMeta.hasWeeksPassed) {
        appState.student.weeksPassed = action.prevStudentMeta.weeksPassed;
        studentMetaRestored = true;
      }
      if (action.prevStudentMeta.hasTimeframe) {
        appState.student.timeframe = action.prevStudentMeta.timeframe;
        studentMetaRestored = true;
      }
      if (studentMetaRestored && typeof document !== 'undefined') {
        const weeksInput = document.querySelector('[data-prop="weeksPassed"]');
        if (weeksInput && 'value' in weeksInput) weeksInput.value = appState.student.weeksPassed || '';
        const timeframeInput = document.querySelector('[data-prop="timeframe"]');
        if (timeframeInput && 'value' in timeframeInput) timeframeInput.value = appState.student.timeframe || '';
      }
    }
    let reportMetaRestored = false;
    let reportSettingsRestored = false;
    if (action.prevReportPatch && appState && appState.report) {
      const rp = action.prevReportPatch;
      if (Array.isArray(rp.settings) && rp.settings.length > 0) {
        rp.settings.forEach((item) => {
          if (!item || !item.key) return;
          if (item.hadOwnProp) {
            appState.report[item.key] = item.prevValue;
          } else {
            delete appState.report[item.key];
          }
          reportSettingsRestored = true;
          reportMetaRestored = true;
        });
      }
      if (rp.progressKey && Array.isArray(rp.progress) && appState.report[rp.progressKey]) {
        const matrix = appState.report[rp.progressKey];
        rp.progress.forEach((entry) => {
          if (matrix[entry.gradeKey] && matrix[entry.gradeKey][entry.subjectId]) {
            matrix[entry.gradeKey][entry.subjectId] = {
              status: entry.prev.status || '',
              r1: entry.prev.r1 || '',
              r2: entry.prev.r2 || '',
              r3: entry.prev.r3 || '',
            };
            reportMetaRestored = true;
          }
        });
      }
      if (Array.isArray(rp.prevBooksSnapshot)) {
        appState.report.books = rp.prevBooksSnapshot.map((b) => ({
          id: b.id,
          name: b.name || '',
          topicsCovered: b.topicsCovered || '',
          notes: b.notes || '',
        }));
        reportMetaRestored = true;
      } else if (Array.isArray(rp.books) && Array.isArray(appState.report.books)) {
        rp.books.forEach((item) => {
          const target = appState.report.books.find((b) => b && b.id === item.id);
          if (target) {
            if (item.hasTopicsCovered) target.topicsCovered = item.prevTopicsCovered || '';
            if (item.hasNotes) target.notes = item.prevNotes || '';
            reportMetaRestored = true;
          }
        });
      }
      if (Array.isArray(rp.prevVideoClassesSnapshot)) {
        appState.report.videoClasses = rp.prevVideoClassesSnapshot.map((v) => ({
          id: v.id,
          subject: v.subject || '',
          source: v.source || '',
          progress: v.progress || '',
        }));
        reportMetaRestored = true;
      } else if (Array.isArray(rp.videoClasses) && Array.isArray(appState.report.videoClasses)) {
        rp.videoClasses.forEach((item) => {
          const target = appState.report.videoClasses.find((v) => v && v.id === item.id);
          if (target) {
            target.progress = item.prevProgress || '';
            reportMetaRestored = true;
          }
        });
      }
    }
    updateClipboardBar();
    if (layoutRestored || actionCells.length > 0) {
      resetPlannerBudgets();
      syncPlannerDayRowHeights();
      patchPreviewPage('planner');
    }
    if (studentMetaRestored) {
      patchPreviewPage('cover');
      patchPreviewPage('student');
      if (typeof updateActiveStudentBarUI === 'function') {
        updateActiveStudentBarUI();
      }
    }
    if (reportMetaRestored) {
      if (typeof resetReportBudgets === 'function') {
        resetReportBudgets();
      }
      if (reportSettingsRestored && typeof resolveStreamActiveGrade === 'function' && Array.isArray(REPORT_STREAM_ORDER)) {
        REPORT_STREAM_ORDER.forEach((key) => {
          resolveStreamActiveGrade(key, appState);
        });
      }
      patchPreviewPage('report');
      if (activeTab === 'report' && typeof renderEditorPanel === 'function') {
        renderEditorPanel();
      }
    }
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
    const btnTransferStudent = bar.querySelector('#btn-clipboard-copy-to-student, #btn-clipboard-switch-student');
    if (btnTransferStudent) {
      btnTransferStudent.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (typeof openStudentsModal === 'function') {
          openStudentsModal();
        }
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

    if (isCopyMode && isCrossStudentPasteMode()) {
      const count = partClipboard.items.length;
      return `
        <div id="planner-clipboard-bar" class="w-full bg-emerald-50/95 border border-emerald-300/90 text-emerald-950 px-2.5 sm:px-3 py-1.5 rounded-xl shadow-2xs hidden lg:flex items-center justify-between gap-2 sm:gap-3 animate-fade-in mb-2 select-none" dir="rtl">
          <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <span class="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-600 animate-pulse shrink-0"></span>
            <span id="clipboard-selected-counter" class="text-[10.5px] sm:text-xs font-bold text-emerald-950 whitespace-nowrap">${toPersianDigits(count)} پارت آماده جای‌گذاری</span>
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              id="btn-clipboard-switch-student"
              class="h-6 px-2 sm:px-2.5 rounded-lg bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] sm:text-[11px] font-bold inline-flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs shrink-0"
              title="انتخاب دانش‌آموز مقصد دیگر"
            >
              <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
              <span class="whitespace-nowrap">تغییر دانش‌آموز</span>
            </button>
            <button
              type="button"
              id="btn-clipboard-close"
              class="h-6 px-2 sm:px-2.5 rounded-lg bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-slate-300/80 hover:border-rose-300 text-xs font-bold inline-flex items-center gap-1 sm:gap-1.5 transition active:scale-95 cursor-pointer shadow-2xs shrink-0"
              title="لغو کپی و بازگشت به ویرایش (Esc)"
              aria-label="لغو کپی"
            >
              <span class="text-xs font-bold leading-none">✕</span>
              <span class="text-[10px] sm:text-[11px]">لغو</span>
            </button>
          </div>
        </div>
      `;
    }

    if (isCopyMode && selectedParts.size > 0) {
      const count = selectedParts.size;
      return `
        <div id="planner-clipboard-bar" class="w-full bg-indigo-50/90 border border-indigo-200/90 text-indigo-950 px-2.5 sm:px-3 py-1.5 rounded-xl shadow-2xs hidden lg:flex items-center justify-between gap-2 sm:gap-3 animate-fade-in mb-2 select-none" dir="rtl">
          <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <span class="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-indigo-600 animate-pulse shrink-0"></span>
            <span id="clipboard-selected-counter" class="text-[10.5px] sm:text-xs font-bold text-indigo-950 whitespace-nowrap">${toPersianDigits(count)} پارت انتخاب شده</span>
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              id="btn-clipboard-copy-to-student"
              class="h-6 px-2 sm:px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white border border-indigo-700 text-[10px] sm:text-[11px] font-bold inline-flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-2xs shrink-0"
              title="کپی به برنامه دانش‌آموز دیگر"
            >
              <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
              <span class="whitespace-nowrap">دانش‌آموز دیگر</span>
            </button>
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
        </div>
      `;
    }

    if (!isCopyMode && hasPlannerUndoAction(lastPlannerUndoAction)) {
      const isClear = lastPlannerUndoAction.type === 'clear';
      const isRestRemove = lastPlannerUndoAction.type === 'rest-remove';
      const isAiGenerate = lastPlannerUndoAction.type === 'ai-generate';
      const isAiReportOnly = lastPlannerUndoAction.type === 'ai-report-only';
      const count = lastPlannerUndoAction.pastedCount || (lastPlannerUndoAction.cells ? lastPlannerUndoAction.cells.length : 0);
      const message = isAiReportOnly
        ? '✓ گزارش پیشرفت صفحه ۴ با هوش مصنوعی تکمیل شد.'
        : (isAiGenerate
            ? '✓ برنامه هفته بعد با هوش مصنوعی تکمیل شد.'
            : (isRestRemove
                ? '✓ پارت استراحت حذف شد.'
                : (isClear
                    ? `✓ ${toPersianDigits(count)} پارت پاک‌سازی شد.`
                    : `✓ ${toPersianDigits(count)} پارت با موفقیت جای‌گذاری شد.`)));
      const undoTitle = isAiReportOnly
        ? 'بازگردانی تغییرات صفحه ۴ قبل از هوش مصنوعی (Undo / Ctrl+Z)'
        : (isAiGenerate
            ? 'بازگردانی برنامه قبل از هوش مصنوعی (Undo / Ctrl+Z)'
            : ((isClear || isRestRemove) ? 'بازگردانی محتوای پاک‌شده (Undo / Ctrl+Z)' : 'بازگردانی محتوای کپی‌شده (Undo / Ctrl+Z)'));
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
        <button type="button" id="btn-mobile-copy-to-student" title="کپی به دانش‌آموز دیگر" aria-label="کپی به دانش‌آموز دیگر">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
          <span id="mobile-copy-transfer-label">دانش‌آموز دیگر</span>
        </button>
        <button type="button" id="btn-mobile-cancel-copy" title="لغو کپی" aria-label="لغو کپی">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M7 7l10 10M7 17L17 7"></path></svg>
        </button>
      `;
      const transferButton = controls.querySelector('#btn-mobile-copy-to-student');
      transferButton?.addEventListener('click', () => {
        if (typeof openStudentsModal === 'function') {
          openStudentsModal();
        }
      });
      const cancelButton = controls.querySelector('#btn-mobile-cancel-copy');
      cancelButton?.addEventListener('click', () => resetPlannerCopying());
      actions.appendChild(controls);
    }
    const isCrossPaste = isCrossStudentPasteMode();
    const copying = activeTab === 'planner' && (isCopyMode || isMultiSelectMode || isCrossPaste);
    bar.setAttribute('data-copy-mode', String(copying));
    bar.setAttribute('data-cross-paste', String(Boolean(copying && isCrossPaste)));
    const counter = controls.querySelector('#mobile-copy-selected-count');
    const label = isCrossPaste
      ? `${toPersianDigits(partClipboard.items.length)} پارت آماده`
      : `${toPersianDigits(selectedParts.size)} پارت انتخاب شده`;
    if (counter && counter.textContent !== label) counter.textContent = label;
    const transferBtn = controls.querySelector('#btn-mobile-copy-to-student');
    const transferLabel = controls.querySelector('#mobile-copy-transfer-label');
    if (transferBtn) {
      const nextTitle = isCrossPaste ? 'تغییر دانش‌آموز مقصد' : 'کپی به دانش‌آموز دیگر';
      if (transferBtn.getAttribute('title') !== nextTitle) {
        transferBtn.setAttribute('title', nextTitle);
        transferBtn.setAttribute('aria-label', nextTitle);
      }
    }
    if (transferLabel) {
      const nextText = isCrossPaste ? 'تغییر دانش‌آموز' : 'دانش‌آموز دیگر';
      if (transferLabel.textContent !== nextText) transferLabel.textContent = nextText;
    }
  }

  function updateClipboardBar() {
    updateMobileCopyControls();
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
      const prevRest = prevSpecial === 'rest';
      if (!current || (!current.topic && !current.tests && !prevRest)) return;
      if (prevRest) {
        anySpecialCleared = true;
        specialClearedCoords.push({ dayKey, r });
      }
      previousCells.push({
        destRow: r,
        destDayKey: dayKey,
        prevTopic: current.topic || '',
        prevTests: current.tests || '',
        prevRest
      });
      appState.planner.blocks[r][dayKey] = { topic: '', tests: '' };
      touchedDays.add(dayKey);

      if (!prevRest) {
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
    if (!isCrossStudentPasteMode() && (isCopyMode || isMultiSelectMode)) {
      resetPlannerCopying(true);
    } else {
      updateClipboardBar();
    }
    if (anySpecialCleared) {
      if (!patchPlannerEditorCardsInPlace(specialClearedCoords)) {
        refreshPlannerEditorPreservingScroll();
      }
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

    const slot = document.querySelector('.planner-day-actions-slot[data-day="' + dayKey + '"]');
    if (slot) {
      const rowCount = appState.planner.rowCount || 6;
      const isCrossPaste = Boolean(isCopyMode && isCrossStudentPasteMode());
      let count = 0;
      if (isCopyMode && !isCrossPaste) {
        for (let r = 0; r < rowCount; r++) {
          if (selectedParts.has(makePartKey(dayKey, r))) count++;
        }
      }
      const allSelected = isCopyMode && !isCrossPaste && count === rowCount;
      const nextHtml = renderDayActionsSlotHtml(dayKey, formattedDayLabel, allSelected);
      slot.innerHTML = nextHtml;
      slot._lastRenderedHtml = nextHtml;
      slot._lastDaySlotKey = (allSelected ? '1' : '0') + '|' + (isNowHidden ? '1' : '0') + '|' + (isCrossPaste ? '1' : '0');
    }

    resetPlannerBudgets();
    patchPreviewPage('planner');
    debouncedSaveToLocalStorage(appState);
  }

  function handleClearPartColumn(partIdx) {
    const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
    clearPlannerCells(orderedDays.map(d => ({ dayKey: d.key, r: partIdx })));
  }

  function resetPlannerCopying(keepUndo = false, options = {}) {
    const preserveCrossStudent = Boolean(options && options.preserveCrossStudent);
    isCopyMode = false;
    isMultiSelectMode = false;
    selectedParts.clear();
    lastSelectedCoord = null;
    if (!preserveCrossStudent) {
      clearCrossStudentClipboard();
    }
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

