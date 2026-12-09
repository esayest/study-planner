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
            <input type="text" data-prop="timeframe" maxlength="${FIELD_MAX_LENGTHS.student.timeframe}" data-maxlength-label="${FIELD_LENGTH_LABELS.timeframe}" value="${sanitizeHtml(s.timeframe)}" placeholder="مثال: ۱۷ آبان ۱۴۰۳ تا ۲۴ آبان ۱۴۰۳" class="student-field w-full p-2.5 rounded-xl border border-fuchsia-200 focus:ring-2 focus:ring-fuchsia-500 focus:outline-none font-medium text-fuchsia-950 bg-fuchsia-50/20" />
          </div>

          <!-- ۱۰. توضیحات تکمیلی و نکات مهم -->
          <div class="md:col-span-2">
            <div class="flex items-center justify-between mb-1">
              <label class="block font-bold text-indigo-900">توضیحات تکمیلی و نکات مهم:</label>
              <span id="dossier-notes-counter" class="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200"></span>
            </div>
            <div
              contenteditable="true"
              role="textbox"
              aria-multiline="true"
              data-highlightable="true"
              data-prop="extraNotes"
              id="dossier-extra-notes-textarea"
              data-maxlength="${FIELD_MAX_LENGTHS.student.extraNotes}"
              data-maxlength-label="${FIELD_LENGTH_LABELS.extraNotes}"
              data-placeholder="نکات راهبردی مشاور برای این هفته (هر نکته در یک سطر)..."
              class="hl-editable student-field w-full p-2.5 rounded-xl border border-indigo-200 focus:ring-2 focus:ring-indigo-500 focus:outline-none leading-relaxed text-xs bg-indigo-50/20 font-medium"
            >${renderEditorHighlightedHtml(s.extraNotes || '')}</div>
          </div>
        </div>
      </div>
    `;
  }

  function updateDossierNotesCounter() {
    const counter = document.getElementById('dossier-notes-counter');
    if (!counter || !appState || !appState.student) return;
    const text = appState.student.extraNotes || '';
    const pages = partitionStudentNotes(text, (pIdx) => getStudentPageBudget(pIdx));
    const pageCount = pages.length;
    const totalRenderedCards = pages.reduce((sum, pageNotes) => sum + (Array.isArray(pageNotes) ? pageNotes.length : 0), 0);
    const notesTextarea = document.getElementById('dossier-extra-notes-textarea');
    if (notesTextarea && document.activeElement !== notesTextarea && getEditableFieldValue(notesTextarea) !== text) {
      setEditableFieldValue(notesTextarea, text);
    }
    if (totalRenderedCards === 0) {
      counter.textContent = 'بدون نکته';
      counter.className = 'text-[11px] font-bold text-slate-400 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-200';
    } else {
      const pageInfo = pageCount > 1 ? ` (${toPersianDigits(pageCount)} صفحه A4)` : '';
      counter.textContent = `${toPersianDigits(totalRenderedCards)} نکته ثبت شده${pageInfo}`;
      counter.className = 'text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200';
    }
  }

  // نگاشت فیلدهای تب دانش‌آموز به صفحات پیش‌نمایش و بودجه‌های متأثر برای پرهیز از رندر و اندازه‌گیری غیرضروری سایر صفحات
  const STUDENT_FIELD_EFFECTS = Object.freeze({
    fullName: { pages: ['student', 'cover', 'planner', 'report'], resetPlanner: true },
    fieldOfStudy: { pages: ['student', 'cover', 'planner', 'report'], resetPlanner: true, resetReport: true },
    counselorName: { pages: ['student', 'cover', 'planner'], resetPlanner: true },
    timeframe: { pages: ['student', 'cover', 'planner'], resetPlanner: true },
    weeksPassed: { pages: ['student', 'cover', 'report'] },
    schoolName: { pages: ['student', 'cover'] },
    phone: { pages: ['student'] },
    supervisorCounselor: { pages: ['student'] },
    exams: { pages: ['student'] },
    extraNotes: { pages: ['student'], resetStudent: true, updateNotesCounter: true },
  });
  const DEFAULT_STUDENT_FIELD_EFFECT = Object.freeze({
    pages: ['student', 'cover', 'planner', 'report'],
    resetPlanner: true,
  });

  function bindStudentEditorEvents() {
    updateDossierNotesCounter();

    document.querySelectorAll('.student-field').forEach(input => {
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
        if (effect.resetStudent) {
          resetStudentBudgets();
        }
        if (effect.updateNotesCounter) {
          updateDossierNotesCounter();
        }
        if (effect.resetReport) {
          resetReportBudgets();
        }
        if (effect.resetPlanner) {
          resetPlannerBudgets();
        }
        for (const pageKey of effect.pages) {
          requestPagePatch(pageKey);
        }
        debouncedSaveToLocalStorage(appState);
      };
      const tag = input.tagName ? input.tagName.toUpperCase() : '';
      const inputType = tag === 'INPUT' ? (input.getAttribute('type') || 'text').toLowerCase() : '';
      const useChangeOnly = tag === 'SELECT' || inputType === 'checkbox' || inputType === 'radio';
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

  // ==================== فرم صفحه ۴: گزارش وضعیت (پنج رشته با پیکربندی واحد) ====================
  function renderStreamGradeEditorTable(streamKey, gradeKey, title, badgeColor) {
    const streamCfg = REPORT_STREAM_CONFIGS[streamKey];
    const subjects = (streamCfg && streamCfg.subjectsMap[gradeKey]) || [];
    const progress = (appState.report && streamCfg && appState.report[streamCfg.progressKey]) || {};
    const gradeData = progress[gradeKey] || {};
    const isFarhangian = gradeKey === 'farhangian';
    const farhangianClass = isFarhangian ? 'is-farhangian' : '';
    const colCount = Math.max(1, subjects.length);
    const baseMinW = typeof streamCfg.editorMinWidth === 'function'
      ? streamCfg.editorMinWidth(gradeKey)
      : streamCfg.editorMinWidth;
    const tableMinW = isFarhangian ? 'min-w-[540px]' : baseMinW;
    const colMinWCls = streamCfg.editorColMinWClass || 'min-w-[80px] sm:min-w-[88px]';
    const tableClasses = [streamCfg.tableClass, farhangianClass].filter(Boolean).join(' ');

    return `
      <div class="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs">
        <div class="px-2.5 py-1.5 sm:px-3 sm:py-2 bg-indigo-950 text-white flex items-center justify-between text-xs font-bold border-b border-indigo-900">
          <div class="flex items-center gap-2">
            <span class="${badgeColor} w-2 h-2 rounded-full shadow-2xs"></span>
            <span class="text-white text-xs font-bold">${title}</span>
            <span class="text-indigo-200 text-[10.5px] font-normal">(${toPersianDigits(subjects.length)} درس)</span>
          </div>
        </div>
        <div class="overflow-x-auto overscroll-x-contain">
          <table style="--report-subject-cols: ${colCount};" class="${tableClasses} w-full ${tableMinW} text-center text-xs divide-y divide-slate-200">
            <thead class="bg-slate-50 text-slate-800 font-bold">
              <tr class="divide-x divide-x-reverse divide-slate-200">
                <th class="sticky right-0 z-10 py-2 px-2 w-24 min-w-[84px] bg-slate-100 text-slate-900 text-right pr-3 text-xs whitespace-nowrap font-bold shadow-[-1px_0_0_0_#e2e8f0]">مرحله / درس</th>
                ${subjects.map(s => `<th class="py-2 px-1 text-[11px] font-bold text-indigo-950 whitespace-nowrap ${colMinWCls}">${s.name}</th>`).join('')}
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200 font-medium">
              ${PROGRESS_ROWS.map(row => `
                <tr class="hover:bg-indigo-50/20 transition-colors divide-x divide-x-reverse divide-slate-200">
                  <td class="sticky right-0 z-10 py-1.5 px-2 min-w-[84px] font-bold text-slate-700 bg-slate-50 text-right pr-3 text-[11px] whitespace-nowrap align-middle shadow-[-1px_0_0_0_#e2e8f0]">${row.label}:</td>
                  ${subjects.map(s => {
                    const val = (gradeData[s.id] && gradeData[s.id][row.key] !== undefined && gradeData[s.id][row.key] !== null) ? gradeData[s.id][row.key] : '';
                    return `
                      <td class="p-1 ${colMinWCls} align-middle">
                        <div contenteditable="true" role="textbox" aria-multiline="true" data-highlightable="true" style="text-align: center !important;" class="hl-editable ${streamCfg.inputClass} w-full p-1.5 text-center font-bold text-xs rounded-lg border border-slate-200 hover:border-indigo-400 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 focus:outline-none transition bg-white text-indigo-950 leading-snug block" data-grade="${gradeKey}" data-subject="${s.id}" data-row="${row.key}" data-placeholder="-">${renderEditorHighlightedHtml(val)}</div>
                      </td>
                    `;
                  }).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderStreamReportEditorHtml(streamKey) {
    const streamCfg = REPORT_STREAM_CONFIGS[streamKey];
    if (!streamCfg) return '';
    const allowFarhangian = Boolean(streamCfg.allowFarhangian);
    const showFarhangian = allowFarhangian ? isFarhangianEnabled(appState) : false;
    if (!showFarhangian && streamEditorActiveGrades[streamKey] === 'farhangian') {
      streamEditorActiveGrades[streamKey] = streamCfg.defaultActiveGrade;
    }
    if (!isVideoClassesEnabled(appState) && streamEditorActiveGrades[streamKey] === 'classes') {
      streamEditorActiveGrades[streamKey] = streamCfg.defaultActiveGrade;
    }
    const activeGrade = streamEditorActiveGrades[streamKey];
    const gradeSections = streamCfg.gradeKeys.map((gKey) => ({
      key: gKey,
      title: streamCfg.grades[gKey].title,
      badge: streamCfg.grades[gKey].badgeColor,
    }));
    if (showFarhangian && streamCfg.grades.farhangian) {
      gradeSections.push({
        key: 'farhangian',
        title: streamCfg.grades.farhangian.title,
        badge: streamCfg.grades.farhangian.badgeColor,
      });
    }

    let tablesHtml = '';
    if (activeGrade === 'all') {
      tablesHtml = `
        <div class="space-y-2.5 sm:space-y-3.5">
          ${gradeSections.map(g => renderStreamGradeEditorTable(streamKey, g.key, g.title, g.badge)).join('')}
        </div>
      `;
    } else if (activeGrade !== 'classes') {
      const selected = gradeSections.find(g => g.key === activeGrade) || gradeSections[0];
      tablesHtml = renderStreamGradeEditorTable(streamKey, selected.key, selected.title, selected.badge);
    }

    return renderStreamReportSetupHtml({
      tabClass: streamCfg.tabClass,
      activeGrade,
      showFarhangian,
      allowFarhangian,
      includeAllTab: true,
      showVideoClasses: isVideoClassesEnabled(appState),
      grades: streamCfg.gradeKeys.map((gKey) => ({
        key: gKey,
        label: `${streamCfg.grades[gKey].title} (${toPersianDigits((streamCfg.subjectsMap[gKey] || []).length)} درس)`,
      })),
      tablesHtml,
    });
  }

  function syncStreamRowHeight(tr, inputSelector = REPORT_PROGRESS_INPUT_SELECTOR) {
    if (!tr) return;
    const inputs = Array.from(tr.querySelectorAll(inputSelector));
    if (inputs.length === 0) return;
    inputs.forEach(el => {
      el.style.minHeight = '';
      el.style.height = 'auto';
    });
    let maxH = 32;
    inputs.forEach(el => {
      const val = stripHighlightMarkup(getEditableFieldValue(el));
      if (val && val.trim() !== '') {
        const h = Math.max(el.scrollHeight || 0, el.offsetHeight || 0);
        if (h > maxH) {
          maxH = h;
        }
      }
    });
    inputs.forEach(el => {
      if (isHighlightEditableElement(el)) {
        el.style.minHeight = maxH + 'px';
        el.style.height = 'auto';
      } else {
        el.style.height = maxH + 'px';
      }
    });
  }

  function syncAllStreamRowHeights() {
    const rowSelector = REPORT_STREAM_ORDER
      .map(key => `.${REPORT_STREAM_CONFIGS[key].tableClass} tbody tr`)
      .join(', ');
    document.querySelectorAll(rowSelector).forEach(tr => {
      syncStreamRowHeight(tr);
    });
  }

  function bindStreamReportEditorEvents(streamKey) {
    const streamCfg = REPORT_STREAM_CONFIGS[streamKey];
    if (!streamCfg) return;
    document.querySelectorAll(`.${streamCfg.tabClass}`).forEach(btn => {
      btn.addEventListener('click', (e) => {
        const grade = e.currentTarget.getAttribute('data-grade');
        if (grade) {
          streamEditorActiveGrades[streamKey] = grade;
          renderEditorPanel();
        }
      });
    });

    syncAllStreamRowHeights();

    const inputSelector = `.${streamCfg.inputClass}`;
    document.querySelectorAll(inputSelector).forEach(input => {
      input.addEventListener('input', (e) => {
        syncStreamRowHeight(e.target.closest('tr'), inputSelector);
        resetReportBudgets();
        const grade = e.target.getAttribute('data-grade');
        const subject = e.target.getAttribute('data-subject');
        const row = e.target.getAttribute('data-row');
        if (!appState.report[streamCfg.progressKey]) {
          appState.report[streamCfg.progressKey] = streamCfg.getInitialProgress();
        }
        if (!appState.report[streamCfg.progressKey][grade]) {
          appState.report[streamCfg.progressKey][grade] = {};
        }
        if (!appState.report[streamCfg.progressKey][grade][subject]) {
          appState.report[streamCfg.progressKey][grade][subject] = { status: '', r1: '', r2: '', r3: '' };
        }
        appState.report[streamCfg.progressKey][grade][subject][row] = getEditableFieldValue(e.target);
        requestPagePatch('report');
        debouncedSaveToLocalStorage(appState);
      });
    });
  }

  function isFarhangianEnabled(state) {
    if (isTizhooshanField(state)) return false;
    return !(state && state.report && state.report.showFarhangian === false);
  }

  function renderReportFarhangianToggleHtml(showFarhangian) {
    return `
      <label for="report-farhangian-toggle" class="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border ${showFarhangian ? 'border-emerald-300/90 bg-emerald-50/70 text-emerald-950' : 'border-slate-200 bg-white text-slate-600'} hover:bg-emerald-50/60 transition cursor-pointer select-none shrink-0" title="نمایش جدول کنکور فرهنگیان در کارنامه">
        <input
          type="checkbox"
          id="report-farhangian-toggle"
          ${showFarhangian ? 'checked' : ''}
          class="w-3.5 h-3.5 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 transition cursor-pointer accent-emerald-600 shrink-0"
        />
        <span class="text-[11px] font-bold leading-none whitespace-nowrap">جدول فرهنگیان</span>
      </label>
    `;
  }

  function renderReportVideoClassesToggleHtml(showVideoClasses) {
    return `
      <label for="report-video-classes-toggle" class="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border ${showVideoClasses ? 'border-indigo-300/90 bg-indigo-50/70 text-indigo-950' : 'border-slate-200 bg-white text-slate-600'} hover:bg-indigo-50/60 transition cursor-pointer select-none shrink-0" title="نمایش جدول پیشروی کلاس‌ها و منابع در کارنامه">
        <input
          type="checkbox"
          id="report-video-classes-toggle"
          ${showVideoClasses ? 'checked' : ''}
          class="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 transition cursor-pointer accent-indigo-600 shrink-0"
        />
        <span class="text-[11px] font-bold leading-none whitespace-nowrap">جدول پیشروی کلاس‌ها</span>
      </label>
    `;
  }

  function renderVideoClassesEditorHtml() {
    if (!isVideoClassesEnabled(appState)) return '';
    const rows = (appState.report && Array.isArray(appState.report.videoClasses)) ? appState.report.videoClasses : [];
    const canAddRow = rows.length < MAX_VIDEO_CLASSES;
    const subjectPlaceholder = isTizhooshanField(appState)
      ? 'مثال: ریاضی نهم'
      : ((isHumanitiesField(appState) || isMaarefField(appState))
        ? 'مثال: علوم و فنون'
        : (isRiyaziField(appState) ? 'مثال: هندسه' : 'مثال: زیست‌شناسی'));

    return `
      <div class="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs">
        <div class="px-2.5 py-1.5 sm:px-3 sm:py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2">
            <span class="w-2 h-2 rounded-full bg-indigo-500 shadow-2xs"></span>
            <span class="text-xs font-bold text-slate-800">پیشروی کلاس‌ها و منابع</span>
            <span class="text-[10.5px] text-slate-500 font-normal">(${toPersianDigits(rows.length)} از ${toPersianDigits(MAX_VIDEO_CLASSES)})</span>
          </div>
          <button
            type="button"
            id="btn-add-video-class"
            ${!canAddRow ? 'disabled' : ''}
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg ${canAddRow ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs cursor-pointer' : 'bg-slate-200 text-slate-400 opacity-50 cursor-not-allowed'} text-[11px] font-bold transition"
          >
            + افزودن ردیف
          </button>
        </div>
        <div class="p-2 sm:p-2.5 space-y-2">
          ${rows.length === 0 ? `
            <div class="text-center text-[11px] font-medium text-slate-500 py-2">هنوز کلاسی ثبت نشده است. با دکمه «افزودن ردیف» شروع کنید.</div>
          ` : ''}
          ${rows.map((row, idx) => `
            <div class="p-2.5 rounded-lg border border-slate-200 bg-slate-50/40 space-y-2">
              <div class="flex items-center justify-between border-b border-slate-200/80 pb-1.5">
                <span class="text-[11px] font-bold text-slate-600">شماره ${toPersianDigits(idx + 1)}</span>
                <button type="button" class="btn-remove-video-class text-rose-600 hover:text-rose-800 text-[11px] font-semibold transition" data-video-class-id="${sanitizeHtml(row.id)}">حذف</button>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                <div>
                  <label class="block font-bold text-slate-700 mb-1">نام درس:</label>
                  <div
                    contenteditable="true"
                    role="textbox"
                    data-highlightable="true"
                    data-single-line="true"
                    class="hl-editable video-class-input w-full p-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none text-xs bg-white"
                    data-video-class-id="${sanitizeHtml(row.id)}"
                    data-field="subject"
                    data-maxlength="${FIELD_MAX_LENGTHS.report.videoClassSubject}"
                    data-maxlength-label="${sanitizeHtml(FIELD_LENGTH_LABELS.videoClassSubject)}"
                    data-placeholder="${subjectPlaceholder}"
                  >${renderEditorHighlightedHtml(row.subject, { singleLine: true })}</div>
                </div>
                <div>
                  <label class="block font-bold text-slate-700 mb-1">منبع:</label>
                  <div
                    contenteditable="true"
                    role="textbox"
                    data-highlightable="true"
                    data-single-line="true"
                    class="hl-editable video-class-input w-full p-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none text-xs bg-white"
                    data-video-class-id="${sanitizeHtml(row.id)}"
                    data-field="source"
                    data-maxlength="${FIELD_MAX_LENGTHS.report.videoClassSource}"
                    data-maxlength-label="${sanitizeHtml(FIELD_LENGTH_LABELS.videoClassSource)}"
                    data-placeholder="مثال: کلاس آنلاین استاد احمدی"
                  >${renderEditorHighlightedHtml(row.source, { singleLine: true })}</div>
                </div>
                <div>
                  <label class="block font-bold text-slate-700 mb-1">پیشروی کلاس:</label>
                  <div
                    contenteditable="true"
                    role="textbox"
                    data-highlightable="true"
                    data-single-line="true"
                    class="hl-editable video-class-input w-full p-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none text-xs bg-white"
                    data-video-class-id="${sanitizeHtml(row.id)}"
                    data-field="progress"
                    data-maxlength="${FIELD_MAX_LENGTHS.report.videoClassProgress}"
                    data-maxlength-label="${sanitizeHtml(FIELD_LENGTH_LABELS.videoClassProgress)}"
                    data-placeholder="مثال: جلسات ۱ تا ۶؛ مرور فصل ۲"
                  >${renderEditorHighlightedHtml(row.progress, { singleLine: true })}</div>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderStreamReportSetupHtml({ tabClass, activeGrade, showFarhangian, allowFarhangian = true, includeAllTab = true, showVideoClasses, grades, tablesHtml }) {
    const shortLabels = {
      tahsili: 'استعداد تحصیلی',
      tahlili: 'استعداد تحلیلی',
      grade10: 'دهم',
      grade11: 'یازدهم',
      grade12: 'دوازدهم',
      farhangian: 'فرهنگیان',
      all: 'همه',
    };
    const videoClassesEnabled = showVideoClasses === undefined ? isVideoClassesEnabled(appState) : Boolean(showVideoClasses);
    const farhangianEnabled = allowFarhangian && Boolean(showFarhangian);

    const items = [
      ...grades.map(g => ({
        key: g.key,
        label: shortLabels[g.key] || g.label,
        fullLabel: g.label,
        activeCls: 'bg-indigo-600 text-white shadow-xs',
      })),
      ...(farhangianEnabled ? [{
        key: 'farhangian',
        label: shortLabels.farhangian,
        fullLabel: 'کنکور فرهنگیان (۴ درس)',
        activeCls: 'bg-emerald-600 text-white shadow-xs',
      }] : []),
      ...(videoClassesEnabled ? [{
        key: 'classes',
        label: 'کلاس‌ها',
        fullLabel: 'پیشروی کلاس‌ها و منابع',
        activeCls: 'bg-indigo-600 text-white shadow-xs',
      }] : []),
      ...(includeAllTab ? [{
        key: 'all',
        label: shortLabels.all,
        fullLabel: 'نمای یکپارچه (همه پایه‌ها)',
        activeCls: 'bg-purple-700 text-white shadow-xs',
      }] : []),
    ];

    const buttonsHtml = items.map(item => {
      const isActive = activeGrade === item.key;
      const stateCls = isActive
        ? item.activeCls
        : 'text-slate-600 hover:text-slate-900 hover:bg-white/75';
      return `
        <button
          type="button"
          class="${tabClass} flex-1 justify-center text-center min-h-[32px] px-2 sm:px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-bold transition active:scale-95 cursor-pointer whitespace-nowrap ${stateCls}"
          data-grade="${item.key}"
          title="${sanitizeHtml(item.fullLabel)}"
          aria-label="${sanitizeHtml(item.fullLabel)}"
          aria-pressed="${isActive ? 'true' : 'false'}"
        >
          ${item.label}
        </button>
      `;
    }).join('');

    const showVideoClassesEditor = videoClassesEnabled && (activeGrade === 'classes' || activeGrade === 'all');

    return `
      <div class="space-y-2 sm:space-y-3">
        <!-- نوار فشرده انتخاب پایه و تنظیمات کارنامه (بهینه‌شده برای موبایل و دسکتاپ) -->
        <div class="report-setup-bar bg-slate-50/90 p-1.5 sm:p-2 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col gap-1.5">
          <div class="report-grade-tabs w-full flex items-center gap-1 bg-slate-200/65 p-1 rounded-lg overflow-x-auto no-scrollbar" role="group" aria-label="انتخاب پایه یا نمای جدول">
            ${buttonsHtml}
          </div>
          <div class="report-setup-meta flex items-center justify-between gap-2 px-0.5 flex-wrap">
            <div class="flex items-center gap-1.5 flex-wrap">
              ${allowFarhangian ? renderReportFarhangianToggleHtml(showFarhangian) : ''}
              ${renderReportVideoClassesToggleHtml(videoClassesEnabled)}
            </div>
          </div>
        </div>

        <!-- جدول ویرایش پایه انتخابی -->
        ${activeGrade === 'classes' && videoClassesEnabled ? '' : tablesHtml}

        <!-- ویرایشگر اختیاری پیشروی کلاس‌ها -->
        ${showVideoClassesEditor ? renderVideoClassesEditorHtml() : ''}
      </div>
    `;
  }

  function renderReportEditorHtml() {
    const streamKey = getActiveStreamKey(appState);
    if (streamKey) {
      return renderStreamReportEditorHtml(streamKey);
    }
    return renderGeneralReportEditorHtml();
  }

  function renderGeneralReportEditorHtml() {
    const books = appState.report.books;
    const canAddBook = books.length < MAX_REPORT_BOOKS;

    let html = `
      <div class="space-y-3 sm:space-y-5 editor-form-constrained">
        <div class="bg-slate-50/90 p-2 rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between gap-2 flex-wrap">
          <button type="button" id="btn-add-book" ${!canAddBook ? 'disabled' : ''} class="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg ${canAddBook ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs cursor-pointer' : 'bg-slate-200 text-slate-400 opacity-50 cursor-not-allowed'} text-[11px] sm:text-xs font-bold transition">
            + افزودن منبع جدید
          </button>
          <span class="text-[11px] font-bold text-slate-500 px-1.5">${toPersianDigits(books.length)} از ${toPersianDigits(MAX_REPORT_BOOKS)} منبع</span>
        </div>

        <div class="space-y-2.5 sm:space-y-3">
          ${books.map((book, idx) => {
            return `
              <div class="p-4 rounded-lg border border-slate-200 bg-white hover:border-indigo-300 hover:shadow-xs transition shadow-2xs space-y-3">
                <div class="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span class="book-source-badge text-xs font-bold bg-indigo-50 text-indigo-900 border border-indigo-200 px-2.5 py-1 rounded-lg">منبع شماره ${toPersianDigits(idx + 1)}</span>
                  ${books.length > 1 ? `
                    <button type="button" class="btn-remove-book text-rose-600 hover:text-rose-800 text-xs font-semibold flex items-center gap-1 transition" data-book-id="${sanitizeHtml(book.id)}">حذف این منبع</button>
                  ` : `
                    <span class="text-slate-400 text-[10px] font-normal">منبع پایه</span>
                  `}
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label class="block font-bold text-slate-700 mb-1">نام کتاب / منبع:</label>
                    <div contenteditable="true" role="textbox" data-highlightable="true" data-single-line="true" class="hl-editable report-input-field w-full p-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white" data-book-id="${sanitizeHtml(book.id)}" data-field="name" data-placeholder="مثال: زیست جامع خیلی سبز">${renderEditorHighlightedHtml(book.name, { singleLine: true })}</div>
                  </div>
                  <div>
                    <label class="block font-bold text-slate-700 mb-1">مباحث خوانده‌شده:</label>
                    <div contenteditable="true" role="textbox" data-highlightable="true" data-single-line="true" class="hl-editable report-input-field w-full p-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white" data-book-id="${sanitizeHtml(book.id)}" data-field="topicsCovered" data-placeholder="مثال: فصل ۱ و ۲ دوازدهم">${renderEditorHighlightedHtml(book.topicsCovered, { singleLine: true })}</div>
                  </div>
                </div>

                <div>
                  <label class="block font-bold text-slate-700 mb-1 text-xs">یادداشت:</label>
                  <div contenteditable="true" role="textbox" data-highlightable="true" data-single-line="true" class="hl-editable report-input-field w-full p-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none text-xs bg-white" data-book-id="${sanitizeHtml(book.id)}" data-field="notes" data-placeholder="مثال: تسلط مطلوب، مرور شکل‌ها لازم است">${renderEditorHighlightedHtml(book.notes, { singleLine: true })}</div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    return html;
  }

  function bindReportEditorEvents() {
    const farhangianToggle = document.getElementById('report-farhangian-toggle');
    if (farhangianToggle) {
      farhangianToggle.addEventListener('change', (e) => {
        const enabled = Boolean(e.target.checked);
        if (!appState.report) appState.report = {};
        appState.report.showFarhangian = enabled;
        if (!enabled) {
          REPORT_STREAM_ORDER.forEach((key) => {
            if (streamEditorActiveGrades[key] === 'farhangian') {
              streamEditorActiveGrades[key] = REPORT_STREAM_CONFIGS[key].defaultActiveGrade;
            }
          });
        }
        resetReportBudgets();
        renderEditorPanel();
        patchPreviewPage('report');
        debouncedSaveToLocalStorage(appState);
      });
    }

    const videoClassesToggle = document.getElementById('report-video-classes-toggle');
    if (videoClassesToggle) {
      videoClassesToggle.addEventListener('change', (e) => {
        const enabled = Boolean(e.target.checked);
        if (!appState.report) appState.report = {};
        appState.report.showVideoClasses = enabled;
        if (!Array.isArray(appState.report.videoClasses)) {
          appState.report.videoClasses = [];
        }
        if (enabled && appState.report.videoClasses.length === 0) {
          appState.report.videoClasses.push(createEmptyVideoClass());
        }
        if (!enabled) {
          REPORT_STREAM_ORDER.forEach((key) => {
            if (streamEditorActiveGrades[key] === 'classes') {
              streamEditorActiveGrades[key] = REPORT_STREAM_CONFIGS[key].defaultActiveGrade;
            }
          });
        }
        resetReportBudgets();
        renderEditorPanel();
        requestPagePatch('report');
        debouncedSaveToLocalStorage(appState);
      });
    }

    document.getElementById('btn-add-video-class')?.addEventListener('click', () => {
      resetReportBudgets();
      addVideoClassToReport(appState);
      renderEditorPanel();
      requestPagePatch('report');
      debouncedSaveToLocalStorage(appState);
    });

    document.querySelectorAll('.btn-remove-video-class').forEach(btn => {
      btn.addEventListener('click', (e) => {
        resetReportBudgets();
        const videoClassId = e.currentTarget.getAttribute('data-video-class-id');
        removeVideoClassFromReport(appState, videoClassId);
        renderEditorPanel();
        requestPagePatch('report');
        debouncedSaveToLocalStorage(appState);
      });
    });

    document.querySelectorAll('.video-class-input').forEach(input => {
      input.addEventListener('input', (e) => {
        resetReportBudgets();
        const target = e.target;
        const videoClassId = target.getAttribute('data-video-class-id');
        const field = target.getAttribute('data-field');
        if (!appState.report || !Array.isArray(appState.report.videoClasses)) return;
        const row = appState.report.videoClasses.find(item => item.id === videoClassId);
        if (!row) return;
        const fieldLimits = {
          subject: [FIELD_MAX_LENGTHS.report.videoClassSubject, FIELD_LENGTH_LABELS.videoClassSubject],
          source: [FIELD_MAX_LENGTHS.report.videoClassSource, FIELD_LENGTH_LABELS.videoClassSource],
          progress: [FIELD_MAX_LENGTHS.report.videoClassProgress, FIELD_LENGTH_LABELS.videoClassProgress],
        };
        const limit = fieldLimits[field];
        if (!limit) return;
        const rawVal = getEditableFieldValue(target);
        row[field] = truncateWithWarning(rawVal, limit[0], limit[1]);
        if (rawVal !== row[field]) {
          setEditableFieldValue(target, row[field]);
        }
        requestPagePatch('report');
        debouncedSaveToLocalStorage(appState);
      });
    });

    const streamKey = getActiveStreamKey(appState);
    if (streamKey) {
      bindStreamReportEditorEvents(streamKey);
    } else {
      bindGeneralReportEditorEvents();
    }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(updateHorizontalScrollHints);
    } else {
      updateHorizontalScrollHints();
    }
  }

  function bindGeneralReportEditorEvents() {
    document.getElementById('btn-add-book')?.addEventListener('click', () => {
      resetReportBudgets();
      addBookToReport(appState);
      renderEditorPanel();
      patchPreviewPage('report');
      debouncedSaveToLocalStorage(appState);
    });

    document.querySelectorAll('.btn-remove-book').forEach(btn => {
      btn.addEventListener('click', (e) => {
        resetReportBudgets();
        const bookId = e.currentTarget.getAttribute('data-book-id');
        removeBookFromReport(appState, bookId);
        renderEditorPanel();
        patchPreviewPage('report');
        debouncedSaveToLocalStorage(appState);
      });
    });

    document.querySelectorAll('.report-input-field').forEach(input => {
      input.addEventListener('input', (e) => {
        resetReportBudgets();
        const bookId = e.target.getAttribute('data-book-id');
        const field = e.target.getAttribute('data-field');
        const book = appState.report.books.find(b => b.id === bookId);
        if (book) {
          book[field] = getEditableFieldValue(e.target);
          requestPagePatch('report');
          debouncedSaveToLocalStorage(appState);
        }
      });
    });
  }

