  // ==========================================
  // پارت مناسبتی شب یلدا
  // ==========================================
  const YALDA_DEFAULT_TITLE = 'شب یلدا مبارک';
  const YALDA_DEFAULT_SUBTITLE = 'با آرزوی شبی گرم، شاد و پر از لحظات قشنگ در کنار خانواده';

  const YALDA_MESSAGE_PRESETS = Object.freeze([
    Object.freeze({
      id: 'warm',
      label: 'صمیمی',
      title: YALDA_DEFAULT_TITLE,
      subtitle: YALDA_DEFAULT_SUBTITLE,
    }),
    Object.freeze({
      id: 'formal',
      label: 'رسمی',
      title: 'یلدا مبارک',
      subtitle: 'با آرزوی شبی سرشار از آرامش، شادی و لحظات دلنشین در کنار عزیزان',
    }),
    Object.freeze({
      id: 'poetic',
      label: 'ادبی',
      title: 'یلدای پرمهر مبارک باد',
      subtitle: 'عمرتان به بلندی یلدا و لحظه‌هایتان سرشار از شادی و لبخند',
    }),
  ]);

  function isPlannerCellYalda(cell) {
    return Boolean(cell && typeof cell === 'object' && cell.yalda === true);
  }

  function getPlannerYaldaMessage(planner) {
    const hasCustomTitle = Boolean(planner && typeof planner.yaldaTitle === 'string');
    const hasCustomSubtitle = Boolean(planner && typeof planner.yaldaSubtitle === 'string');
    const rawTitle = hasCustomTitle ? planner.yaldaTitle.trim() : YALDA_DEFAULT_TITLE;
    const rawSubtitle = hasCustomSubtitle ? planner.yaldaSubtitle.trim() : YALDA_DEFAULT_SUBTITLE;

    return {
      title: rawTitle || YALDA_DEFAULT_TITLE,
      subtitle: rawSubtitle,
    };
  }

  function countActiveYaldaParts(planner) {
    if (!planner || !Array.isArray(planner.blocks)) return 0;
    const rowCount = planner.rowCount || 6;
    const orderedDays = getOrderedDays(planner.startDay || 'sat', planner.dayCount || 7);
    let count = 0;
    for (let d = 0; d < orderedDays.length; d++) {
      const dayKey = orderedDays[d].key;
      for (let r = 0; r < rowCount; r++) {
        const block = planner.blocks[r];
        if (block && isPlannerCellYalda(block[dayKey])) {
          count++;
        }
      }
    }
    return count;
  }

  function getPlannerDaySegments(dayKey, planner, rowCountOverride) {
    const rowCount = rowCountOverride || (planner && planner.rowCount) || 6;
    const blocks = (planner && Array.isArray(planner.blocks)) ? planner.blocks : [];
    const segments = [];
    const getCellSpecial = (cell) => (typeof getPlannerCellSpecialType === 'function'
      ? getPlannerCellSpecialType(cell)
      : (isPlannerCellYalda(cell) ? 'yalda' : null));
    let r = 0;
    while (r < rowCount) {
      const item = blocks[r] && blocks[r][dayKey];
      const specialType = getCellSpecial(item);
      if (specialType) {
        const startRow = r;
        while (r < rowCount && getCellSpecial(blocks[r] && blocks[r][dayKey]) === specialType) {
          r++;
        }
        segments.push({
          type: specialType,
          startRow,
          endRow: r - 1,
          span: r - startRow,
        });
      } else {
        segments.push({
          type: 'normal',
          row: r,
        });
        r++;
      }
    }
    return segments;
  }

  // آیکون انار وکتور مینی برای دکمه‌های رابط کاربری
  function renderYaldaMiniIconSvg(className = 'w-4 h-4') {
    return `<svg class="${className}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M9.5 6.8L8.4 4.1l2.1 1.4L12 3.2l1.5 2.3 2.1-1.4-1.1 2.7" fill="#b91c1c" stroke="#991b1b" stroke-width="0.9" stroke-linejoin="round"/>
      <path d="M12 6.6c-4.3 0-7.4 3.1-7.4 7.3 0 3.9 3.1 6.9 7.4 6.9s7.4-3 7.4-6.9c0-4.2-3.1-7.3-7.4-7.3z" fill="#e11d48"/>
      <path d="M12 6.6c-4.3 0-7.4 3.1-7.4 7.3 0 3.9 3.1 6.9 7.4 6.9 1.6 0 3.1-.5 4.3-1.3-3.6.3-7.2-2-7.8-5.8-.5-3 .9-5.8 3.5-7.1z" fill="#be123c" opacity="0.45"/>
      <ellipse cx="9.2" cy="11.4" rx="1.4" ry="2.2" transform="rotate(-22 9.2 11.4)" fill="#fda4af" opacity="0.55"/>
      <circle cx="14.2" cy="14.1" r="1.05" fill="#fff1f2"/>
      <circle cx="12.2" cy="15.8" r="0.95" fill="#fecdd3"/>
      <circle cx="15.1" cy="16.2" r="0.85" fill="#fde68a"/>
    </svg>`;
  }

  // طراحی وکتور اختصاصی انار شب یلدا (شفاف و مناسب چاپ PDF)
  function renderYaldaPomegranateSvg(className = 'yalda-art-svg') {
    return `<svg class="${className}" viewBox="0 0 56 56" fill="none" aria-hidden="true">
      <!-- ستاره‌ها و درخشش طلایی ظریف اطراف انار -->
      <path d="M9 11l1.1 2.5 2.5 1.1-2.5 1.1L9 18.2l-1.1-2.5-2.5-1.1 2.5-1.1z" fill="#d97706" opacity="0.85"/>
      <circle cx="48" cy="14" r="1.6" fill="#d97706" opacity="0.75"/>
      <circle cx="11" cy="44" r="1.4" fill="#be123c" opacity="0.65"/>
      <!-- برگ زمردی ظریف -->
      <path d="M31.5 12.8c3.6-4.2 9.2-5 12.8-2.6-2 4.3-6.5 6.4-11.4 5.4" fill="#059669"/>
      <path d="M32.2 13.7c3.3-1.4 6.6-2.4 10.2-2.7" stroke="#064e3b" stroke-width="0.9" stroke-linecap="round" opacity="0.6"/>
      <!-- تاج انار -->
      <path d="M22.2 15.6l-2.3-5.8 4.4 2.8 3.7-4.4 3.7 4.4 4.4-2.8-2.3 5.8z" fill="#9f1239" stroke="#881337" stroke-width="1" stroke-linejoin="round"/>
      <!-- بدنه اصلی انار -->
      <path d="M28 14.5c-9.8 0-16.8 6.8-16.8 16.4 0 9.1 6.8 16.1 16.8 16.1s16.8-7 16.8-16.1c0-9.6-7-16.4-16.8-16.4z" fill="#be123c"/>
      <path d="M28 14.5c-9.8 0-16.8 6.8-16.8 16.4 0 9.1 6.8 16.1 16.8 16.1 2.8 0 5.4-.6 7.7-1.6-7.6.1-14.4-5.2-15.4-13.2-.9-7 2.2-13.6 7.7-17.7z" fill="#9f1239" opacity="0.5"/>
      <!-- درخشش لطیف روی پوسته -->
      <path d="M18.6 22.8c-2 2.8-2.6 6.4-1.5 9.8" stroke="#fda4af" stroke-width="2.2" stroke-linecap="round" opacity="0.55"/>
      <!-- برش یاقوتی نمایش‌دهنده دانه‌های انار -->
      <path d="M27.6 26.2c5.4-1 11.4 1.6 13.1 7.2 1.2 4-1.2 8.7-5.6 10.6-4.4 1.9-9.7.3-11.7-3.8-1.9-4 .1-13.2 4.2-14z" fill="#fff5f5" stroke="#9f1239" stroke-width="1.2"/>
      <!-- دانه‌های یاقوتی انار -->
      <circle cx="29.4" cy="30.4" r="2.1" fill="#be123c"/>
      <circle cx="33.8" cy="30.8" r="2.2" fill="#e11d48"/>
      <circle cx="37.6" cy="33.4" r="2" fill="#be123c"/>
      <circle cx="27.4" cy="34.6" r="2.1" fill="#e11d48"/>
      <circle cx="31.8" cy="35.1" r="2.3" fill="#9f1239"/>
      <circle cx="35.8" cy="37.6" r="2.1" fill="#e11d48"/>
      <circle cx="29.3" cy="39.2" r="2" fill="#be123c"/>
      <circle cx="33.2" cy="40.6" r="1.8" fill="#9f1239"/>
      <!-- برق ریز روی دانه‌ها -->
      <circle cx="28.8" cy="29.8" r="0.55" fill="#ffe4e6"/>
      <circle cx="33.3" cy="30.2" r="0.6" fill="#ffe4e6"/>
      <circle cx="31.2" cy="34.5" r="0.6" fill="#ffe4e6"/>
      <circle cx="35.3" cy="37" r="0.55" fill="#ffe4e6"/>
      <!-- دانه‌های پراکنده کنار انار -->
      <circle cx="46.8" cy="43.2" r="2.1" fill="#be123c"/>
      <circle cx="46.2" cy="42.6" r="0.55" fill="#ffe4e6"/>
      <circle cx="42.4" cy="47.2" r="1.6" fill="#e11d48"/>
    </svg>`;
  }

  // طراحی وکتور اختصاصی قاچ هندوانه شب یلدا همراه با هلال ماه و ستاره‌ها
  function renderYaldaWatermelonSvg(className = 'yalda-art-svg') {
    return `<svg class="${className}" viewBox="0 0 56 56" fill="none" aria-hidden="true">
      <!-- هلال ماه طلایی و ستاره شب یلدا -->
      <path d="M43.5 9.2a6 6 0 1 0 6.8 8.2 4.8 4.8 0 1 1-6.8-8.2z" fill="#d97706" opacity="0.9"/>
      <path d="M12.5 11.5l1 2.2 2.2 1-2.2 1-1 2.2-1-2.2-2.2-1 2.2-1z" fill="#d97706" opacity="0.82"/>
      <circle cx="46.5" cy="44.5" r="1.5" fill="#059669" opacity="0.7"/>
      <!-- قاچ هندوانه -->
      <g transform="rotate(-14 27 31)">
        <!-- پوست سبز زمردی بیرونی -->
        <path d="M7.5 29.5c3.5 12.2 14.5 18.8 26.8 15.6 6.8-1.8 11.9-6.2 14.5-12.1L28.2 17.4 7.5 29.5z" fill="#047857"/>
        <!-- نوار سبز روشن میانی -->
        <path d="M10.4 28.9c3.1 10.2 12.5 15.6 23 12.9 5.6-1.4 9.9-5 12.2-9.8L28.2 18.7 10.4 28.9z" fill="#d1fae5"/>
        <!-- گوشت یاقوتی شاداب هندوانه -->
        <path d="M12.6 28.4c2.8 8.6 10.8 13.1 19.9 10.8 4.7-1.2 8.3-4.1 10.4-8L28.2 19.6 12.6 28.4z" fill="#e11d48"/>
        <path d="M15.4 27.9c2.2 6.5 8.5 9.9 15.7 8.1 3.7-1 6.6-3.1 8.4-6.1L28.2 21.1 15.4 27.9z" fill="#f43f5e" opacity="0.5"/>
        <!-- تخمه‌های هندوانه -->
        <ellipse cx="22.5" cy="29.8" rx="1.15" ry="1.9" transform="rotate(24 22.5 29.8)" fill="#270912"/>
        <ellipse cx="27.8" cy="27.4" rx="1.1" ry="1.85" transform="rotate(6 27.8 27.4)" fill="#270912"/>
        <ellipse cx="33.1" cy="29.4" rx="1.15" ry="1.9" transform="rotate(-18 33.1 29.4)" fill="#270912"/>
        <ellipse cx="25.5" cy="34.2" rx="1.1" ry="1.8" transform="rotate(14 25.5 34.2)" fill="#270912"/>
        <ellipse cx="31.2" cy="34.1" rx="1.1" ry="1.8" transform="rotate(-12 31.2 34.1)" fill="#270912"/>
        <!-- برق لطیف -->
        <path d="M18.2 26.8l6.2-3.5" stroke="#ffe4e6" stroke-width="1.3" stroke-linecap="round" opacity="0.6"/>
      </g>
    </svg>`;
  }

  // تزئین ستاره کوچک برای قاب متن تبریک
  function renderYaldaStarGlyphHtml() {
    return '<svg class="yalda-title-star" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M6 0.8l1.2 3.5L10.7 6 7.2 7.2 6 10.7 4.8 7.2 1.3 6l3.5-1.7z" fill="#d97706"/></svg>';
  }

  function renderPlannerYaldaPreviewBannerHtml({ span = 1, rowCount = 6, isDense = false, planner = null, themeName = 'navy' } = {}) {
    const msg = getPlannerYaldaMessage(planner);
    const safeTitle = sanitizeHtml(toPersianDigits(msg.title));
    const safeSubtitle = msg.subtitle ? sanitizeHtml(toPersianDigits(msg.subtitle)) : '';
    const spanClass = span >= 3 ? 'yalda-span-wide' : (span === 2 ? 'yalda-span-medium' : 'yalda-span-single');
    const denseClass = isDense ? 'yalda-dense' : '';
    const themeClass = `yalda-theme-${normalizeThemeName(themeName)}`;

    const titleSizeClass = span >= 4
      ? (isDense ? 'text-[13.5px] leading-snug' : 'text-[15.5px] leading-snug')
      : span === 3
        ? (isDense ? 'text-[12.5px] leading-snug' : 'text-[14.5px] leading-snug')
        : span === 2
          ? (isDense ? 'text-[11.5px] leading-snug' : 'text-[13px] leading-snug')
          : (rowCount >= 9 ? 'text-[10px] leading-tight' : 'text-[11px] leading-tight');

    const subtitleSizeClass = span >= 4
      ? (isDense ? 'text-[10.5px] leading-snug' : 'text-[11.5px] leading-snug')
      : span === 3
        ? (isDense ? 'text-[10px] leading-snug' : 'text-[11px] leading-snug')
        : span === 2
          ? (isDense ? 'text-[9.5px] leading-tight' : 'text-[10px] leading-tight')
          : (rowCount >= 9 ? 'text-[8.5px] leading-tight' : 'text-[9.2px] leading-tight');

    if (span === 1) {
      return `
        <div class="planner-yalda-banner ${spanClass} ${denseClass} ${themeClass} rounded-lg">
          <span class="yalda-ribbon-top" aria-hidden="true"></span>
          <div class="yalda-single-icons" aria-hidden="true">
            ${renderYaldaPomegranateSvg('yalda-art-mini')}
            ${renderYaldaWatermelonSvg('yalda-art-mini')}
          </div>
          <div class="yalda-copy-wrap">
            <div class="yalda-title font-peyda ${titleSizeClass}">${safeTitle}</div>
            ${safeSubtitle ? `<div class="yalda-subtitle ${subtitleSizeClass}">${safeSubtitle}</div>` : ''}
          </div>
        </div>
      `;
    }

    return `
      <div class="planner-yalda-banner ${spanClass} ${denseClass} ${themeClass} rounded-lg">
        <span class="yalda-ribbon-top" aria-hidden="true"></span>
        <span class="yalda-corner-dot yalda-corner-tr" aria-hidden="true"></span>
        <span class="yalda-corner-dot yalda-corner-tl" aria-hidden="true"></span>
        <span class="yalda-corner-dot yalda-corner-br" aria-hidden="true"></span>
        <span class="yalda-corner-dot yalda-corner-bl" aria-hidden="true"></span>
        <div class="yalda-art-side yalda-art-right" aria-hidden="true">
          ${renderYaldaPomegranateSvg('yalda-art-svg')}
        </div>
        <div class="yalda-copy-wrap">
          <div class="yalda-title-row">
            ${renderYaldaStarGlyphHtml()}
            <span class="yalda-title font-peyda ${titleSizeClass}">${safeTitle}</span>
            ${renderYaldaStarGlyphHtml()}
          </div>
          ${safeSubtitle ? `
            <span class="yalda-divider" aria-hidden="true"></span>
            <div class="yalda-subtitle ${subtitleSizeClass}">${safeSubtitle}</div>
          ` : ''}
        </div>
        <div class="yalda-art-side yalda-art-left" aria-hidden="true">
          ${renderYaldaWatermelonSvg('yalda-art-svg')}
        </div>
      </div>
    `;
  }
