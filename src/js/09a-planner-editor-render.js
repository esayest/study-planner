  function renderPlannerEditorCardInnerHtml({
    dayKey,
    dayLabel,
    rowIndex,
    item,
    isNight,
    isSelected,
    specialType,
    emptyUnitWarning,
    restMsg,
    isLocked
  }) {
    const isRest = specialType === 'rest';
    const topicPlaceholder = 'مبحث / کتاب...';
    const partLabelText = isNight ? 'روتین شبانه' : ('پارت ' + toPersianDigits(rowIndex + 1));
    const lockAttrs = isLocked ? 'contenteditable="false" tabindex="-1"' : 'contenteditable="true"';
    const lockClass = isLocked ? 'pointer-events-none' : '';
    const hasPreservedContent = Boolean(
      specialType && (
        (item && item.topic && stripHighlightMarkup(item.topic).trim()) ||
        (item && item.tests && stripHighlightMarkup(item.tests).trim())
      )
    );
    const headerHtml = renderPartCardHeaderHtml(
      dayKey,
      rowIndex,
      isNight,
      isSelected,
      isCopyMode,
      selectedParts.size,
      emptyUnitWarning,
      specialType
    );

    const bodyHtml = isRest
      ? `<div class="planner-rest-editor-preview select-none"><div class="planner-rest-editor-badge" aria-hidden="true">${renderRestMiniIconSvg('w-4 h-4')}</div><div class="planner-rest-editor-title font-peyda text-[11px] font-bold text-[#1b4d46] leading-snug px-1 truncate max-w-full">${sanitizeHtml(toPersianDigits(restMsg.title))}</div>${hasPreservedContent ? '<span class="text-[9.5px] font-medium text-amber-800 bg-amber-50/90 border border-amber-200/80 px-1.5 py-0.5 rounded-full leading-none">متن قبلی محفوظ است</span>' : ''}</div>`
      : `<div><div role="textbox" aria-multiline="true" data-highlightable="true" data-row="${rowIndex}" data-day="${dayKey}" data-field="topic" data-maxlength="${FIELD_MAX_LENGTHS.planner.topic}" data-maxlength-label="${FIELD_LENGTH_LABELS.topic}" enterkeyhint="enter" ${lockAttrs} aria-label="${dayLabel} - ${partLabelText} - مبحث" data-placeholder="${topicPlaceholder}" class="hl-editable planner-input-topic ${lockClass} w-full text-xs text-center px-2.5 py-1.5 rounded-lg border border-slate-300 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-400 focus:outline-none transition-colors bg-white font-medium shadow-2xs block leading-normal">${renderEditorHighlightedHtml((item && item.topic) || '')}</div></div><div><div role="textbox" aria-multiline="true" data-highlightable="true" data-row="${rowIndex}" data-day="${dayKey}" data-field="tests" data-maxlength="${FIELD_MAX_LENGTHS.planner.tests}" data-maxlength-label="${FIELD_LENGTH_LABELS.tests}" enterkeyhint="enter" ${lockAttrs} aria-label="${dayLabel} - ${partLabelText} - تست" data-placeholder="توضیحات..." class="hl-editable planner-input-tests ${lockClass} w-full text-xs text-center py-1 px-2 rounded-lg border border-slate-300 focus:border-amber-500 focus:ring-1 focus:ring-amber-400 focus:outline-none transition-colors font-bold bg-amber-50 text-amber-950 shadow-2xs block leading-normal">${renderEditorHighlightedHtml((item && item.tests) || '')}</div></div>`;

    return `<div class="planner-card-header-slot">${headerHtml}</div>${bodyHtml}`;
  }

  function renderPlannerEditorHtml() {
    if (isCrossStudentPasteMode()) {
      isCopyMode = true;
      isMultiSelectMode = false;
    } else if ((isCopyMode || isMultiSelectMode) && selectedParts.size === 0) {
      isCopyMode = false;
      isMultiSelectMode = false;
      partClipboard = null;
      lastSelectedCoord = null;
    }
    const rowCount = appState.planner.rowCount;
    const startDayKey = appState.planner.startDay || 'sat';
    const dayCount = appState.planner.dayCount || 7;
    const hasNightRoutine = Boolean(appState.planner && appState.planner.hasNightRoutine);
    const orderedDays = getOrderedDays(startDayKey, dayCount);
    const restActiveCount = countActiveRestParts(appState.planner);
    const restMsg = getPlannerRestMessage(appState.planner);
    const restModeActive = Boolean(isRestMode);
    const showDesktopRestChip = isSpecialPartEnabledInToolbar('rest');
    const showPlannerAiChip = typeof isPlannerAiEnabled === 'function' && isPlannerAiEnabled();
    const hasClipboard = Boolean(partClipboard && Array.isArray(partClipboard.items) && partClipboard.items.length > 0);
    const dayColWidth = 92;
    const partColWidth = 172;
    const tableWidth = dayColWidth + rowCount * partColWidth;
    const dayColStyle = `width: ${dayColWidth}px; min-width: ${dayColWidth}px; max-width: ${dayColWidth}px;`;
    const partColStyle = `width: ${partColWidth}px; min-width: ${partColWidth}px; max-width: ${partColWidth}px;`;
    const partCellStyle = `width:${partColWidth}px;min-width:${partColWidth}px;max-width:${partColWidth}px;`;
    const hiddenDaysArr = Array.isArray(appState && appState.planner && appState.planner.hiddenDays) ? appState.planner.hiddenDays : [];
    const hiddenDaysSet = hiddenDaysArr.length > 0 ? new Set(hiddenDaysArr) : null;
    const isLocked = Boolean(isCopyMode || isMultiSelectMode || restModeActive);

    let partColsHtml = '';
    let headerColsHtml = '';
    for (let r = 0; r < rowCount; r++) {
      partColsHtml += `<col style="${partColStyle}" />`;
      const isLast = r === rowCount - 1;
      const isNight = Boolean(hasNightRoutine && isLast);
      const title = isNight ? 'روتین شبانه' : ('پارت ' + toPersianDigits(r + 1));
      const thClass = isNight
        ? 'py-2 px-2 text-center bg-[#131d3b] text-white font-bold'
        : 'py-2 px-2 text-center bg-indigo-950 text-white font-bold';
      let colSelectedCount = 0;
      if (isCopyMode) {
        for (let di = 0; di < orderedDays.length; di++) {
          if (selectedParts.has(makePartKey(orderedDays[di].key, r))) colSelectedCount++;
        }
      }
      const allColSelected = isCopyMode && colSelectedCount === orderedDays.length;
      headerColsHtml += `
        <th class="${thClass}" style="${partColStyle}">
          <div class="flex flex-col items-center justify-center gap-1.5 px-1 py-0.5">
            <div class="text-xs font-bold text-white flex items-center justify-center gap-1 truncate w-full">
              ${isNight ? '<span class="text-amber-300 text-xs shrink-0">🌙</span>' : ''}
              <span class="text-white">${title}</span>
            </div>
            <div class="planner-col-actions-slot flex items-center justify-center gap-1.5 w-full" data-row="${r}" data-part-title="${title}">
              ${renderColActionsSlotHtml(r, title, allColSelected)}
            </div>
          </div>
        </th>
      `;
    }

    let html = `
      <div class="space-y-2 sm:space-y-3">
        <div class="planner-setup-bar bg-slate-50/90 p-1.5 sm:p-2 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col gap-1.5">
          <div class="planner-settings-grid grid grid-cols-3 gap-1.5">
            <div class="space-y-0.5 min-w-0">
              <label for="planner-day-count-select" class="text-[10px] font-bold text-slate-600 flex items-center gap-1 px-0.5 cursor-pointer whitespace-nowrap">
                <span class="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0"></span>
                <span>تعداد روز</span>
              </label>
              <select
                id="planner-day-count-select"
                class="planner-setting-select w-full"
              >
                ${[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map(num => `
                  <option value="${num}" ${num === dayCount ? 'selected' : ''}>${toPersianDigits(num)} روزه</option>
                `).join('')}
              </select>
            </div>

            <div class="space-y-0.5 min-w-0">
              <label for="planner-row-select" class="text-[10px] font-bold text-slate-600 flex items-center gap-1 px-0.5 cursor-pointer whitespace-nowrap">
                <span class="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0"></span>
                <span>تعداد پارت</span>
              </label>
              <select
                id="planner-row-select"
                class="planner-setting-select w-full"
              >
                ${[3, 4, 5, 6, 7, 8, 9, 10, 11].map(num => `
                  <option value="${num}" ${num === rowCount ? 'selected' : ''}>${toPersianDigits(num)} پارت</option>
                `).join('')}
              </select>
            </div>

            <div class="space-y-0.5 min-w-0">
              <label for="planner-start-day-select" class="text-[10px] font-bold text-slate-600 flex items-center gap-1 px-0.5 cursor-pointer whitespace-nowrap">
                <span class="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0"></span>
                <span>روز شروع</span>
              </label>
              <select
                id="planner-start-day-select"
                class="planner-setting-select w-full"
              >
                ${DAYS_OF_WEEK.map(d => `
                  <option value="${d.key}" ${d.key === startDayKey ? 'selected' : ''}>${d.label}</option>
                `).join('')}
              </select>
            </div>
          </div>

          <div class="planner-setup-meta flex items-center justify-between gap-2 px-0.5 flex-wrap">
            <label for="planner-night-routine-toggle" class="planner-night-toggle-chip inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border ${hasNightRoutine ? 'border-purple-300/90 bg-purple-50/80 text-purple-950' : 'border-slate-200 bg-white text-slate-600'} hover:bg-purple-50/60 transition cursor-pointer select-none shrink-0" title="تبدیل پارت آخر به روتین شبانه">
              <input
                type="checkbox"
                id="planner-night-routine-toggle"
                ${hasNightRoutine ? 'checked' : ''}
                class="w-3.5 h-3.5 rounded text-purple-600 focus:ring-purple-500 border-slate-300 transition cursor-pointer accent-purple-600 shrink-0"
              />
              <span class="text-[11px] font-bold leading-none whitespace-nowrap flex items-center gap-1">
                <span>🌙</span>
                <span>تبدیل پارت آخر به روتین شبانه</span>
              </span>
            </label>
            <div class="inline-flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                id="btn-planner-ai-next-week"
                class="${showPlannerAiChip ? 'inline-flex' : 'hidden'} items-center gap-1.5 px-2.5 py-1 rounded-lg border border-indigo-200/90 bg-indigo-50/80 text-indigo-900 hover:bg-indigo-100/80 hover:border-indigo-300 transition cursor-pointer select-none shrink-0 text-[11px] font-bold leading-none active:scale-95 shadow-2xs"
                title="تولید پیش‌نویس برنامه هفته بعد با هوش مصنوعی (آزمایشی)"
              >
                ${typeof renderPlannerAiIconSvg === 'function' ? renderPlannerAiIconSvg('w-3.5 h-3.5 shrink-0') : ''}
                <span class="whitespace-nowrap">هفته بعد با AI</span>
              </button>
              ${showDesktopRestChip ? `
                <button
                  type="button"
                  id="btn-desktop-rest-mode"
                  aria-pressed="${restModeActive ? 'true' : 'false'}"
                  class="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${restModeActive ? 'border-teal-600 bg-teal-700 text-white shadow-xs' : (restActiveCount > 0 ? 'border-teal-300 bg-teal-50/90 text-teal-900 hover:bg-teal-100/90' : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300 hover:bg-teal-50/70 hover:text-teal-900')} transition cursor-pointer select-none shrink-0 text-[11px] font-bold leading-none active:scale-95"
                  title="تنظیم پارت‌های استراحت و تجدید قوا"
                >
                  ${renderRestMiniIconSvg('w-3.5 h-3.5 shrink-0')}
                  <span class="whitespace-nowrap">پارت استراحت</span>
                  <span class="desktop-rest-count-badge ${restActiveCount > 0 ? '' : 'hidden'} px-1.5 py-0.5 rounded-full text-[10px] leading-none ${restModeActive ? 'bg-white/20 text-white' : 'bg-teal-600 text-white'}">${restActiveCount > 0 ? toPersianDigits(restActiveCount) : ''}</span>
                </button>
              ` : ''}
            </div>
          </div>
        </div>

        <div class="space-y-2 relative">
          <div id="planner-clipboard-bar-container">
            ${renderPlannerClipboardBarHtml()}
          </div>
          <div id="planner-editor-table-scroll" data-part-cols="${rowCount}" class="overflow-x-auto pb-4 custom-scrollbar rounded-xl border border-slate-300 shadow-sm bg-white ${(isCopyMode || isMultiSelectMode || restModeActive) ? 'mode-interactive-locked' : ''} ${restModeActive ? 'planner-rest-mode-active' : ''}">
            <table class="text-right border-collapse" style="--planner-part-cols: ${rowCount}; width: ${tableWidth}px; min-width: ${tableWidth}px; table-layout: fixed;">
              <colgroup>
                <col style="${dayColStyle}" />
                ${partColsHtml}
              </colgroup>
              <thead>
                <tr class="bg-indigo-950 text-white text-xs font-bold divide-x divide-x-reverse divide-indigo-800">
                  <th class="py-3 px-2 text-center bg-indigo-950 text-white font-bold" style="${dayColStyle}">روزهای هفته</th>
                  ${headerColsHtml}
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200 text-xs">
    `;

    for (let dIdx = 0; dIdx < orderedDays.length; dIdx++) {
      const d = orderedDays[dIdx];
      const theme = getDayTheme(d);
      const isDayHidden = Boolean(hiddenDaysSet && hiddenDaysSet.has(d.key));
      const rowHiddenClass = isDayHidden ? 'planner-day-row-hidden' : '';
      const dayBadgeClass = isDayHidden
        ? 'bg-slate-300 text-slate-600 border border-slate-400 font-bold text-xs shadow-none tracking-wide'
        : `${theme.badge} font-bold text-xs shadow-xs tracking-wide`;
      let daySelectedCount = 0;
      if (isCopyMode) {
        for (let r = 0; r < rowCount; r++) {
          if (selectedParts.has(makePartKey(d.key, r))) daySelectedCount++;
        }
      }
      const allDaySelected = isCopyMode && daySelectedCount === rowCount;
      const normalCardDefaultClasses = theme.cardBg + ' border ' + theme.border;
      let dayCellsHtml = '';

      for (let r = 0; r < rowCount; r++) {
        let block = appState.planner.blocks[r];
        if (!block) {
          block = createEmptyBlock();
          appState.planner.blocks[r] = block;
        }
        let item = block[d.key];
        if (!item) {
          item = { topic: '', tests: '' };
          block[d.key] = item;
        }
        const isNight = Boolean(hasNightRoutine && r === rowCount - 1);
        const defaultCardClasses = isNight
          ? 'bg-indigo-50/70 border border-indigo-300 ring-1 ring-indigo-400/20'
          : normalCardDefaultClasses;
        const isSelected = isCopyMode && selectedParts.has(makePartKey(d.key, r));
        const specialType = getPlannerCellSpecialType(item);
        const isRest = specialType === 'rest';
        const emptyUnitWarning = specialType ? null : getPlannerCellEmptyUnitWarning(item);
        const hasEmptyUnitWarning = Boolean(emptyUnitWarning);
        const cardClasses = getPlannerCardClasses(defaultCardClasses, isSelected, hasEmptyUnitWarning, specialType);

        dayCellsHtml += `<td class="p-1.5 align-middle h-full" style="${partCellStyle}"><div class="${cardClasses}" data-day="${d.key}" data-row="${r}" data-default-classes="${defaultCardClasses}" data-rest="${isRest ? 'true' : 'false'}" data-empty-unit-warning="${hasEmptyUnitWarning ? 'true' : 'false'}" data-empty-unit-sig="${emptyUnitWarning ? sanitizeHtml(emptyUnitWarning.signature) : ''}">${renderPlannerEditorCardInnerHtml({ dayKey: d.key, dayLabel: d.label, rowIndex: r, item, isNight, isSelected, specialType, emptyUnitWarning, restMsg, isLocked })}</div></td>`;
      }

      html += `
        <tr class="${theme.rowBg} ${rowHiddenClass} divide-x divide-x-reverse divide-slate-200 transition-colors" data-day="${d.key}">
          <td class="text-center font-bold bg-slate-100 py-2 px-1 align-middle" style="${dayColStyle}">
            <div class="flex flex-col items-center gap-1.5">
              <span class="day-badge-pill inline-block px-3.5 py-1.5 rounded-xl ${dayBadgeClass}" title="${sanitizeHtml(d.label)}">
                ${d.baseLabel || d.label}
              </span>
              ${d.cycle > 1 ? `<span class="text-[9.5px] font-bold text-slate-700 bg-white/90 border border-slate-300 px-1.5 py-0.5 rounded-md leading-none whitespace-nowrap">هفته ${toPersianDigits(d.cycle)}</span>` : ''}
              <div class="planner-day-actions-slot flex items-center justify-center w-full" data-day="${d.key}" data-day-label="${d.label}">
                ${renderDayActionsSlotHtml(d.key, d.label, allDaySelected)}
              </div>
            </div>
          </td>
          ${dayCellsHtml}
        </tr>
      `;
    }

    html += `
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    return html;
  }

  function autoResizePlannerInput(el) {
    if (!el) return;
    const isTests = el.classList.contains('planner-input-tests');
    const isTopic = el.classList.contains('planner-input-topic');
    if (!isTopic && !isTests) return;
    if (isHighlightEditableElement(el)) {
      if (el.style.height && el.style.height !== 'auto') {
        el.style.height = 'auto';
      }
      return;
    }
    el.style.height = 'auto';
    const minH = isTests ? 24 : 32;
    const targetH = Math.max(minH, el.scrollHeight);
    el.style.height = targetH + 'px';
  }

  function autoResizeAllPlannerInputs() {
    const table = document.getElementById('planner-editor-table-scroll');
    if (!table) return;
    table.querySelectorAll('.planner-input-topic, .planner-input-tests').forEach(el => {
      autoResizePlannerInput(el);
    });
  }

  // Equal-height editor rows are handled natively by CSS (no JS reflow)
  function syncPlannerRowHeightsForCard() {}

  function syncPlannerDayRowHeights() {}

  function handlePlannerInputActivate(e) {
    const target = e.target && typeof e.target.closest === 'function'
      ? (e.target.closest('.planner-input-topic, .planner-input-tests') || e.target)
      : e.target;
    registerActiveInput(target);
  }

  function handlePlannerFieldInput(target, field) {
    if (!target) return;
    clearPlannerUndoAction();
    registerActiveInput(target);
    autoResizePlannerInput(target);
    const row = parseInt(target.getAttribute('data-row'), 10);
    const day = target.getAttribute('data-day');
    if (!appState.planner.blocks[row]) {
      appState.planner.blocks[row] = createEmptyBlock();
    }
    if (!appState.planner.blocks[row][day]) {
      appState.planner.blocks[row][day] = { topic: '', tests: '' };
    }
    const nextVal = getEditableFieldValue(target);
    appState.planner.blocks[row][day][field] = nextVal;
    const cardEl = typeof target.closest === 'function' ? target.closest('.planner-editor-card') : null;
    syncPlannerCardEmptyUnitWarning(day, row, cardEl);
    const patchedDirectly = patchPlannerPreviewCellDirect(day, row, field, nextVal);
    if (!patchedDirectly) {
      if (cachedMeasuredHeights[appState.planner.rowCount]) {
        delete cachedMeasuredHeights[appState.planner.rowCount][day];
      }
      resetPlannerBudgets();
      requestPagePatch('planner');
    }
    debouncedSaveToLocalStorage(appState);
  }

  function makePlannerFieldInputHandler(field) {
    return (e) => {
      handlePlannerFieldInput(e.target, field);
    };
  }

  const handlePlannerTopicInput = makePlannerFieldInputHandler('topic');
  const handlePlannerTestsInput = makePlannerFieldInputHandler('tests');

  function bindPlannerCardInputs(rootEl) {
    const scope = rootEl || document;
    if (!scope || typeof scope.querySelectorAll !== 'function') return;
    const topicNodes = scope.querySelectorAll('.planner-input-topic');
    for (let i = 0; i < topicNodes.length; i++) {
      const input = topicNodes[i];
      input.addEventListener('focus', handlePlannerInputActivate);
      input.addEventListener('click', handlePlannerInputActivate);
      input.addEventListener('pointerdown', handlePlannerInputActivate);
      input.addEventListener('input', handlePlannerTopicInput);
    }
    const testsNodes = scope.querySelectorAll('.planner-input-tests');
    for (let i = 0; i < testsNodes.length; i++) {
      const input = testsNodes[i];
      input.addEventListener('focus', handlePlannerInputActivate);
      input.addEventListener('click', handlePlannerInputActivate);
      input.addEventListener('pointerdown', handlePlannerInputActivate);
      input.addEventListener('input', handlePlannerTestsInput);
    }
  }

