  // ==================== فرم صفحه ۳: مشخصات دانش‌آموز ====================
  function renderStudentEditorHtml() {
    const s = appState.student;
    const currentField = (s.fieldOfStudy || '').trim();
    const fieldOptions = (!currentField || FIELDS_OF_STUDY.includes(currentField))
      ? FIELDS_OF_STUDY
      : [currentField, ...FIELDS_OF_STUDY];

    return `
      <div class="space-y-4 editor-form-constrained">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <!-- ۱. نام و نام خانوادگی -->
          <div class="md:col-span-2">
            <label class="block font-bold text-sky-900 mb-1">نام و نام خانوادگی دانش‌آموز <span class="text-rose-500">*</span>:</label>
            <input type="text" data-prop="fullName" maxlength="${FIELD_MAX_LENGTHS.student.fullName}" data-maxlength-label="${FIELD_LENGTH_LABELS.fullName}" value="${sanitizeHtml(getStudentFullName(s))}" placeholder="مثال: علیرضا محمدی" class="student-field w-full p-2.5 rounded-xl border border-sky-200 focus:ring-2 focus:ring-sky-500 focus:outline-none bg-sky-50/20 font-bold" />
          </div>

          <!-- ۲. رشته تحصیلی -->
          <div>
            <label class="block font-bold text-emerald-900 mb-1">رشته تحصیلی <span class="text-rose-500">*</span>:</label>
            <select data-prop="fieldOfStudy" class="student-field w-full p-2.5 rounded-xl border border-emerald-200 focus:ring-2 focus:ring-emerald-500 focus:outline-none bg-emerald-50/20 font-bold">
              <option value="" ${!currentField ? 'selected' : ''}>انتخاب رشته تحصیلی...</option>
              ${fieldOptions.map(field => `
                <option value="${sanitizeHtml(field)}" ${currentField === field ? 'selected' : ''}>${sanitizeHtml(toPersianDigits(field))}</option>
              `).join('')}
            </select>
          </div>

          <!-- ۳. نام مدرسه -->
          <div>
            <label class="block font-bold text-purple-900 mb-1">نام مدرسه:</label>
            <input type="text" data-prop="schoolName" maxlength="${FIELD_MAX_LENGTHS.student.schoolName}" data-maxlength-label="${FIELD_LENGTH_LABELS.schoolName}" value="${sanitizeHtml(s.schoolName)}" placeholder="مثال: دبیرستان علامه حلی / نمونه دولتی" class="student-field w-full p-2.5 rounded-xl border border-purple-200 focus:ring-2 focus:ring-purple-500 focus:outline-none bg-purple-50/20" />
          </div>

          <!-- ۴. هفته -->
          <div>
            <label class="block font-bold text-orange-900 mb-1">هفته:</label>
            <input type="text" inputmode="numeric" data-prop="weeksPassed" maxlength="${FIELD_MAX_LENGTHS.student.weeksPassed}" data-maxlength-label="${FIELD_LENGTH_LABELS.weeksPassed}" value="${sanitizeHtml(s.weeksPassed)}" placeholder="مثال: ۱ (نمایش: هفته اول)" class="student-field w-full p-2.5 rounded-xl border border-orange-200 focus:ring-2 focus:ring-orange-500 focus:outline-none bg-orange-50/20 font-bold" />
          </div>

          <!-- ۵. شماره تماس -->
          <div>
            <label class="block font-bold text-cyan-900 mb-1">شماره تماس:</label>
            <input type="tel" data-prop="phone" dir="ltr" maxlength="${FIELD_MAX_LENGTHS.student.phone}" data-maxlength-label="${FIELD_LENGTH_LABELS.phone}" value="${sanitizeHtml(s.phone)}" placeholder="مثال: ۰۹۱۲۳۴۵۶۷۸۹" class="student-field w-full p-2.5 rounded-xl border border-cyan-200 focus:ring-2 focus:ring-cyan-500 focus:outline-none bg-cyan-50/20 font-bold text-left" />
          </div>

          <!-- ۶. مشاور ناظر -->
          <div>
            <label class="block font-bold text-indigo-900 mb-1">مشاور ناظر <span class="text-rose-500">*</span>:</label>
            <input type="text" data-prop="supervisorCounselor" maxlength="${FIELD_MAX_LENGTHS.student.supervisorCounselor}" data-maxlength-label="${FIELD_LENGTH_LABELS.supervisorCounselor}" value="${sanitizeHtml(s.supervisorCounselor || '')}" placeholder="مثال: دکتر شهروز فروتن کیا" class="student-field w-full p-2.5 rounded-xl border border-indigo-200 focus:ring-2 focus:ring-indigo-500 focus:outline-none font-medium text-indigo-950 bg-indigo-50/20" />
          </div>

          <!-- ۷. مشاور -->
          <div>
            <label class="block font-bold text-amber-900 mb-1">مشاور <span class="text-rose-500">*</span>:</label>
            <input type="text" data-prop="counselorName" maxlength="${FIELD_MAX_LENGTHS.student.counselorName}" data-maxlength-label="${FIELD_LENGTH_LABELS.counselorName}" value="${sanitizeHtml(s.counselorName)}" placeholder="مثال: دکتر فروتن کیا" class="student-field w-full p-2.5 rounded-xl border border-amber-200 focus:ring-2 focus:ring-amber-500 focus:outline-none font-medium text-amber-950 bg-amber-50/20" />
          </div>

          <!-- ۸. آزمون‌های آزمایشی -->
          <div>
            <label class="block font-bold text-rose-900 mb-1">آزمون‌های آزمایشی:</label>
            <input type="text" data-prop="exams" maxlength="${FIELD_MAX_LENGTHS.student.exams}" data-maxlength-label="${FIELD_LENGTH_LABELS.exams}" value="${sanitizeHtml(s.exams)}" placeholder="مثال: قلم‌چی، ماز، سنجش" class="student-field w-full p-2.5 rounded-xl border border-rose-200 focus:ring-2 focus:ring-rose-500 focus:outline-none bg-rose-50/20" />
          </div>

          <!-- ۹. بازه زمانی -->
          <div>
            <label class="block font-bold text-fuchsia-900 mb-1">بازه زمانی:</label>
            <input type="text" data-prop="timeframe" maxlength="${FIELD_MAX_LENGTHS.student.timeframe}" data-maxlength-label="${FIELD_LENGTH_LABELS.timeframe}" value="${sanitizeHtml(s.timeframe)}" placeholder="مثال: ۱۵ آبان تا ۲۰ آبان" class="student-field w-full p-2.5 rounded-xl border border-fuchsia-200 focus:ring-2 focus:ring-fuchsia-500 focus:outline-none font-medium text-fuchsia-950 bg-fuchsia-50/20" />
            <div id="dossier-timeframe-reminder-hint" class="hidden mt-1 text-[10.5px] font-semibold flex items-center gap-1.5 leading-snug"></div>
          </div>

          <!-- ۱۰ و ۱۱. بخش تفکیک‌شده یادداشت‌های پرونده: نکات دانش‌آموز (در PDF) و یادداشت اختصاصی مشاور (خارج از PDF) -->
          <div class="md:col-span-2 dossier-notes-split-grid pt-1">
            <!-- بخش ۱: توضیحات تکمیلی و نکات مهم (قابل چاپ در PDF) -->
            <div class="dossier-note-section-card rounded-xl border border-indigo-200/90 bg-indigo-50/35 p-3 flex flex-col gap-2 shadow-2xs">
              <div class="flex items-center justify-between gap-1.5 flex-nowrap min-w-0">
                <div class="flex items-center gap-1.5 min-w-0 flex-1">
                  <span class="w-2 h-2 rounded-full bg-indigo-600 shrink-0" aria-hidden="true"></span>
                  <span id="dossier-extra-notes-label" class="font-bold text-indigo-950 text-[11px] sm:text-xs truncate" title="توضیحات تکمیلی و نکات مهم">توضیحات تکمیلی و نکات مهم</span>
                </div>
                <div class="flex items-center gap-1 shrink-0 flex-nowrap">
                  <span class="dossier-visibility-badge inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 bg-white/90 px-1.5 py-0.5 rounded-md border border-indigo-200/90 shrink-0 whitespace-nowrap" title="این بخش در صفحه ۳ پیش‌نمایش و فایل PDF دانش‌آموز چاپ می‌شود">
                    <svg class="w-3 h-3 text-indigo-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                    <span>در PDF</span>
                  </span>
                  <span id="dossier-notes-counter" class="text-[10px] sm:text-[11px] font-bold text-indigo-700 bg-white px-1.5 sm:px-2 py-0.5 rounded-md border border-indigo-200 shrink-0 whitespace-nowrap"></span>
                </div>
              </div>
              <div
                contenteditable="true"
                role="textbox"
                aria-multiline="true"
                aria-labelledby="dossier-extra-notes-label"
                data-highlightable="true"
                data-prop="extraNotes"
                id="dossier-extra-notes-textarea"
                data-maxlength="${FIELD_MAX_LENGTHS.student.extraNotes}"
                data-maxlength-label="${FIELD_LENGTH_LABELS.extraNotes}"
                data-placeholder="نکات راهبردی مشاور برای این هفته (هر نکته در یک سطر)..."
                class="hl-editable student-field flex-1 w-full p-2.5 rounded-xl border border-indigo-200 focus:ring-2 focus:ring-indigo-500 focus:outline-none leading-relaxed text-xs bg-white font-medium"
              >${renderEditorHighlightedHtml(s.extraNotes || '')}</div>
            </div>

            <!-- بخش ۲: یادداشت‌ها (برای مشاور) — فقط در ویرایشگر و خارج از خروجی PDF -->
            <div class="dossier-note-section-card rounded-xl border border-amber-300/80 bg-amber-50/45 p-3 flex flex-col gap-2 shadow-2xs">
              <div class="flex items-center justify-between gap-1.5 flex-nowrap min-w-0">
                <div class="flex items-center gap-1.5 min-w-0 flex-1">
                  <span class="w-2 h-2 rounded-full bg-amber-500 shrink-0" aria-hidden="true"></span>
                  <span id="dossier-counselor-notes-label" class="font-bold text-amber-950 text-[11px] sm:text-xs truncate" title="یادداشت‌ها (برای مشاور)">یادداشت‌ها (برای مشاور)</span>
                </div>
                <div class="flex items-center gap-1 shrink-0 flex-nowrap">
                  <span class="dossier-visibility-badge inline-flex items-center gap-1 text-[10px] font-bold text-amber-900 bg-amber-100/90 px-1.5 py-0.5 rounded-md border border-amber-300/90 shrink-0 whitespace-nowrap" title="این بخش فقط در ویرایشگر نمایش داده می‌شود و در پیش‌نمایش و فایل PDF چاپ نمی‌شود">
                    <svg class="w-3 h-3 text-amber-700 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
                    <span>خارج از PDF</span>
                  </span>
                  <span id="dossier-counselor-notes-counter" class="text-[10px] sm:text-[11px] font-bold text-amber-800 bg-white px-1.5 sm:px-2 py-0.5 rounded-md border border-amber-200 shrink-0 whitespace-nowrap"></span>
                </div>
              </div>
              <div
                contenteditable="true"
                role="textbox"
                aria-multiline="true"
                aria-labelledby="dossier-counselor-notes-label"
                data-highlightable="true"
                data-prop="counselorPrivateNotes"
                id="dossier-counselor-notes-textarea"
                data-maxlength="${FIELD_MAX_LENGTHS.student.counselorPrivateNotes}"
                data-maxlength-label="${FIELD_LENGTH_LABELS.counselorPrivateNotes}"
                data-placeholder="یادداشت‌ها و نکات مشاور"
                class="hl-editable student-field flex-1 w-full p-2.5 rounded-xl border border-amber-200 focus:ring-2 focus:ring-amber-500 focus:outline-none leading-relaxed text-xs bg-white font-medium"
              >${renderEditorHighlightedHtml(s.counselorPrivateNotes || '')}</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  let dossierNotesCounterTimer = null;

  function scheduleDossierNotesCounterUpdate(delay = 180) {
    if (dossierNotesCounterTimer) {
      clearTimeout(dossierNotesCounterTimer);
    }
    dossierNotesCounterTimer = setTimeout(() => {
      dossierNotesCounterTimer = null;
      updateDossierNotesCounter();
    }, delay);
  }

  function updateDossierNotesCounter() {
    if (dossierNotesCounterTimer) {
      clearTimeout(dossierNotesCounterTimer);
      dossierNotesCounterTimer = null;
    }
    const counter = document.getElementById('dossier-notes-counter');
    if (!counter || !appState || !appState.student) return;
    const text = appState.student.extraNotes || '';
    let pageCount;
    let totalRenderedCards;
    if (
      lastStudentNotesPartitionStats &&
      lastStudentNotesPartitionStats.text === text &&
      lastStudentNotesPartitionStats.budgetVersion === studentBudgetVersion
    ) {
      pageCount = lastStudentNotesPartitionStats.pageCount;
      totalRenderedCards = lastStudentNotesPartitionStats.totalRenderedCards;
    } else {
      const pages = partitionStudentNotes(text, (pIdx) => getStudentPageBudget(pIdx));
      pageCount = pages.length;
      totalRenderedCards = 0;
      for (let i = 0; i < pages.length; i++) {
        if (Array.isArray(pages[i])) totalRenderedCards += pages[i].length;
      }
      lastStudentNotesPartitionStats = {
        text,
        budgetVersion: studentBudgetVersion,
        pageCount,
        totalRenderedCards,
      };
    }
    const notesTextarea = document.getElementById('dossier-extra-notes-textarea');
    if (notesTextarea && document.activeElement !== notesTextarea && getEditableFieldValue(notesTextarea) !== text) {
      setEditableFieldValue(notesTextarea, text);
    }
    if (totalRenderedCards === 0) {
      const nextClass = 'text-[10px] sm:text-[11px] font-bold text-slate-400 bg-white/80 px-1.5 sm:px-2 py-0.5 rounded-md border border-slate-200 shrink-0 whitespace-nowrap';
      if (counter.textContent !== 'بدون نکته') counter.textContent = 'بدون نکته';
      if (counter.className !== nextClass) counter.className = nextClass;
    } else {
      const pageInfo = pageCount > 1 ? ` • ${toPersianDigits(pageCount)} صفحه` : '';
      const nextText = `${toPersianDigits(totalRenderedCards)} نکته${pageInfo}`;
      const nextClass = 'text-[10px] sm:text-[11px] font-bold text-indigo-700 bg-white px-1.5 sm:px-2 py-0.5 rounded-md border border-indigo-200 shrink-0 whitespace-nowrap';
      if (counter.textContent !== nextText) counter.textContent = nextText;
      if (counter.className !== nextClass) counter.className = nextClass;
    }
  }

  function countCounselorPrivateNoteLines(text) {
    if (!text) return 0;
    const plain = stripHighlightMarkup(text);
    const len = plain.length;
    if (len === 0) return 0;
    let count = 0;
    let hasNonSpace = false;
    for (let i = 0; i < len; i++) {
      const code = plain.charCodeAt(i);
      if (code === 10 || code === 13) {
        if (hasNonSpace) {
          count++;
          hasNonSpace = false;
        }
      } else if (
        !hasNonSpace &&
        code > 32 &&
        code !== 160 &&
        code !== 0xFEFF &&
        code !== 0x1680 &&
        !(code >= 0x2000 && code <= 0x200A) &&
        code !== 0x2028 &&
        code !== 0x2029 &&
        code !== 0x202F &&
        code !== 0x205F &&
        code !== 0x3000
      ) {
        hasNonSpace = true;
      }
    }
    if (hasNonSpace) count++;
    return count;
  }

  function updateCounselorPrivateNotesCounter() {
    const counter = document.getElementById('dossier-counselor-notes-counter');
    if (!counter || !appState || !appState.student) return;
    const text = appState.student.counselorPrivateNotes || '';
    const notesTextarea = document.getElementById('dossier-counselor-notes-textarea');
    if (notesTextarea && document.activeElement !== notesTextarea && getEditableFieldValue(notesTextarea) !== text) {
      setEditableFieldValue(notesTextarea, text);
    }
    const lineCount = countCounselorPrivateNoteLines(text);
    if (lineCount === 0) {
      const nextClass = 'text-[10px] sm:text-[11px] font-bold text-slate-400 bg-white/80 px-1.5 sm:px-2 py-0.5 rounded-md border border-slate-200 shrink-0 whitespace-nowrap';
      if (counter.textContent !== 'بدون یادداشت') counter.textContent = 'بدون یادداشت';
      if (counter.className !== nextClass) counter.className = nextClass;
    } else {
      const nextText = `${toPersianDigits(lineCount)} یادداشت`;
      const nextClass = 'text-[10px] sm:text-[11px] font-bold text-amber-800 bg-white px-1.5 sm:px-2 py-0.5 rounded-md border border-amber-200 shrink-0 whitespace-nowrap';
      if (counter.textContent !== nextText) counter.textContent = nextText;
      if (counter.className !== nextClass) counter.className = nextClass;
    }
  }

  function updateTimeframeReminderHint() {
    const hintEl = document.getElementById('dossier-timeframe-reminder-hint');
    if (!hintEl || !appState || !appState.student) return;
    const rawTimeframe = String(appState.student.timeframe || '').trim();
    if (!rawTimeframe) {
      const emptyClass = 'hidden mt-1 text-[10.5px] font-semibold flex items-center gap-1.5 leading-snug';
      if (hintEl._lastHintKey !== '__empty__') {
        hintEl.textContent = '';
        hintEl.className = emptyClass;
        hintEl._lastHintKey = '__empty__';
      }
      return;
    }
    const parsed = typeof parseTimeframeEndDate === 'function'
      ? parseTimeframeEndDate(rawTimeframe, {
          academicYear: appState.meta && appState.meta.academicYear,
        })
      : null;
    if (parsed && parsed.label) {
      const showEnableLink = typeof canOfferPushInlineEnable === 'function' && canOfferPushInlineEnable();
      const hintKey = `ok:${parsed.label}:${showEnableLink ? '1' : '0'}`;
      if (hintEl._lastHintKey === hintKey) return;
      hintEl._lastHintKey = hintKey;
      const enableLinkHtml = showEnableLink
        ? '<span class="text-emerald-400/90" aria-hidden="true">•</span><button type="button" data-action="enable-push-reminder" class="text-indigo-700 hover:text-indigo-900 underline decoration-indigo-300 hover:decoration-indigo-700 underline-offset-2 font-bold transition cursor-pointer">فعالسازی اعلان</button>'
        : '';
      hintEl.className = 'mt-1 text-[10.5px] font-semibold text-emerald-700 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-snug';
      hintEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true"></span><span>یادآور روز پایانی: ${sanitizeHtml(parsed.label)}</span>${enableLinkHtml}`;
    } else {
      if (hintEl._lastHintKey === '__invalid__') return;
      hintEl._lastHintKey = '__invalid__';
      hintEl.className = 'mt-1 text-[10.5px] font-semibold text-amber-700 flex items-center gap-1.5 leading-snug';
      hintEl.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true"></span><span>تاریخ پایان برای یادآور تشخیص داده نشد (مثال: ۱۵ آبان تا ۲۰ آبان)</span>';
    }
  }

  // نگاشت فیلدهای تب دانش‌آموز به صفحات پیش‌نمایش و بودجه‌های متأثر برای پرهیز از رندر و اندازه‌گیری غیرضروری سایر صفحات
  const STUDENT_FIELD_EFFECTS = Object.freeze({
    fullName: { pages: ['student', 'cover', 'planner', 'report'], resetPlanner: true },
    fieldOfStudy: { pages: ['student', 'cover', 'planner', 'report'], resetPlanner: true, resetReport: true },
    counselorName: { pages: ['student', 'cover', 'planner'], resetPlanner: true },
    timeframe: { pages: ['student', 'cover', 'planner'], resetPlanner: true, updateTimeframeHint: true },
    weeksPassed: { pages: ['student', 'cover', 'report'] },
    schoolName: { pages: ['student', 'cover'] },
    phone: { pages: ['student'] },
    supervisorCounselor: { pages: ['student'] },
    exams: { pages: ['student'] },
    extraNotes: { pages: ['student'], resetStudent: true, updateNotesCounter: true },
    counselorPrivateNotes: { pages: [], updateCounselorNotesCounter: true },
  });
  const DEFAULT_STUDENT_FIELD_EFFECT = Object.freeze({
    pages: ['student', 'cover', 'planner', 'report'],
    resetPlanner: true,
  });

  function bindStudentEditorEvents() {
    updateDossierNotesCounter();
    updateCounselorPrivateNotesCounter();
    updateTimeframeReminderHint();

    const timeframeHintEl = document.getElementById('dossier-timeframe-reminder-hint');
    if (timeframeHintEl) {
      timeframeHintEl.addEventListener('click', async (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('[data-action="enable-push-reminder"]') : null;
        if (!btn || btn.disabled) return;
        const support = typeof getPushSupportStatus === 'function' ? getPushSupportStatus() : { supported: false };
        if (support.reason === 'ios-install-required') {
          if (typeof showPushOptInPopup === 'function') showPushOptInPopup({ force: true });
          return;
        }
        if (typeof enablePushNotifications !== 'function') return;
        btn.disabled = true;
        btn.textContent = 'در حال فعال‌سازی...';
        const ok = await enablePushNotifications();
        if (!ok && btn.isConnected) {
          btn.disabled = false;
          btn.textContent = 'فعالسازی اعلان';
        }
      });
    }

    document.querySelectorAll('.student-field').forEach(input => {
      const tag = input.tagName ? input.tagName.toUpperCase() : '';
      const inputType = tag === 'INPUT' ? (input.getAttribute('type') || 'text').toLowerCase() : '';
      const useChangeOnly = tag === 'SELECT' || inputType === 'checkbox' || inputType === 'radio';
      const updateField = (e) => {
        const prop = e.target.getAttribute('data-prop');
        const nextVal = getEditableFieldValue(e.target);
        if (prop === 'fullName') {
          appState.student.fullName = nextVal;
          const parts = nextVal.trim().split(/\s+/);
          appState.student.firstName = parts[0] || '';
          appState.student.lastName = parts.slice(1).join(' ') || '';
        } else {
          appState.student[prop] = nextVal;
        }
        const effect = STUDENT_FIELD_EFFECTS[prop] || DEFAULT_STUDENT_FIELD_EFFECT;
        if (effect.updateCounselorNotesCounter) {
          updateCounselorPrivateNotesCounter();
        }
        if (effect.updateTimeframeHint) {
          updateTimeframeReminderHint();
        }
        if (effect.resetReport) {
          resetReportBudgets();
        }
        let patchedDirectly = false;
        if (!useChangeOnly && prop === 'extraNotes' && typeof scheduleStudentNotesDirectPatch === 'function') {
          patchedDirectly = scheduleStudentNotesDirectPatch();
        } else if (!useChangeOnly && typeof patchPreviewMetadataFieldDirect === 'function' && Boolean(PREVIEW_META_FIELD_PAGES[prop])) {
          patchedDirectly = patchPreviewMetadataFieldDirect(prop);
        }
        if (!patchedDirectly) {
          if (effect.resetStudent) {
            resetStudentBudgets();
          }
          if (effect.updateNotesCounter && isPreviewHiddenForUpdates()) {
            scheduleDossierNotesCounterUpdate(120);
          }
          if (effect.resetPlanner) {
            resetPlannerBudgets();
          }
          const patchOpts = useChangeOnly ? { immediate: true } : undefined;
          for (const pageKey of effect.pages) {
            requestPagePatch(pageKey, patchOpts);
          }
        }
        debouncedSaveToLocalStorage(appState);
        if (prop === 'fullName') {
          updateActiveStudentBarUI();
        }
      };
      input.addEventListener(useChangeOnly ? 'change' : 'input', updateField);
      if (input.getAttribute('data-prop') === 'fullName') {
        input.addEventListener('blur', () => {
          if (!activeStudentId) return;
          const unnamedKey = normalizeStudentNameKey('دانش‌آموز بدون نام');
          if (normalizeStudentNameKey(activeStudentOriginalName) !== unnamedKey) return;
          if (!pendingCloudSync && !isCloudSyncInFlight) {
            const cachedRow = studentsListCache.find(s => s.id === activeStudentId);
            const syncedName = cachedRow && cachedRow.full_name ? String(cachedRow.full_name).trim() : '';
            if (syncedName && normalizeStudentNameKey(syncedName) !== unnamedKey) {
              activeStudentOriginalName = syncedName;
              persistActiveStudentOriginalName(activeStudentOriginalName);
              updateActiveStudentBarUI();
            }
          }
        });
      }
    });
  }
