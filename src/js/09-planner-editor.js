  function renderPlannerEditorCardInnerHtml({
    dayKey,
    dayLabel,
    rowIndex,
    item,
    isNight,
    isSelected,
    specialType,
    emptyUnitWarning,
    yaldaMsg,
    restMsg,
    isLocked
  }) {
    const isYalda = specialType === 'yalda';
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

    const bodyHtml = isYalda
      ? `<div class="planner-yalda-editor-preview select-none"><div class="planner-yalda-editor-icons" aria-hidden="true">${renderYaldaPomegranateSvg('w-5 h-5')}${renderYaldaWatermelonSvg('w-5 h-5')}</div><div class="planner-yalda-editor-title font-peyda text-[11px] font-bold text-rose-950 leading-snug px-1 truncate max-w-full">${sanitizeHtml(toPersianDigits(yaldaMsg.title))}</div>${hasPreservedContent ? '<span class="text-[9.5px] font-medium text-emerald-800 bg-emerald-50/90 border border-emerald-200/80 px-1.5 py-0.5 rounded-full leading-none">متن قبلی محفوظ است</span>' : ''}</div>`
      : (isRest
          ? `<div class="planner-rest-editor-preview select-none"><div class="planner-rest-editor-badge" aria-hidden="true">${renderRestMiniIconSvg('w-4 h-4')}</div><div class="planner-rest-editor-title font-peyda text-[11px] font-bold text-[#1b4d46] leading-snug px-1 truncate max-w-full">${sanitizeHtml(toPersianDigits(restMsg.title))}</div>${hasPreservedContent ? '<span class="text-[9.5px] font-medium text-amber-800 bg-amber-50/90 border border-amber-200/80 px-1.5 py-0.5 rounded-full leading-none">متن قبلی محفوظ است</span>' : ''}</div>`
          : `<div><div role="textbox" aria-multiline="true" data-highlightable="true" data-row="${rowIndex}" data-day="${dayKey}" data-field="topic" data-maxlength="${FIELD_MAX_LENGTHS.planner.topic}" data-maxlength-label="${FIELD_LENGTH_LABELS.topic}" enterkeyhint="enter" ${lockAttrs} aria-label="${dayLabel} - ${partLabelText} - مبحث" data-placeholder="${topicPlaceholder}" class="hl-editable planner-input-topic ${lockClass} w-full text-xs text-center px-2.5 py-1.5 rounded-lg border border-slate-300 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-400 focus:outline-none transition bg-white font-medium shadow-2xs block leading-normal">${renderEditorHighlightedHtml((item && item.topic) || '')}</div></div><div><div role="textbox" aria-multiline="true" data-highlightable="true" data-row="${rowIndex}" data-day="${dayKey}" data-field="tests" data-maxlength="${FIELD_MAX_LENGTHS.planner.tests}" data-maxlength-label="${FIELD_LENGTH_LABELS.tests}" enterkeyhint="enter" ${lockAttrs} aria-label="${dayLabel} - ${partLabelText} - تست" data-placeholder="توضیحات..." class="hl-editable planner-input-tests ${lockClass} w-full text-xs text-center py-1 px-2 rounded-lg border border-slate-300 focus:border-amber-500 focus:ring-1 focus:ring-amber-400 focus:outline-none transition font-bold bg-amber-50 text-amber-950 shadow-2xs block leading-normal">${renderEditorHighlightedHtml((item && item.tests) || '')}</div></div>`);

    return `<div class="planner-card-header-slot">${headerHtml}</div>${bodyHtml}`;
  }

  // ==================== فرم صفحه ۲: برنامه هفتگی (چیدمان جابجاشده: پارت‌ها در ستون و روزها در سطر) ====================
  function renderPlannerEditorHtml() {
    if ((isCopyMode || isMultiSelectMode) && selectedParts.size === 0) {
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
    const yaldaActiveCount = countActiveYaldaParts(appState.planner);
    const yaldaMsg = getPlannerYaldaMessage(appState.planner);
    const yaldaModeActive = Boolean(isYaldaMode);
    const showDesktopYaldaChip = isSpecialPartEnabledInToolbar('yalda');
    const restActiveCount = countActiveRestParts(appState.planner);
    const restMsg = getPlannerRestMessage(appState.planner);
    const restModeActive = Boolean(isRestMode);
    const showDesktopRestChip = isSpecialPartEnabledInToolbar('rest');
    const hasClipboard = Boolean(partClipboard && Array.isArray(partClipboard.items) && partClipboard.items.length > 0);
    const dayColWidth = 92;
    const partColWidth = 172;
    const tableWidth = dayColWidth + rowCount * partColWidth;

    let html = `
      <div class="space-y-2 sm:space-y-3">
        <!-- نوار فشرده تنظیمات برنامه مطالعاتی (بهینه‌شده برای موبایل و دسکتاپ) -->
        <div class="planner-setup-bar bg-slate-50/90 p-1.5 sm:p-2 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col gap-1.5">
          <div class="planner-settings-grid grid grid-cols-3 gap-1.5">
            <!-- ۱. تعداد روزها -->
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

            <!-- ۲. تعداد پارت‌ها -->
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

            <!-- ۳. روز شروع -->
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
            <!-- ۴. روتین شبانه -->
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
            <!-- ۵. دکمه‌های پارت‌های ویژه (استراحت و شب یلدا در دسکتاپ؛ در موبایل درون نوار شناور پایین هستند) -->
            <div class="hidden lg:inline-flex items-center gap-1.5 shrink-0">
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
              ${showDesktopYaldaChip ? `
                <button
                  type="button"
                  id="btn-desktop-yalda-mode"
                  aria-pressed="${yaldaModeActive ? 'true' : 'false'}"
                  class="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${yaldaModeActive ? 'border-rose-600 bg-rose-700 text-white shadow-xs' : (yaldaActiveCount > 0 ? 'border-rose-300 bg-rose-50/90 text-rose-900 hover:bg-rose-100/90' : 'border-slate-200 bg-white text-slate-700 hover:border-rose-300 hover:bg-rose-50/70 hover:text-rose-900')} transition cursor-pointer select-none shrink-0 text-[11px] font-bold leading-none active:scale-95"
                  title="تنظیم پارت‌های مناسبتی شب یلدا"
                >
                  ${renderYaldaMiniIconSvg('w-3.5 h-3.5 shrink-0')}
                  <span class="whitespace-nowrap">پارت یلدا</span>
                  <span class="desktop-yalda-count-badge ${yaldaActiveCount > 0 ? '' : 'hidden'} px-1.5 py-0.5 rounded-full text-[10px] leading-none ${yaldaModeActive ? 'bg-white/20 text-white' : 'bg-rose-600 text-white'}">${yaldaActiveCount > 0 ? toPersianDigits(yaldaActiveCount) : ''}</span>
                </button>
              ` : ''}
            </div>
          </div>
        </div>

        <!-- جدول برنامه هفتگی (چیدمان جابجاشده) -->
        <div class="space-y-2 relative">
          <div id="planner-clipboard-bar-container">
            ${renderPlannerClipboardBarHtml()}
          </div>
          <div id="planner-editor-table-scroll" data-part-cols="${rowCount}" class="overflow-x-auto pb-4 custom-scrollbar rounded-xl border border-slate-300 shadow-sm bg-white ${(isCopyMode || isMultiSelectMode || yaldaModeActive || restModeActive) ? 'mode-interactive-locked' : ''} ${yaldaModeActive ? 'planner-yalda-mode-active' : ''} ${restModeActive ? 'planner-rest-mode-active' : ''}">
            <table class="text-right border-collapse" style="--planner-part-cols: ${rowCount}; width: ${tableWidth}px; min-width: ${tableWidth}px; table-layout: fixed;">
              <colgroup>
                <col style="width: ${dayColWidth}px; min-width: ${dayColWidth}px; max-width: ${dayColWidth}px;" />
                ${Array.from({ length: rowCount }).map(() => `<col style="width: ${partColWidth}px; min-width: ${partColWidth}px; max-width: ${partColWidth}px;" />`).join('')}
              </colgroup>
              <thead>
                <tr class="bg-indigo-950 text-white text-xs font-bold divide-x divide-x-reverse divide-indigo-800">
                  <th class="py-3 px-2 text-center bg-indigo-950 text-white font-bold" style="width: ${dayColWidth}px; min-width: ${dayColWidth}px; max-width: ${dayColWidth}px;">روزهای هفته</th>
                  ${Array.from({ length: rowCount }).map((_, r) => {
                    const isLast = r === rowCount - 1;
                    const isNight = Boolean(hasNightRoutine && isLast);
                    const title = isNight ? 'روتین شبانه' : ('پارت ' + toPersianDigits(r + 1));
                    const thClass = isNight
                      ? 'py-2 px-2 text-center bg-[#131d3b] text-white font-bold'
                      : 'py-2 px-2 text-center bg-indigo-950 text-white font-bold';
                    let colSelectedCount = 0;
                    if (isCopyMode) {
                      for (const d of orderedDays) {
                        if (selectedParts.has(makePartKey(d.key, r))) colSelectedCount++;
                      }
                    }
                    const allColSelected = isCopyMode && colSelectedCount === orderedDays.length;

                    return `
                      <th class="${thClass}" style="width: ${partColWidth}px; min-width: ${partColWidth}px; max-width: ${partColWidth}px;">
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
                  }).join('')}
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200 text-xs">
    `;

    orderedDays.forEach((d, dIdx) => {
      const theme = getDayTheme(d);
      const hiddenDays = Array.isArray(appState && appState.planner && appState.planner.hiddenDays) ? appState.planner.hiddenDays : [];
      const isDayHidden = hiddenDays.includes(d.key);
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

      html += `
        <tr class="${theme.rowBg} ${rowHiddenClass} divide-x divide-x-reverse divide-slate-200 transition-colors" data-day="${d.key}">
          <td class="text-center font-bold bg-slate-100 py-2 px-1 align-middle" style="width: ${dayColWidth}px; min-width: ${dayColWidth}px; max-width: ${dayColWidth}px;">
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
          ${Array.from({ length: rowCount }).map((_, r) => {
            const block = appState.planner.blocks[r] || createEmptyBlock();
            if (!appState.planner.blocks[r]) appState.planner.blocks[r] = block;
            if (!block[d.key]) block[d.key] = { topic: '', tests: '' };
            const item = block[d.key];
            const isNight = Boolean(hasNightRoutine && r === rowCount - 1);
            const defaultCardClasses = isNight
              ? 'bg-indigo-50/70 border border-indigo-300 ring-1 ring-indigo-400/20'
              : (theme.cardBg + ' border ' + theme.border);
            const isSelected = isCopyMode && selectedParts.has(makePartKey(d.key, r));
            const specialType = getPlannerCellSpecialType(item);
            const isYalda = specialType === 'yalda';
            const isRest = specialType === 'rest';
            const emptyUnitWarning = specialType ? null : getPlannerCellEmptyUnitWarning(item);
            const hasEmptyUnitWarning = Boolean(emptyUnitWarning);
            const cardClasses = getPlannerCardClasses(defaultCardClasses, isSelected, hasEmptyUnitWarning, specialType);
            const isLocked = Boolean(isCopyMode || isMultiSelectMode || yaldaModeActive || restModeActive);

            return `<td class="p-1.5 align-middle h-full" style="width:${partColWidth}px;min-width:${partColWidth}px;max-width:${partColWidth}px;"><div class="${cardClasses}" data-day="${d.key}" data-row="${r}" data-default-classes="${defaultCardClasses}" data-yalda="${isYalda ? 'true' : 'false'}" data-rest="${isRest ? 'true' : 'false'}" data-empty-unit-warning="${hasEmptyUnitWarning ? 'true' : 'false'}" data-empty-unit-sig="${emptyUnitWarning ? sanitizeHtml(emptyUnitWarning.signature) : ''}">${renderPlannerEditorCardInnerHtml({ dayKey: d.key, dayLabel: d.label, rowIndex: r, item, isNight, isSelected, specialType, emptyUnitWarning, yaldaMsg, restMsg, isLocked })}</div></td>`;
          }).join('')}
        </tr>
      `;
    });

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

  // هم‌قدسازی کارت‌های هر ردیف اکنون به‌صورت بومی توسط CSS انجام می‌شود (بدون reflow اجباری)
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

  function bindPlannerEditorEvents() {
    requestAnimationFrame(() => {
      updateHorizontalScrollHints();
    });
    const tableContainer = document.getElementById('planner-editor-table-scroll');
    if (tableContainer) {
      tableContainer.addEventListener('click', (e) => {
        // ۰-الف. دکمه انتخاب/لغو پارت استراحت در حالت استراحت
        const toggleRestBtn = e.target.closest('.btn-toggle-rest-part');
        if (toggleRestBtn) {
          e.stopPropagation();
          const dayKey = toggleRestBtn.getAttribute('data-day');
          const partIdx = parseInt(toggleRestBtn.getAttribute('data-row'), 10);
          togglePlannerCellRest(dayKey, partIdx, Boolean(e.shiftKey));
          return;
        }

        // دکمه حذف سریع حالت استراحت از یک پارت (بازگرداندن متن قبلی در صورت وجود)
        const removeRestBtn = e.target.closest('.btn-remove-rest-part');
        if (removeRestBtn) {
          e.stopPropagation();
          const dayKey = removeRestBtn.getAttribute('data-day');
          const partIdx = parseInt(removeRestBtn.getAttribute('data-row'), 10);
          removeRestSinglePart(dayKey, partIdx);
          return;
        }

        // ۰. دکمه انتخاب/لغو پارت یلدا در حالت یلدا
        const toggleYaldaBtn = e.target.closest('.btn-toggle-yalda-part');
        if (toggleYaldaBtn) {
          e.stopPropagation();
          const dayKey = toggleYaldaBtn.getAttribute('data-day');
          const partIdx = parseInt(toggleYaldaBtn.getAttribute('data-row'), 10);
          togglePlannerCellYalda(dayKey, partIdx, Boolean(e.shiftKey));
          return;
        }

        // دکمه حذف سریع حالت یلدا از یک پارت (بازگرداندن متن قبلی در صورت وجود)
        const removeYaldaBtn = e.target.closest('.btn-remove-yalda-part');
        if (removeYaldaBtn) {
          e.stopPropagation();
          const dayKey = removeYaldaBtn.getAttribute('data-day');
          const partIdx = parseInt(removeYaldaBtn.getAttribute('data-row'), 10);
          removeYaldaSinglePart(dayKey, partIdx);
          return;
        }

        // ۱. دکمه کپی پارت (شروع حالت کپی و انتخاب این پارت)
        const copyBtn = e.target.closest('.btn-copy-single-part');
        if (copyBtn) {
          e.stopPropagation();
          const dayKey = copyBtn.getAttribute('data-day');
          const partIdx = parseInt(copyBtn.getAttribute('data-row'), 10);
          startCopySinglePart(dayKey, partIdx);
          return;
        }

        // دکمه هشدار درس آزاد (بدون محتوا و اختیاری)
        const emptyUnitWarningBtn = e.target.closest('.btn-empty-unit-warning');
        if (emptyUnitWarningBtn) {
          e.stopPropagation();
          const warningMsg = emptyUnitWarningBtn.getAttribute('data-warning-message') || emptyUnitWarningBtn.getAttribute('title') || '';
          if (warningMsg) {
            showToast(warningMsg, 'warning');
          }
          return;
        }

        // دکمه پاک‌سازی تک‌پارت (بدون نیاز به مودال تایید)
        const clearPartBtn = e.target.closest('.btn-clear-single-part');
        if (clearPartBtn) {
          e.stopPropagation();
          const dayKey = clearPartBtn.getAttribute('data-day');
          const partIdx = parseInt(clearPartBtn.getAttribute('data-row'), 10);
          handleClearSinglePart(dayKey, partIdx);
          return;
        }

        // ۲. دکمه جای‌گذاری پارت در محل مقصد
        const pasteBtn = e.target.closest('.btn-paste-part');
        if (pasteBtn) {
          e.stopPropagation();
          if (pasteBtn.hasAttribute('disabled') || selectedParts.size === 0) {
            showToast('ابتدا حداقل یک پارت را برای کپی انتخاب کنید.', 'warning');
            return;
          }
          const dayKey = pasteBtn.getAttribute('data-day');
          const partIdx = parseInt(pasteBtn.getAttribute('data-row'), 10);
          pasteSelectedPartsAt(dayKey, partIdx);
          return;
        }

        // ۳. دکمه تیک انتخاب پارت
        const togglePartBtn = e.target.closest('.btn-toggle-part-tick, .btn-toggle-select-part');
        if (togglePartBtn) {
          e.stopPropagation();
          const dayKey = togglePartBtn.getAttribute('data-day');
          const partIdx = parseInt(togglePartBtn.getAttribute('data-row'), 10);
          togglePartSelection(dayKey, partIdx, Boolean(e.shiftKey));
          return;
        }

        // دکمه کپی / انتخاب کل روز
        const copyDayBtn = e.target.closest('.btn-copy-day-row, .btn-toggle-select-day');
        if (copyDayBtn) {
          e.stopPropagation();
          const dayKey = copyDayBtn.getAttribute('data-day');
          toggleDaySelection(dayKey);
          return;
        }

        // دکمه کپی / انتخاب کل ستون پارت
        const copyColBtn = e.target.closest('.btn-copy-part-col, .btn-toggle-part-col-copy');
        if (copyColBtn) {
          e.stopPropagation();
          const partIdx = parseInt(copyColBtn.getAttribute('data-row'), 10);
          togglePartColumnSelection(partIdx);
          return;
        }

        // ۴. دکمه پاک‌سازی روز
        const clearDayBtn = e.target.closest('.btn-clear-day');
        if (clearDayBtn) {
          e.stopPropagation();
          const dayKey = clearDayBtn.getAttribute('data-day');
          const dayLabel = clearDayBtn.getAttribute('data-day-label') || dayKey;
          handleClearDay(dayKey, dayLabel);
          return;
        }

        // دکمه مخفی‌سازی / نمایش روز در پیش‌نمایش PDF (تعطیلی روز)
        const toggleHideBtn = e.target.closest('.btn-toggle-hide-day');
        if (toggleHideBtn) {
          e.stopPropagation();
          const dayKey = toggleHideBtn.getAttribute('data-day');
          const dayLabel = toggleHideBtn.getAttribute('data-day-label') || dayKey;
          toggleDayVisibility(dayKey, dayLabel);
          return;
        }

        // ۵. دکمه پاک‌سازی ستون پارت
        const clearColBtn = e.target.closest('.btn-clear-column');
        if (clearColBtn) {
          e.stopPropagation();
          const partIdx = parseInt(clearColBtn.getAttribute('data-row'), 10);
          const partTitle = clearColBtn.getAttribute('data-part-title') || ('پارت ' + toPersianDigits(partIdx + 1));
          handleClearPartColumn(partIdx, partTitle);
          return;
        }

        // ۶. لمس یا کلیک روی بدنه کارت در حالت استراحت، یلدا یا کپی
        if (isRestMode) {
          const card = e.target.closest('.planner-editor-card');
          if (card) {
            e.preventDefault();
            e.stopPropagation();
            const dayKey = card.getAttribute('data-day');
            const partIdx = parseInt(card.getAttribute('data-row'), 10);
            togglePlannerCellRest(dayKey, partIdx, Boolean(e.shiftKey));
            return;
          }
        }

        if (isYaldaMode) {
          const card = e.target.closest('.planner-editor-card');
          if (card) {
            e.preventDefault();
            e.stopPropagation();
            const dayKey = card.getAttribute('data-day');
            const partIdx = parseInt(card.getAttribute('data-row'), 10);
            togglePlannerCellYalda(dayKey, partIdx, Boolean(e.shiftKey));
            return;
          }
        }

        if (isCopyMode) {
          const card = e.target.closest('.planner-editor-card');
          if (card) {
            e.preventDefault();
            e.stopPropagation();
            const dayKey = card.getAttribute('data-day');
            const partIdx = parseInt(card.getAttribute('data-row'), 10);
            togglePartSelection(dayKey, partIdx, Boolean(e.shiftKey));
            return;
          }
        }

        const activeCardInput = e.target && typeof e.target.closest === 'function'
          ? e.target.closest('.planner-input-topic, .planner-input-tests')
          : null;
        if (activeCardInput) {
          registerActiveInput(activeCardInput);
        }
      });

      // تفویض متمرکز رویدادهای ورودی کارت‌ها روی کانتینر جدول (حذف صدها listener تکراری به ازای هر سلول)
      tableContainer._hasDelegatedCardInputs = true;
      const handleDelegatedActivate = (e) => {
        const input = e.target && typeof e.target.closest === 'function'
          ? e.target.closest('.planner-input-topic, .planner-input-tests')
          : null;
        if (input) registerActiveInput(input);
      };
      tableContainer.addEventListener('focusin', handleDelegatedActivate);
      tableContainer.addEventListener('pointerdown', handleDelegatedActivate);
      tableContainer.addEventListener('input', (e) => {
        const input = e.target && typeof e.target.closest === 'function'
          ? e.target.closest('.planner-input-topic, .planner-input-tests')
          : null;
        if (!input) return;
        const field = input.classList.contains('planner-input-tests') ? 'tests' : 'topic';
        handlePlannerFieldInput(input, field);
      });

      // جلوگیری از انتخاب ناخواسته متن با Shift+Click هنگام انتخاب بازه‌ای پارت‌ها در حالت کپی، یلدا یا استراحت
      tableContainer.addEventListener('mousedown', (e) => {
        if ((isCopyMode || isMultiSelectMode || isYaldaMode || isRestMode) && e.shiftKey && e.target.closest('.btn-toggle-select-part, .btn-toggle-part-tick, .btn-toggle-yalda-part, .btn-toggle-rest-part, .planner-editor-card')) {
          e.preventDefault();
        }
      });

      // پشتیبانی از گسترش عمودی فیلد مبحث و پیمایش هوشمند صفحه‌گسترده با کیبورد (Tab / جهت‌نماها / Ctrl+Enter)
      const focusPlannerCellInput = (targetEl, { selectAll = false } = {}) => {
        if (!targetEl) return false;
        targetEl.focus({ preventScroll: true });
        if (selectAll) {
          selectAllEditableContent(targetEl);
        } else {
          const endPos = stripHighlightMarkup(getEditableFieldValue(targetEl)).length;
          setEditableSelectionOffsets(targetEl, endPos, endPos);
        }
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        return true;
      };

      const findPlannerCellInput = (dayKey, rowIdx, field) => {
        const cls = field === 'tests' ? '.planner-input-tests' : '.planner-input-topic';
        return tableContainer.querySelector(cls + '[data-day="' + dayKey + '"][data-row="' + rowIdx + '"]');
      };

      const isPlaintextParagraphRtl = (text, offset) => {
        const str = String(text || '');
        const pos = Math.max(0, Math.min(offset || 0, str.length));
        const lineStart = str.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
        const nextNl = str.indexOf('\n', pos);
        const lineEnd = nextNl === -1 ? str.length : nextNl;
        const line = str.slice(lineStart, lineEnd);
        for (let i = 0; i < line.length; i++) {
          const code = line.charCodeAt(i);
          if (
            (code >= 0x0041 && code <= 0x005A) ||
            (code >= 0x0061 && code <= 0x007A) ||
            (code >= 0x00C0 && code <= 0x02B8)
          ) {
            return false;
          }
          if (
            (code >= 0x0590 && code <= 0x05FF) ||
            (code >= 0x0620 && code <= 0x064A) ||
            (code >= 0x066E && code <= 0x06D5 && code !== 0x0670) ||
            (code >= 0x06FA && code <= 0x06FF) ||
            (code >= 0x0750 && code <= 0x077F) ||
            (code >= 0x08A0 && code <= 0x08FF) ||
            (code >= 0xFB1D && code <= 0xFDFF) ||
            (code >= 0xFE70 && code <= 0xFEFF)
          ) {
            return true;
          }
        }
        return false;
      };

      tableContainer.addEventListener('keydown', (e) => {
        if (isCopyMode || isMultiSelectMode || isYaldaMode || isRestMode) return;
        const topicInput = e.target.closest('.planner-input-topic');
        const testsInput = e.target.closest('.planner-input-tests');
        const activeInput = topicInput || testsInput;
        if (!activeInput) return;

        const currentDay = activeInput.getAttribute('data-day');
        const currentRow = parseInt(activeInput.getAttribute('data-row'), 10);
        const currentField = topicInput ? 'topic' : 'tests';
        const rowCount = appState.planner.rowCount;
        const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
        const currentDayIdx = orderedDays.findIndex(d => d.key === currentDay);
        if (currentDayIdx === -1 || Number.isNaN(currentRow)) return;

        // ۱. پیمایش سریع با Tab و Shift+Tab مستقیم بین سلول‌ها (عبور از دکمه‌های هدر کارت)
        if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
          let nextDayIdx = currentDayIdx;
          let nextRow = currentRow;
          let nextField = currentField;

          if (!e.shiftKey) {
            if (currentField === 'topic') {
              nextField = 'tests';
            } else {
              nextField = 'topic';
              nextRow = currentRow + 1;
              if (nextRow >= rowCount) {
                nextRow = 0;
                nextDayIdx = currentDayIdx + 1;
              }
            }
          } else {
            if (currentField === 'tests') {
              nextField = 'topic';
            } else {
              nextField = 'tests';
              nextRow = currentRow - 1;
              if (nextRow < 0) {
                nextRow = rowCount - 1;
                nextDayIdx = currentDayIdx - 1;
              }
            }
          }

          let target = null;
          while (nextDayIdx >= 0 && nextDayIdx < orderedDays.length) {
            target = findPlannerCellInput(orderedDays[nextDayIdx].key, nextRow, nextField);
            if (target) break;
            if (!e.shiftKey) {
              if (nextField === 'topic') {
                nextField = 'tests';
              } else {
                nextField = 'topic';
                nextRow++;
                if (nextRow >= rowCount) {
                  nextRow = 0;
                  nextDayIdx++;
                }
              }
            } else {
              if (nextField === 'tests') {
                nextField = 'topic';
              } else {
                nextField = 'tests';
                nextRow--;
                if (nextRow < 0) {
                  nextRow = rowCount - 1;
                  nextDayIdx--;
                }
              }
            }
          }
          if (target) {
            e.preventDefault();
            focusPlannerCellInput(target, { selectAll: true });
          }
          return;
        }

        // ۲. پیمایش با کلیدهای جهت‌نما (مطابق چیدمان راست‌به‌چپ RTL؛ Alt+جهت‌نما همیشه به سلول مجاور می‌پرد)
        if (
          (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
          !e.ctrlKey && !e.metaKey && !e.shiftKey
        ) {
          const val = stripHighlightMarkup(getEditableFieldValue(activeInput));
          const selOffsets = getEditableSelectionOffsets(activeInput);
          const selStart = selOffsets.start;
          const selEnd = selOffsets.end;
          const hasSelection = selStart !== selEnd;
          const forceJump = Boolean(e.altKey);

          let shouldMove = false;
          if (forceJump) {
            shouldMove = true;
          } else if (!hasSelection) {
            if (e.key === 'ArrowUp') {
              shouldMove = selStart === 0 || val.indexOf('\n') === -1 || val.lastIndexOf('\n', selStart - 1) === -1;
            } else if (e.key === 'ArrowDown') {
              shouldMove = val.indexOf('\n') === -1 || val.indexOf('\n', selEnd) === -1;
            } else if (e.key === 'ArrowLeft') {
              // با unicode-bidi: plaintext، در پاراگراف RTL سمت چپ انتهای متن و در پاراگراف LTR (مثل اعداد و انگلیسی) ابتدای متن است
              const isRtlLine = isPlaintextParagraphRtl(val, selStart);
              shouldMove = val.length === 0 || (isRtlLine ? selEnd === val.length : selStart === 0);
            } else if (e.key === 'ArrowRight') {
              // با unicode-bidi: plaintext، در پاراگراف RTL سمت راست ابتدای متن و در پاراگراف LTR انتهای متن است
              const isRtlLine = isPlaintextParagraphRtl(val, selStart);
              shouldMove = val.length === 0 || (isRtlLine ? selStart === 0 : selEnd === val.length);
            }
          }

          if (!shouldMove) return;

          let targetDayIdx = currentDayIdx;
          let targetRow = currentRow;
          let targetField = currentField;

          if (e.key === 'ArrowDown') {
            if (currentField === 'topic') {
              targetField = 'tests';
            } else if (currentDayIdx + 1 < orderedDays.length) {
              targetDayIdx = currentDayIdx + 1;
              targetField = 'topic';
            } else {
              return;
            }
          } else if (e.key === 'ArrowUp') {
            if (currentField === 'tests') {
              targetField = 'topic';
            } else if (currentDayIdx - 1 >= 0) {
              targetDayIdx = currentDayIdx - 1;
              targetField = 'tests';
            } else {
              return;
            }
          } else if (e.key === 'ArrowLeft') {
            // RTL: حرکت به چپ = ستون/پارت بعدی
            if (currentRow + 1 < rowCount) {
              targetRow = currentRow + 1;
            } else {
              return;
            }
          } else if (e.key === 'ArrowRight') {
            // RTL: حرکت به راست = ستون/پارت قبلی
            if (currentRow - 1 >= 0) {
              targetRow = currentRow - 1;
            } else {
              return;
            }
          }

          let target = null;
          while (targetDayIdx >= 0 && targetDayIdx < orderedDays.length && targetRow >= 0 && targetRow < rowCount) {
            target = findPlannerCellInput(orderedDays[targetDayIdx].key, targetRow, targetField);
            if (target) break;
            if (e.key === 'ArrowDown') {
              if (targetField === 'topic') targetField = 'tests';
              else { targetDayIdx++; targetField = 'topic'; }
            } else if (e.key === 'ArrowUp') {
              if (targetField === 'tests') targetField = 'topic';
              else { targetDayIdx--; targetField = 'tests'; }
            } else if (e.key === 'ArrowLeft') {
              targetRow++;
            } else if (e.key === 'ArrowRight') {
              targetRow--;
            } else {
              break;
            }
          }
          if (target) {
            e.preventDefault();
            focusPlannerCellInput(target, { selectAll: false });
          }
          return;
        }

        // ۳. پیمایش با Ctrl+Enter یا Alt+Enter (حفظ رفتار خط جدید برای Enter ساده)
        if (e.key === 'Enter') {
          if (topicInput) {
            if (e.ctrlKey || e.altKey) {
              e.preventDefault();
              const targetTests = findPlannerCellInput(currentDay, currentRow, 'tests');
              focusPlannerCellInput(targetTests, { selectAll: true });
            }
            return;
          }

          if (testsInput) {
            if (e.ctrlKey || e.altKey) {
              e.preventDefault();
              if (e.shiftKey) {
                const targetTopic = findPlannerCellInput(currentDay, currentRow, 'topic');
                focusPlannerCellInput(targetTopic, { selectAll: true });
                return;
              }

              let nextDayIdx = currentDayIdx;
              let nextRow = currentRow + 1;
              let nextTopic = null;

              while (nextDayIdx < orderedDays.length) {
                if (nextRow >= rowCount) {
                  nextDayIdx++;
                  nextRow = 0;
                  continue;
                }
                nextTopic = findPlannerCellInput(orderedDays[nextDayIdx].key, nextRow, 'topic');
                if (nextTopic) break;
                nextRow++;
              }

              if (nextTopic) {
                focusPlannerCellInput(nextTopic, { selectAll: true });
              } else {
                testsInput.blur();
              }
            }
            return;
          }
        }
      });
    }

    const dayCountSelect = document.getElementById('planner-day-count-select');
    if (dayCountSelect) {
      dayCountSelect.addEventListener('change', (e) => {
        setPlannerDayCount(appState, parseInt(e.target.value, 10));
        renderEditorPanel();
        patchPreviewPage('planner');
        debouncedSaveToLocalStorage(appState);
      });
    }

    const rowSelect = document.getElementById('planner-row-select');
    if (rowSelect) {
      rowSelect.addEventListener('change', (e) => {
        setPlannerRowCount(appState, parseInt(e.target.value, 10));
        renderEditorPanel();
        patchPreviewPage('planner');
        debouncedSaveToLocalStorage(appState);
      });
    }

    const startDaySelect = document.getElementById('planner-start-day-select');
    if (startDaySelect) {
      startDaySelect.addEventListener('change', (e) => {
        setPlannerStartDay(appState, e.target.value);
        renderEditorPanel();
        patchPreviewPage('planner');
        debouncedSaveToLocalStorage(appState);
      });
    }

    const nightRoutineToggle = document.getElementById('planner-night-routine-toggle');
    if (nightRoutineToggle) {
      nightRoutineToggle.addEventListener('change', (e) => {
        setPlannerNightRoutine(appState, e.target.checked);
        renderEditorPanel();
        patchPreviewPage('planner');
        debouncedSaveToLocalStorage(appState);
      });
    }

    const desktopRestBtn = document.getElementById('btn-desktop-rest-mode');
    if (desktopRestBtn) {
      desktopRestBtn.addEventListener('click', () => {
        if (isRestMode) {
          exitRestMode();
        } else {
          enterRestMode();
        }
      });
    }

    const desktopYaldaBtn = document.getElementById('btn-desktop-yalda-mode');
    if (desktopYaldaBtn) {
      desktopYaldaBtn.addEventListener('click', () => {
        if (isYaldaMode) {
          exitYaldaMode();
        } else {
          enterYaldaMode();
        }
      });
    }

    // در مرورگر واقعی رویدادها روی tableContainer تفویض شده‌اند؛ تنها در محیط‌های بدون درخت DOM متصل به روش مستقیم متصل می‌شود
    if (!tableContainer || typeof tableContainer.querySelector !== 'function' || !tableContainer.querySelector('.planner-input-topic, .planner-input-tests')) {
      bindPlannerCardInputs(document);
    }

    bindClipboardBarEvents();
  }

  // مودال اختصاصی و شکیل تأیید عملیات (Confirm Modal)
  function showConfirmModal({
    title = 'تأیید عملیات',
    message = '',
    subMessage = '',
    subMessageType = '',
    confirmText = 'تأیید',
    cancelText = 'انصراف',
    type = 'danger',
    icon = '',
    onConfirm = () => {},
    onCancel = () => {},
  }) {
    if (typeof hideHighlightToolbar === 'function') {
      hideHighlightToolbar();
    }
    const existingOverlays = document.querySelectorAll('#app-confirm-modal-overlay');
    existingOverlays.forEach((oldOverlay) => {
      if (typeof oldOverlay._closeModal === 'function') {
        oldOverlay._closeModal(true);
      } else {
        oldOverlay.remove();
      }
    });

    const overlay = document.createElement('div');
    overlay.id = 'app-confirm-modal-overlay';
    overlay.className = 'no-print fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center z-[90] p-4 transition-opacity';

    let dotColor = 'bg-rose-600';
    let iconBg = 'bg-rose-100 text-rose-700';
    let confirmBtnClass = 'bg-rose-600 hover:bg-rose-700 text-white shadow-2xs';
    let defaultIcon = '🗑️';

    if (type === 'warning') {
      dotColor = 'bg-amber-500';
      iconBg = 'bg-amber-100 text-amber-800';
      confirmBtnClass = 'bg-amber-600 hover:bg-amber-700 text-white shadow-2xs';
      defaultIcon = '⚠️';
    } else if (type === 'info') {
      dotColor = 'bg-indigo-600';
      iconBg = 'bg-indigo-100 text-indigo-700';
      confirmBtnClass = 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs';
      defaultIcon = '✨';
    } else if (type === 'primary') {
      dotColor = 'bg-blue-600';
      iconBg = 'bg-blue-100 text-blue-700';
      confirmBtnClass = 'bg-blue-600 hover:bg-blue-700 text-white shadow-2xs';
      defaultIcon = '📋';
    }

    const modalIcon = icon || defaultIcon;

    overlay.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-300 shadow-2xl max-w-sm w-full p-5 text-right space-y-4 animate-scale-up" dir="rtl">
        <div class="flex items-center justify-between border-b border-slate-200 pb-3">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full ${dotColor}"></span>
            <h3 id="app-confirm-modal-title" class="text-xs font-bold text-slate-900"></h3>
          </div>
          <button type="button" id="btn-modal-cancel-x" class="text-slate-400 hover:text-slate-700 text-lg font-bold leading-none cursor-pointer" aria-label="بستن">&times;</button>
        </div>

        <div class="flex items-start gap-3">
          <div id="app-confirm-modal-icon" class="w-10 h-10 rounded-xl ${iconBg} flex items-center justify-center text-lg shrink-0 select-none shadow-2xs"></div>
          <div id="app-confirm-modal-body" class="text-xs text-slate-600 font-medium leading-relaxed pt-1"></div>
        </div>

        <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
          <button 
            type="button" 
            id="btn-modal-cancel" 
            class="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold transition shadow-2xs cursor-pointer active:scale-95"
          ></button>
          <button 
            type="button" 
            id="btn-modal-confirm" 
            class="px-4 py-2 rounded-xl ${confirmBtnClass} text-xs font-bold transition shadow-2xs cursor-pointer active:scale-95"
          ></button>
        </div>
      </div>
    `;

    const titleEl = overlay.querySelector('#app-confirm-modal-title');
    if (titleEl) titleEl.textContent = title;

    const iconEl = overlay.querySelector('#app-confirm-modal-icon');
    if (iconEl) {
      if (modalIcon instanceof Node) {
        iconEl.appendChild(modalIcon);
      } else {
        iconEl.textContent = modalIcon;
      }
    }

    const cancelBtn = overlay.querySelector('#btn-modal-cancel');
    if (cancelBtn) cancelBtn.textContent = cancelText;

    const confirmBtn = overlay.querySelector('#btn-modal-confirm');
    if (confirmBtn) confirmBtn.textContent = confirmText;

    const bodyEl = overlay.querySelector('#app-confirm-modal-body');
    if (bodyEl) {
      renderModalBody(bodyEl, message, subMessage, subMessageType);
    }

    document.body.appendChild(overlay);

    let isClosed = false;
    const closeModal = (invokeCancel = false) => {
      if (isClosed) return;
      isClosed = true;
      document.removeEventListener('keydown', handleKeyDown);
      overlay._closeModal = null;
      overlay.remove();
      if (invokeCancel && typeof onCancel === 'function') {
        onCancel();
      }
    };

    overlay._closeModal = closeModal;

    const handleKeyDown = (e) => {
      if (!overlay || (!overlay.isConnected && !document.body.contains(overlay))) {
        document.removeEventListener('keydown', handleKeyDown);
        return;
      }
      const overlays = document.querySelectorAll('#app-confirm-modal-overlay');
      if (overlays.length === 0 || overlays[overlays.length - 1] !== overlay) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
        if (typeof onCancel === 'function') onCancel();
      } else if (e.key === 'Enter') {
        const cancelBtnEl = overlay.querySelector('#btn-modal-cancel');
        const cancelXBtnEl = overlay.querySelector('#btn-modal-cancel-x');
        if (
          document.activeElement === cancelBtnEl || 
          document.activeElement === cancelXBtnEl ||
          (cancelBtnEl && cancelBtnEl.contains(document.activeElement)) ||
          (cancelXBtnEl && cancelXBtnEl.contains(document.activeElement))
        ) {
          e.preventDefault();
          closeModal();
          if (typeof onCancel === 'function') onCancel();
          return;
        }
        if (type === 'danger' || type === 'warning') {
          const confirmBtnEl = overlay.querySelector('#btn-modal-confirm');
          if (document.activeElement !== confirmBtnEl && !(confirmBtnEl && confirmBtnEl.contains(document.activeElement))) {
            return;
          }
        }
        e.preventDefault();
        closeModal();
        if (typeof onConfirm === 'function') onConfirm();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    overlay.querySelector('#btn-modal-cancel-x')?.addEventListener('click', () => {
      closeModal();
      if (typeof onCancel === 'function') onCancel();
    });

    overlay.querySelector('#btn-modal-cancel')?.addEventListener('click', () => {
      closeModal();
      if (typeof onCancel === 'function') onCancel();
    });

    overlay.querySelector('#btn-modal-confirm')?.addEventListener('click', () => {
      closeModal();
      if (typeof onConfirm === 'function') onConfirm();
    });

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        closeModal();
        if (typeof onCancel === 'function') onCancel();
      }
    });

    setTimeout(() => {
      if (type === 'danger' || type === 'warning') {
        (overlay.querySelector('#btn-modal-cancel') || overlay.querySelector('#btn-modal-confirm'))?.focus();
      } else {
        (overlay.querySelector('#btn-modal-confirm') || overlay.querySelector('#btn-modal-cancel'))?.focus();
      }
    }, 40);
  }

  function renderModalBody(container, message, subMessage, subMessageType) {
    container.replaceChildren();

    function appendItem(parent, item) {
      if (item === null || item === undefined) return;
      if (item instanceof Node) {
        parent.appendChild(item);
      } else if (typeof item === 'object') {
        if (item.strong || item.bold) {
          const strong = document.createElement('strong');
          strong.className = 'font-bold text-slate-900';
          strong.textContent = item.strong || item.bold;
          parent.appendChild(strong);
        } else if (item.text) {
          const span = document.createElement('span');
          span.textContent = item.text;
          if (item.className) span.className = item.className;
          parent.appendChild(span);
        }
      } else {
        const str = String(item);
        const lines = str.split(/<br\s*\/?>|\n/gi);
        lines.forEach((line, idx) => {
          if (idx > 0) parent.appendChild(document.createElement('br'));
          const parts = line.split(/(<strong[^>]*>.*?<\/strong>|<b[^>]*>.*?<\/b>)/gi);
          parts.forEach(part => {
            if (/^<(?:strong|b)[^>]*>(.*?)<\/(?:strong|b)>$/i.test(part)) {
              const innerText = part.replace(/^<(?:strong|b)[^>]*>|<\/(?:strong|b)>$/gi, '').replace(/<[^>]*>/g, '');
              const strongEl = document.createElement('strong');
              strongEl.className = 'font-bold text-slate-900';
              strongEl.textContent = innerText;
              parent.appendChild(strongEl);
            } else {
              const cleanText = part.replace(/<[^>]*>/g, '');
              if (cleanText) {
                parent.appendChild(document.createTextNode(cleanText));
              }
            }
          });
        });
      }
    }

    if (Array.isArray(message)) {
      const p = document.createElement('div');
      p.className = 'leading-relaxed text-slate-600';
      message.forEach(item => appendItem(p, item));
      container.appendChild(p);
    } else if (message instanceof Node) {
      container.appendChild(message);
    } else if (typeof message === 'object' && message !== null) {
      const p = document.createElement('div');
      p.className = 'leading-relaxed text-slate-600';
      if (message.text) {
        appendItem(p, message.text);
      }
      container.appendChild(p);
      if (message.subText || message.note) {
        subMessage = subMessage || message.subText || message.note;
        subMessageType = subMessageType || message.subType || message.subMessageType;
      }
    } else if (message) {
      const p = document.createElement('div');
      p.className = 'leading-relaxed text-slate-600';
      appendItem(p, message);
      container.appendChild(p);
    }

    if (subMessage) {
      const subDiv = document.createElement('div');
      subDiv.id = 'app-confirm-modal-submessage';
      const colorCls = subMessageType === 'danger' ? 'text-rose-700' :
                       subMessageType === 'warning' ? 'text-amber-800' :
                       subMessageType === 'info' ? 'text-indigo-700' :
                       subMessageType === 'success' ? 'text-emerald-700' :
                       'text-slate-500';
      subDiv.className = `${colorCls} text-[11px] font-semibold mt-1.5 leading-normal`;
      subDiv.textContent = typeof subMessage === 'string' ? subMessage.replace(/<[^>]*>/g, '') : String(subMessage);
      container.appendChild(subDiv);
    }
  }

