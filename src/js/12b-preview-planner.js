  // -------------------------------------------------------------
  // صفحه ۲ پیش‌نمایش: جدول هفتگی مطالعه (چیدمان ترنسپوز با قابلیت گسترش خودکار ارتفاع سلول‌ها و چندصفحه‌ای)
  // -------------------------------------------------------------
  const EMPTY_PLANNER_BLOCK = Object.freeze({});
  const EMPTY_PLANNER_CELL = Object.freeze({ topic: '', tests: '' });

  function estimateDayRowHeight(dKey, planner, rowCount) {
    const sig = getDayContentSignature(dKey, planner);
    const rowBucket = isPlainObject(cachedMeasuredHeights) && isPlainObject(cachedMeasuredHeights[rowCount])
      ? cachedMeasuredHeights[rowCount]
      : null;
    const cached = rowBucket && isPlainObject(rowBucket[dKey]) ? rowBucket[dKey] : null;
    if (
      cached &&
      cached.sig === sig &&
      typeof cached.height === 'number' &&
      Number.isFinite(cached.height) &&
      cached.height > 0
    ) {
      return cached.height;
    }

    const isDense = rowCount >= 10;
    const minCardH = isDense ? 72 : 78;
    const baseTopicH = isDense ? 34 : 38;
    const baseTestsH = isDense ? 20 : 22;
    const cardOverhead = isDense ? 13 : 17;
    const minRowH = isDense ? 80 : 88;

    let maxCellHeight = minCardH;
    const tablePartAreaWidth = isDense ? 988 : 965;
    const colWidth = tablePartAreaWidth / rowCount;

    // عرض مفید درون سلول با استفاده بهینه و حداکثری از فضا
    const horizontalPadding = isDense ? 11 : (rowCount >= 8 ? 16 : 24);
    const usableTopicWidth = Math.max(55, colWidth - horizontalPadding);
    const usableTestWidth = Math.max(50, colWidth - (horizontalPadding - 3));

    // ابعاد نویسه‌های فونت در ضخامت بولد
    const charWidth = rowCount <= 5
      ? 6.7
      : (rowCount <= 7 ? 5.6 : (rowCount <= 9 ? 5.1 : (rowCount === 10 ? 4.6 : 4.35)));
    const topicCharsPerLine = Math.max(8, Math.floor(usableTopicWidth / charWidth));
    const testCharsPerLine = Math.max(8, Math.floor(usableTestWidth / charWidth));

    const topicLineHeight = rowCount <= 5
      ? 18
      : (rowCount <= 7 ? 17 : (rowCount <= 9 ? 15.5 : (rowCount === 10 ? 14 : 13.5)));
    const testLineHeight = rowCount <= 5
      ? 16
      : (rowCount <= 7 ? 15 : (rowCount <= 9 ? 13.5 : (rowCount === 10 ? 12.5 : 12)));

    const segments = getPlannerDaySegments(dKey, planner, rowCount);
    const yaldaMsg = segments.some(s => s.type === 'yalda') ? getPlannerYaldaMessage(planner) : null;
    const restMsg = segments.some(s => s.type === 'rest') ? getPlannerRestMessage(planner) : null;

    for (let sIdx = 0; sIdx < segments.length; sIdx++) {
      const seg = segments[sIdx];
      if (seg.type === 'yalda' || seg.type === 'rest') {
        const specialMsg = seg.type === 'yalda' ? yaldaMsg : restMsg;
        const segWidth = colWidth * seg.span;
        const sideArtW = seg.span >= 3 ? (isDense ? 92 : 112) : (seg.span === 2 ? (isDense ? 66 : 78) : 14);
        const usableW = Math.max(48, segWidth - sideArtW - 18);
        const titleCharW = seg.span >= 3 ? 7.6 : (seg.span === 2 ? 6.6 : 5.6);
        const subCharW = seg.span >= 3 ? 5.8 : (seg.span === 2 ? 5.2 : 4.6);
        const titleLines = Math.max(1, Math.ceil((specialMsg.title || '').length / Math.max(6, Math.floor(usableW / titleCharW))));
        const subLines = specialMsg.subtitle
          ? Math.max(1, Math.ceil(specialMsg.subtitle.length / Math.max(6, Math.floor(usableW / subCharW))))
          : 0;
        const iconRowH = seg.span === 1 ? (isDense ? 18 : 22) : 0;
        const specialH = Math.max(
          minCardH,
          Math.ceil(16 + iconRowH + titleLines * (seg.span >= 3 ? 22 : 17) + (subLines > 0 ? (8 + subLines * (seg.span >= 3 ? 16 : 13)) : 0))
        );
        if (specialH > maxCellHeight) {
          maxCellHeight = specialH;
        }
        continue;
      }

      const r = seg.row;
      const block = (planner.blocks && planner.blocks[r]) || EMPTY_PLANNER_BLOCK;
      const item = block[dKey] || EMPTY_PLANNER_CELL;
      const topic = (item.topic !== undefined && item.topic !== null) ? stripHighlightMarkup(item.topic).trim() : '';
      const tests = (item.tests !== undefined && item.tests !== null) ? stripHighlightMarkup(item.tests).trim() : '';

      let topicLines = 0;
      if (topic) {
        const explicitLines = topic.split(/\r?\n/);
        for (const line of explicitLines) {
          const trimmed = line.trim();
          if (!trimmed) {
            topicLines += 1;
          } else {
            const words = trimmed.split(/\s+/);
            let currentLineLen = 0;
            let linesForThisPara = 1;
            for (const word of words) {
              const wLen = word.length;
              if (currentLineLen === 0) {
                if (wLen <= topicCharsPerLine) {
                  currentLineLen = wLen;
                } else {
                  linesForThisPara += Math.floor((wLen - 1) / topicCharsPerLine);
                  currentLineLen = ((wLen - 1) % topicCharsPerLine) + 1;
                }
              } else if (currentLineLen + 1 + wLen <= topicCharsPerLine) {
                currentLineLen += 1 + wLen;
              } else {
                linesForThisPara++;
                if (wLen <= topicCharsPerLine) {
                  currentLineLen = wLen;
                } else {
                  linesForThisPara += Math.floor((wLen - 1) / topicCharsPerLine);
                  currentLineLen = ((wLen - 1) % topicCharsPerLine) + 1;
                }
              }
            }
            topicLines += linesForThisPara;
          }
        }
      }

      let testsLines = 0;
      if (tests) {
        const explicitLines = tests.split(/\r?\n/);
        for (const line of explicitLines) {
          const trimmed = line.trim();
          if (!trimmed) {
            testsLines += 1;
          } else {
            const words = trimmed.split(/\s+/);
            let currentLineLen = 0;
            let linesForThisPara = 1;
            for (const word of words) {
              const wLen = word.length;
              if (currentLineLen === 0) {
                if (wLen <= testCharsPerLine) {
                  currentLineLen = wLen;
                } else {
                  linesForThisPara += Math.floor((wLen - 1) / testCharsPerLine);
                  currentLineLen = ((wLen - 1) % testCharsPerLine) + 1;
                }
              } else if (currentLineLen + 1 + wLen <= testCharsPerLine) {
                currentLineLen += 1 + wLen;
              } else {
                linesForThisPara++;
                if (wLen <= testCharsPerLine) {
                  currentLineLen = wLen;
                } else {
                  linesForThisPara += Math.floor((wLen - 1) / testCharsPerLine);
                  currentLineLen = ((wLen - 1) % testCharsPerLine) + 1;
                }
              }
            }
            testsLines += linesForThisPara;
          }
        }
      }

      // ارتفاع مفید مبحث و تست بر اساس چگالی ستون‌ها
      const topicH = topicLines <= 2 ? baseTopicH : (baseTopicH + (topicLines - 2) * topicLineHeight);
      const testsH = testsLines <= 1 ? baseTestsH : (baseTestsH + (testsLines - 1) * testLineHeight);

      // مجموع سربارهای درون کارت: پدینگ + بوردر + مارجین
      const cardContentH = Math.max(minCardH, cardOverhead + topicH + testsH);
      if (cardContentH > maxCellHeight) {
        maxCellHeight = cardContentH;
      }
    }

    return Math.max(minRowH, Math.ceil(maxCellHeight + (isDense ? 7 : 9)));
  }

  function partitionPlannerDays(orderedDays, planner, rowCount, splitBeforeDays = null, maxPageHeight = measuredPlannerBodyBudget) {
    const pages = [];
    let currentPage = [];
    let currentHeight = 0;
    // حداکثر ۷ روز در هر صفحه افقی A4 جهت حفظ تقارن و عدم سرریز عمودی
    const maxDaysPerPage = 7;

    for (const day of orderedDays) {
      const rowH = estimateDayRowHeight(day.key, planner, rowCount);
      const mustSplit = Boolean(splitBeforeDays && splitBeforeDays.has(day.key));

      if (currentPage.length > 0 && (mustSplit || currentPage.length >= maxDaysPerPage || currentHeight + rowH > maxPageHeight)) {
        pages.push(currentPage);
        currentPage = [day];
        currentHeight = rowH;
      } else {
        currentPage.push(day);
        currentHeight += rowH;
      }
    }
    if (currentPage.length > 0) {
      pages.push(currentPage);
    }
    return pages;
  }

  function renderSinglePlannerPageHtml(pageDays, pageIndex, totalPlannerPages, state) {
    const rowCount = state.planner.rowCount;
    const dayCount = (state.planner && state.planner.dayCount) || 7;
    const hasNightRoutine = Boolean(state.planner && state.planner.hasNightRoutine);
    const isDense = rowCount >= 10;
    const dayColWidthStyle = isDense ? 'width: 80px;' : 'width: 92px;';
    const student = state.student;
    const fullName = getStudentFullName(student) || '-';
    const themeName = normalizeThemeName(state.meta && state.meta.theme);
    const cfg = getThemeConfig(themeName);
    const tdPaddingClass = isDense ? 'p-[1.5px]' : (rowCount >= 8 ? 'p-0.5' : 'p-1');
    const cardPaddingClass = isDense ? 'px-1 py-1' : (rowCount >= 8 ? 'px-1.5 py-1.5' : 'px-2 py-1.5');
    const dayCellPaddingClass = isDense ? 'py-1 px-1' : 'py-1.5 px-2';
    const headerFontClass = rowCount >= 11 ? 'text-[10px]' : (isDense ? 'text-[10.5px]' : 'text-xs');
    const headerGapClass = isDense ? 'gap-0.5' : 'gap-1';
    const headerMoonClass = isDense ? 'text-[10px]' : 'text-xs';
    const topicWrapperMinH = isDense ? 34 : 38;
    const topicFontSizeClass = rowCount <= 5 
      ? 'text-[12.5px] leading-[18px]' 
      : rowCount <= 7 
        ? 'text-[11.5px] leading-[17px]' 
        : rowCount <= 9
          ? 'text-[10.5px] leading-[15.5px]'
          : rowCount === 10
            ? 'text-[9.5px] leading-[14px]'
            : 'text-[9px] leading-[13.5px]';
    const testFontSizeClass = rowCount <= 5 
      ? 'text-[12px]' 
      : rowCount <= 7 
        ? 'text-[11px]' 
        : rowCount <= 9
          ? 'text-[10.5px]'
          : rowCount === 10
            ? 'text-[9.5px]'
            : 'text-[9px]';

    const pageId = pageIndex === 0 ? 'pdf-page-2' : ('pdf-page-2-part-' + (pageIndex + 1));
    const badgeLabel = totalPlannerPages > 1 ? toPersianDigits('2.' + (pageIndex + 1)) : '۲';
    const pageTitle = totalPlannerPages === 1
      ? (dayCount === 7 ? 'برنامه هفتگی مطالعه' : ('برنامه مطالعاتی (' + toPersianDigits(dayCount) + ' روزه)'))
      : (dayCount === 7 
          ? ('برنامه هفتگی مطالعه (بخش ' + toPersianDigits(pageIndex + 1) + ' از ' + toPersianDigits(totalPlannerPages) + ')')
          : ('برنامه مطالعاتی (' + toPersianDigits(dayCount) + ' روزه) - بخش ' + toPersianDigits(pageIndex + 1) + ' از ' + toPersianDigits(totalPlannerPages)));

    return `
      <div class="a4-page page-planner ${isDense ? 'planner-dense ' : ''}theme-${themeName} flex flex-col justify-start bg-white text-slate-900 relative" id="${pageId}">
        <!-- سربرگ رسمی و شکیل صفحه با نشان‌های رنگی هماهنگ -->
        <div class="flex items-center justify-between ${cfg.pageHeaderBorder} pb-1 mb-1.5 shrink-0">
          <div class="flex items-center gap-2.5">
            <div class="page-badge-num w-7 h-7 rounded-lg ${cfg.pageBadge} flex items-center justify-center font-bold ${totalPlannerPages > 1 ? 'text-xs' : 'text-sm'} shadow-2xs" dir="ltr">${badgeLabel}</div>
            <div>
              <h2 class="text-base font-bold ${cfg.pageTitleText} leading-tight">${pageTitle}</h2>
            </div>
          </div>
          <div class="flex items-center gap-1.5 text-xs">
            <div class="page-header-pill px-2.5 py-1 rounded-lg border ${cfg.plannerHeaderPills.student.wrap} flex items-center gap-1.5 shadow-2xs">
              <span class="font-bold ${cfg.plannerHeaderPills.student.label} text-[10px]">دانش‌آموز:</span>
              <span data-preview-field="fullName" class="font-bold text-xs">${sanitizeHtml(fullName)}</span>
            </div>
            <div class="page-header-pill px-2.5 py-1 rounded-lg border ${cfg.plannerHeaderPills.field.wrap} flex items-center gap-1.5 shadow-2xs">
              <span class="font-bold ${cfg.plannerHeaderPills.field.label} text-[10px]">رشته:</span>
              <span data-preview-field="fieldOfStudy" class="font-bold text-xs">${sanitizeHtml(toPersianDigits(student.fieldOfStudy)) || '-'}</span>
            </div>
            <div class="page-header-pill px-2.5 py-1 rounded-lg border ${cfg.plannerHeaderPills.timeframe.wrap} flex items-center gap-1.5 shadow-2xs">
              <span class="font-bold ${cfg.plannerHeaderPills.timeframe.label} text-[10px]">بازه زمانی:</span>
              <span data-preview-field="timeframe" class="font-bold text-xs">${sanitizeHtml(toPersianDigits(student.timeframe)) || '-'}</span>
            </div>
            <div class="page-header-pill px-2.5 py-1 rounded-lg border ${cfg.plannerHeaderPills.counselor.wrap} flex items-center gap-1.5 shadow-2xs">
              <span class="font-bold ${cfg.plannerHeaderPills.counselor.label} text-[10px]">مشاور:</span>
              <span data-preview-field="counselorName" class="font-bold text-xs">${sanitizeHtml(student.counselorName || '-')}</span>
            </div>
          </div>
        </div>

        <!-- جدول چیدمان هدف با ابعاد کاملاً هماهنگ و بدون کشیدگی غیرضروری -->
        <div class="planner-table-wrapper w-full ${cfg.reportTableBorder} rounded-lg overflow-hidden shadow-2xs bg-white shrink-0">
          <table class="w-full table-fixed border-collapse text-right text-xs">
            <colgroup>
              <col style="${dayColWidthStyle}" />
              ${Array.from({ length: rowCount }).map(() => '<col />').join('')}
            </colgroup>
            <thead>
              <tr class="${cfg.plannerTheadRow}">
                <th style="${dayColWidthStyle}" class="${cfg.plannerDayColTh}${isDense ? ' !text-[10.5px] !py-1.5' : ''}">روز / پارت</th>
                ${Array.from({ length: rowCount }).map((_, r) => {
                  const isLast = r === rowCount - 1;
                  const isNight = Boolean(hasNightRoutine && isLast);
                  const title = isNight ? 'روتین شبانه' : `پارت ${toPersianDigits(r + 1)}`;
                  const thClass = isNight ? cfg.plannerNightTh : cfg.plannerNormalTh;
                  return `
                    <th class="${thClass}${isDense ? ' !py-1.5 !px-0.5' : ''}">
                      <div class="${headerFontClass} font-bold ${isDense ? 'tracking-normal' : 'tracking-wide'} text-white flex items-center justify-center ${headerGapClass} whitespace-nowrap">
                        ${isNight ? `<span class="${cfg.plannerNightMoon} ${headerMoonClass} shrink-0">🌙</span>` : ''}
                        <span class="text-white">${title}</span>
                      </div>
                    </th>
                  `;
                }).join('')}
              </tr>
            </thead>
            <tbody class="divide-y ${cfg.plannerTableDivide}">
              ${pageDays.map((d) => {
                const theme = getDayTheme(d, themeName);
                return `
                  <tr class="${theme.rowBg} divide-x divide-x-reverse ${cfg.plannerTableDivide}" data-day="${d.key}">
                    <!-- ستون اول: روزهای هفته به ترتیب اصلی با نشان رنگی اختصاصی -->
                    <td class="text-center font-bold text-slate-800 ${cfg.plannerDayColCellBg} ${dayCellPaddingClass} align-middle">
                      <div class="flex flex-col items-center justify-center gap-1">
                        <span class="day-badge-pill inline-block px-3.5 py-1.5 rounded-xl ${theme.badge} font-bold text-xs shadow-xs tracking-wide" title="${sanitizeHtml(d.label)}">
                          ${d.baseLabel || d.label}
                        </span>
                        ${d.cycle > 1 ? `<span class="text-[9.5px] font-bold text-slate-700 bg-white/90 border border-slate-300 px-1.5 py-0.5 rounded-md leading-none whitespace-nowrap">هفته ${toPersianDigits(d.cycle)}</span>` : ''}
                      </div>
                    </td>
                    <!-- ستون‌های پارت‌های ۱ تا N با پشتیبانی از ادغام خودکار پارت‌های ویژه متوالی -->
                    ${getPlannerDaySegments(d.key, state.planner, rowCount).map((seg) => {
                      if (seg.type === 'yalda') {
                        return `
                          <td colspan="${seg.span}" class="${tdPaddingClass} align-middle planner-yalda-td" data-row="${seg.startRow}" data-yalda-span="${seg.span}">
                            ${renderPlannerYaldaPreviewBannerHtml({
                              span: seg.span,
                              rowCount,
                              isDense,
                              planner: state.planner,
                              themeName,
                            })}
                          </td>
                        `;
                      }
                      if (seg.type === 'rest') {
                        return `
                          <td colspan="${seg.span}" class="${tdPaddingClass} align-middle planner-rest-td" data-row="${seg.startRow}" data-rest-span="${seg.span}">
                            ${renderPlannerRestPreviewBannerHtml({
                              span: seg.span,
                              rowCount,
                              isDense,
                              planner: state.planner,
                              themeName,
                            })}
                          </td>
                        `;
                      }

                      const r = seg.row;
                      const isLast = r === rowCount - 1;
                      const isNight = Boolean(hasNightRoutine && isLast);
                      const block = (state.planner.blocks && state.planner.blocks[r]) || EMPTY_PLANNER_BLOCK;
                      const item = block[d.key] || EMPTY_PLANNER_CELL;
                      const hasTests = item.tests !== undefined && item.tests !== null && stripHighlightMarkup(item.tests).trim() !== '';
                      const hasTopic = item.topic !== undefined && item.topic !== null && stripHighlightMarkup(item.topic).trim() !== '';
                      const cardNightClass = isNight
                        ? cfg.plannerNightCard
                        : `${theme.cardBg} border ${theme.border} shadow-2xs`;
                      const testBadgeClass = (isNight && hasTests)
                        ? cfg.plannerNightTestBadge
                        : (hasTests ? `border ${theme.testBadge} font-bold` : '');

                      return `
                        <td class="${tdPaddingClass} align-middle" data-row="${r}">
                          <div class="planner-card ${cardNightClass} rounded-lg ${cardPaddingClass} transition-colors">
                            <!-- سطر ۱ درون سلول: عنوان مبحث یا نام کتاب -->
                            <div class="planner-topic-wrapper" style="display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;width:100%;min-height:${topicWrapperMinH}px;">
                              <div class="planner-topic-text ${topicFontSizeClass}" style="text-align:center;-webkit-box-align:center;-webkit-box-pack:center;margin:0 auto;width:100%;" title="${sanitizeHtml(toPersianDigits(stripHighlightMarkup(item.topic)))}">
                                <div class="planner-topic-inner" style="text-align:center;margin:0 auto;width:100%;">${hasTopic ? renderPreviewHighlightedHtml(item.topic) : '<span class="text-slate-300 font-normal text-[10px]">-</span>'}</div>
                              </div>
                            </div>
                            <!-- سطر ۲ درون سلول: نمایش فشرده و استاندارد بخش تست بدون اشغال فضای اضافی -->
                            <div class="planner-test-bar">
                              ${hasTests ? `<span class="planner-test-badge ${testBadgeClass} px-1.5 py-0.5 rounded w-full ${testFontSizeClass} shadow-2xs" title="${sanitizeHtml(toPersianDigits(stripHighlightMarkup(item.tests)))}"><span class="w-full text-center">${renderPreviewHighlightedHtml(item.tests)}</span></span>` : `<span class="planner-test-badge text-slate-300 font-bold w-full ${testFontSizeClass}">-</span>`}
                            </div>
                          </div>
                        </td>
                      `;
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

  function renderPlannerPreviewPage(state) {
    const rowCount = state.planner.rowCount;
    const startDayKey = (state.planner && state.planner.startDay) || 'sat';
    const dayCount = (state.planner && state.planner.dayCount) || 7;
    const orderedDays = getOrderedDays(startDayKey, dayCount);
    const hiddenDays = Array.isArray(state.planner && state.planner.hiddenDays) ? state.planner.hiddenDays : [];
    const visibleDays = orderedDays.filter(d => !hiddenDays.includes(d.key));
    const daysToRender = visibleDays.length > 0 ? visibleDays : orderedDays;
    const pagePartitions = partitionPlannerDays(daysToRender, state.planner, rowCount);

    return pagePartitions.map((pageDays, pageIndex) => {
      return renderSinglePlannerPageHtml(pageDays, pageIndex, pagePartitions.length, state);
    }).join('\n');
  }
