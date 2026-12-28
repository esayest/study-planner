  const COVER_THEME_OPTIONS = Object.freeze([
    {
      key: 'navy',
      label: 'سرمه‌ای (کلاسیک)',
      layout: 'classic',
      activeCls: 'border-indigo-600 bg-indigo-50/75 ring-2 ring-indigo-500/20',
      indicatorActiveCls: 'border-indigo-600 bg-indigo-600 text-white',
    },
    {
      key: 'pink',
      label: 'صورتی و سرخابی',
      layout: 'classic',
      activeCls: 'border-pink-600 bg-pink-50/75 ring-2 ring-pink-500/20',
      indicatorActiveCls: 'border-pink-600 bg-pink-600 text-white',
    },
    {
      key: 'autumn',
      label: 'پاییز',
      layout: 'editorial',
      activeCls: 'border-[#b45309] bg-[#fdf5e6] ring-2 ring-[#d97706]/25',
      indicatorActiveCls: 'border-[#b45309] bg-[#b45309] text-white',
    },
    {
      key: 'winter',
      label: 'زمستان',
      layout: 'editorial',
      activeCls: 'border-[#2b4c6f] bg-[#eef5fb] ring-2 ring-[#3b72a6]/25',
      indicatorActiveCls: 'border-[#2b4c6f] bg-[#2b4c6f] text-white',
    },
  ]);

  const COVER_THEME_OPTIONS_MAP = Object.freeze(
    COVER_THEME_OPTIONS.reduce((acc, opt) => {
      acc[opt.key] = opt;
      return acc;
    }, {})
  );

  const COVER_THEME_BTN_BASE_CLS = 'theme-picker-btn relative flex flex-col w-full min-w-0 gap-2 p-2 rounded-xl border-[1.5px] cursor-pointer text-right';
  const COVER_THEME_BTN_INACTIVE_CLS = 'border-slate-200/95 bg-white hover:border-slate-300 hover:bg-slate-50/70';
  const COVER_THEME_INDICATOR_BASE_CLS = 'theme-picker-indicator w-4 h-4 rounded-full border-[1.5px] inline-flex items-center justify-center shrink-0 transition-colors';
  const COVER_THEME_INDICATOR_INACTIVE_CLS = 'border-slate-300 bg-white';

  function renderCoverThemePreviewHtml(opt) {
    if (opt.layout === 'editorial') {
      return `
        <span class="cover-theme-preview cover-theme-preview-${opt.key}" aria-hidden="true">
          <span class="cover-theme-preview-frame cover-theme-preview-frame-editorial">
            <span class="cover-theme-preview-folio">
              <span class="cover-theme-preview-bar cover-theme-preview-bar-ink"></span>
              <span class="cover-theme-preview-bar cover-theme-preview-bar-muted"></span>
            </span>
          </span>
          <span class="cover-theme-preview-bottom"></span>
        </span>
      `;
    }
    return `
      <span class="cover-theme-preview cover-theme-preview-${opt.key}" aria-hidden="true">
        <span class="cover-theme-preview-frame">
          <span class="cover-theme-preview-col-title">
            <span class="cover-theme-preview-bar cover-theme-preview-bar-accent"></span>
            <span class="cover-theme-preview-bar cover-theme-preview-bar-soft"></span>
          </span>
          <span class="cover-theme-preview-card">
            <span class="cover-theme-preview-bar cover-theme-preview-bar-card-lg"></span>
            <span class="cover-theme-preview-bar cover-theme-preview-bar-card-sm"></span>
          </span>
        </span>
        <span class="cover-theme-preview-bottom"></span>
      </span>
    `;
  }

  function renderCoverEditorHtml() {
    const currentTheme = normalizeThemeName(appState.meta && appState.meta.theme);
    const showCoverQuote = Boolean(appState.meta && appState.meta.showCoverQuote);
    const coverQuote = (appState.meta && typeof appState.meta.coverQuote === 'string') ? appState.meta.coverQuote : '';
    const coverQuoteAuthor = (appState.meta && typeof appState.meta.coverQuoteAuthor === 'string') ? appState.meta.coverQuoteAuthor : '';
    const quoteMaxLen = FIELD_MAX_LENGTHS.meta.coverQuote;
    const hasQuoteContent = Boolean(coverQuote.trim() || coverQuoteAuthor.trim());

    const themeButtonsHtml = COVER_THEME_OPTIONS.map((opt) => {
      const isActive = currentTheme === opt.key;
      const btnStateCls = isActive ? opt.activeCls : COVER_THEME_BTN_INACTIVE_CLS;
      const indicatorStateCls = isActive ? opt.indicatorActiveCls : COVER_THEME_INDICATOR_INACTIVE_CLS;
      return `
        <button
          type="button"
          role="radio"
          aria-checked="${isActive ? 'true' : 'false'}"
          tabindex="${isActive ? '0' : '-1'}"
          data-theme="${opt.key}"
          data-active="${isActive ? 'true' : 'false'}"
          class="${COVER_THEME_BTN_BASE_CLS} ${btnStateCls}"
        >
          ${renderCoverThemePreviewHtml(opt)}
          <span class="flex items-center justify-between gap-1.5 px-0.5 min-w-0 w-full">
            <span class="theme-picker-label font-bold text-[11px] sm:text-xs text-slate-800 truncate">${opt.label}</span>
            <span class="${COVER_THEME_INDICATOR_BASE_CLS} ${indicatorStateCls}" aria-hidden="true">${isActive ? '<span class="theme-picker-check text-[10px] font-black leading-none">✓</span>' : ''}</span>
          </span>
        </button>
      `;
    }).join('');

    return `
      <div class="cover-editor-root editor-form-constrained space-y-4">
        <section class="cover-setup-card rounded-xl border border-slate-200/90 bg-slate-50/90 p-2.5 sm:p-3 shadow-2xs space-y-2" aria-labelledby="cover-theme-section-title">
          <div class="flex items-center gap-1.5 px-0.5">
            <span class="cover-section-dot w-1.5 h-1.5 rounded-full bg-indigo-600 shrink-0" aria-hidden="true"></span>
            <span id="cover-theme-section-title" class="cover-section-title text-[11px] font-bold text-slate-700 leading-snug">تم رنگی پی‌دی‌اف</span>
          </div>
          <div class="cover-theme-grid grid grid-cols-2 gap-2 sm:gap-2.5" role="radiogroup" aria-labelledby="cover-theme-section-title">
            ${themeButtonsHtml}
          </div>
        </section>

        <div class="text-xs">
          <label for="cover-academic-year-input" class="dossier-field-label block font-bold text-slate-700 mb-1">سال تحصیلی:</label>
          <input
            type="text"
            id="cover-academic-year-input"
            maxlength="${FIELD_MAX_LENGTHS.meta.academicYear}"
            data-maxlength-label="${FIELD_LENGTH_LABELS.academicYear}"
            value="${sanitizeHtml(appState.meta.academicYear)}"
            placeholder="مثال: ۱۴۰۵ - ۱۴۰۶"
            class="cover-year-input w-full p-2.5 rounded-xl border border-slate-300 bg-white hover:border-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none text-xs font-bold text-slate-800 placeholder:text-slate-400 transition"
          />
        </div>

        <section class="cover-quote-card rounded-xl border shadow-2xs transition-colors ${showCoverQuote ? 'border-indigo-200/90 bg-indigo-50/35 p-3 flex flex-col gap-2' : 'border-slate-200/90 bg-slate-50/90 overflow-hidden'}" data-enabled="${showCoverQuote ? 'true' : 'false'}">
          ${showCoverQuote ? `
            <div class="flex items-center justify-between gap-2 min-w-0">
              <label for="cover-quote-toggle" class="cover-quote-header flex items-center gap-2 min-w-0 flex-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  id="cover-quote-toggle"
                  checked
                  class="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 transition cursor-pointer accent-indigo-600 shrink-0"
                />
                <span class="cover-section-title text-xs font-bold text-indigo-950 leading-snug truncate">جمله انگیزشی</span>
              </label>
              <div class="flex items-center gap-1.5 shrink-0">
                <span id="cover-quote-counter" class="text-[10px] sm:text-[11px] font-bold tabular-nums px-1.5 sm:px-2 py-0.5 rounded-md border bg-white shrink-0 ${coverQuote.length >= quoteMaxLen ? 'border-amber-300 text-amber-700' : 'border-indigo-200 text-indigo-700'}">
                  ${toPersianDigits(coverQuote.length)}/${toPersianDigits(quoteMaxLen)}
                </span>
                <button
                  type="button"
                  id="btn-clear-cover-quote"
                  title="پاک کردن"
                  aria-label="پاک کردن جمله انگیزشی"
                  class="${hasQuoteContent ? 'inline-flex' : 'hidden'} items-center justify-center w-6 h-6 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-100/70 transition cursor-pointer"
                >
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            <div class="cover-quote-composer rounded-xl border border-indigo-200 bg-white focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20 transition-colors overflow-hidden">
              <div class="relative pr-4 pl-3 pt-2.5 pb-2">
                <span class="cover-quote-accent-bar absolute right-2 top-3 bottom-2.5 w-[3px] rounded-full bg-indigo-500/80" aria-hidden="true"></span>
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

              <div class="cover-quote-footer flex items-center gap-2 px-3 py-2 border-t border-indigo-100 bg-indigo-50/45">
                <label for="cover-quote-author-input" class="cover-quote-author-label text-[11px] font-bold text-indigo-700 shrink-0 cursor-pointer">گوینده:</label>
                <input
                  type="text"
                  id="cover-quote-author-input"
                  maxlength="${FIELD_MAX_LENGTHS.meta.coverQuoteAuthor}"
                  data-maxlength-label="${FIELD_LENGTH_LABELS.coverQuoteAuthor}"
                  value="${sanitizeHtml(coverQuoteAuthor)}"
                  placeholder="اختیاری (مثال: سعدی)"
                  class="w-full min-w-0 bg-transparent border-0 p-0 focus:ring-0 focus:outline-none text-xs font-medium text-slate-800 placeholder:text-slate-400 leading-snug"
                />
              </div>
            </div>
          ` : `
            <label for="cover-quote-toggle" class="cover-quote-header flex items-center gap-2 px-3 py-2.5 cursor-pointer select-none transition-colors hover:bg-slate-100/70">
              <input
                type="checkbox"
                id="cover-quote-toggle"
                class="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 transition cursor-pointer accent-indigo-600 shrink-0"
              />
              <span class="cover-section-title text-xs font-bold text-slate-700 leading-snug">جمله انگیزشی</span>
            </label>
          `}
        </section>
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
      counter.className = `text-[10px] sm:text-[11px] font-bold tabular-nums px-1.5 sm:px-2 py-0.5 rounded-md border bg-white shrink-0 ${quoteVal.length >= maxLen ? 'border-amber-300 text-amber-700' : 'border-indigo-200 text-indigo-700'}`;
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

    const themeButtons = Array.from(document.querySelectorAll('.theme-picker-btn'));
    let themePreviewRafId = null;

    const selectCoverTheme = (selectedTheme) => {
      if (appState.meta.theme === selectedTheme) return;
      appState.meta.theme = selectedTheme;
      syncHighlightThemeAttribute(selectedTheme);
      debouncedSaveToLocalStorage(appState);
      themeButtons.forEach((b) => {
        const bTheme = normalizeThemeName(b.getAttribute('data-theme'));
        const isActive = bTheme === selectedTheme;
        const styleCfg = COVER_THEME_OPTIONS_MAP[bTheme] || COVER_THEME_OPTIONS_MAP.navy;
        b.className = `${COVER_THEME_BTN_BASE_CLS} ${isActive ? styleCfg.activeCls : COVER_THEME_BTN_INACTIVE_CLS}`;
        if (typeof b.setAttribute === 'function') {
          b.setAttribute('data-active', isActive ? 'true' : 'false');
          b.setAttribute('aria-checked', isActive ? 'true' : 'false');
          b.setAttribute('tabindex', isActive ? '0' : '-1');
        }
        const indicator = typeof b.querySelector === 'function' ? b.querySelector('.theme-picker-indicator') : null;
        if (indicator) {
          indicator.className = `${COVER_THEME_INDICATOR_BASE_CLS} ${isActive ? styleCfg.indicatorActiveCls : COVER_THEME_INDICATOR_INACTIVE_CLS}`;
          const oldCheck = typeof indicator.querySelector === 'function' ? indicator.querySelector('.theme-picker-check') : null;
          if (isActive) {
            if (!oldCheck && typeof document.createElement === 'function' && typeof indicator.appendChild === 'function') {
              const checkEl = document.createElement('span');
              checkEl.className = 'theme-picker-check text-[10px] font-black leading-none';
              checkEl.textContent = '✓';
              indicator.appendChild(checkEl);
            }
          } else if (oldCheck && typeof oldCheck.remove === 'function') {
            oldCheck.remove();
          } else if (!oldCheck) {
            indicator.textContent = '';
          }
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
    };

    themeButtons.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        selectCoverTheme(normalizeThemeName(btn.getAttribute('data-theme')));
      });
      btn.addEventListener('keydown', (e) => {
        if (themeButtons.length < 2) return;
        let nextIdx = -1;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          nextIdx = (idx + 1) % themeButtons.length;
        } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          nextIdx = (idx - 1 + themeButtons.length) % themeButtons.length;
        }
        if (nextIdx >= 0) {
          e.preventDefault();
          const targetBtn = themeButtons[nextIdx];
          if (targetBtn) {
            if (typeof targetBtn.focus === 'function') targetBtn.focus();
            selectCoverTheme(normalizeThemeName(targetBtn.getAttribute('data-theme')));
          }
        }
      });
    });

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
