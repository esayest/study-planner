  function renderCoverEditorHtml() {
    const currentTheme = normalizeThemeName(appState.meta && appState.meta.theme);
    const showCoverDoodles = isCoverDoodlesEnabled(appState);
    const doodleInfo = getCoverDoodleInfo(appState);
    const showCoverQuote = Boolean(appState.meta && appState.meta.showCoverQuote);
    const coverQuote = (appState.meta && typeof appState.meta.coverQuote === 'string') ? appState.meta.coverQuote : '';
    const coverQuoteAuthor = (appState.meta && typeof appState.meta.coverQuoteAuthor === 'string') ? appState.meta.coverQuoteAuthor : '';
    const quoteMaxLen = FIELD_MAX_LENGTHS.meta.coverQuote;
    const hasQuoteContent = Boolean(coverQuote.trim() || coverQuoteAuthor.trim());

    const quoteAccent = {
      toggleOn: 'border-indigo-200 bg-indigo-50/55 text-indigo-950',
      checkbox: 'text-indigo-600 focus:ring-indigo-500 accent-indigo-600',
      composerBorder: 'border-indigo-200/90',
      composerFocus: 'focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20',
      bar: 'bg-indigo-500/80',
      footerBg: 'bg-indigo-50/60 border-indigo-200/70',
      authorLabel: 'text-indigo-700',
    };

    return `
      <div class="space-y-5 editor-form-constrained">
        <div class="space-y-2">
          <label class="block font-bold text-slate-700 text-xs">تم رنگی قالب پی‌دی‌اف:</label>
          <div class="grid grid-cols-2 gap-2.5">
            <button 
              type="button" 
              class="theme-picker-btn relative flex flex-col items-center justify-center p-2.5 rounded-xl border-2 cursor-pointer text-center ${currentTheme === 'navy' ? 'border-indigo-600 bg-indigo-50/70 shadow-sm ring-2 ring-indigo-500/20' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}"
              data-theme="navy"
            >
              <div class="flex items-center gap-1.5 mb-2">
                <span class="w-5 h-5 rounded-full bg-gradient-to-br from-[#020617] via-[#0b1a3d] to-[#1c1236] border border-amber-400 shadow-2xs shrink-0 inline-block"></span>
                <span class="w-3.5 h-3.5 rounded-full bg-amber-400 shrink-0 inline-block"></span>
              </div>
              <div class="font-bold text-[11px] sm:text-xs text-slate-800">سرمه‌ای (کلاسیک)</div>
              ${currentTheme === 'navy' ? '<span class="theme-picker-check absolute top-1.5 left-1.5 text-indigo-600 font-bold text-xs">✓</span>' : ''}
            </button>

            <button 
              type="button" 
              class="theme-picker-btn relative flex flex-col items-center justify-center p-2.5 rounded-xl border-2 cursor-pointer text-center ${currentTheme === 'pink' ? 'border-pink-600 bg-pink-50/70 shadow-sm ring-2 ring-pink-500/20' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}"
              data-theme="pink"
            >
              <div class="flex items-center gap-1.5 mb-2">
                <span class="w-5 h-5 rounded-full bg-[#341228] border border-pink-400 shadow-2xs shrink-0 inline-block"></span>
                <span class="w-3.5 h-3.5 rounded-full bg-pink-400 shrink-0 inline-block"></span>
              </div>
              <div class="font-bold text-[11px] sm:text-xs text-slate-800">صورتی و سرخابی</div>
              ${currentTheme === 'pink' ? '<span class="theme-picker-check absolute top-1.5 left-1.5 text-pink-600 font-bold text-xs">✓</span>' : ''}
            </button>

            <button 
              type="button" 
              class="theme-picker-btn relative flex flex-col items-center justify-center p-2.5 rounded-xl border-2 cursor-pointer text-center ${currentTheme === 'autumn' ? 'border-[#b45309] bg-[#fdf5e6] shadow-sm ring-2 ring-[#d97706]/25' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}"
              data-theme="autumn"
            >
              <div class="flex items-center gap-1.5 mb-2">
                <span class="w-5 h-5 rounded-full bg-gradient-to-br from-[#6b341b] via-[#b33b20] to-[#d98a2b] border border-[#f5d58c] shadow-2xs shrink-0 inline-block"></span>
                <span class="w-3.5 h-3.5 rounded-full bg-[#f0b429] border border-[#d99316]/40 shrink-0 inline-block"></span>
              </div>
              <div class="font-bold text-[11px] sm:text-xs text-slate-800">پاییز</div>
              ${currentTheme === 'autumn' ? '<span class="theme-picker-check absolute top-1.5 left-1.5 text-[#b45309] font-bold text-xs">✓</span>' : ''}
            </button>

            <button 
              type="button" 
              class="theme-picker-btn relative flex flex-col items-center justify-center p-2.5 rounded-xl border-2 cursor-pointer text-center ${currentTheme === 'winter' ? 'border-[#2b4c6f] bg-[#eef5fb] shadow-sm ring-2 ring-[#3b72a6]/25' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}"
              data-theme="winter"
            >
              <div class="flex items-center gap-1.5 mb-2">
                <span class="w-5 h-5 rounded-full bg-[#2b4c6f] border border-[#7dd3fc] shadow-2xs shrink-0 inline-block"></span>
                <span class="w-3.5 h-3.5 rounded-full bg-[#7dd3fc] border border-[#0284c7]/35 shrink-0 inline-block"></span>
              </div>
              <div class="font-bold text-[11px] sm:text-xs text-slate-800">زمستان</div>
              ${currentTheme === 'winter' ? '<span class="theme-picker-check absolute top-1.5 left-1.5 text-[#2b4c6f] font-bold text-xs">✓</span>' : ''}
            </button>
          </div>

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
            <div class="rounded-xl border-[1.5px] ${quoteAccent.composerBorder} bg-white shadow-xs ${quoteAccent.composerFocus} transition-colors overflow-hidden">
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
        if (!patchPreviewMetadataFieldDirect('academicYear')) {
          requestPagePatch('cover');
        }
        debouncedSaveToLocalStorage(appState);
      });
      attachTextInputUndoHistory(yearInput);
    }

    const themeButtons = document.querySelectorAll('.theme-picker-btn');
    const themeActiveStyleMap = {
      navy: {
        activeCls: 'border-indigo-600 bg-indigo-50/70 shadow-sm ring-2 ring-indigo-500/20',
        checkCls: 'theme-picker-check absolute top-1.5 left-1.5 text-indigo-600 font-bold text-xs',
      },
      pink: {
        activeCls: 'border-pink-600 bg-pink-50/70 shadow-sm ring-2 ring-pink-500/20',
        checkCls: 'theme-picker-check absolute top-1.5 left-1.5 text-pink-600 font-bold text-xs',
      },
      autumn: {
        activeCls: 'border-[#b45309] bg-[#fdf5e6] shadow-sm ring-2 ring-[#d97706]/25',
        checkCls: 'theme-picker-check absolute top-1.5 left-1.5 text-[#b45309] font-bold text-xs',
      },
      winter: {
        activeCls: 'border-[#2b4c6f] bg-[#eef5fb] shadow-sm ring-2 ring-[#3b72a6]/25',
        checkCls: 'theme-picker-check absolute top-1.5 left-1.5 text-[#2b4c6f] font-bold text-xs',
      },
    };
    const baseThemeBtnCls = 'theme-picker-btn relative flex flex-col items-center justify-center p-2.5 rounded-xl border-2 cursor-pointer text-center';
    const inactiveThemeBtnCls = 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50';
    let themePreviewRafId = null;

    themeButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const selectedTheme = normalizeThemeName(btn.getAttribute('data-theme'));
        if (appState.meta.theme !== selectedTheme) {
          appState.meta.theme = selectedTheme;
          syncHighlightThemeAttribute(selectedTheme);
          debouncedSaveToLocalStorage(appState);
          themeButtons.forEach(b => {
            const bTheme = normalizeThemeName(b.getAttribute('data-theme'));
            const isActive = bTheme === selectedTheme;
            const styleCfg = themeActiveStyleMap[bTheme] || themeActiveStyleMap.navy;
            b.className = `${baseThemeBtnCls} ${isActive ? styleCfg.activeCls : inactiveThemeBtnCls}`;
            const oldCheck = typeof b.querySelector === 'function' ? b.querySelector('.theme-picker-check') : null;
            if (isActive) {
              if (!oldCheck && typeof document.createElement === 'function' && typeof b.appendChild === 'function') {
                const checkEl = document.createElement('span');
                checkEl.className = styleCfg.checkCls;
                checkEl.textContent = '✓';
                b.appendChild(checkEl);
              }
            } else if (oldCheck && typeof oldCheck.remove === 'function') {
              oldCheck.remove();
            }
          });
          previewIsDirty = true;
          if (typeof requestAnimationFrame === 'function') {
            if (themePreviewRafId !== null && typeof cancelAnimationFrame === 'function') {
              cancelAnimationFrame(themePreviewRafId);
            }
            themePreviewRafId = requestAnimationFrame(() => {
              themePreviewRafId = null;
              if (previewIsDirty) {
                renderPreviewPages();
              }
            });
          } else {
            renderPreviewPages();
          }
        }
      });
    });

    const doodlesToggle = document.getElementById('cover-doodles-toggle');
    if (doodlesToggle) {
      doodlesToggle.addEventListener('change', (e) => {
        const enabled = Boolean(e.target.checked);
        appState.meta.showCoverDoodles = enabled;
        const labelEl = typeof e.target.closest === 'function' ? e.target.closest('label') : null;
        if (labelEl) {
          labelEl.className = `flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border cursor-pointer select-none transition-colors ${enabled ? 'border-indigo-200 bg-indigo-50/55 text-indigo-950' : 'border-slate-200/90 bg-white text-slate-600 hover:bg-slate-50'}`;
        }
        requestPagePatch('cover', { immediate: true });
        debouncedSaveToLocalStorage(appState);
      });
    }

    const quoteToggle = document.getElementById('cover-quote-toggle');
    if (quoteToggle) {
      quoteToggle.addEventListener('change', (e) => {
        const enabled = Boolean(e.target.checked);
        appState.meta.showCoverQuote = enabled;
        requestPagePatch('cover', { immediate: true });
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
        if (!patchCoverQuoteDirect('coverQuote')) {
          requestPagePatch('cover');
        }
        debouncedSaveToLocalStorage(appState);
      });
      attachTextInputUndoHistory(quoteInput);
    }

    const quoteAuthorInput = document.getElementById('cover-quote-author-input');
    if (quoteAuthorInput) {
      quoteAuthorInput.addEventListener('input', (e) => {
        appState.meta.coverQuoteAuthor = e.target.value;
        updateCoverQuoteEditorControlsUi();
        if (!patchCoverQuoteDirect('coverQuoteAuthor')) {
          requestPagePatch('cover');
        }
        debouncedSaveToLocalStorage(appState);
      });
      attachTextInputUndoHistory(quoteAuthorInput);
    }

    const clearQuoteBtn = document.getElementById('btn-clear-cover-quote');
    if (clearQuoteBtn) {
      clearQuoteBtn.addEventListener('click', () => {
        if (quoteInput && quoteInput.value) recordTextInputUndoCheckpoint(quoteInput);
        if (quoteAuthorInput && quoteAuthorInput.value) recordTextInputUndoCheckpoint(quoteAuthorInput);
        appState.meta.coverQuote = '';
        appState.meta.coverQuoteAuthor = '';
        if (quoteInput) {
          quoteInput.value = '';
          syncTextInputUndoCurrent(quoteInput);
        }
        if (quoteAuthorInput) {
          quoteAuthorInput.value = '';
          syncTextInputUndoCurrent(quoteAuthorInput);
        }
        updateCoverQuoteEditorControlsUi();
        requestPagePatch('cover', { immediate: true });
        debouncedSaveToLocalStorage(appState);
        if (!isMobileLayout()) {
          quoteInput?.focus();
        }
      });
    }
  }
