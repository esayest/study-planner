  // ==================== فرم صفحه ۱: جلد ====================
  function renderCoverEditorHtml() {
    const currentTheme = normalizeThemeName(appState.meta && appState.meta.theme);
    const showCoverDoodles = isCoverDoodlesEnabled(appState);
    const doodleInfo = getCoverDoodleInfo(appState);
    const showCoverQuote = Boolean(appState.meta && appState.meta.showCoverQuote);
    const coverQuote = (appState.meta && typeof appState.meta.coverQuote === 'string') ? appState.meta.coverQuote : '';
    const coverQuoteAuthor = (appState.meta && typeof appState.meta.coverQuoteAuthor === 'string') ? appState.meta.coverQuoteAuthor : '';
    const quoteMaxLen = FIELD_MAX_LENGTHS.meta.coverQuote;
    const hasQuoteContent = Boolean(coverQuote.trim() || coverQuoteAuthor.trim());

    const quoteAccent = currentTheme === 'pink'
      ? {
          toggleOn: 'border-pink-200 bg-pink-50/55 text-pink-950',
          checkbox: 'text-pink-600 focus:ring-pink-500 accent-pink-600',
          composerBorder: 'border-pink-200/90',
          composerFocus: 'focus-within:border-pink-500 focus-within:ring-2 focus-within:ring-pink-500/20',
          bar: 'bg-pink-500/80',
          footerBg: 'bg-pink-50/60 border-pink-200/70',
          authorLabel: 'text-pink-700',
        }
      : (currentTheme === 'autumn'
        ? {
            toggleOn: 'border-[#dfcaa0] bg-[#fdf5e6]/85 text-[#4a2511]',
            checkbox: 'text-[#b45309] focus:ring-[#b45309] accent-[#b45309]',
            composerBorder: 'border-[#d9c193]',
            composerFocus: 'focus-within:border-[#b45309] focus-within:ring-2 focus-within:ring-[#d97706]/20',
            bar: 'bg-[#c98929]',
            footerBg: 'bg-[#faf3e5] border-[#e4d2ae]',
            authorLabel: 'text-[#9a4a12]',
          }
        : {
            toggleOn: 'border-indigo-200 bg-indigo-50/55 text-indigo-950',
            checkbox: 'text-indigo-600 focus:ring-indigo-500 accent-indigo-600',
            composerBorder: 'border-indigo-200/90',
            composerFocus: 'focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20',
            bar: 'bg-indigo-500/80',
            footerBg: 'bg-indigo-50/60 border-indigo-200/70',
            authorLabel: 'text-indigo-700',
          });

    return `
      <div class="space-y-5 editor-form-constrained">
        <!-- انتخاب تم رنگی قالب پی‌دی‌اف -->
        <div class="space-y-2">
          <label class="block font-bold text-slate-700 text-xs">تم رنگی قالب پی‌دی‌اف:</label>
          <div class="grid grid-cols-3 gap-2.5">
            <!-- گزینه ۱: سرمه‌ای -->
            <button 
              type="button" 
              class="theme-picker-btn relative flex flex-col items-center justify-center p-2.5 rounded-xl border-2 transition-all cursor-pointer text-center ${currentTheme === 'navy' ? 'border-indigo-600 bg-indigo-50/70 shadow-sm ring-2 ring-indigo-500/20' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}"
              data-theme="navy"
            >
              <div class="flex items-center gap-1.5 mb-2">
                <span class="w-5 h-5 rounded-full bg-gradient-to-br from-[#020617] via-[#0b1a3d] to-[#1c1236] border border-amber-400 shadow-2xs shrink-0 inline-block"></span>
                <span class="w-3.5 h-3.5 rounded-full bg-amber-400 shrink-0 inline-block"></span>
              </div>
              <div class="font-bold text-[11px] sm:text-xs text-slate-800">سرمه‌ای (کلاسیک)</div>
              ${currentTheme === 'navy' ? '<span class="absolute top-1.5 left-1.5 text-indigo-600 font-bold text-xs">✓</span>' : ''}
            </button>

            <!-- گزینه ۲: صورتی و سرخابی -->
            <button 
              type="button" 
              class="theme-picker-btn relative flex flex-col items-center justify-center p-2.5 rounded-xl border-2 transition-all cursor-pointer text-center ${currentTheme === 'pink' ? 'border-pink-600 bg-pink-50/70 shadow-sm ring-2 ring-pink-500/20' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}"
              data-theme="pink"
            >
              <div class="flex items-center gap-1.5 mb-2">
                <span class="w-5 h-5 rounded-full bg-[#341228] border border-pink-400 shadow-2xs shrink-0 inline-block"></span>
                <span class="w-3.5 h-3.5 rounded-full bg-pink-400 shrink-0 inline-block"></span>
              </div>
              <div class="font-bold text-[11px] sm:text-xs text-slate-800">صورتی و سرخابی</div>
              ${currentTheme === 'pink' ? '<span class="absolute top-1.5 left-1.5 text-pink-600 font-bold text-xs">✓</span>' : ''}
            </button>

            <!-- گزینه ۳: پاییزی -->
            <button 
              type="button" 
              class="theme-picker-btn relative flex flex-col items-center justify-center p-2.5 rounded-xl border-2 transition-all cursor-pointer text-center ${currentTheme === 'autumn' ? 'border-[#b45309] bg-[#fdf5e6] shadow-sm ring-2 ring-[#d97706]/25' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}"
              data-theme="autumn"
            >
              <div class="flex items-center gap-1.5 mb-2">
                <span class="w-5 h-5 rounded-full bg-gradient-to-br from-[#6b341b] via-[#b33b20] to-[#d98a2b] border border-[#f5d58c] shadow-2xs shrink-0 inline-block"></span>
                <span class="w-3.5 h-3.5 rounded-full bg-[#f0b429] border border-[#d99316]/40 shrink-0 inline-block"></span>
              </div>
              <div class="font-bold text-[11px] sm:text-xs text-slate-800">پاییزی</div>
              ${currentTheme === 'autumn' ? '<span class="absolute top-1.5 left-1.5 text-[#b45309] font-bold text-xs">✓</span>' : ''}
            </button>
          </div>

          <!-- گزینه‌های نمایشی جلد (طرح پس‌زمینه و جمله انگیزشی) -->
          <div class="grid grid-cols-2 gap-2">
            <label
              for="cover-doodles-toggle"
              title="الگوی ${sanitizeHtml(doodleInfo.label)}"
              class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border cursor-pointer select-none transition-colors ${showCoverDoodles ? quoteAccent.toggleOn : 'border-slate-200/90 bg-white text-slate-600 hover:bg-slate-50'}"
            >
              <span class="text-[11px] font-bold leading-snug truncate">طرح پس‌زمینه</span>
              <input
                type="checkbox"
                id="cover-doodles-toggle"
                ${showCoverDoodles ? 'checked' : ''}
                class="w-3.5 h-3.5 rounded border-slate-300 transition cursor-pointer shrink-0 ${quoteAccent.checkbox}"
              />
            </label>

            <label
              for="cover-quote-toggle"
              class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border cursor-pointer select-none transition-colors ${showCoverQuote ? quoteAccent.toggleOn : 'border-slate-200/90 bg-white text-slate-600 hover:bg-slate-50'}"
            >
              <span class="text-[11px] font-bold leading-snug truncate">جمله انگیزشی</span>
              <input
                type="checkbox"
                id="cover-quote-toggle"
                ${showCoverQuote ? 'checked' : ''}
                class="w-3.5 h-3.5 rounded border-slate-300 transition cursor-pointer shrink-0 ${quoteAccent.checkbox}"
              />
            </label>
          </div>

          ${showCoverQuote ? `
            <div class="rounded-xl border-[1.5px] ${quoteAccent.composerBorder} bg-white shadow-xs ${quoteAccent.composerFocus} transition-all overflow-hidden">
              <div class="relative pr-4 pl-3 pt-2.5 pb-2">
                <span class="absolute right-2 top-3 bottom-2.5 w-[3px] rounded-full ${quoteAccent.bar}" aria-hidden="true"></span>
                <textarea
                  id="cover-quote-input"
                  rows="3"
                  maxlength="${quoteMaxLen}"
                  data-maxlength-label="${FIELD_LENGTH_LABELS.coverQuote}"
                  aria-label="${FIELD_LENGTH_LABELS.coverQuote}"
                  placeholder="متن جمله یا بیت انگیزشی..."
                  class="w-full bg-transparent border-0 p-0 focus:ring-0 focus:outline-none text-xs font-medium text-slate-800 placeholder:text-slate-400 leading-relaxed resize-none"
                >${sanitizeHtml(coverQuote)}</textarea>
              </div>

              <div class="flex items-center justify-between gap-2 px-3 py-2 border-t ${quoteAccent.footerBg}">
                <div class="flex items-center gap-2 min-w-0 flex-1">
                  <label for="cover-quote-author-input" class="text-[11px] font-bold ${quoteAccent.authorLabel} shrink-0 cursor-pointer">گوینده:</label>
                  <input
                    type="text"
                    id="cover-quote-author-input"
                    maxlength="${FIELD_MAX_LENGTHS.meta.coverQuoteAuthor}"
                    data-maxlength-label="${FIELD_LENGTH_LABELS.coverQuoteAuthor}"
                    value="${sanitizeHtml(coverQuoteAuthor)}"
                    placeholder="اختیاری (مثال: سعدی، فردوسی)"
                    class="w-full min-w-0 bg-transparent border-0 p-0 focus:ring-0 focus:outline-none text-xs font-medium text-slate-800 placeholder:text-slate-400 leading-snug"
                  />
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <span id="cover-quote-counter" class="text-[10.5px] font-bold tabular-nums ${coverQuote.length >= quoteMaxLen ? 'text-amber-600' : 'text-slate-400'}">
                    ${toPersianDigits(coverQuote.length)}/${toPersianDigits(quoteMaxLen)}
                  </span>
                  <button
                    type="button"
                    id="btn-clear-cover-quote"
                    title="پاک کردن"
                    aria-label="پاک کردن جمله انگیزشی"
                    class="${hasQuoteContent ? 'inline-flex' : 'hidden'} items-center justify-center w-5 h-5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-100/70 transition cursor-pointer"
                  >
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          ` : ''}
        </div>

        <div class="space-y-4">
          <div>
            <label for="cover-academic-year-input" class="block font-bold text-slate-700 text-xs mb-1">سال تحصیلی دانش‌آموز:</label>
            <input 
              type="text" 
              id="cover-academic-year-input" maxlength="${FIELD_MAX_LENGTHS.meta.academicYear}" data-maxlength-label="${FIELD_LENGTH_LABELS.academicYear}" 
              value="${sanitizeHtml(appState.meta.academicYear)}" 
              placeholder="مثال: ۱۴۰۵ - ۱۴۰۶" 
              class="w-full p-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none text-xs font-bold text-indigo-950" 
            />
          </div>
        </div>
      </div>
    `;
  }

  function updateCoverQuoteEditorControlsUi() {
    const quoteInput = document.getElementById('cover-quote-input');
    const authorInput = document.getElementById('cover-quote-author-input');
    const counter = document.getElementById('cover-quote-counter');
    const clearBtn = document.getElementById('btn-clear-cover-quote');
    const quoteVal = quoteInput ? quoteInput.value : ((appState.meta && appState.meta.coverQuote) || '');
    const authorVal = authorInput ? authorInput.value : ((appState.meta && appState.meta.coverQuoteAuthor) || '');
    const maxLen = FIELD_MAX_LENGTHS.meta.coverQuote;

    if (counter) {
      counter.textContent = `${toPersianDigits(quoteVal.length)}/${toPersianDigits(maxLen)}`;
      counter.className = `text-[10.5px] font-semibold tabular-nums ${quoteVal.length >= maxLen ? 'text-amber-600' : 'text-slate-400'}`;
    }

    if (clearBtn) {
      const hasContent = Boolean(quoteVal.trim() || authorVal.trim());
      clearBtn.classList.toggle('hidden', !hasContent);
      clearBtn.classList.toggle('inline-flex', hasContent);
    }
  }

  function bindCoverEditorEvents() {
    const yearInput = document.getElementById('cover-academic-year-input');
    if (yearInput) {
      yearInput.addEventListener('input', (e) => {
        const persian = toPersianDigits(e.target.value);
        if (e.target.value !== persian) {
          const start = e.target.selectionStart;
          const end = e.target.selectionEnd;
          e.target.value = persian;
          if (start !== null && end !== null) {
            e.target.setSelectionRange(start, end);
          }
        }
        appState.meta.academicYear = persian;
        requestPagePatch('cover');
        debouncedSaveToLocalStorage(appState);
      });
    }

    const themeButtons = document.querySelectorAll('.theme-picker-btn');
    const themeLabels = {
      navy: 'تم سرمه‌ای (کلاسیک) فعال شد.',
      pink: 'تم صورتی و سرخابی فعال شد.',
      autumn: 'تم پاییزی فعال شد.',
    };
    themeButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const selectedTheme = normalizeThemeName(btn.getAttribute('data-theme'));
        if (appState.meta.theme !== selectedTheme) {
          appState.meta.theme = selectedTheme;
          syncHighlightThemeAttribute(selectedTheme);
          debouncedSaveToLocalStorage(appState);
          renderEditorPanel();
          renderPreviewPages();
        }
      });
    });

    const doodlesToggle = document.getElementById('cover-doodles-toggle');
    if (doodlesToggle) {
      doodlesToggle.addEventListener('change', (e) => {
        appState.meta.showCoverDoodles = Boolean(e.target.checked);
        requestPagePatch('cover');
        debouncedSaveToLocalStorage(appState);
        renderEditorPanel(true);
      });
    }

    const quoteToggle = document.getElementById('cover-quote-toggle');
    if (quoteToggle) {
      quoteToggle.addEventListener('change', (e) => {
        const enabled = Boolean(e.target.checked);
        appState.meta.showCoverQuote = enabled;
        requestPagePatch('cover');
        debouncedSaveToLocalStorage(appState);
        renderEditorPanel(true);
        if (enabled && !isMobileLayout() && !String(appState.meta.coverQuote || '').trim()) {
          document.getElementById('cover-quote-input')?.focus();
        }
      });
    }

    const quoteInput = document.getElementById('cover-quote-input');
    if (quoteInput) {
      quoteInput.addEventListener('input', (e) => {
        appState.meta.coverQuote = e.target.value;
        updateCoverQuoteEditorControlsUi();
        requestPagePatch('cover');
        debouncedSaveToLocalStorage(appState);
      });
    }

    const quoteAuthorInput = document.getElementById('cover-quote-author-input');
    if (quoteAuthorInput) {
      quoteAuthorInput.addEventListener('input', (e) => {
        appState.meta.coverQuoteAuthor = e.target.value;
        updateCoverQuoteEditorControlsUi();
        requestPagePatch('cover');
        debouncedSaveToLocalStorage(appState);
      });
    }

    const clearQuoteBtn = document.getElementById('btn-clear-cover-quote');
    if (clearQuoteBtn) {
      clearQuoteBtn.addEventListener('click', () => {
        appState.meta.coverQuote = '';
        appState.meta.coverQuoteAuthor = '';
        if (quoteInput) quoteInput.value = '';
        if (quoteAuthorInput) quoteAuthorInput.value = '';
        updateCoverQuoteEditorControlsUi();
        requestPagePatch('cover');
        debouncedSaveToLocalStorage(appState);
        if (!isMobileLayout()) {
          quoteInput?.focus();
        }
      });
    }
  }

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
          list.push({
            dayIdx,
            dayKey: d.key,
            r,
            topic: item.topic || '',
            tests: item.tests || ''
          });
        }
      }
    });

    if (list.length === 0) return [];

    return list.map(item => ({
      dayOffset: item.dayIdx - minDayIdx,
      rowOffset: item.r - minRowIdx,
      topic: item.topic,
      tests: item.tests
    }));
  }

  function startCopySinglePart(dayKey, partIdx) {
    enterCopyMode();
    selectedParts.clear();
    const initKey = makePartKey(dayKey, partIdx);
    lastPastedUndoAction = null;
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
    lastPastedUndoAction = null;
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

    payload.forEach(item => {
      const destDayIdx = targetDayIdx + item.dayOffset;
      const destRow = targetPartIdx + item.rowOffset;

      if (destDayIdx >= 0 && destDayIdx < orderedDays.length && destRow >= 0 && destRow < rowCount) {
        const destDayKey = orderedDays[destDayIdx].key;
        const currentBlock = appState.planner.blocks[destRow] || {};
        const currentCell = currentBlock[destDayKey] || {};
        previousCells.push({
          destRow,
          destDayKey,
          prevTopic: currentCell.topic || '',
          prevTests: currentCell.tests || '',
          newTopic: item.topic || '',
          newTests: item.tests || ''
        });
        if (!appState.planner.blocks[destRow]) {
          appState.planner.blocks[destRow] = createEmptyBlock();
        }
        if (!appState.planner.blocks[destRow][destDayKey]) {
          appState.planner.blocks[destRow][destDayKey] = { topic: '', tests: '' };
        }
        appState.planner.blocks[destRow][destDayKey].topic = item.topic || '';
        appState.planner.blocks[destRow][destDayKey].tests = item.tests || '';
        touchedDays.add(destDayKey);
        pastedCount++;

        // به‌روزرسانی جراحی و مستقیم مقادیر اینپوت‌ها بدون بازسازی DOM
        const topicInp = document.querySelector(`.planner-input-topic[data-row="${destRow}"][data-day="${destDayKey}"]`);
        if (topicInp) {
          setEditableFieldValue(topicInp, item.topic || '');
          autoResizePlannerInput(topicInp);
          lastPastedInput = topicInp;
        }
        const testsInp = document.querySelector(`.planner-input-tests[data-row="${destRow}"][data-day="${destDayKey}"]`);
        if (testsInp) {
          setEditableFieldValue(testsInp, item.tests || '');
          autoResizePlannerInput(testsInp);
          lastPastedInput = testsInp;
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
      lastPastedUndoAction = {
        cells: previousCells,
        pastedCount: pastedCount,
        timestamp: Date.now()
      };
    } else {
      lastPastedUndoAction = null;
    }

    // ریست کردن فرآیند کپی پس از جای‌گذاری و حفظ امکان بازگردانی محتوا
    resetPlannerCopying(true);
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

  function updatePlannerSelectionVisuals() {
    document.querySelectorAll('.planner-editor-card').forEach(card => {
      const dayKey = card.getAttribute('data-day');
      const partIdx = parseInt(card.getAttribute('data-row'), 10);
      const isSelected = isCopyMode && selectedParts.has(makePartKey(dayKey, partIdx));
      const defaultClasses = (card.getAttribute('data-default-classes') || '').trim();

      if (isSelected) {
        card.className = 'planner-editor-card bg-indigo-50/95 border-2 border-indigo-600 ring-2 ring-indigo-500/20 shadow-md rounded-xl p-2 flex flex-col gap-1.5 transition';
      } else {
        card.className = ('planner-editor-card ' + defaultClasses + ' rounded-xl p-2 flex flex-col gap-1.5 transition shadow-sm hover:border-indigo-300').trim();
      }
    });

    updateClipboardBar();
  }

  function updateCardInputLockStates() {
    const isLocked = Boolean(isCopyMode || isMultiSelectMode);
    const tableContainer = document.getElementById('planner-editor-table-scroll');
    if (tableContainer) {
      if (isLocked) {
        tableContainer.classList.add('mode-interactive-locked');
      } else {
        tableContainer.classList.remove('mode-interactive-locked');
      }
    }

    if (isLocked && typeof hideHighlightToolbar === 'function') {
      hideHighlightToolbar();
    }

    document.querySelectorAll('.planner-editor-card').forEach(card => {
      const inputs = card.querySelectorAll('.planner-input-topic, .planner-input-tests');
      inputs.forEach(inp => {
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
      });
    });
  }

  function updatePlannerInteractionModeVisuals() {
    updateCardInputLockStates();
    updateAllCardHeaders();
    updatePlannerSelectionVisuals();
    updateAllDayActionSlots();
    updateAllColumnActionSlots();
    updateClipboardBar();
  }

  function renderPartCardHeaderHtml(dayKey, r, isNight, isSelected, copyMode, count) {
    const isCopy = (typeof copyMode === 'boolean') ? copyMode : isCopyMode;
    const selCount = (typeof count === 'number') ? count : selectedParts.size;
    const isSel = (typeof isSelected === 'boolean') ? isSelected : (isCopy && selectedParts.has(makePartKey(dayKey, r)));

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

  function updateAllCardHeaders() {
    if (!appState || !appState.planner) return;
    const rowCount = appState.planner.rowCount;
    const hasNight = Boolean(appState.planner && appState.planner.hasNightRoutine);
    const selectedCount = selectedParts.size;

    document.querySelectorAll('.planner-editor-card').forEach(card => {
      const dayKey = card.getAttribute('data-day');
      const r = parseInt(card.getAttribute('data-row'), 10);
      const isNight = Boolean(hasNight && r === rowCount - 1);
      const isSelected = isCopyMode && selectedParts.has(makePartKey(dayKey, r));
      const slot = card.querySelector('.planner-card-header-slot');
      if (slot) {
        slot.innerHTML = renderPartCardHeaderHtml(dayKey, r, isNight, isSelected, isCopyMode, selectedCount);
      }
    });
  }

  function updateAllDayActionSlots() {
    if (!appState || !appState.planner) return;
    const rowCount = appState.planner.rowCount;
    document.querySelectorAll('.planner-day-actions-slot').forEach(slot => {
      const dayKey = slot.getAttribute('data-day');
      const dayLabel = slot.getAttribute('data-day-label') || getDayLabel(dayKey) || dayKey;
      let count = 0;
      if (isCopyMode) {
        for (let r = 0; r < rowCount; r++) {
          if (selectedParts.has(makePartKey(dayKey, r))) count++;
        }
      }
      const allSelected = isCopyMode && count === rowCount;
      slot.innerHTML = renderDayActionsSlotHtml(dayKey, dayLabel, allSelected);
    });
  }

  function updateAllColumnActionSlots() {
    if (!appState || !appState.planner) return;
    const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
    document.querySelectorAll('.planner-col-actions-slot').forEach(slot => {
      const r = parseInt(slot.getAttribute('data-row'), 10);
      const title = slot.getAttribute('data-part-title') || ('پارت ' + toPersianDigits(r + 1));
      let count = 0;
      if (isCopyMode) {
        for (const d of orderedDays) {
          if (selectedParts.has(makePartKey(d.key, r))) count++;
        }
      }
      const allSelected = isCopyMode && count === orderedDays.length;
      slot.innerHTML = renderColActionsSlotHtml(r, title, allSelected);
    });
  }

  let lastPastedUndoAction = null;

  function clearPastedUndoAction(updateBar = true) {
    if (!lastPastedUndoAction) return;
    lastPastedUndoAction = null;
    if (updateBar && typeof document !== 'undefined') {
      updateClipboardBar();
    }
  }

  function undoPastedContent() {
    if (!lastPastedUndoAction || !Array.isArray(lastPastedUndoAction.cells) || lastPastedUndoAction.cells.length === 0) {
      showToast('عملیات جای‌گذاری اخیری برای بازگردانی وجود ندارد.', 'info');
      return false;
    }

    const action = lastPastedUndoAction;
    lastPastedUndoAction = null;
    const touchedDays = new Set();
    let lastRestoredInput = null;

    action.cells.forEach(item => {
      const { destRow, destDayKey, prevTopic, prevTests } = item;
      if (!appState.planner.blocks[destRow]) {
        appState.planner.blocks[destRow] = createEmptyBlock();
      }
      if (!appState.planner.blocks[destRow][destDayKey]) {
        appState.planner.blocks[destRow][destDayKey] = { topic: '', tests: '' };
      }
      appState.planner.blocks[destRow][destDayKey].topic = prevTopic || '';
      appState.planner.blocks[destRow][destDayKey].tests = prevTests || '';
      touchedDays.add(destDayKey);

      // به‌روزرسانی جراحی و مستقیم مقادیر اینپوت‌ها بدون بازسازی DOM
      const topicInp = document.querySelector(`.planner-input-topic[data-row="${destRow}"][data-day="${destDayKey}"]`);
      if (topicInp) {
        setEditableFieldValue(topicInp, prevTopic || '');
        autoResizePlannerInput(topicInp);
        lastRestoredInput = topicInp;
      }
      const testsInp = document.querySelector(`.planner-input-tests[data-row="${destRow}"][data-day="${destDayKey}"]`);
      if (testsInp) {
        setEditableFieldValue(testsInp, prevTests || '');
        autoResizePlannerInput(testsInp);
        lastRestoredInput = testsInp;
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

    updateClipboardBar();
    resetPlannerBudgets();
    syncPlannerDayRowHeights();
    patchPreviewPage('planner');
    debouncedSaveToLocalStorage(appState);
    return true;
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
        undoPastedContent();
      });
    }
    const btnDismiss = bar.querySelector('#btn-dismiss-undo-bar');
    if (btnDismiss) {
      btnDismiss.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        lastPastedUndoAction = null;
        updateClipboardBar();
      });
    }
  }

  function renderPlannerClipboardBarHtml() {
    // ۱. در حالت کپی و انتخاب پارت‌ها: ساختار فشرده، استاندارد و شکیل مطابق طراحی سیستم
    if (isCopyMode && selectedParts.size > 0) {
      const count = selectedParts.size;
      return `
        <div id="planner-clipboard-bar" class="w-full bg-indigo-50/90 border border-indigo-200/90 text-indigo-950 px-2.5 sm:px-3 py-1.5 rounded-xl shadow-2xs flex items-center justify-between gap-2 sm:gap-3 animate-fade-in mb-2 select-none" dir="rtl">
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

    // ۲. پس از پایان فرآیند کپی و جای‌گذاری: نوار فشرده و استاندارد بازگردانی محتوای کپی‌شده (Undo)
    if (!isCopyMode && lastPastedUndoAction && Array.isArray(lastPastedUndoAction.cells) && lastPastedUndoAction.cells.length > 0) {
      const count = lastPastedUndoAction.pastedCount || lastPastedUndoAction.cells.length;
      return `
        <div id="planner-clipboard-bar" class="w-full bg-emerald-50/90 border border-emerald-200/90 text-emerald-950 px-2.5 sm:px-3 py-1.5 rounded-xl shadow-2xs flex items-center justify-between gap-1.5 sm:gap-3 animate-fade-in mb-2 select-none" dir="rtl">
          <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <span class="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-600 animate-pulse shrink-0"></span>
            <span class="text-[10px] sm:text-xs font-bold text-emerald-950 whitespace-nowrap">✓ ${toPersianDigits(count)} پارت با موفقیت جای‌گذاری شد.</span>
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
              title="بازگردانی محتوای کپی‌شده (Undo / Ctrl+Z)"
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

  function updateClipboardBar() {
    const container = document.getElementById('planner-clipboard-bar-container');
    if (!container) return;
    container.innerHTML = renderPlannerClipboardBarHtml();
    bindClipboardBarEvents();
  }

  function handleClearSinglePart(dayKey, r) {
    if (!appState.planner.blocks || !appState.planner.blocks[r]) {
      return;
    }
    const current = appState.planner.blocks[r][dayKey] || {};
    const hadContent = Boolean((current.topic && current.topic.trim()) || (current.tests && current.tests.trim()));

    appState.planner.blocks[r][dayKey] = { topic: '', tests: '' };
    clearPastedUndoAction(true);

    if (cachedMeasuredHeights[appState.planner.rowCount]) {
      delete cachedMeasuredHeights[appState.planner.rowCount][dayKey];
    }
    resetPlannerBudgets();

    const topicInp = document.querySelector(`.planner-input-topic[data-row="${r}"][data-day="${dayKey}"]`);
    const testsInp = document.querySelector(`.planner-input-tests[data-row="${r}"][data-day="${dayKey}"]`);
    if (topicInp) { setEditableFieldValue(topicInp, ''); autoResizePlannerInput(topicInp); }
    if (testsInp) { setEditableFieldValue(testsInp, ''); autoResizePlannerInput(testsInp); }
    syncPlannerDayRowHeights();

    patchPreviewPage('planner');
    debouncedSaveToLocalStorage(appState);
  }

  function handleClearDay(dayKey, dayLabel) {
    const formattedDayLabel = getDayLabel(dayKey) || dayLabel || dayKey;
    let hasContent = false;
    for (let r = 0; r < appState.planner.rowCount; r++) {
      const item = (appState.planner.blocks[r] && appState.planner.blocks[r][dayKey]) || {};
      if ((item.topic && item.topic.trim()) || (item.tests && item.tests.trim())) {
        hasContent = true;
        break;
      }
    }

    if (!hasContent) {
      return;
    }

    showConfirmModal({
      title: 'پاک‌سازی برنامه روز «' + formattedDayLabel + '»',
      message: [
        'آیا از پاک‌سازی تمامی پارت‌های روز ',
        { strong: '«' + formattedDayLabel + '»' },
        ' اطمینان دارید؟ تمامی مباحث و تست‌های ثبت‌شده برای این روز خالی خواهند شد.'
      ],
      confirmText: 'بله، پاک‌سازی شود',
      cancelText: 'انصراف',
      type: 'danger',
      icon: '🗑️',
      onConfirm: () => {
        for (let r = 0; r < appState.planner.rowCount; r++) {
          if (appState.planner.blocks[r] && appState.planner.blocks[r][dayKey]) {
            appState.planner.blocks[r][dayKey] = { topic: '', tests: '' };
          }
        }
        if (cachedMeasuredHeights[appState.planner.rowCount]) {
          delete cachedMeasuredHeights[appState.planner.rowCount][dayKey];
        }
        resetPlannerBudgets();
        document.querySelectorAll('.planner-input-topic[data-day="' + dayKey + '"]').forEach(inp => { setEditableFieldValue(inp, ''); autoResizePlannerInput(inp); });
        document.querySelectorAll('.planner-input-tests[data-day="' + dayKey + '"]').forEach(inp => { setEditableFieldValue(inp, ''); autoResizePlannerInput(inp); });
        syncPlannerDayRowHeights();
        clearPastedUndoAction(false);
        updateClipboardBar();
        patchPreviewPage('planner');
        debouncedSaveToLocalStorage(appState);
      }
    });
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
      slot.innerHTML = renderDayActionsSlotHtml(dayKey, formattedDayLabel, allSelected);
    }

    // ریست بودجه و به‌روزرسانی آنی پیش‌نمایش PDF
    resetPlannerBudgets();
    patchPreviewPage('planner');
    debouncedSaveToLocalStorage(appState);
  }

  function handleClearPartColumn(partIdx, partTitle) {
    const formattedTitle = partTitle || ('پارت ' + toPersianDigits(partIdx + 1));
    const orderedDays = getOrderedDays(appState.planner.startDay, appState.planner.dayCount);
    let hasContent = false;
    const block = appState.planner.blocks[partIdx] || {};
    for (let i = 0; i < orderedDays.length; i++) {
      const dayKey = orderedDays[i].key;
      const item = block[dayKey] || {};
      if ((item.topic && item.topic.trim()) || (item.tests && item.tests.trim())) {
        hasContent = true;
        break;
      }
    }

    if (!hasContent) {
      return;
    }

    showConfirmModal({
      title: 'پاک‌سازی ستون «' + formattedTitle + '»',
      message: [
        'آیا از پاک‌سازی کامل ',
        { strong: '«' + formattedTitle + '»' },
        ' در تمامی روزهای برنامه اطمینان دارید؟ تمامی مباحث و تست‌های ثبت‌شده برای این ستون خالی خواهند شد.'
      ],
      confirmText: 'بله، پاک‌سازی شود',
      cancelText: 'انصراف',
      type: 'danger',
      icon: '🗑️',
      onConfirm: () => {
        if (appState.planner.blocks[partIdx]) {
          orderedDays.forEach(d => {
            appState.planner.blocks[partIdx][d.key] = { topic: '', tests: '' };
          });
        }
        cachedMeasuredHeights = {};
        resetPlannerBudgets();
        document.querySelectorAll('.planner-input-topic[data-row="' + partIdx + '"]').forEach(inp => { setEditableFieldValue(inp, ''); autoResizePlannerInput(inp); });
        document.querySelectorAll('.planner-input-tests[data-row="' + partIdx + '"]').forEach(inp => { setEditableFieldValue(inp, ''); autoResizePlannerInput(inp); });
        syncPlannerDayRowHeights();
        clearPastedUndoAction(false);
        updateClipboardBar();
        patchPreviewPage('planner');
        debouncedSaveToLocalStorage(appState);
      }
    });
  }

  function resetPlannerCopying(keepUndo) {
    isCopyMode = false;
    isMultiSelectMode = false;
    selectedParts.clear();
    lastSelectedCoord = null;
    partClipboard = null;
    if (!keepUndo) {
      lastPastedUndoAction = null;
    }
    if (typeof document !== 'undefined') {
      updatePlannerInteractionModeVisuals();
    }
    if (hasPushedCopyHistory) {
      hasPushedCopyHistory = false;
      silentHistoryBack();
    }
  }

