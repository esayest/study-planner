  // -------------------------------------------------------------
  // صفحه ۱ پیش‌نمایش: طرح جلد فاخر و اصیل آکادمیک با حفظ رنگ‌های زنده و شاداب
  // -------------------------------------------------------------
  function getActiveCoverQuote(state) {
    if (!state || !state.meta || !state.meta.showCoverQuote) return null;
    const rawText = typeof state.meta.coverQuote === 'string' ? state.meta.coverQuote : '';
    const lines = rawText
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)
      .slice(0, 3);
    if (lines.length === 0) return null;
    const text = lines.join('\n');
    const author = typeof state.meta.coverQuoteAuthor === 'string'
      ? state.meta.coverQuoteAuthor.trim()
      : '';
    return {
      lines,
      text,
      author,
      isShort: text.length <= 85 && lines.length <= 2,
    };
  }

  function renderCoverQuoteLinesHtml(lines) {
    return lines
      .map(line => `<span class="block">${sanitizeHtml(toPersianDigits(line))}</span>`)
      .join('');
  }

  function renderCoverPreviewPage(state) {
    const student = state.student;
    const fullName = getStudentFullName(student);
    const themeName = normalizeThemeName(state.meta && state.meta.theme);
    const cfg = getThemeConfig(themeName);
    const coverQuote = getActiveCoverQuote(state);
    const coverDoodleHtml = renderCoverDoodleLayerHtml(state, themeName);

    if (themeName === 'autumn') {
      const autumnMetaRows = [
        { label: 'رشته تحصیلی', value: toPersianDigits(student.fieldOfStudy) || '-', textClass: cfg.coverFieldText },
        { label: 'مشاور', value: student.counselorName || '-', textClass: cfg.coverCounselorText },
        { label: 'بازه زمانی', value: toPersianDigits(student.timeframe) || '-', textClass: cfg.coverTimeframeText },
        { label: 'نام مدرسه', value: student.schoolName ? toPersianDigits(student.schoolName) : '-', textClass: cfg.coverSchoolText },
      ];
      const autumnRowPy = coverQuote ? 'py-1.5' : 'py-2';
      const autumnLastRowPy = coverQuote ? 'pt-1.5 pb-0.5' : 'pt-2 pb-0.5';
      const autumnMetaHtml = autumnMetaRows.map((row, idx) => {
        const safeValue = sanitizeHtml(row.value) || '-';
        const rowBorderClass = idx === 0
          ? autumnRowPy
          : (idx === autumnMetaRows.length - 1
            ? `${autumnLastRowPy} border-t border-[#ece2d0]`
            : `${autumnRowPy} border-t border-[#ece2d0]`);
        return `
                  <div class="flex items-baseline justify-between gap-4 ${rowBorderClass}">
                    <dt class="text-[#7c6650] font-medium shrink-0">${row.label}</dt>
                    <dd class="${row.textClass} font-bold text-left min-w-0 truncate" title="${safeValue}">${safeValue}</dd>
                  </div>`;
      }).join('');

      const autumnQuoteHtml = coverQuote ? `
                <!-- جمله انگیزشی مشاور -->
                <div class="mt-3 pt-3 border-t border-[#e5dac6]">
                  <div class="${cfg.coverQuoteWrap} px-3.5 py-2.5 text-center">
                    <div class="flex items-center justify-center gap-2 mb-1">
                      <span class="h-px w-8 ${cfg.coverQuoteRule}"></span>
                      <svg class="w-3.5 h-3.5 ${cfg.coverQuoteIcon} shrink-0" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M9.5 7.5C7.015 7.5 5 9.515 5 12v4.5A1.5 1.5 0 0 0 6.5 18h3a1.5 1.5 0 0 0 1.5-1.5v-3A1.5 1.5 0 0 0 9.5 12H7.6c.24-1.36 1.24-2.3 2.65-2.52a.75.75 0 0 0 .63-.74V8.25a.75.75 0 0 0-.75-.75h-.63Zm8 0c-2.485 0-4.5 2.015-4.5 4.5v4.5a1.5 1.5 0 0 0 1.5 1.5h3a1.5 1.5 0 0 0 1.5-1.5v-3a1.5 1.5 0 0 0-1.5-1.5h-1.9c.24-1.36 1.24-2.3 2.65-2.52a.75.75 0 0 0 .63-.74V8.25a.75.75 0 0 0-.75-.75h-.63Z"/>
                      </svg>
                      <span class="h-px w-8 ${cfg.coverQuoteRule}"></span>
                    </div>
                    <blockquote class="cover-quote-text font-peyda ${coverQuote.isShort ? 'text-[12px]' : 'text-[11px]'} font-semibold ${cfg.coverQuoteText} leading-[1.75] text-center">
                      ${renderCoverQuoteLinesHtml(coverQuote.lines)}
                    </blockquote>
                    ${coverQuote.author ? `
                      <div class="cover-quote-author mt-1 inline-flex items-center justify-center gap-1.5 text-[10px] font-medium ${cfg.coverQuoteAuthor}">
                        <span class="w-2.5 h-px ${cfg.coverQuoteRule} inline-block"></span>
                        <span>${sanitizeHtml(toPersianDigits(coverQuote.author))}</span>
                        <span class="w-2.5 h-px ${cfg.coverQuoteRule} inline-block"></span>
                      </div>
                    ` : ''}
                  </div>
                </div>
      ` : '';

      return `
        <div class="a4-page page-cover theme-autumn flex flex-col justify-between ${cfg.coverBg} relative overflow-hidden" id="pdf-page-1">
          <!-- تصویر زمینه نقاشی پاییزی -->
          <img src="${AUTUMN_COVER_BG_SRC}" alt="" class="cover-autumn-bg-img" />
          <div class="cover-autumn-scrim"></div>
          <!-- قاب حاشیه‌ای بسیار ظریف پیرامون صفحه -->
          <div class="absolute inset-3 border border-[#fdf6e7]/45 rounded-xl pointer-events-none z-10"></div>

          <!-- چیدمان یکپارچه و مینیمال اطلاعات روی جلد -->
          <div class="relative z-10 flex-1 flex items-center justify-start px-4">
            <div class="w-[42%] max-w-[428px]">
              <div class="${cfg.coverCardBg} px-6 ${coverQuote ? 'py-4' : 'py-5'}">${coverDoodleHtml}
                <div class="relative z-10">
                <!-- لوگوی آکادمی -->
                <div class="flex items-center justify-center ${coverQuote ? 'pb-3' : 'pb-3.5'} border-b border-[#e5dac6]">
                  <img
                    src="${LIGHT_LOGO_SRC}"
                    alt="آکادمی مشاوره دکتر فروتن کیا"
                    class="${coverQuote ? 'h-11' : 'h-12'} w-auto object-contain"
                  />
                </div>

                <!-- عنوان دفترچه، هفته و سال تحصیلی -->
                <div class="text-center ${coverQuote ? 'py-3' : 'py-4'}">
                  <span class="font-peyda text-[10.5px] font-medium ${cfg.coverCardSubtitle} block mb-1">
                    دفترچه اختصاصی برنامه‌ریزی
                  </span>
                  <h1 class="font-peyda text-[25px] font-bold ${cfg.coverTitle} leading-tight">
                    برنامه مطالعاتی
                  </h1>
                  <div class="mt-2 text-[11px] font-medium ${cfg.coverPill} flex items-center justify-center gap-2">
                    <span class="${cfg.coverSubtitle} font-bold">${sanitizeHtml(formatWeekDisplay(student.weeksPassed))}</span>
                    <span class="text-[#cbbda5]" aria-hidden="true">|</span>
                    <span>سال تحصیلی ${sanitizeHtml(toPersianDigits(state.meta.academicYear))}</span>
                  </div>
                </div>

                <!-- نام دانش‌آموز -->
                <div class="border-t border-b ${cfg.coverNameBorder} ${coverQuote ? 'py-2' : 'py-2.5'}">
                  <span class="text-[10px] font-medium text-[#7c6650] block mb-0.5">دانش‌آموز</span>
                  <div class="font-peyda text-[19px] font-bold text-[#24160c] text-right truncate leading-snug" title="${sanitizeHtml(fullName) || 'نام و نام خانوادگی'}">
                    ${sanitizeHtml(fullName) || 'نام و نام خانوادگی'}
                  </div>
                </div>

                <!-- فهرست خط‌کشی‌شده مشخصات -->
                <dl class="text-[11px]">${autumnMetaHtml}
                </dl>${autumnQuoteHtml}
                </div>
              </div>
            </div>
          </div>

          <!-- خط زینتی پایین صفحه ۱ -->
          <div class="cover-bottom-bar absolute bottom-0 left-0 right-0 h-[4px] z-50 pointer-events-none" style="${cfg.coverBottomBar} -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;"></div>
        </div>
      `;
    }

    const darkCoverQuoteHtml = coverQuote ? `
        <!-- کادر جمله انگیزشی روی جلد -->
        <div class="relative z-10 px-6 pb-4 pt-1 flex justify-center">
          <div class="cover-quote-card ${cfg.coverQuoteWrap} relative w-full max-w-[790px] rounded-2xl px-8 py-3.5 text-center overflow-hidden">
            <div class="cover-quote-top-line" aria-hidden="true"></div>
            <div class="flex items-center justify-center gap-3 mb-1.5">
              <span class="h-px w-12 ${cfg.coverQuoteRule} rounded-full"></span>
              <svg class="w-4 h-4 ${cfg.coverQuoteIcon} shrink-0" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9.5 7.5C7.015 7.5 5 9.515 5 12v4.5A1.5 1.5 0 0 0 6.5 18h3a1.5 1.5 0 0 0 1.5-1.5v-3A1.5 1.5 0 0 0 9.5 12H7.6c.24-1.36 1.24-2.3 2.65-2.52a.75.75 0 0 0 .63-.74V8.25a.75.75 0 0 0-.75-.75h-.63Zm8 0c-2.485 0-4.5 2.015-4.5 4.5v4.5a1.5 1.5 0 0 0 1.5 1.5h3a1.5 1.5 0 0 0 1.5-1.5v-3a1.5 1.5 0 0 0-1.5-1.5h-1.9c.24-1.36 1.24-2.3 2.65-2.52a.75.75 0 0 0 .63-.74V8.25a.75.75 0 0 0-.75-.75h-.63Z"/>
              </svg>
              <span class="h-px w-12 ${cfg.coverQuoteRule} rounded-full"></span>
            </div>
            <blockquote class="cover-quote-text font-peyda ${coverQuote.isShort ? 'text-[14.5px]' : 'text-[13px]'} font-medium ${cfg.coverQuoteText} leading-[1.85] text-center">
              ${renderCoverQuoteLinesHtml(coverQuote.lines)}
            </blockquote>
            ${coverQuote.author ? `
              <div class="cover-quote-author mt-1.5 inline-flex items-center justify-center gap-2 text-[11px] font-semibold ${cfg.coverQuoteAuthor}">
                <span class="w-3.5 h-px ${cfg.coverQuoteRule} inline-block"></span>
                <span>${sanitizeHtml(toPersianDigits(coverQuote.author))}</span>
                <span class="w-3.5 h-px ${cfg.coverQuoteRule} inline-block"></span>
              </div>
            ` : ''}
          </div>
        </div>
    ` : '';

    return `
      <div class="a4-page page-cover theme-${themeName} flex flex-col justify-between ${cfg.coverBg} text-white relative overflow-hidden" id="pdf-page-1">${coverDoodleHtml}
        <!-- کادر حاشیه‌ای ظریف هندسی درون صفحه -->
        <div class="absolute inset-4 border ${cfg.coverBorder} rounded-2xl pointer-events-none z-[2]"></div>

        <div class="relative z-10 flex-1 flex items-center justify-between gap-10 px-6 ${coverQuote ? 'pt-3 pb-1' : ''}">
          <div class="w-1/2 flex flex-col items-center text-center">
            
            <div class="mb-5 flex items-center justify-center">
              <img 
                src="${DARK_LOGO_SRC}" 
                alt="آکادمی مشاوره دکتر فروتن کیا" 
                class="max-h-32 w-auto object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.5)]" 
              />
            </div>

            <h1 class="text-4xl font-bold ${cfg.coverTitle} mb-2">
              برنامه مطالعاتی
            </h1>

            <h2 class="text-2xl font-bold ${cfg.coverSubtitle} tracking-wide mb-4">
              ${sanitizeHtml(formatWeekDisplay(student.weeksPassed))}
            </h2>

            <div class="w-20 h-1 ${cfg.coverDivider} mx-auto rounded-full mb-5"></div>

            <div class="cover-academic-pill inline-flex items-center gap-2.5 px-4 py-1.5 rounded-lg border ${cfg.coverPill} text-xs font-bold tracking-wide">
              <span class="text-slate-300 font-normal">سال تحصیلی:</span>
              <span class="text-white font-bold tracking-wider">
                ${sanitizeHtml(toPersianDigits(state.meta.academicYear))}
              </span>
            </div>
          </div>

          <div class="w-1/2 flex flex-col justify-center">
            <div class="${cfg.coverCardBg} rounded-xl p-6 space-y-4">
              <div class="flex items-center justify-between border-b border-white/15 pb-2.5">
                <span class="font-peyda text-xs font-bold ${cfg.coverCardSubtitle} flex items-center gap-2">
                  <span class="${cfg.coverCardDiamond} text-[10px]">◆</span>
                  دفترچه اختصاصی برنامه‌ریزی
                </span>
                <span class="text-[10px] ${cfg.coverCardBrand} font-mono font-bold tracking-wider">DR. FOROUTAN KIA</span>
              </div>

              <div class="border-r-4 ${cfg.coverNameBorder} pr-3.5 py-1">
                <span class="text-[10.5px] font-semibold text-slate-300 block mb-0.5">دانش‌آموز:</span>
                <div class="font-peyda text-2xl font-bold text-white text-right">
                  ${sanitizeHtml(fullName) || 'نام و نام خانوادگی'}
                </div>
              </div>

              <div class="grid grid-cols-2 gap-3 pt-3 border-t border-white/15 text-xs">
                <div class="${cfg.coverFieldCard} p-3 rounded-lg border shadow-2xs">
                  <span class="block text-[10.5px] font-bold mb-1">رشته تحصیلی:</span>
                  <strong class="${cfg.coverFieldText} font-bold block text-xs truncate" title="${sanitizeHtml(toPersianDigits(student.fieldOfStudy)) || '-'}">${sanitizeHtml(toPersianDigits(student.fieldOfStudy)) || '-'}</strong>
                </div>
                <div class="${cfg.coverCounselorCard} p-3 rounded-lg border shadow-2xs">
                  <span class="block text-[10.5px] font-bold mb-1">مشاور:</span>
                  <strong class="${cfg.coverCounselorText} font-bold block text-xs truncate" title="${sanitizeHtml(student.counselorName || '-')}">${sanitizeHtml(student.counselorName || '-')}</strong>
                </div>
                <div class="${cfg.coverTimeframeCard} p-3 rounded-lg border shadow-2xs">
                  <span class="block text-[10.5px] font-bold mb-1">بازه زمانی:</span>
                  <strong class="${cfg.coverTimeframeText} font-bold block text-xs truncate" title="${sanitizeHtml(toPersianDigits(student.timeframe)) || '-'}">${sanitizeHtml(toPersianDigits(student.timeframe)) || '-'}</strong>
                </div>
                <div class="${cfg.coverSchoolCard} p-3 rounded-lg border shadow-2xs">
                  <span class="block text-[10.5px] font-bold mb-1">نام مدرسه:</span>
                  <strong class="${cfg.coverSchoolText} font-bold block text-xs truncate" title="${student.schoolName ? sanitizeHtml(toPersianDigits(student.schoolName)) : '-'}">${student.schoolName ? sanitizeHtml(toPersianDigits(student.schoolName)) : '-'}</strong>
                </div>
              </div>
            </div>
          </div>

        </div>${darkCoverQuoteHtml}

        <!-- خط زینتی پایین صفحه ۱ برای نمایش تمیز در چاپ و مانیتور -->
        <div class="cover-bottom-bar absolute bottom-0 left-0 right-0 h-[4px] z-50 pointer-events-none" style="${cfg.coverBottomBar} -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;"></div>
      </div>
    `;
  }

  // -------------------------------------------------------------
  // صفحه ۲ پیش‌نمایش: جدول هفتگی مطالعه (چیدمان ترنسپوز با قابلیت گسترش خودکار ارتفاع سلول‌ها و چندصفحه‌ای)
  // -------------------------------------------------------------
  function estimateDayRowHeight(dKey, planner, rowCount) {
    const sig = getDayContentSignature(dKey, planner);
    const cached = cachedMeasuredHeights[rowCount] && cachedMeasuredHeights[rowCount][dKey];
    if (cached && cached.sig === sig && cached.height > 0) {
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

    for (let r = 0; r < rowCount; r++) {
      const block = (planner.blocks && planner.blocks[r]) || createEmptyBlock();
      const item = block[dKey] || { topic: '', tests: '' };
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
              <span class="font-bold text-xs">${sanitizeHtml(fullName)}</span>
            </div>
            <div class="page-header-pill px-2.5 py-1 rounded-lg border ${cfg.plannerHeaderPills.field.wrap} flex items-center gap-1.5 shadow-2xs">
              <span class="font-bold ${cfg.plannerHeaderPills.field.label} text-[10px]">رشته:</span>
              <span class="font-bold text-xs">${sanitizeHtml(toPersianDigits(student.fieldOfStudy)) || '-'}</span>
            </div>
            <div class="page-header-pill px-2.5 py-1 rounded-lg border ${cfg.plannerHeaderPills.timeframe.wrap} flex items-center gap-1.5 shadow-2xs">
              <span class="font-bold ${cfg.plannerHeaderPills.timeframe.label} text-[10px]">بازه زمانی:</span>
              <span class="font-bold text-xs">${sanitizeHtml(toPersianDigits(student.timeframe)) || '-'}</span>
            </div>
            <div class="page-header-pill px-2.5 py-1 rounded-lg border ${cfg.plannerHeaderPills.counselor.wrap} flex items-center gap-1.5 shadow-2xs">
              <span class="font-bold ${cfg.plannerHeaderPills.counselor.label} text-[10px]">مشاور:</span>
              <span class="font-bold text-xs">${sanitizeHtml(student.counselorName || '-')}</span>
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
                    <!-- ستون‌های پارت‌های ۱ تا N با ابعاد منعطف و گسترش خودکار ارتفاع متناسب با نیاز محتوا -->
                    ${Array.from({ length: rowCount }).map((_, r) => {
                      const isLast = r === rowCount - 1;
                      const isNight = Boolean(hasNightRoutine && isLast);
                      const block = state.planner.blocks[r] || createEmptyBlock();
                      const item = block[d.key] || { topic: '', tests: '' };
                      const hasTests = item.tests !== undefined && item.tests !== null && stripHighlightMarkup(item.tests).trim() !== '';
                      const hasTopic = item.topic !== undefined && item.topic !== null && stripHighlightMarkup(item.topic).trim() !== '';
                      const cardNightClass = isNight
                        ? cfg.plannerNightCard
                        : `${theme.cardBg} border ${theme.border} shadow-2xs`;
                      const testBadgeClass = (isNight && hasTests)
                        ? cfg.plannerNightTestBadge
                        : (hasTests ? `${cfg.isAutumn ? '' : 'bg-white '}border ${theme.testBadge} font-bold` : '');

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

  // -------------------------------------------------------------
  // صفحه ۳ پیش‌نمایش: اطلاعات تحصیلی و پرونده دانش‌آموز (با چیدمان هوشمند و صفحه‌بندی ضد سرریز)
  // -------------------------------------------------------------
  function estimateNoteItemHeight(text, isCompact = false, useTwoColumns = true) {
    const plainLen = stripHighlightMarkup(text).length;
    if (!plainLen) return isCompact ? 36 : 44;
    const charsPerLine = useTwoColumns ? 77 : 155;
    const lines = Math.max(1, Math.ceil(plainLen / charsPerLine));
    const baseH = isCompact ? 36 : 44;
    const lineH = isCompact ? 16 : 19;
    return baseH + (lines - 1) * lineH;
  }

  function clampSurrogateSplit(str, splitIdx) {
    if (!str || splitIdx <= 0 || splitIdx >= str.length) return splitIdx;
    const prevCode = str.charCodeAt(splitIdx - 1);
    const nextCode = str.charCodeAt(splitIdx);
    if (prevCode >= 0xD800 && prevCode <= 0xDBFF && nextCode >= 0xDC00 && nextCode <= 0xDFFF) {
      return splitIdx > 1 ? splitIdx - 1 : Math.min(str.length, splitIdx + 1);
    }
    return splitIdx;
  }

  function splitTextAtWordBoundaries(text, maxChars = 350) {
    const plain = stripHighlightMarkup(text);
    if (!plain || plain.length <= maxChars) return [text];
    const safeMaxChars = Math.max(1, maxChars);
    const hasHl = hasHighlightMarkup(text);

    if (!hasHl) {
      const words = plain.split(/\s+/);
      const chunks = [];
      let current = '';

      for (const w of words) {
        if (!w) continue;
        if (w.length > safeMaxChars) {
          if (current) {
            chunks.push(current);
            current = '';
          }
          let idx = 0;
          while (idx < w.length) {
            let end = Math.min(w.length, idx + safeMaxChars);
            if (end < w.length) {
              end = clampSurrogateSplit(w, end);
              if (end <= idx) {
                end = Math.min(w.length, idx + 2);
              }
            }
            const piece = w.slice(idx, end);
            idx = end;
            if (idx < w.length) {
              chunks.push(piece);
            } else {
              current = piece;
            }
          }
        } else if (!current) {
          current = w;
        } else if (current.length + 1 + w.length <= safeMaxChars) {
          current += ' ' + w;
        } else {
          chunks.push(current);
          current = w;
        }
      }
      if (current) chunks.push(current);
      return chunks.length > 0 ? chunks : [text];
    }

    // تقسیم هوشمند با حفظ دقیق تگ‌های هایلایت در مرز کلمات
    const chunks = [];
    let start = 0;
    while (start < plain.length) {
      while (start < plain.length && /\s/.test(plain[start])) start++;
      if (start >= plain.length) break;
      if (plain.length - start <= safeMaxChars) {
        const piece = trimHighlightedText(sliceHighlightedByVisibleRange(text, start, plain.length));
        if (piece) chunks.push(piece);
        break;
      }
      let end = start + safeMaxChars;
      const lastSpace = plain.lastIndexOf(' ', end);
      if (lastSpace > start) {
        end = lastSpace;
      } else {
        end = clampSurrogateSplit(plain, end);
        if (end <= start) end = Math.min(plain.length, start + 2);
      }
      const piece = trimHighlightedText(sliceHighlightedByVisibleRange(text, start, end));
      if (piece) chunks.push(piece);
      start = end;
    }
    return chunks.length > 0 ? chunks : [text];
  }

  function splitNoteToFitBudget(text, budget) {
    const plain = stripHighlightMarkup(text);
    if (!plain || plain.length <= 40) return { part1: text, part2: '' };
    const availableH = Math.max(44, budget - 10);
    const maxLines = Math.max(1, Math.floor((availableH - 44) / 19) + 1);
    let targetChars = maxLines * 77;
    if (targetChars >= plain.length) {
      targetChars = Math.floor(plain.length / 2);
    }
    targetChars = Math.max(20, Math.min(targetChars, plain.length - 20));

    let splitIdx = plain.lastIndexOf(' ', targetChars);
    if (splitIdx <= 0 || splitIdx < targetChars * 0.4) {
      splitIdx = clampSurrogateSplit(plain, targetChars);
    }
    if (splitIdx <= 0 || splitIdx >= plain.length) {
      splitIdx = clampSurrogateSplit(plain, Math.floor(plain.length / 2));
    }

    const part1 = trimHighlightedText(sliceHighlightedByVisibleRange(text, 0, splitIdx));
    const part2 = trimHighlightedText(sliceHighlightedByVisibleRange(text, splitIdx, plain.length));
    if (!stripHighlightMarkup(part1)) return { part1: text, part2: '' };
    return { part1, part2 };
  }

  function estimatePageNotesHeight(slice) {
    if (!slice || slice.length === 0) return 0;
    const useTwoColumns = true;
    const isCompact = false;

    if (!useTwoColumns) {
      let total = 0;
      for (const n of slice) {
        total += estimateNoteItemHeight(n, isCompact, false) + 10;
      }
      return total;
    }

    let total = 0;
    let i = 0;
    while (i < slice.length) {
      const n1 = slice[i];
      const n2 = (i + 1 < slice.length) ? slice[i + 1] : null;
      if (n2) {
        const h1 = estimateNoteItemHeight(n1, isCompact, true);
        const h2 = estimateNoteItemHeight(n2, isCompact, true);
        total += Math.max(h1, h2) + 10;
        i += 2;
      } else {
        total += estimateNoteItemHeight(n1, isCompact, true) + 10;
        i += 1;
      }
    }
    return total;
  }

  function partitionStudentNotes(notesText, maxFirstPageH = null, maxContinuationPageH = 580) {
    if (!notesText || !stripHighlightMarkup(notesText).trim()) {
      return [[]];
    }

    const rawLines = splitHighlightedByLines(notesText)
      .map(l => trimHighlightedText(l))
      .filter(l => stripHighlightMarkup(l).length > 0);
    if (rawLines.length === 0) {
      return [[]];
    }

    const notes = [];
    const rxBullet = /^(?:[۰-۹0-9]+(?:[.)](?![۰-۹0-9])|-(?![۰-۹0-9]))\s*|[•—–]\s*|[-*]\s+)/;
    for (const raw of rawLines) {
      const cleaned = stripBulletPreservingHighlight(raw, rxBullet);
      const cleanedPlain = stripHighlightMarkup(cleaned);
      if (cleanedPlain.length > 350) {
        if (/[.!?؟؛]/.test(cleanedPlain)) {
          // تفکیک جملات بر اساس آفست‌های متن مرئی تا هایلایت‌ها دقیقاً حفظ شوند
          const sentenceRanges = [];
          const sentenceBoundaryRx = /(?<=[.!?؟؛])\s+/g;
          let lastIdx = 0;
          let m;
          while ((m = sentenceBoundaryRx.exec(cleanedPlain)) !== null) {
            if (m.index > lastIdx) {
              sentenceRanges.push([lastIdx, m.index]);
            }
            lastIdx = m.index + m[0].length;
          }
          if (lastIdx < cleanedPlain.length) {
            sentenceRanges.push([lastIdx, cleanedPlain.length]);
          }
          const sentences = sentenceRanges
            .map(([a, b]) => trimHighlightedText(sliceHighlightedByVisibleRange(cleaned, a, b)))
            .filter(s => stripHighlightMarkup(s).length > 0);

          let sentenceChunk = '';
          for (const s of sentences) {
            const sLen = getVisibleTextLength(s);
            const chunkLen = getVisibleTextLength(sentenceChunk);
            if (sLen > 350) {
              if (sentenceChunk) {
                notes.push(sentenceChunk);
                sentenceChunk = '';
              }
              notes.push(...splitTextAtWordBoundaries(s, 350));
            } else if (!sentenceChunk) {
              sentenceChunk = s;
            } else if (chunkLen + 1 + sLen <= 350) {
              sentenceChunk += ' ' + s;
            } else {
              notes.push(sentenceChunk);
              sentenceChunk = s;
            }
          }
          if (sentenceChunk) {
            notes.push(sentenceChunk);
          }
        } else {
          notes.push(...splitTextAtWordBoundaries(cleaned, 350));
        }
      } else if (cleanedPlain) {
        notes.push(cleaned);
      }
    }

    if (notes.length === 0) {
      return [[]];
    }

    const pages = [];
    let startIndex = 0;
    let pageIndex = 0;

    const getBudget = (pIdx) => {
      if (typeof maxFirstPageH === 'function') {
        return maxFirstPageH(pIdx);
      }
      return pIdx === 0 ? (maxFirstPageH || 430) : (studentPageBudgets[pIdx] || maxContinuationPageH);
    };

    while (startIndex < notes.length) {
      const limit = getBudget(pageIndex);

      // اگر اولین یادداشت باقیمانده به تنهایی از بودجه صفحه بیشتر باشد، شکستن آن در لایه نمایشی انجام می‌شود
      let splitGuard = 0;
      while (splitGuard++ < 10 && estimatePageNotesHeight([notes[startIndex]]) > limit && getVisibleTextLength(notes[startIndex]) > 40) {
        const splitResult = splitNoteToFitBudget(notes[startIndex], limit);
        if (!stripHighlightMarkup(splitResult.part1) || !stripHighlightMarkup(splitResult.part2)) break;
        notes.splice(startIndex, 1, splitResult.part1, splitResult.part2);
      }

      const remaining = notes.slice(startIndex);

      if (estimatePageNotesHeight(remaining) <= limit) {
        pages.push(remaining);
        break;
      }

      let count = 1;
      while (count < remaining.length && estimatePageNotesHeight(remaining.slice(0, count + 1)) <= limit) {
        count++;
      }

      pages.push(remaining.slice(0, count));
      startIndex += count;
      pageIndex++;
    }

    return pages.length > 0 ? pages : [[]];
  }

  function renderStrategicNotesGrid(notes, isContinuation = false, themeName = 'navy', startOffset = 0) {
    if (!notes || notes.length === 0) {
      return `
        <div class="py-5 text-center text-slate-400 text-xs font-medium">
          توضیحات تکمیلی و نکات مهم ثبت نشده است.
        </div>
      `;
    }

    const cfg = getThemeConfig(themeName);
    const useTwoColumns = true;
    const paddingClass = 'p-2.5 px-3';
    const fontClass = 'text-xs leading-relaxed';
    const gridColsClass = 'grid grid-cols-2 gap-2.5';

    return `
      <div class="${gridColsClass}">
        ${notes.map((note, idx) => {
          const colSpanClass = '';
          return `
            <div class="${colSpanClass} counselor-note-card flex items-start gap-2.5 ${paddingClass} rounded-lg ${cfg.noteCardBg} border ${cfg.noteCardBorder} shadow-2xs transition">
              <span class="counselor-note-num w-5 h-5 rounded-md ${cfg.noteCardNum} border text-[10px] font-bold shrink-0 mt-0.5" dir="ltr">${toPersianDigits(startOffset + idx + 1)}</span>
              <p class="${fontClass} font-medium text-slate-800 flex-1 min-w-0 break-words [overflow-wrap:anywhere]">
                ${renderPreviewHighlightedHtml(note, { preserveUrls: true, convertNewlines: false })}
              </p>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderStudentPreviewPage(state) {
    const s = (state && state.student) || {};
    const student = s;
    const fullName = getStudentFullName(s);
    const themeName = normalizeThemeName(state.meta && state.meta.theme);
    const cfg = getThemeConfig(themeName);
    const dc = cfg.dossierCards;
    const pages = partitionStudentNotes(s.extraNotes || '', (pageIdx) => getStudentPageBudget(pageIdx));
    const totalStudentPages = pages.length;
    let noteOffset = 0;

    return pages.map((pageNotes, pageIndex) => {
      const pageStart = noteOffset;
      noteOffset += (pageNotes ? pageNotes.length : 0);
      const pageId = pageIndex === 0 ? 'pdf-page-3' : ('pdf-page-3-part-' + (pageIndex + 1));
      const badgeLabel = totalStudentPages > 1 ? toPersianDigits('3.' + (pageIndex + 1)) : '۳';
      const pageTitle = totalStudentPages === 1
        ? 'اطلاعات تحصیلی و پرونده دانش‌آموز'
        : ('اطلاعات تحصیلی و پرونده دانش‌آموز (بخش ' + toPersianDigits(pageIndex + 1) + ' از ' + toPersianDigits(totalStudentPages) + ')');

      if (pageIndex === 0) {
        return `
          <div class="a4-page page-student theme-${themeName} flex flex-col justify-start bg-white text-slate-900 relative" id="${pageId}">
            <!-- سربرگ رسمی و شکیل صفحه ۳ -->
            <div class="flex items-center justify-between ${cfg.pageHeaderBorder} pb-2 mb-3 shrink-0">
              <div class="flex items-center gap-2.5">
                <div class="page-badge-num w-7 h-7 rounded-lg ${cfg.pageBadge} flex items-center justify-center font-bold ${totalStudentPages > 1 ? 'text-xs' : 'text-sm'} shadow-2xs" dir="ltr">${badgeLabel}</div>
                <div>
                  <h2 class="text-base font-bold ${cfg.pageTitleText} leading-tight">${pageTitle}</h2>
                </div>
              </div>
            </div>

            <!-- شبکه کارت‌های مشخصات ۱۲ ستونه با رنگ‌های زنده و خالص -->
            <div class="grid grid-cols-12 gap-2.5 mb-3 shrink-0">
              <!-- ۱. نام و نام خانوادگی (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.fullName.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.fullName.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.fullName.dot} shrink-0"></span>
                  نام و نام خانوادگی:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.fullName.value} truncate" title="${sanitizeHtml(fullName)}">${sanitizeHtml(fullName) || '-'}</div>
              </div>

              <!-- ۲. رشته تحصیلی (۲ ستون) -->
              <div class="col-span-2 p-2.5 rounded-lg border ${dc.fieldOfStudy.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.fieldOfStudy.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.fieldOfStudy.dot} shrink-0"></span>
                  رشته تحصیلی:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.fieldOfStudy.value} truncate">${sanitizeHtml(toPersianDigits(s.fieldOfStudy)) || '-'}</div>
              </div>

              <!-- ۳. نام مدرسه (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.schoolName.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.schoolName.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.schoolName.dot} shrink-0"></span>
                  نام مدرسه:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.schoolName.value} truncate" title="${s.schoolName ? sanitizeHtml(toPersianDigits(s.schoolName)) : '-'}">${s.schoolName ? sanitizeHtml(toPersianDigits(s.schoolName)) : '-'}</div>
              </div>

              <!-- ۴. هفته (۲ ستون) -->
              <div class="col-span-2 p-2.5 rounded-lg border ${dc.weeksPassed.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.weeksPassed.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.weeksPassed.dot} shrink-0"></span>
                  هفته:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.weeksPassed.value}">${sanitizeHtml(formatWeekDisplay(s.weeksPassed))}</div>
              </div>

              <!-- ۵. شماره تماس (۲ ستون) -->
              <div class="col-span-2 p-2.5 rounded-lg border ${dc.phone.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.phone.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.phone.dot} shrink-0"></span>
                  شماره تماس:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.phone.value}">${s.phone ? sanitizeHtml(toPersianDigits(s.phone)) : '-'}</div>
              </div>

              <!-- ۶. مشاور ناظر (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.supervisorCounselor.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.supervisorCounselor.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.supervisorCounselor.dot} shrink-0"></span>
                  مشاور ناظر:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.supervisorCounselor.value} truncate" title="${sanitizeHtml(s.supervisorCounselor || '')}">${sanitizeHtml(s.supervisorCounselor) || '-'}</div>
              </div>

              <!-- ۷. مشاور (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.counselorName.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.counselorName.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.counselorName.dot} shrink-0"></span>
                  مشاور:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.counselorName.value} truncate" title="${sanitizeHtml(s.counselorName || '')}">${sanitizeHtml(s.counselorName) || '-'}</div>
              </div>

              <!-- ۸. آزمون‌های آزمایشی (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.exams.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.exams.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.exams.dot} shrink-0"></span>
                  آزمون‌های آزمایشی:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.exams.value} truncate" title="${s.exams ? sanitizeHtml(toPersianDigits(s.exams)) : '-'}">${s.exams ? sanitizeHtml(toPersianDigits(s.exams)) : '-'}</div>
              </div>

              <!-- ۹. بازه زمانی (۳ ستون) -->
              <div class="col-span-3 p-2.5 rounded-lg border ${dc.timeframe.wrap} shadow-2xs min-h-[58px] flex flex-col justify-between">
                <div class="dossier-card-label text-[10.5px] ${dc.timeframe.label} font-bold mb-0.5 flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-xs ${dc.timeframe.dot} shrink-0"></span>
                  بازه زمانی:
                </div>
                <div class="dossier-card-value text-[13px] font-bold ${dc.timeframe.value} truncate" title="${sanitizeHtml(toPersianDigits(s.timeframe)) || '-'}">${sanitizeHtml(toPersianDigits(s.timeframe)) || '-'}</div>
              </div>
            </div>

            <!-- کادر توصیه‌های استراتژیک مشاور با طراحی منظم و رنگ هماهنگ -->
            <div class="${cfg.notesBoxBorder}">
              <div class="flex items-center gap-2 ${cfg.notesHeaderBorder} pb-2 mb-2 shrink-0">
                <span class="w-5 h-5 rounded-md ${cfg.notesDiamond} flex items-center justify-center text-[10px] font-bold">◆</span>
                <h3 class="text-xs font-bold ${cfg.pageTitleText}">توضیحات تکمیلی و نکات مهم</h3>
              </div>
              <div class="flex-1 min-h-0">
                ${renderStrategicNotesGrid(pageNotes, false, themeName, pageStart)}
              </div>
            </div>
          </div>
        `;
      } else {
        return `
          <div class="a4-page page-student theme-${themeName} flex flex-col justify-start bg-white text-slate-900 relative" id="${pageId}">
            <!-- سربرگ رسمی صفحه ادامه پرونده -->
            <div class="flex items-center justify-between ${cfg.pageHeaderBorder} pb-2 mb-3.5 shrink-0">
              <div class="flex items-center gap-2.5">
                <div class="page-badge-num w-7 h-7 rounded-lg ${cfg.pageBadge} flex items-center justify-center font-bold text-xs shadow-2xs" dir="ltr">${badgeLabel}</div>
                <div>
                  <h2 class="text-base font-bold ${cfg.pageTitleText} leading-tight">${pageTitle}</h2>
                </div>
              </div>
              <div class="flex items-center gap-2 text-xs">
                <span class="page-header-meta-pill text-[10.5px] font-bold border ${cfg.pageHeaderMetaPill} px-2.5 py-1 rounded-md">دانش‌آموز: <strong class="${cfg.pagePillText} font-bold">${sanitizeHtml(fullName) || '-'}</strong></span>
                <span class="page-header-meta-pill text-[10px] font-bold border ${cfg.pageHeaderMetaPill} px-2.5 py-1 rounded-md">مشاور: <strong class="${cfg.pagePillText}">${sanitizeHtml(s.counselorName) || '-'}</strong></span>
                <span class="page-header-meta-pill text-[9.5px] font-bold border ${cfg.pageHeaderWeekPill} px-2 py-1 rounded-md">${sanitizeHtml(formatWeekDisplay(s.weeksPassed))}</span>
              </div>
            </div>

            <!-- کادر توصیه‌های استراتژیک مشاور -->
            <div class="${cfg.notesBoxBorderContinuation}">
              <div class="flex items-center gap-2 ${cfg.notesHeaderBorder} pb-2 mb-3 shrink-0">
                <span class="w-5 h-5 rounded-md ${cfg.notesDiamond} flex items-center justify-center text-[10px] font-bold">◆</span>
                <h3 class="text-xs font-bold ${cfg.pageTitleText}">ادامه نکات و توصیه‌های راهبردی مشاور</h3>
              </div>
              <div class="flex-1 min-h-0">
                ${renderStrategicNotesGrid(pageNotes, true, themeName, pageStart)}
              </div>
            </div>
          </div>
        `;
      }
    }).join('\n');
  }

