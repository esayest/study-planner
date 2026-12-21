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

    if (themeName === 'autumn' || themeName === 'winter') {
      const isWinterCover = themeName === 'winter';
      const seasonal = isWinterCover
        ? {
            bgSrc: WINTER_COVER_BG_SRC,
            bgImgClass: 'cover-winter-bg-img',
            scrimClass: 'cover-winter-scrim',
            frameBorderClass: 'border-[#f6faff]/55',
            dividerBorderClass: 'border-[#d8e3ef]',
            metaBorderClass: 'border-[#e1eaf3]',
            labelTextClass: 'text-[#576d87]',
            pipeTextClass: 'text-[#bdd0e3]',
            studentNameClass: 'text-[#1b3148]',
          }
        : {
            bgSrc: AUTUMN_COVER_BG_SRC,
            bgImgClass: 'cover-autumn-bg-img',
            scrimClass: 'cover-autumn-scrim',
            frameBorderClass: 'border-[#fdf6e7]/45',
            dividerBorderClass: 'border-[#e5dac6]',
            metaBorderClass: 'border-[#ece2d0]',
            labelTextClass: 'text-[#7c6650]',
            pipeTextClass: 'text-[#cbbda5]',
            studentNameClass: 'text-[#24160c]',
          };

      const seasonalMetaRows = [
        { prop: 'fieldOfStudy', label: 'رشته تحصیلی', value: toPersianDigits(student.fieldOfStudy) || '-', textClass: cfg.coverFieldText },
        { prop: 'counselorName', label: 'مشاور', value: student.counselorName || '-', textClass: cfg.coverCounselorText },
        { prop: 'timeframe', label: 'بازه زمانی', value: toPersianDigits(student.timeframe) || '-', textClass: cfg.coverTimeframeText },
        { prop: 'schoolName', label: 'نام مدرسه', value: student.schoolName ? toPersianDigits(student.schoolName) : '-', textClass: cfg.coverSchoolText },
      ];
      const seasonalRowPy = coverQuote ? 'py-1.5' : 'py-2';
      const seasonalLastRowPy = coverQuote ? 'pt-1.5 pb-0.5' : 'pt-2 pb-0.5';
      const seasonalMetaHtml = seasonalMetaRows.map((row, idx) => {
        const safeValue = sanitizeHtml(row.value) || '-';
        const rowBorderClass = idx === 0
          ? seasonalRowPy
          : (idx === seasonalMetaRows.length - 1
            ? `${seasonalLastRowPy} border-t ${seasonal.metaBorderClass}`
            : `${seasonalRowPy} border-t ${seasonal.metaBorderClass}`);
        return `
                  <div class="flex items-baseline justify-between gap-4 ${rowBorderClass}">
                    <dt class="${seasonal.labelTextClass} font-medium shrink-0">${row.label}</dt>
                    <dd data-preview-field="${row.prop}" data-preview-title="display" class="${row.textClass} font-bold text-left min-w-0 truncate" title="${safeValue}">${safeValue}</dd>
                  </div>`;
      }).join('');

      const seasonalQuoteHtml = coverQuote ? `
                <!-- جمله انگیزشی مشاور -->
                <div class="mt-3 pt-3 border-t ${seasonal.dividerBorderClass}">
                  <div class="${cfg.coverQuoteWrap} px-3.5 py-2.5 text-center">
                    <div class="flex items-center justify-center gap-2 mb-1">
                      <span class="h-px w-8 ${cfg.coverQuoteRule}"></span>
                      <svg class="w-3.5 h-3.5 ${cfg.coverQuoteIcon} shrink-0" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M9.5 7.5C7.015 7.5 5 9.515 5 12v4.5A1.5 1.5 0 0 0 6.5 18h3a1.5 1.5 0 0 0 1.5-1.5v-3A1.5 1.5 0 0 0 9.5 12H7.6c.24-1.36 1.24-2.3 2.65-2.52a.75.75 0 0 0 .63-.74V8.25a.75.75 0 0 0-.75-.75h-.63Zm8 0c-2.485 0-4.5 2.015-4.5 4.5v4.5a1.5 1.5 0 0 0 1.5 1.5h3a1.5 1.5 0 0 0 1.5-1.5v-3a1.5 1.5 0 0 0-1.5-1.5h-1.9c.24-1.36 1.24-2.3 2.65-2.52a.75.75 0 0 0 .63-.74V8.25a.75.75 0 0 0-.75-.75h-.63Z"/>
                      </svg>
                      <span class="h-px w-8 ${cfg.coverQuoteRule}"></span>
                    </div>
                    <blockquote data-preview-field="coverQuote" data-quote-short="${coverQuote.isShort ? '1' : '0'}" class="cover-quote-text font-peyda ${coverQuote.isShort ? 'text-[12px]' : 'text-[11px]'} font-semibold ${cfg.coverQuoteText} leading-[1.75] text-center">
                      ${renderCoverQuoteLinesHtml(coverQuote.lines)}
                    </blockquote>
                    ${coverQuote.author ? `
                      <div class="cover-quote-author mt-1 inline-flex items-center justify-center gap-1.5 text-[10px] font-medium ${cfg.coverQuoteAuthor}">
                        <span class="w-2.5 h-px ${cfg.coverQuoteRule} inline-block"></span>
                        <span data-preview-field="coverQuoteAuthor">${sanitizeHtml(toPersianDigits(coverQuote.author))}</span>
                        <span class="w-2.5 h-px ${cfg.coverQuoteRule} inline-block"></span>
                      </div>
                    ` : ''}
                  </div>
                </div>
      ` : '';

      return `
        <div class="a4-page page-cover theme-${themeName} flex flex-col justify-between ${cfg.coverBg} relative overflow-hidden" id="pdf-page-1">
          <!-- تصویر زمینه نقاشی فصلی -->
          <img src="${seasonal.bgSrc}" alt="" decoding="async" class="${seasonal.bgImgClass}" />
          <div class="${seasonal.scrimClass}"></div>
          <!-- قاب حاشیه‌ای بسیار ظریف پیرامون صفحه -->
          <div class="absolute inset-3 border ${seasonal.frameBorderClass} rounded-xl pointer-events-none z-10"></div>

          <!-- چیدمان یکپارچه و مینیمال اطلاعات روی جلد -->
          <div class="relative z-10 flex-1 flex items-center justify-start px-4">
            <div class="w-[42%] max-w-[428px]">
              <div class="${cfg.coverCardBg} px-6 ${coverQuote ? 'py-4' : 'py-5'}">${coverDoodleHtml}
                <div class="relative z-10">
                <!-- لوگوی آکادمی -->
                <div class="flex items-center justify-center ${coverQuote ? 'pb-3' : 'pb-3.5'} border-b ${seasonal.dividerBorderClass}">
                  <img
                    src="${LIGHT_LOGO_SRC}"
                    alt="آکادمی مشاوره دکتر فروتن کیا"
                    decoding="async"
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
                    <span data-preview-field="weeksPassed" class="${cfg.coverSubtitle} font-bold">${sanitizeHtml(formatWeekDisplay(student.weeksPassed))}</span>
                    <span class="${seasonal.pipeTextClass}" aria-hidden="true">|</span>
                    <span>سال تحصیلی <span data-preview-field="academicYear">${sanitizeHtml(toPersianDigits(state.meta.academicYear))}</span></span>
                  </div>
                </div>

                <!-- نام دانش‌آموز -->
                <div class="border-t border-b ${cfg.coverNameBorder} ${coverQuote ? 'py-2' : 'py-2.5'}">
                  <span class="text-[10px] font-medium ${seasonal.labelTextClass} block mb-0.5">دانش‌آموز</span>
                  <div data-preview-field="fullName" data-preview-fallback="نام و نام خانوادگی" data-preview-title="display" class="font-peyda text-[19px] font-bold ${seasonal.studentNameClass} text-right truncate leading-snug" title="${sanitizeHtml(fullName) || 'نام و نام خانوادگی'}">
                    ${sanitizeHtml(fullName) || 'نام و نام خانوادگی'}
                  </div>
                </div>

                <!-- فهرست خط‌کشی‌شده مشخصات -->
                <dl class="text-[11px]">${seasonalMetaHtml}
                </dl>${seasonalQuoteHtml}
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
            <blockquote data-preview-field="coverQuote" data-quote-short="${coverQuote.isShort ? '1' : '0'}" class="cover-quote-text font-peyda ${coverQuote.isShort ? 'text-[14.5px]' : 'text-[13px]'} font-medium ${cfg.coverQuoteText} leading-[1.85] text-center">
              ${renderCoverQuoteLinesHtml(coverQuote.lines)}
            </blockquote>
            ${coverQuote.author ? `
              <div class="cover-quote-author mt-1.5 inline-flex items-center justify-center gap-2 text-[11px] font-semibold ${cfg.coverQuoteAuthor}">
                <span class="w-3.5 h-px ${cfg.coverQuoteRule} inline-block"></span>
                <span data-preview-field="coverQuoteAuthor">${sanitizeHtml(toPersianDigits(coverQuote.author))}</span>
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
                decoding="async"
                class="max-h-32 w-auto object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.5)]" 
              />
            </div>

            <h1 class="text-4xl font-bold ${cfg.coverTitle} mb-2">
              برنامه مطالعاتی
            </h1>

            <h2 data-preview-field="weeksPassed" class="text-2xl font-bold ${cfg.coverSubtitle} tracking-wide mb-4">
              ${sanitizeHtml(formatWeekDisplay(student.weeksPassed))}
            </h2>

            <div class="w-20 h-1 ${cfg.coverDivider} mx-auto rounded-full mb-5"></div>

            <div class="cover-academic-pill inline-flex items-center gap-2.5 px-4 py-1.5 rounded-lg border ${cfg.coverPill} text-xs font-bold tracking-wide">
              <span class="text-slate-300 font-normal">سال تحصیلی:</span>
              <span data-preview-field="academicYear" class="text-white font-bold tracking-wider">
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
                <div data-preview-field="fullName" data-preview-fallback="نام و نام خانوادگی" class="font-peyda text-2xl font-bold text-white text-right">
                  ${sanitizeHtml(fullName) || 'نام و نام خانوادگی'}
                </div>
              </div>

              <div class="grid grid-cols-2 gap-3 pt-3 border-t border-white/15 text-xs">
                <div class="${cfg.coverFieldCard} p-3 rounded-lg border shadow-2xs">
                  <span class="block text-[10.5px] font-bold mb-1">رشته تحصیلی:</span>
                  <strong data-preview-field="fieldOfStudy" data-preview-title="display" class="${cfg.coverFieldText} font-bold block text-xs truncate" title="${sanitizeHtml(toPersianDigits(student.fieldOfStudy)) || '-'}">${sanitizeHtml(toPersianDigits(student.fieldOfStudy)) || '-'}</strong>
                </div>
                <div class="${cfg.coverCounselorCard} p-3 rounded-lg border shadow-2xs">
                  <span class="block text-[10.5px] font-bold mb-1">مشاور:</span>
                  <strong data-preview-field="counselorName" data-preview-title="display" class="${cfg.coverCounselorText} font-bold block text-xs truncate" title="${sanitizeHtml(student.counselorName || '-')}">${sanitizeHtml(student.counselorName || '-')}</strong>
                </div>
                <div class="${cfg.coverTimeframeCard} p-3 rounded-lg border shadow-2xs">
                  <span class="block text-[10.5px] font-bold mb-1">بازه زمانی:</span>
                  <strong data-preview-field="timeframe" data-preview-title="display" class="${cfg.coverTimeframeText} font-bold block text-xs truncate" title="${sanitizeHtml(toPersianDigits(student.timeframe)) || '-'}">${sanitizeHtml(toPersianDigits(student.timeframe)) || '-'}</strong>
                </div>
                <div class="${cfg.coverSchoolCard} p-3 rounded-lg border shadow-2xs">
                  <span class="block text-[10.5px] font-bold mb-1">نام مدرسه:</span>
                  <strong data-preview-field="schoolName" data-preview-title="display" class="${cfg.coverSchoolText} font-bold block text-xs truncate" title="${student.schoolName ? sanitizeHtml(toPersianDigits(student.schoolName)) : '-'}">${student.schoolName ? sanitizeHtml(toPersianDigits(student.schoolName)) : '-'}</strong>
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
