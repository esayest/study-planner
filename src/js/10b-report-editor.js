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
      <div class="report-stream-table-card${isFarhangian ? ' report-farhangian-table-card' : ''} border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs">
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
                    return `<td class="p-1 ${colMinWCls} align-middle"><div contenteditable="true" role="textbox" aria-multiline="true" data-highlightable="true" class="hl-editable ${streamCfg.inputClass} w-full p-1.5 text-center font-bold text-xs rounded-lg border border-slate-200 hover:border-indigo-400 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 focus:outline-none transition bg-white text-indigo-950 leading-snug block" data-grade="${gradeKey}" data-subject="${s.id}" data-row="${row.key}" data-placeholder="-">${renderEditorHighlightedHtml(val)}</div></td>`;
                  }).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function getStreamReportSectionKeys(streamKey, state) {
    const streamCfg = REPORT_STREAM_CONFIGS[streamKey];
    if (!streamCfg) return [];
    const keys = getEnabledStreamGradeKeys(streamKey, state);
    if (streamCfg.allowFarhangian && isFarhangianEnabled(state) && streamCfg.grades.farhangian) {
      keys.push('farhangian');
    }
    if (isVideoClassesEnabled(state)) {
      keys.push('classes');
    }
    return keys;
  }

  function resolveStreamActiveGrade(streamKey, state) {
    const sectionKeys = getStreamReportSectionKeys(streamKey, state);
    if (sectionKeys.length === 0) {
      streamEditorActiveGrades[streamKey] = null;
      return null;
    }
    const validTabs = sectionKeys.length >= 2 ? [...sectionKeys, 'all'] : sectionKeys;
    const current = streamEditorActiveGrades[streamKey];
    if (current && validTabs.includes(current)) {
      return current;
    }
    const fallback = sectionKeys[0];
    streamEditorActiveGrades[streamKey] = fallback;
    return fallback;
  }

  function renderStreamReportEditorHtml(streamKey) {
    const streamCfg = REPORT_STREAM_CONFIGS[streamKey];
    if (!streamCfg) return '';
    const allowFarhangian = Boolean(streamCfg.allowFarhangian);
    const allowGradeToggles = Boolean(streamCfg.allowGradeToggles);
    const showFarhangian = allowFarhangian ? isFarhangianEnabled(appState) : false;
    const showVideoClasses = isVideoClassesEnabled(appState);
    const enabledGradeKeys = getEnabledStreamGradeKeys(streamKey, appState);
    const activeGrade = resolveStreamActiveGrade(streamKey, appState);

    const gradeSections = enabledGradeKeys.map((gKey) => ({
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

    const totalSelectableSections = gradeSections.length + (showVideoClasses ? 1 : 0);
    let tablesHtml = '';
    if (totalSelectableSections === 0) {
      tablesHtml = `
        <div class="border border-dashed border-slate-300 rounded-xl bg-slate-50/70 px-4 py-7 text-center space-y-1.5">
          <p class="text-xs font-bold text-slate-700">هیچ پایه یا جدولی برای نمایش در کارنامه فعال نیست.</p>
          <p class="text-[11px] font-medium text-slate-500">از گزینه‌های بالا پایه‌ها یا جداول مورد نظر را فعال کنید.</p>
        </div>
      `;
    } else if (activeGrade === 'all') {
      if (gradeSections.length > 0) {
        tablesHtml = `
          <div class="space-y-2.5 sm:space-y-3.5">
            ${gradeSections.map(g => renderStreamGradeEditorTable(streamKey, g.key, g.title, g.badge)).join('')}
          </div>
        `;
      }
    } else if (activeGrade && activeGrade !== 'classes') {
      const selected = gradeSections.find(g => g.key === activeGrade) || gradeSections[0];
      if (selected) {
        tablesHtml = renderStreamGradeEditorTable(streamKey, selected.key, selected.title, selected.badge);
      }
    }

    const gradeToggles = allowGradeToggles
      ? streamCfg.gradeKeys.map((gKey) => ({
          key: gKey,
          title: streamCfg.grades[gKey].title,
          enabled: isReportGradeEnabled(appState, gKey),
        }))
      : [];

    return renderStreamReportSetupHtml({
      tabClass: streamCfg.tabClass,
      activeGrade,
      showFarhangian,
      allowFarhangian,
      allowGradeToggles,
      gradeToggles,
      includeAllTab: totalSelectableSections >= 2,
      showVideoClasses,
      grades: enabledGradeKeys.map((gKey) => ({
        key: gKey,
        label: `${streamCfg.grades[gKey].title} (${toPersianDigits((streamCfg.subjectsMap[gKey] || []).length)} درس)`,
      })),
      tablesHtml,
    });
  }

  // هم‌قدسازی سلول‌های هر سطر جدول کارنامه اکنون به‌صورت بومی توسط CSS انجام می‌شود (بدون reflow اجباری)
  function syncStreamRowHeight() {}

  function syncAllStreamRowHeights() {}

  function bindStreamReportEditorEvents(streamKey, reportRoot = null) {
    const streamCfg = REPORT_STREAM_CONFIGS[streamKey];
    if (!streamCfg) return;
    const handleGradeTabAction = (tabBtn) => {
      const grade = tabBtn && tabBtn.getAttribute('data-grade');
      if (grade) {
        streamEditorActiveGrades[streamKey] = grade;
        renderEditorPanel();
      }
    };
    const handleProgressTargetInput = (target) => {
      if (!target) return;
      const grade = target.getAttribute('data-grade');
      const subject = target.getAttribute('data-subject');
      const row = target.getAttribute('data-row');
      if (!appState.report[streamCfg.progressKey]) {
        appState.report[streamCfg.progressKey] = streamCfg.getInitialProgress();
      }
      if (!appState.report[streamCfg.progressKey][grade]) {
        appState.report[streamCfg.progressKey][grade] = {};
      }
      if (!appState.report[streamCfg.progressKey][grade][subject]) {
        appState.report[streamCfg.progressKey][grade][subject] = { status: '', r1: '', r2: '', r3: '' };
      }
      const nextVal = getEditableFieldValue(target);
      appState.report[streamCfg.progressKey][grade][subject][row] = nextVal;
      const patchedDirectly = patchReportPreviewCellDirect(streamKey, grade, subject, row, nextVal);
      if (!patchedDirectly) {
        resetReportBudgets();
        requestPagePatch('report');
      }
      debouncedSaveToLocalStorage(appState);
    };

    if (reportRoot && typeof reportRoot.addEventListener === 'function') {
      const tabSelector = `.${streamCfg.tabClass}`;
      const inputSelector = `.${streamCfg.inputClass}`;
      reportRoot.addEventListener('click', (e) => {
        const tabBtn = e.target && typeof e.target.closest === 'function' ? e.target.closest(tabSelector) : null;
        if (tabBtn) handleGradeTabAction(tabBtn);
      });
      reportRoot.addEventListener('input', (e) => {
        const target = e.target && typeof e.target.closest === 'function' ? e.target.closest(inputSelector) : null;
        if (target) handleProgressTargetInput(target);
      });
      return;
    }

    const tabBtns = document.querySelectorAll(`.${streamCfg.tabClass}`);
    for (let i = 0; i < tabBtns.length; i++) {
      tabBtns[i].addEventListener('click', (e) => handleGradeTabAction(e.currentTarget));
    }
    const inputs = document.querySelectorAll(`.${streamCfg.inputClass}`);
    for (let i = 0; i < inputs.length; i++) {
      inputs[i].addEventListener('input', (e) => handleProgressTargetInput(e.target));
    }
  }

  function isFarhangianEnabled(state) {
    if (isTizhooshanField(state)) return false;
    return !(state && state.report && state.report.showFarhangian === false);
  }

  function renderReportFarhangianToggleHtml(showFarhangian) {
    return `
      <label for="report-farhangian-toggle" class="report-toggle-chip inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-1 min-h-[30px] rounded-lg border ${showFarhangian ? 'border-emerald-300/90 bg-emerald-50/70 text-emerald-950' : 'border-slate-200 bg-white text-slate-600'} hover:bg-emerald-50/60 transition cursor-pointer select-none min-w-0" title="نمایش جدول کنکور فرهنگیان در کارنامه">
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
      <label for="report-video-classes-toggle" class="report-toggle-chip inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-1 min-h-[30px] rounded-lg border ${showVideoClasses ? 'border-indigo-300/90 bg-indigo-50/70 text-indigo-950' : 'border-slate-200 bg-white text-slate-600'} hover:bg-indigo-50/60 transition cursor-pointer select-none min-w-0" title="نمایش جدول پیشروی کلاس‌ها و منابع در کارنامه">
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

  const REPORT_GRADE_TOGGLE_IDS = Object.freeze({
    grade10: 'report-grade10-toggle',
    grade11: 'report-grade11-toggle',
    grade12: 'report-grade12-toggle',
  });

  function renderReportGradeToggleHtml(gradeKey, title, isEnabled) {
    const id = REPORT_GRADE_TOGGLE_IDS[gradeKey];
    if (!id) return '';
    return `
      <label for="${id}" class="report-toggle-chip inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-1 min-h-[30px] rounded-lg border ${isEnabled ? 'border-sky-300/90 bg-sky-50/70 text-sky-950' : 'border-slate-200 bg-white text-slate-600'} hover:bg-sky-50/60 transition cursor-pointer select-none min-w-0" title="نمایش جدول ${sanitizeHtml(title)} در کارنامه">
        <input
          type="checkbox"
          id="${id}"
          data-grade="${gradeKey}"
          ${isEnabled ? 'checked' : ''}
          class="report-grade-toggle w-3.5 h-3.5 rounded text-sky-600 focus:ring-sky-500 accent-sky-600 border-slate-300 transition cursor-pointer shrink-0"
        />
        <span class="text-[11px] font-bold leading-none whitespace-nowrap">${sanitizeHtml(title)}</span>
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

  function renderStreamReportSetupHtml({ tabClass, activeGrade, showFarhangian, allowFarhangian = true, allowGradeToggles = false, gradeToggles = [], includeAllTab = true, showVideoClasses, grades, tablesHtml }) {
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
    const hasGradeToggles = allowGradeToggles && Array.isArray(gradeToggles) && gradeToggles.length > 0;
    const togglesMetaHtml = hasGradeToggles
      ? `
          <div class="report-setup-meta w-full flex flex-col gap-1.5">
            <div class="report-grade-toggles-group grid grid-cols-3 gap-1.5 w-full" role="group" aria-label="نمایش یا حذف پایه‌ها در کارنامه">
              ${gradeToggles.map(g => renderReportGradeToggleHtml(g.key, g.title, g.enabled)).join('')}
            </div>
            <span class="report-toggles-divider hidden w-px h-4 bg-slate-300/80 mx-0.5 shrink-0" aria-hidden="true"></span>
            <div class="report-extra-toggles-group grid ${allowFarhangian ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5 w-full" role="group" aria-label="جداول تکمیلی کارنامه">
              ${allowFarhangian ? renderReportFarhangianToggleHtml(showFarhangian) : ''}
              ${renderReportVideoClassesToggleHtml(videoClassesEnabled)}
            </div>
          </div>
      `
      : `
          <div class="report-setup-meta flex items-center gap-1.5 px-0.5 flex-wrap">
            ${allowFarhangian ? renderReportFarhangianToggleHtml(showFarhangian) : ''}
            ${renderReportVideoClassesToggleHtml(videoClassesEnabled)}
          </div>
      `;

    return `
      <div id="report-editor-root" class="space-y-2 sm:space-y-3">
        <!-- نوار فشرده انتخاب پایه و تنظیمات کارنامه (بهینه‌شده برای موبایل و دسکتاپ) -->
        <div class="report-setup-bar bg-slate-50/90 p-1.5 sm:p-2 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col gap-1.5">
          ${items.length > 0 ? `
          <div class="report-grade-tabs w-full flex items-center gap-1 bg-slate-200/65 p-1 rounded-lg overflow-x-auto no-scrollbar" role="group" aria-label="انتخاب پایه یا نمای جدول">
            ${buttonsHtml}
          </div>
          ` : ''}
          ${togglesMetaHtml}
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
      <div id="report-editor-root" class="space-y-3 sm:space-y-5 editor-form-constrained">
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

  const VIDEO_CLASS_FIELD_LIMITS = Object.freeze({
    subject: Object.freeze([FIELD_MAX_LENGTHS.report.videoClassSubject, FIELD_LENGTH_LABELS.videoClassSubject]),
    source: Object.freeze([FIELD_MAX_LENGTHS.report.videoClassSource, FIELD_LENGTH_LABELS.videoClassSource]),
    progress: Object.freeze([FIELD_MAX_LENGTHS.report.videoClassProgress, FIELD_LENGTH_LABELS.videoClassProgress]),
  });

  function handleVideoClassTargetInput(target) {
    if (!target) return;
    const videoClassId = target.getAttribute('data-video-class-id');
    const field = target.getAttribute('data-field');
    if (!appState.report || !Array.isArray(appState.report.videoClasses)) return;
    const row = appState.report.videoClasses.find(item => item.id === videoClassId);
    if (!row) return;
    const limit = VIDEO_CLASS_FIELD_LIMITS[field];
    if (!limit) return;
    const rawVal = getEditableFieldValue(target);
    row[field] = truncateWithWarning(rawVal, limit[0], limit[1]);
    if (rawVal !== row[field]) {
      setEditableFieldValue(target, row[field]);
    }
    const patchedDirectly = typeof patchVideoClassPreviewCellDirect === 'function'
      ? patchVideoClassPreviewCellDirect(videoClassId, field, row[field])
      : false;
    if (!patchedDirectly) {
      resetReportBudgets();
      requestPagePatch('report');
    }
    debouncedSaveToLocalStorage(appState);
  }

  function handleVideoClassInput(e) {
    handleVideoClassTargetInput(e.target);
  }

  function handleRemoveVideoClassById(videoClassId) {
    resetReportBudgets();
    removeVideoClassFromReport(appState, videoClassId);
    renderEditorPanel();
    requestPagePatch('report', { immediate: true });
    debouncedSaveToLocalStorage(appState);
  }

  function handleRemoveVideoClassClick(e) {
    handleRemoveVideoClassById(e.currentTarget.getAttribute('data-video-class-id'));
  }

  function handleGeneralBookTargetInput(target) {
    if (!target) return;
    const bookId = target.getAttribute('data-book-id');
    const field = target.getAttribute('data-field');
    const book = appState.report.books.find(b => b.id === bookId);
    if (book) {
      book[field] = getEditableFieldValue(target);
      const patchedDirectly = typeof patchGeneralBookPreviewCellDirect === 'function'
        ? patchGeneralBookPreviewCellDirect(bookId, field, book[field])
        : false;
      if (!patchedDirectly) {
        resetReportBudgets();
        requestPagePatch('report');
      }
      debouncedSaveToLocalStorage(appState);
    }
  }

  function handleGeneralBookInput(e) {
    handleGeneralBookTargetInput(e.target);
  }

  function handleRemoveGeneralBookById(bookId) {
    resetReportBudgets();
    removeBookFromReport(appState, bookId);
    renderEditorPanel();
    patchPreviewPage('report');
    debouncedSaveToLocalStorage(appState);
  }

  function handleRemoveGeneralBookClick(e) {
    handleRemoveGeneralBookById(e.currentTarget.getAttribute('data-book-id'));
  }

  function bindReportEditorEvents() {
    const farhangianToggle = document.getElementById('report-farhangian-toggle');
    if (farhangianToggle) {
      farhangianToggle.addEventListener('change', (e) => {
        const enabled = Boolean(e.target.checked);
        if (!appState.report) appState.report = {};
        appState.report.showFarhangian = enabled;
        REPORT_STREAM_ORDER.forEach((key) => {
          resolveStreamActiveGrade(key, appState);
        });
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
        REPORT_STREAM_ORDER.forEach((key) => {
          resolveStreamActiveGrade(key, appState);
        });
        resetReportBudgets();
        renderEditorPanel();
        requestPagePatch('report', { immediate: true });
        debouncedSaveToLocalStorage(appState);
      });
    }

    document.querySelectorAll('.report-grade-toggle').forEach((toggle) => {
      toggle.addEventListener('change', (e) => {
        const target = e.target || toggle;
        const gradeKey = target.getAttribute('data-grade');
        const prop = REPORT_GRADE_VISIBILITY_PROPS[gradeKey];
        if (!prop) return;
        const enabled = Boolean(target.checked);
        if (!appState.report) appState.report = {};
        appState.report[prop] = enabled;
        REPORT_STREAM_ORDER.forEach((key) => {
          resolveStreamActiveGrade(key, appState);
        });
        resetReportBudgets();
        renderEditorPanel();
        requestPagePatch('report', { immediate: true });
        debouncedSaveToLocalStorage(appState);
      });
    });

    document.getElementById('btn-add-video-class')?.addEventListener('click', () => {
      resetReportBudgets();
      addVideoClassToReport(appState);
      renderEditorPanel();
      requestPagePatch('report', { immediate: true });
      debouncedSaveToLocalStorage(appState);
    });

    const reportRoot = document.getElementById('report-editor-root');
    if (reportRoot && typeof reportRoot.addEventListener === 'function') {
      reportRoot.addEventListener('click', (e) => {
        const removeVideoBtn = e.target && typeof e.target.closest === 'function'
          ? e.target.closest('.btn-remove-video-class')
          : null;
        if (removeVideoBtn) {
          handleRemoveVideoClassById(removeVideoBtn.getAttribute('data-video-class-id'));
        }
      });
      reportRoot.addEventListener('input', (e) => {
        const videoInput = e.target && typeof e.target.closest === 'function'
          ? e.target.closest('.video-class-input')
          : null;
        if (videoInput) {
          handleVideoClassTargetInput(videoInput);
        }
      });
    } else {
      document.querySelectorAll('.btn-remove-video-class').forEach(btn => {
        btn.addEventListener('click', handleRemoveVideoClassClick);
      });
      document.querySelectorAll('.video-class-input').forEach(input => {
        input.addEventListener('input', handleVideoClassInput);
      });
    }

    const streamKey = getActiveStreamKey(appState);
    if (streamKey) {
      bindStreamReportEditorEvents(streamKey, reportRoot);
    } else {
      bindGeneralReportEditorEvents(reportRoot);
    }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(updateHorizontalScrollHints);
    } else {
      updateHorizontalScrollHints();
    }
  }

  function bindGeneralReportEditorEvents(reportRoot = null) {
    document.getElementById('btn-add-book')?.addEventListener('click', () => {
      resetReportBudgets();
      addBookToReport(appState);
      renderEditorPanel();
      patchPreviewPage('report');
      debouncedSaveToLocalStorage(appState);
    });

    if (reportRoot && typeof reportRoot.addEventListener === 'function') {
      reportRoot.addEventListener('click', (e) => {
        const removeBookBtn = e.target && typeof e.target.closest === 'function'
          ? e.target.closest('.btn-remove-book')
          : null;
        if (removeBookBtn) {
          handleRemoveGeneralBookById(removeBookBtn.getAttribute('data-book-id'));
        }
      });
      reportRoot.addEventListener('input', (e) => {
        const bookInput = e.target && typeof e.target.closest === 'function'
          ? e.target.closest('.report-input-field')
          : null;
        if (bookInput) {
          handleGeneralBookTargetInput(bookInput);
        }
      });
      return;
    }

    document.querySelectorAll('.btn-remove-book').forEach(btn => {
      btn.addEventListener('click', handleRemoveGeneralBookClick);
    });

    document.querySelectorAll('.report-input-field').forEach(input => {
      input.addEventListener('input', handleGeneralBookInput);
    });
  }

