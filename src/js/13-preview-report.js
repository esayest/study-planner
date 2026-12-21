  // -------------------------------------------------------------
  // صفحه ۴ پیش‌نمایش: گزارش وضعیت مطالعه
  // -------------------------------------------------------------
  function estimateReportBookRowHeight(b) {
    const calcLines = (txt, cpl) => {
      const plain = stripHighlightMarkup(txt);
      if (!plain) return 1;
      const parts = plain.split(/\r?\n/);
      let count = 0;
      for (const p of parts) {
        count += Math.max(1, Math.ceil(p.length / cpl));
      }
      return Math.max(1, count);
    };

    const maxLines = Math.max(
      1,
      calcLines(b && b.name, 28),
      calcLines(b && b.topicsCovered, 34),
      calcLines(b && b.notes, 28)
    );
    return 22 + maxLines * 18;
  }

  function estimateGeneralReportPageHeight(pageBooks) {
    if (!Array.isArray(pageBooks) || pageBooks.length === 0) return 0;
    return pageBooks.reduce((sum, b) => sum + estimateReportBookRowHeight(b), 0);
  }

  function partitionReportBooks(books, maxBodyHeight = 650) {
    if (!Array.isArray(books) || books.length === 0) return [[]];
    const resolveBookBudget = (pIdx) => {
      if (typeof maxBodyHeight === 'function') return maxBodyHeight(pIdx);
      if (maxBodyHeight === generalReportBodyBudget) return getGeneralReportPageBudget(pIdx);
      return maxBodyHeight;
    };
    const pages = [];
    let current = [];
    let currentH = 0;

    for (const b of books) {
      const rowH = estimateReportBookRowHeight(b);
      const limit = resolveBookBudget(pages.length);
      if (current.length > 0 && currentH + rowH > limit) {
        pages.push(current);
        current = [b];
        currentH = rowH;
      } else {
        current.push(b);
        currentH += rowH;
      }
    }
    if (current.length > 0) pages.push(current);
    return pages.length ? pages : [[]];
  }

  function estimateProgressCellLines(val, charsPerLine) {
    const str = (val !== undefined && val !== null) ? stripHighlightMarkup(val).trim() : '';
    if (!str) return 1;
    const explicitLines = str.split(/\r?\n/);
    let totalLines = 0;
    for (const part of explicitLines) {
      const trimmed = part.trim();
      totalLines += trimmed ? Math.max(1, Math.ceil(trimmed.length / charsPerLine)) : 1;
    }
    return Math.max(1, totalLines);
  }

  function estimateStreamGradeHeight(progress, subjectsMap, gradeKey, getCharsPerLine) {
    let h = 26; // thead row
    const subjects = subjectsMap[gradeKey] || [];
    const charsPerLine = typeof getCharsPerLine === 'function' ? getCharsPerLine(gradeKey) : getCharsPerLine;
    for (const row of PROGRESS_ROWS) {
      let maxLines = 1;
      for (const s of subjects) {
        const val = (progress && progress[gradeKey] && progress[gradeKey][s.id]) ? progress[gradeKey][s.id][row.key] : '';
        const lines = estimateProgressCellLines(val, charsPerLine);
        if (lines > maxLines) maxLines = lines;
      }
      h += maxLines <= 1 ? 26 : (26 + (maxLines - 1) * 16);
    }
    return h;
  }

  function estimateFarhangianHeight(progress) {
    let h = 48; // thead + container margins
    const subjects = HUMANITIES_SUBJECTS.farhangian || [];
    for (const row of PROGRESS_ROWS) {
      let maxLines = 1;
      for (const s of subjects) {
        const val = (progress && progress.farhangian && progress.farhangian[s.id]) ? progress.farhangian[s.id][row.key] : '';
        // فرهنگیان ۴ ستون با عرض ۱۹٪ دارد (حدود ۱۵۰ پیکسل)، تقریباً ۱۸ کاراکتر در سطر
        const lines = estimateProgressCellLines(val, 18);
        if (lines > maxLines) maxLines = lines;
      }
      h += maxLines <= 1 ? 26 : (26 + (maxLines - 1) * 16);
    }
    return h;
  }

  function partitionStreamReport(progress, estimateGradeFn, maxPageBudget = 640, includeFarhangian = true, gradeKeys = ['grade10', 'grade11', 'grade12']) {
    const resolveStreamBudget = (pIdx) => {
      if (typeof maxPageBudget === 'function') return maxPageBudget(pIdx);
      if (maxPageBudget === humanitiesPageBudget) return getHumanitiesPageBudget(pIdx);
      return maxPageBudget;
    };
    const table1Overhead = 14;
    const hFar = includeFarhangian ? estimateFarhangianHeight(progress) : 0;
    const gradeHeights = {};
    gradeKeys.forEach(g => {
      gradeHeights[g] = estimateGradeFn(progress, g);
    });

    // چیدمان مرحله‌ای حریصانه: تا زمانی که جدول بعدی در صفحه فعلی جا شود اضافه می‌شود و تنها بخش سرریزکننده به صفحه بعد می‌رود
    const pages = [];
    let current = { grades: [], hasFarhangian: false, estHeight: 0 };

    for (const g of gradeKeys) {
      const limit = resolveStreamBudget(pages.length);
      const addedHeight = (current.grades.length === 0 ? table1Overhead : 0) + gradeHeights[g];
      if (current.grades.length > 0 && current.estHeight + addedHeight > limit) {
        pages.push(current);
        current = {
          grades: [g],
          hasFarhangian: false,
          estHeight: table1Overhead + gradeHeights[g]
        };
      } else {
        current.grades.push(g);
        current.estHeight += addedHeight;
      }
    }

    if (includeFarhangian) {
      const limit = resolveStreamBudget(pages.length);
      if ((current.grades.length > 0 || current.hasFarhangian) && current.estHeight + hFar > limit) {
        pages.push(current);
        pages.push({ grades: [], hasFarhangian: true, estHeight: hFar });
      } else {
        current.hasFarhangian = true;
        current.estHeight += hFar;
        pages.push(current);
      }
    } else if (current.grades.length > 0) {
      pages.push(current);
    }

    return pages;
  }

  function estimateStreamReportGradeHeight(streamKey, progress, gradeKey) {
    const streamCfg = REPORT_STREAM_CONFIGS[streamKey];
    if (!streamCfg) return 26;
    return estimateStreamGradeHeight(
      progress,
      streamCfg.subjectsMap,
      gradeKey,
      streamCfg.charsPerLine
    ) + (streamCfg.heightOffset || 0);
  }

  function partitionReportByStream(streamKey, progress, maxPageBudget = 640, includeFarhangian = true, gradeKeys = null) {
    const streamCfg = REPORT_STREAM_CONFIGS[streamKey];
    if (!streamCfg) return [];
    const useFarhangian = Boolean(streamCfg.allowFarhangian && includeFarhangian);
    const targetGradeKeys = Array.isArray(gradeKeys) ? gradeKeys : streamCfg.gradeKeys;
    return partitionStreamReport(
      progress,
      (prog, g) => estimateStreamReportGradeHeight(streamKey, prog, g),
      maxPageBudget,
      useFarhangian,
      targetGradeKeys
    ).map(({ grades, hasFarhangian, estHeight }) => ({ grades, hasFarhangian, estHeight }));
  }

  // ==================== جدول اختیاری پیشروی کلاس‌ها ====================
  function getVideoClassesRows(state) {
    return (state && state.report && Array.isArray(state.report.videoClasses))
      ? state.report.videoClasses
      : [];
  }

  function estimateVideoClassRowHeight(row) {
    const subjectLines = estimateProgressCellLines(row && row.subject, 16);
    const sourceLines = estimateProgressCellLines(row && row.source, 34);
    const progressLines = estimateProgressCellLines(row && row.progress, 70);
    const maxLines = Math.max(subjectLines, sourceLines, progressLines, 1);
    return maxLines <= 1 ? 25 : (25 + (maxLines - 1) * 15);
  }

  function estimateVideoClassesTableHeight(rows) {
    let height = 58; // title strip + table header + wrapper margin
    (rows || []).forEach(row => {
      height += estimateVideoClassRowHeight(row);
    });
    return height;
  }

  function partitionVideoClassRows(rows, firstPageBudget, continuationBudget) {
    const remaining = Array.isArray(rows) ? rows.slice() : [];
    const chunks = [];
    let budget = Math.max(80, firstPageBudget || 0);
    const nextBudget = Math.max(80, continuationBudget || 0);
    while (remaining.length > 0 && chunks.length <= MAX_VIDEO_CLASSES) {
      let used = 58;
      let count = 0;
      while (count < remaining.length) {
        const rowHeight = estimateVideoClassRowHeight(remaining[count]);
        if (count > 0 && used + rowHeight > budget) break;
        used += rowHeight;
        count += 1;
        if (used >= budget) break;
      }
      if (count === 0) count = 1;
      chunks.push(remaining.slice(0, count));
      remaining.splice(0, count);
      budget = nextBudget;
    }
    return chunks;
  }

  function buildStreamReportPagesWithVideoClasses(state, basePages) {
    const pages = (basePages || []).map(page => ({
      ...page,
      videoRows: null,
      videoAttached: false,
      videoOnly: false,
    }));

    if (!isVideoClassesEnabled(state)) return pages;
    const rows = getVideoClassesRows(state);
    if (rows.length === 0) return pages;

    const budget = Math.max(80, videoClassesPageBudget);
    let remainingRows = rows;

    // الحاق جدول پیشروی کلاس‌ها به آخرین صفحه گزارش (۴ یا ۴.۲) در صورت وجود فضای کافی، حتی زمانی که جدول فرهنگیان فعال است
    if (!forceVideoClassesNewPage && pages.length > 0) {
      const lastPageIdx = pages.length - 1;
      const lastPage = pages[lastPageIdx];
      const lastPageBudget = getHumanitiesPageBudget(lastPageIdx);
      const available = Math.max(0, lastPageBudget - (Number(lastPage.estHeight) || 0) - 16 - attachedVideoBudgetShrink);
      if (available >= estimateVideoClassesTableHeight(rows.slice(0, 1))) {
        const attachedChunks = partitionVideoClassRows(rows, available, budget);
        if (attachedChunks.length > 0) {
          lastPage.videoRows = attachedChunks[0];
          lastPage.videoAttached = true;
          remainingRows = rows.slice(attachedChunks[0].length);
        }
      }
    }

    const remainingChunks = partitionVideoClassRows(remainingRows, budget, budget);
    const firstVideoPageNumber = 4;
    const totalVideoPages = remainingChunks.length;
    remainingChunks.forEach((chunk, idx) => {
      pages.push({
        grades: [],
        hasFarhangian: false,
        estHeight: 0,
        videoRows: chunk,
        videoAttached: false,
        videoOnly: true,
        pageNumber: firstVideoPageNumber,
        videoPart: idx + 1,
        totalVideoPages,
      });
    });

    return pages;
  }

  function renderVideoClassesTableHtml(rows, cfg, isAttached = false) {
    const titleClass = cfg.videoClassesTitleBar;
    return `
      <!-- جدول اختیاری پیشروی کلاس‌ها و منابع -->
      <div class="${cfg.reportTableBorder} rounded-lg overflow-hidden shadow-2xs video-classes-block ${isAttached ? 'mt-3' : ''}">
        <div class="px-2 py-1.5 border-b ${titleClass} text-sm font-bold flex items-center justify-between gap-2">
          <span>پیشروی کلاس‌ها و منابع</span>
        </div>
        <table class="w-full table-fixed border-collapse text-right text-xs video-classes-table" data-video-attached="${isAttached ? 'true' : 'false'}">
          <thead>
            <tr class="${cfg.reportThead}">
              <th class="py-2 px-1.5 w-[17%] text-center ${cfg.reportTheadThText} font-bold text-[11px]">نام درس</th>
              <th class="py-2 px-1.5 w-[28%] text-center ${cfg.reportTheadThText} font-bold text-[11px]">منبع</th>
              <th class="py-2 px-1.5 w-[55%] text-center ${cfg.reportTheadThText} font-bold text-[11px]">پیشروی کلاس</th>
            </tr>
          </thead>
          <tbody class="divide-y ${cfg.reportTableDivide}">
            ${rows.map((row, index) => {
              const subject = row && row.subject ? row.subject : '';
              const source = row && row.source ? row.source : '';
              const progress = row && row.progress ? row.progress : '';
              const hasSubject = Boolean(stripHighlightMarkup(subject).trim());
              const hasSource = Boolean(stripHighlightMarkup(source).trim());
              const hasProgress = Boolean(stripHighlightMarkup(progress).trim());
              const rowBg = index % 2 === 0 ? 'bg-white' : cfg.reportRowAlt;
              return `
                <tr class="${rowBg} divide-x divide-x-reverse ${cfg.reportTableDivide} text-[11px] leading-snug" data-video-class-id="${sanitizeHtml(row && row.id ? row.id : '')}">
                  <td class="py-1.5 px-1.5 font-bold ${cfg.reportBookName} break-words text-right" data-field="subject">${hasSubject ? renderPreviewHighlightedHtml(subject) : '-'}</td>
                  <td class="py-1.5 px-1.5 text-slate-700 font-medium break-words text-right" data-field="source">${hasSource ? renderPreviewHighlightedHtml(source) : '-'}</td>
                  <td class="py-1.5 px-1.5 text-slate-700 font-medium break-words text-right" data-field="progress">${hasProgress ? renderPreviewHighlightedHtml(progress) : '-'}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderVideoClassesPreviewPageHtml(pageCfg, cfg, themeName, state, pageIdx, totalReportPages) {
    const student = (state && state.student) || {};
    const fullName = getStudentFullName(student) || '-';
    const pageNum = (typeof pageIdx === 'number' ? pageIdx : 0) + 1;
    const totalPages = (typeof totalReportPages === 'number' && totalReportPages > 0)
      ? totalReportPages
      : Math.max(2, pageNum);
    const pageId = pageNum === 1 ? 'pdf-page-4' : ('pdf-page-4-part-' + pageNum);
    const badgeText = totalPages > 1 ? toPersianDigits('4.' + pageNum) : '۴';
    const badgeDir = totalPages > 1 ? 'dir="ltr"' : '';
    const titleText = totalPages > 1
      ? ('گزارش وضعیت مطالعه (بخش ' + toPersianDigits(pageNum) + ' از ' + toPersianDigits(totalPages) + ')')
      : 'گزارش وضعیت مطالعه';
    const rows = (pageCfg && pageCfg.videoRows) || [];

    return `
      <div class="a4-page page-report theme-${themeName} flex flex-col justify-start bg-white text-slate-900 relative" id="${pageId}">
        <div>
          <!-- سربرگ رسمی صفحه پیشروی کلاس‌ها -->
          <div class="flex items-center justify-between ${cfg.pageHeaderBorder} pb-2 mb-3">
            <div class="flex items-center gap-2.5">
              <div class="page-badge-num w-7 h-7 rounded-lg ${cfg.pageBadge} flex items-center justify-center font-bold text-xs shadow-2xs" ${badgeDir}>${badgeText}</div>
              <div>
                <h2 class="text-base font-bold ${cfg.pageTitleText} leading-tight">${titleText}</h2>
              </div>
            </div>
            <div class="flex items-center gap-2 text-xs">
              <span class="page-header-meta-pill text-[10.5px] font-bold border ${cfg.pageHeaderMetaPill} px-2.5 py-1 rounded-md">دانش‌آموز: <strong data-preview-field="fullName" class="${cfg.pagePillText} font-bold">${sanitizeHtml(fullName)}</strong></span>
              <span data-preview-field="weeksPassed" class="page-header-meta-pill text-[9.5px] font-bold border ${cfg.pageHeaderWeekPill} px-2 py-1 rounded-md">${sanitizeHtml(formatWeekDisplay(student.weeksPassed))}</span>
            </div>
          </div>

          ${renderVideoClassesTableHtml(rows, cfg, false)}
        </div>
      </div>
    `;
  }


  // ==================== پیش‌نمایش و رندر گزارش ۵ رشته با پیکربندی واحد ====================
  function renderStreamGradeSection(streamKey, gradeKey, progress, cfg) {
    const streamCfg = REPORT_STREAM_CONFIGS[streamKey];
    const gradeCfg = (streamCfg && streamCfg.grades && (streamCfg.grades[gradeKey] || streamCfg.grades[streamCfg.defaultActiveGrade])) || {};
    const slot = STREAM_PREVIEW_STYLE_SLOTS[gradeCfg.styleSlot || 'g10'] || STREAM_PREVIEW_STYLE_SLOTS.g10;
    const theadClass = cfg[slot.thead];
    const thTextClass = cfg[slot.thText];
    const statusRow = cfg[slot.statusRow];
    const statusHeader = cfg[slot.statusHeader];
    const statusCell = cfg[slot.statusCell];
    const title = gradeCfg.title || '';
    const firstColW = streamCfg.previewFirstColWidth || 'w-[10%]';
    const colWidth = gradeCfg.previewColWidth || 'w-[10%]';
    const headerTextCls = streamCfg.previewHeaderTextClass || 'text-[11px]';
    const subjectThCls = streamCfg.previewSubjectHeaderClass || 'whitespace-nowrap text-[11px]';
    const rowTextCls = streamCfg.previewRowTextClass || 'text-[11px] leading-snug';
    const cellPadCls = streamCfg.previewCellPaddingClass || 'py-1.5 px-1';
    const cellValTextCls = streamCfg.previewCellValTextClass || 'text-[11.5px]';

    const subjects = (streamCfg && streamCfg.subjectsMap && streamCfg.subjectsMap[gradeKey]) || [];
    const gradeData = (progress && progress[gradeKey]) || {};

    return `
      <table class="w-full table-fixed border-collapse text-center">
        <thead>
          <tr class="${theadClass}">
            <th class="py-1.5 px-1 ${firstColW} text-center ${thTextClass} font-bold whitespace-nowrap ${headerTextCls}">${title}</th>
            ${subjects.map(s => `
              <th class="py-1.5 px-0.5 ${colWidth} ${thTextClass} font-bold ${subjectThCls}">${s.name}</th>
            `).join('')}
          </tr>
        </thead>
        <tbody class="divide-y ${cfg.reportTableDivide}">
          ${PROGRESS_ROWS.map((row, rIdx) => {
            const isStatus = row.key === 'status';
            const rowBg = isStatus ? statusRow : (rIdx % 2 === 0 ? 'bg-white' : cfg.reportRowAlt);
            const headerBg = isStatus ? statusHeader : cfg.reportRowLabelBg;
            return `
              <tr class="${rowBg} divide-x divide-x-reverse ${cfg.reportTableDivide} ${rowTextCls}">
                <td class="py-1.5 px-1 ${firstColW} font-bold ${headerBg}">${row.label}</td>
                ${subjects.map(s => {
                  const val = (gradeData[s.id] && gradeData[s.id][row.key] !== undefined && gradeData[s.id][row.key] !== null) ? gradeData[s.id][row.key] : '';
                  const hasVal = Boolean(val !== '' && stripHighlightMarkup(val).trim() !== '');
                  const cellCls = hasVal ? ('font-bold ' + statusCell + ' ' + cfg.reportActiveCellBg + ' ' + cellValTextCls) : 'text-slate-300 font-normal';
                  return `<td class="${cellPadCls} ${colWidth} text-center break-words whitespace-normal align-middle ${cellCls}" data-grade="${gradeKey}" data-subject="${s.id}" data-row="${row.key}">${hasVal ? renderPreviewHighlightedHtml(val) : '-'}</td>`;
                }).join('')}
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  }

  function renderStreamTable1Html(streamKey, progress, cfg, gradesToRender) {
    const streamCfg = REPORT_STREAM_CONFIGS[streamKey];
    const grades = gradesToRender !== undefined ? gradesToRender : (streamCfg ? streamCfg.gradeKeys : []);
    if (!streamCfg || !grades || grades.length === 0) return '';
    if (streamCfg.separateGradeBoxes) {
      return grades.map(g => `
      <!-- جدول پیشروی ${streamCfg.commentLabel}: ${g} -->
      <div class="${cfg.reportTableBorder} rounded-lg overflow-hidden shadow-2xs mb-3.5">
        ${renderStreamGradeSection(streamKey, g, progress, cfg)}
      </div>
    `).join('');
    }
    return `
      <!-- جدول پیشروی ${streamCfg.commentLabel} -->
      <div class="${cfg.reportTableBorder} rounded-lg overflow-hidden shadow-2xs mb-3.5 divide-y ${cfg.reportTableDivide}">
        ${grades.map(g => renderStreamGradeSection(streamKey, g, progress, cfg)).join('')}
      </div>
    `;
  }

  function renderStreamFarhangianTableHtml(progress, cfg, isStandalone = false, subjectsMap = HUMANITIES_SUBJECTS) {
    const wrapClass = isStandalone ? 'flex justify-center mt-6' : 'flex justify-center mt-3';
    const boxWidthClass = isStandalone ? 'w-[75%] min-w-[500px]' : 'w-[62%] min-w-[460px]';
    const farhangianSubjects = (subjectsMap && subjectsMap.farhangian) || HUMANITIES_SUBJECTS.farhangian || [];
    return `
      <!-- جدول ۲: کنکور فرهنگیان (مرکزچین و استاندارد) -->
      <div class="${wrapClass}">
        <div class="${boxWidthClass} ${cfg.humanitiesFarhangianBorder} rounded-lg overflow-hidden shadow-2xs">
          <table class="w-full table-fixed border-collapse text-center">
            <thead>
              <tr class="${cfg.humanitiesFarhangianThead}">
                <th class="py-2 px-1.5 w-[24%] text-center ${cfg.humanitiesFarhangianThText} font-bold whitespace-nowrap text-[11px]">کنکور فرهنگیان</th>
                ${farhangianSubjects.map(s => `
                  <th class="py-2 px-1 w-[19%] ${cfg.humanitiesFarhangianThText} font-bold whitespace-nowrap text-[11px]">${s.name}</th>
                `).join('')}
              </tr>
            </thead>
            <tbody class="divide-y ${cfg.humanitiesFarhangianTbodyDivide}">
              ${PROGRESS_ROWS.map((row, rIdx) => {
                const isStatus = row.key === 'status';
                const rowBg = isStatus ? cfg.humanitiesFarhangianStatusRow : (rIdx % 2 === 0 ? 'bg-white' : cfg.humanitiesFarhangianRowAlt);
                const headerBg = isStatus ? cfg.humanitiesFarhangianStatusHeader : cfg.reportRowLabelBg;
                return `
                  <tr class="${rowBg} divide-x divide-x-reverse ${cfg.humanitiesFarhangianRowDivide} text-[11px] leading-snug">
                    <td class="py-2 px-1.5 font-bold ${headerBg}">${row.label}</td>
                    ${farhangianSubjects.map(s => {
                      const val = (progress.farhangian && progress.farhangian[s.id] && progress.farhangian[s.id][row.key] !== undefined && progress.farhangian[s.id][row.key] !== null) ? progress.farhangian[s.id][row.key] : '';
                      const hasVal = Boolean(val !== '' && stripHighlightMarkup(val).trim() !== '');
                      return `<td class="py-2 px-1 text-center break-words whitespace-normal align-middle ${hasVal ? 'font-bold ' + cfg.humanitiesFarhangianCellActive + ' text-[11.5px]' : 'text-slate-300 font-normal'}" data-grade="farhangian" data-subject="${s.id}" data-row="${row.key}">${hasVal ? renderPreviewHighlightedHtml(val) : '-'}</td>`;
                    }).join('')}
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderStreamReportPreview(streamKey, state) {
    const streamCfg = REPORT_STREAM_CONFIGS[streamKey];
    if (!streamCfg) return '';
    const student = state.student || {};
    const fullName = getStudentFullName(student) || '-';
    const progress = (state.report && state.report[streamCfg.progressKey]) || streamCfg.getInitialProgress();
    const themeName = normalizeThemeName(state.meta && state.meta.theme);
    const cfg = getThemeConfig(themeName);
    const enabledGradeKeys = getEnabledStreamGradeKeys(streamKey, state);
    const basePages = partitionReportByStream(streamKey, progress, humanitiesPageBudget, isFarhangianEnabled(state), enabledGradeKeys);
    const pages = buildStreamReportPagesWithVideoClasses(state, basePages);
    const totalPages = pages.length;

    return pages.map((pageCfg, idx) => {
      if (pageCfg.videoOnly) {
        return renderVideoClassesPreviewPageHtml(pageCfg, cfg, themeName, state, idx, totalPages);
      }
      const pageNum = idx + 1;
      const pageId = idx === 0 ? 'pdf-page-4' : ('pdf-page-4-part-' + pageNum);
      const badgeText = totalPages > 1 ? toPersianDigits('4.' + pageNum) : '۴';
      const badgeDir = totalPages > 1 ? 'dir="ltr"' : '';
      const titleText = totalPages > 1
        ? ('گزارش وضعیت مطالعه (بخش ' + toPersianDigits(pageNum) + ' از ' + toPersianDigits(totalPages) + ')')
        : 'گزارش وضعیت مطالعه';

      const table1Html = renderStreamTable1Html(streamKey, progress, cfg, pageCfg.grades);
      const isStandaloneFarhangian = pageCfg.grades.length === 0;
      const farhangianHtml = (streamCfg.allowFarhangian && pageCfg.hasFarhangian)
        ? renderStreamFarhangianTableHtml(progress, cfg, isStandaloneFarhangian, streamCfg.subjectsMap)
        : '';
      const videoClassesHtml = (pageCfg.videoRows && pageCfg.videoRows.length)
        ? renderVideoClassesTableHtml(pageCfg.videoRows, cfg, true)
        : '';

      return `
        <div class="a4-page page-report theme-${themeName} flex flex-col justify-start bg-white text-slate-900 relative" id="${pageId}">
          <div>
            <!-- سربرگ رسمی و شکیل صفحه ۴ -->
            <div class="flex items-center justify-between ${cfg.pageHeaderBorder} pb-2 mb-3">
              <div class="flex items-center gap-2.5">
                <div class="page-badge-num w-7 h-7 rounded-lg ${cfg.pageBadge} flex items-center justify-center font-bold text-xs shadow-2xs" ${badgeDir}>${badgeText}</div>
                <div>
                  <h2 class="text-base font-bold ${cfg.pageTitleText} leading-tight">${titleText}</h2>
                </div>
              </div>
              <div class="flex items-center gap-2 text-xs">
                <span class="page-header-meta-pill text-[10.5px] font-bold border ${cfg.pageHeaderMetaPill} px-2.5 py-1 rounded-md">دانش‌آموز: <strong data-preview-field="fullName" class="${cfg.pagePillText} font-bold">${sanitizeHtml(fullName)}</strong></span>
                <span data-preview-field="weeksPassed" class="page-header-meta-pill text-[9.5px] font-bold border ${cfg.pageHeaderWeekPill} px-2 py-1 rounded-md">${sanitizeHtml(formatWeekDisplay(student.weeksPassed))}</span>
              </div>
            </div>

            ${table1Html}
            ${farhangianHtml}
            ${videoClassesHtml}
          </div>
        </div>
      `;
    }).join('\n');
  }

  function renderReportPreviewPage(state) {
    const streamKey = getActiveStreamKey(state);
    if (streamKey) {
      return renderStreamReportPreview(streamKey, state);
    }
    return renderGeneralReportPreview(state);
  }

  function renderGeneralReportPreview(state) {
    const books = (state.report && state.report.books) || [];
    const student = state.student || {};
    const fullName = getStudentFullName(student) || '-';
    const themeName = normalizeThemeName(state.meta && state.meta.theme);
    const cfg = getThemeConfig(themeName);
    const pages = partitionReportBooks(books, generalReportBodyBudget);
    const totalReportPages = pages.length;

    let bookOffset = 0;
    return pages.map((pageBooks, pageIndex) => {
      const pageStart = bookOffset;
      bookOffset += pageBooks.length;
      const pageId = pageIndex === 0 ? 'pdf-page-4' : ('pdf-page-4-part-' + (pageIndex + 1));
      const badgeLabel = totalReportPages > 1 ? toPersianDigits('4.' + (pageIndex + 1)) : '۴';
      const pageTitle = totalReportPages === 1
        ? 'گزارش وضعیت مطالعه'
        : ('گزارش وضعیت مطالعه (بخش ' + toPersianDigits(pageIndex + 1) + ' از ' + toPersianDigits(totalReportPages) + ')');

      return `
        <div class="a4-page page-report theme-${themeName} flex flex-col justify-start bg-white text-slate-900 relative" id="${pageId}">
          <div>
            <!-- سربرگ رسمی و شکیل صفحه ۴ -->
            <div class="flex items-center justify-between ${cfg.pageHeaderBorder} pb-2 mb-3">
              <div class="flex items-center gap-2.5">
                <div class="page-badge-num w-7 h-7 rounded-lg ${cfg.pageBadge} flex items-center justify-center font-bold ${totalReportPages > 1 ? 'text-xs' : 'text-sm'} shadow-2xs" dir="ltr">${badgeLabel}</div>
                <div>
                  <h2 class="text-base font-bold ${cfg.pageTitleText} leading-tight">${pageTitle}</h2>
                </div>
              </div>
              <div class="flex items-center gap-2 text-xs">
                <span class="page-header-meta-pill text-[10.5px] font-bold border ${cfg.pageHeaderMetaPill} px-2.5 py-1 rounded-md">دانش‌آموز: <strong data-preview-field="fullName" class="${cfg.pagePillText} font-bold">${sanitizeHtml(fullName)}</strong></span>
                <span data-preview-field="weeksPassed" class="page-header-meta-pill text-[9.5px] font-bold border ${cfg.pageHeaderWeekPill} px-2 py-1 rounded-md">${sanitizeHtml(formatWeekDisplay(student.weeksPassed))}</span>
              </div>
            </div>

            <!-- جدول منابع و سرفصل‌ها با چیدمان استاندارد و تمیز -->
            <div class="${cfg.reportTableBorder} rounded-lg overflow-hidden shadow-2xs mb-2.5">
              <table class="w-full table-fixed border-collapse text-right text-xs">
                <thead>
                  <tr class="${cfg.reportThead}">
                    <th class="py-2.5 px-2 text-center w-[7%] ${cfg.reportTheadThText} font-bold text-[11px]">ردیف</th>
                    <th class="py-2.5 px-3 w-[30%] text-white font-bold text-[11px]">نام کتاب و منبع مطالعاتی</th>
                    <th class="py-2.5 px-3 w-[35%] ${cfg.reportTheadThText} font-bold text-[11px]">مباحث و فصول خوانده‌شده</th>
                    <th class="py-2.5 px-3 w-[28%] ${cfg.reportTheadThText} font-bold text-[11px]">یادداشت</th>
                  </tr>
                </thead>
                <tbody class="divide-y ${cfg.reportTableDivide}">
                  ${pageBooks.map((b, index) => {
                    const isEven = index % 2 === 0;
                    const rowBg = isEven ? 'bg-white' : cfg.reportRowAlt;
                    const rowNumber = pageStart + index + 1;
                    const numPillClass = (cfg.isAutumn || cfg.isWinter)
                      ? cfg.noteCardNum
                      : 'bg-white border-slate-300 text-slate-800';
                    return `
                      <tr class="${rowBg} divide-x divide-x-reverse ${cfg.reportTableDivide} text-xs" data-book-id="${sanitizeHtml(b && b.id ? b.id : '')}">
                        <td class="text-center font-bold py-2 ${cfg.reportRowLabelBg}">
                          <span class="counselor-note-num w-5 h-5 rounded-md inline-flex items-center justify-center border ${numPillClass} text-[10.5px] font-bold shadow-2xs">
                            ${toPersianDigits(rowNumber)}
                          </span>
                        </td>
                        <td class="py-2 px-3 font-bold ${cfg.reportBookName} break-words" data-field="name">
                          ${b.name && stripHighlightMarkup(b.name).trim() ? renderPreviewHighlightedHtml(b.name, { convertNewlines: false }) : '-'}
                        </td>
                        <td class="py-2 px-3 text-slate-700 font-medium break-words" data-field="topicsCovered">${b.topicsCovered && stripHighlightMarkup(b.topicsCovered).trim() ? renderPreviewHighlightedHtml(b.topicsCovered, { convertNewlines: false }) : '-'}</td>
                        <td class="py-2 px-3 text-[11px] text-slate-600 leading-snug break-words" data-field="notes">${b.notes && stripHighlightMarkup(b.notes).trim() ? renderPreviewHighlightedHtml(b.notes, { convertNewlines: false }) : '-'}</td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    }).join('\n');
  }

