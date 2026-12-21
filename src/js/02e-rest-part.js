  // ==========================================
  // پارت استراحت و رجیستری مشترک پارت‌های ویژه
  // ==========================================
  const REST_DEFAULT_TITLE = 'استراحت';
  const REST_DEFAULT_SUBTITLE = 'تجدید قوا و بازیابی انرژی';

  const REST_MESSAGE_PRESETS = Object.freeze([
    Object.freeze({
      id: 'simple',
      label: 'ساده',
      title: REST_DEFAULT_TITLE,
      subtitle: REST_DEFAULT_SUBTITLE,
    }),
    Object.freeze({
      id: 'motivating',
      label: 'انگیزشی',
      title: 'زمان استراحت و تجدید قوا',
      subtitle: 'کمی نفس بکش و با انرژی تازه برگرد؛ ذهن آرام، بازدهی بیشتر',
    }),
    Object.freeze({
      id: 'leisure',
      label: 'تفریحی',
      title: 'وقت آزاد و تفریح',
      subtitle: 'بدون استرس از این زمان لذت ببر؛ خسته نباشی!',
    }),
  ]);

  function isPlannerCellRest(cell) {
    return Boolean(cell && typeof cell === 'object' && cell.rest === true);
  }

  function getPlannerCellSpecialType(cell) {
    if (isPlannerCellRest(cell)) return 'rest';
    return null;
  }

  function isPlannerCellSpecial(cell) {
    return getPlannerCellSpecialType(cell) !== null;
  }

  function getPlannerDaySegments(dayKey, planner, rowCountOverride) {
    const rowCount = rowCountOverride || (planner && planner.rowCount) || 6;
    const blocks = (planner && Array.isArray(planner.blocks)) ? planner.blocks : [];
    const segments = [];
    let r = 0;
    while (r < rowCount) {
      const item = blocks[r] && blocks[r][dayKey];
      const specialType = getPlannerCellSpecialType(item);
      if (specialType) {
        const startRow = r;
        while (r < rowCount && getPlannerCellSpecialType(blocks[r] && blocks[r][dayKey]) === specialType) {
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

  function getPlannerRestMessage(planner) {
    const hasCustomTitle = Boolean(planner && typeof planner.restTitle === 'string');
    const hasCustomSubtitle = Boolean(planner && typeof planner.restSubtitle === 'string');
    const rawTitle = hasCustomTitle ? planner.restTitle.trim() : REST_DEFAULT_TITLE;
    const rawSubtitle = hasCustomSubtitle ? planner.restSubtitle.trim() : REST_DEFAULT_SUBTITLE;

    return {
      title: rawTitle || REST_DEFAULT_TITLE,
      subtitle: rawSubtitle,
    };
  }

  function countActiveRestParts(planner) {
    if (!planner || !Array.isArray(planner.blocks)) return 0;
    const rowCount = planner.rowCount || 6;
    const orderedDays = getOrderedDays(planner.startDay || 'sat', planner.dayCount || 7);
    let count = 0;
    for (let d = 0; d < orderedDays.length; d++) {
      const dayKey = orderedDays[d].key;
      for (let r = 0; r < rowCount; r++) {
        const block = planner.blocks[r];
        if (block && getPlannerCellSpecialType(block[dayKey]) === 'rest') {
          count++;
        }
      }
    }
    return count;
  }

  // آیکون فنجان مینیمال وکتور برای دکمه‌های رابط کاربری (سازگار با پس‌زمینه روشن و تیره)
  function renderRestMiniIconSvg(className = 'w-4 h-4') {
    return `<svg class="${className}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M8.8 6c0-1 .8-1.5.8-2.5M12.6 6c0-1 .8-1.5.8-2.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0.72"/>
      <path d="M5.2 8.8h10.8v4.8a5.4 5.4 0 0 1-5.4 5.4h0a5.4 5.4 0 0 1-5.4-5.4V8.8z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>
      <path d="M16 10.3h1.6a2.25 2.25 0 1 1 0 4.5H16" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M5.2 21h10.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0.65"/>
    </svg>`;
  }

  // طراحی وکتور مینیمال و گرم فنجان قهوه قهوه‌ای (مناسب چاپ PDF)
  function renderRestTeaCupSvg(className = 'rest-art-svg') {
    return `<svg class="${className}" viewBox="0 0 56 56" fill="none" aria-hidden="true">
      <circle cx="28" cy="29" r="21" fill="#efe6da" opacity="0.82"/>
      <path d="M12.8 15.2l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z" fill="#c89a4b" opacity="0.88"/>
      <circle cx="43.5" cy="17.2" r="1.4" fill="#9c6644" opacity="0.52"/>
      <!-- بخار لطیف گرم -->
      <path d="M22.2 18.4c-1-1.6.7-3.1.7-4.8 0-1-.5-1.8-1-2.4" stroke="#9c6644" stroke-width="1.45" stroke-linecap="round" opacity="0.72"/>
      <path d="M26.8 17.3c-1.1-1.8.8-3.5.8-5.2 0-1.1-.6-2-1.1-2.7" stroke="#c89a4b" stroke-width="1.5" stroke-linecap="round" opacity="0.82"/>
      <path d="M31.4 18.5c-.9-1.5.6-3 .6-4.5 0-.9-.5-1.6-.9-2.2" stroke="#9c6644" stroke-width="1.35" stroke-linecap="round" opacity="0.6"/>
      <!-- سایه ملایم زیر فنجان -->
      <ellipse cx="26.5" cy="43.8" rx="13.5" ry="2.1" fill="#cbb39a" opacity="0.68"/>
      <!-- دسته فنجان قهوه‌ای -->
      <path d="M36.8 25.2h2.7a4.1 4.1 0 0 1 0 8.2h-2.7" stroke="#5b331d" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- بدنه سرامیکی قهوه‌ای گرم فنجان -->
      <path d="M16 22.8h20.8v9.5c0 5.7-4.7 10.4-10.4 10.4S16 38 16 32.3v-9.5z" fill="#7c4a2d" stroke="#4a2816" stroke-width="1.55" stroke-linejoin="round"/>
      <path d="M32 23.6v8.7c0 4.4-2.9 8.2-7 9.4 4.8-.2 8.7-4.2 8.7-9.4v-8.7H32z" fill="#5b331d" opacity="0.6"/>
      <path d="M18.9 26.8v5.1c0 2.5 1.1 4.7 2.8 6.2" stroke="#c99b76" stroke-width="1.45" stroke-linecap="round" opacity="0.5"/>
      <!-- لبه و کف خامه‌ای قهوه -->
      <rect x="17.4" y="23.6" width="18" height="2.3" rx="1.15" fill="#f2dfc4" opacity="0.88"/>
      <rect x="19" y="24.2" width="14.8" height="1.1" rx="0.55" fill="#d4a373" opacity="0.75"/>
      <!-- نقش برگ ظریف کرم‌رنگ روی بدنه فنجان -->
      <path d="M26.4 36.2c-2.5-1.3-3.6-3.9-2.4-6.3 2.7.5 4.6 2.3 4.8 5-.6.8-1.4 1.2-2.4 1.3z" fill="#f7ead9" opacity="0.9"/>
      <path d="M26.4 36.2c.1-2-.6-3.8-1.7-5.2" stroke="#7c4a2d" stroke-width="0.9" stroke-linecap="round" opacity="0.75"/>
    </svg>`;
  }

  // طراحی وکتور مینیمال شاخه برگ اکالیپتوس آرامش‌بخش (مناسب چاپ PDF)
  function renderRestBotanicalSvg(className = 'rest-art-svg') {
    return `<svg class="${className}" viewBox="0 0 56 56" fill="none" aria-hidden="true">
      <circle cx="28" cy="29" r="21" fill="#f1ebdd" opacity="0.82"/>
      <path d="M15.2 14.2l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z" fill="#c89a4b" opacity="0.86"/>
      <circle cx="41.5" cy="40.2" r="1.5" fill="#c89a4b" opacity="0.58"/>
      <!-- ساقه منحنی لطیف -->
      <path d="M17.4 43.4c4.5-7.6 10.6-16.6 19.6-26.6" stroke="#245c54" stroke-width="1.6" stroke-linecap="round"/>
      <!-- برگ‌های متوازن و آرام -->
      <path d="M36.4 17.5c1.2-4.8 5.2-7.8 9.2-7.3.2 4.3-2.6 8.4-7.6 9z" fill="#5d9a8b"/>
      <path d="M37.2 17.4c2.2-2.4 4.5-4.4 7-6" stroke="#ffffff" stroke-width="0.85" stroke-linecap="round" opacity="0.68"/>
      <path d="M30.4 24.4c-1.5-4.8-5.2-8.1-9.5-8.3.1 4.5 3 8.7 8.2 9.6z" fill="#8bbdb0"/>
      <path d="M29.4 24.1c-2.2-2.4-4.5-4.6-7.1-6.5" stroke="#ffffff" stroke-width="0.85" stroke-linecap="round" opacity="0.68"/>
      <path d="M31.2 25.8c4.6-2.1 9.5-1.2 12.1 1.8-3.2 3.4-8 3.9-11.7 1.1z" fill="#73ae9f"/>
      <path d="M32.2 26.8c3.2-.2 6.2.1 9.3.9" stroke="#ffffff" stroke-width="0.85" stroke-linecap="round" opacity="0.62"/>
      <path d="M24.2 33.4c-4.7-2.4-9.4-1.4-11.7 1.5 3.1 3.3 7.7 3.8 11.3 1.2z" fill="#5d9a8b"/>
      <path d="M23.1 34.4c-3-.2-5.9 0-8.6.7" stroke="#ffffff" stroke-width="0.85" stroke-linecap="round" opacity="0.62"/>
      <path d="M25.2 35.1c3.9-1.2 7.9 0 9.8 2.9-3 2.5-6.9 2.5-9.7-.2z" fill="#9bc7bb"/>
    </svg>`;
  }

  // تزئین ظریف کنار عنوان پارت استراحت
  function renderRestAccentGlyphHtml() {
    return '<svg class="rest-title-glyph" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M6 1.2l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" fill="#c89a4b"/></svg>';
  }

  function renderPlannerRestPreviewBannerHtml({ span = 1, rowCount = 6, isDense = false, planner = null, themeName = 'navy' } = {}) {
    const msg = getPlannerRestMessage(planner);
    const safeTitle = sanitizeHtml(toPersianDigits(msg.title));
    const safeSubtitle = msg.subtitle ? sanitizeHtml(toPersianDigits(msg.subtitle)) : '';
    const spanClass = span >= 3 ? 'rest-span-wide' : (span === 2 ? 'rest-span-medium' : 'rest-span-single');
    const denseClass = isDense ? 'rest-dense' : '';
    const themeClass = `rest-theme-${normalizeThemeName(themeName)}`;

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
        <div class="planner-rest-banner ${spanClass} ${denseClass} ${themeClass} rounded-lg">
          <span class="rest-ribbon-top" aria-hidden="true"></span>
          <div class="rest-single-badge" aria-hidden="true">
            ${renderRestMiniIconSvg('rest-art-mini')}
          </div>
          <div class="rest-copy-wrap">
            <div class="rest-title font-peyda ${titleSizeClass}">${safeTitle}</div>
            ${safeSubtitle ? `<div class="rest-subtitle ${subtitleSizeClass}">${safeSubtitle}</div>` : ''}
          </div>
        </div>
      `;
    }

    return `
      <div class="planner-rest-banner ${spanClass} ${denseClass} ${themeClass} rounded-lg">
        <span class="rest-ribbon-top" aria-hidden="true"></span>
        <div class="rest-art-side rest-art-right" aria-hidden="true">
          ${renderRestTeaCupSvg('rest-art-svg')}
        </div>
        <div class="rest-copy-wrap">
          <div class="rest-title-row">
            ${renderRestAccentGlyphHtml()}
            <span class="rest-title font-peyda ${titleSizeClass}">${safeTitle}</span>
            ${renderRestAccentGlyphHtml()}
          </div>
          ${safeSubtitle ? `
            <span class="rest-divider" aria-hidden="true"></span>
            <div class="rest-subtitle ${subtitleSizeClass}">${safeSubtitle}</div>
          ` : ''}
        </div>
        <div class="rest-art-side rest-art-left" aria-hidden="true">
          ${renderRestBotanicalSvg('rest-art-svg')}
        </div>
      </div>
    `;
  }

  // رجیستری مشترک پارت‌های ویژه (پارت استراحت دائمی + آماده برای پارت‌های مناسبتی آینده)
  const SPECIAL_PLANNER_PART_TYPES = Object.freeze(['rest']);

  const SPECIAL_PLANNER_PARTS = Object.freeze({
    rest: Object.freeze({
      type: 'rest',
      enabledInToolbar: true,
      seasonal: false,
      label: 'پارت استراحت',
      shortLabel: 'استراحت',
      titleField: 'restTitle',
      subtitleField: 'restSubtitle',
      presets: REST_MESSAGE_PRESETS,
      isCell: isPlannerCellRest,
      getMessage: getPlannerRestMessage,
      countActive: countActiveRestParts,
      renderMiniIconSvg: renderRestMiniIconSvg,
      renderPreviewBannerHtml: renderPlannerRestPreviewBannerHtml,
    }),
  });

  function getSpecialPartConfig(type) {
    return (type && SPECIAL_PLANNER_PARTS[type]) || null;
  }

  function isSpecialPartEnabledInToolbar(type) {
    const cfg = getSpecialPartConfig(type);
    return Boolean(cfg && cfg.enabledInToolbar !== false);
  }

  function getPlannerSpecialPartMessage(type, planner) {
    const cfg = getSpecialPartConfig(type);
    if (!cfg) return { title: '', subtitle: '' };
    return cfg.getMessage(planner);
  }

  function countActiveSpecialParts(type, planner) {
    const cfg = getSpecialPartConfig(type);
    if (!cfg) return 0;
    return cfg.countActive(planner);
  }
