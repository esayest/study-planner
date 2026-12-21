
  // اندازه‌گیری بلادرنگ ارتفاع بصری ویوپورت جهت جلوگیری از برش صفحه توسط نوار آدرس پایینی مرورگرهای موبایل
  let lastAppViewportHeight = 0;
  let lastAppOffsetTop = 0;
  let lastWrittenAppHeight = -1;
  let lastWrittenAppOffsetTop = -1;
  let viewportScrollRafId = null;
  let lastMobileViewportWidth = 0;
  let maxMobileViewportHeight = 0;
  let mobileKeyboardOpen = false;
  let isMobileHeaderMenuOpen = false;
  let ensureFieldVisibleTimer = null;
  let keyboardFocusOutTimer = null;

  function isMobileLayout() {
    return typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024;
  }

  function isEditableField(el) {
    if (!el || !el.tagName) return false;
    if (el.isContentEditable || (typeof el.getAttribute === 'function' && el.getAttribute('contenteditable') === 'true')) {
      return true;
    }
    const tag = el.tagName.toUpperCase();
    if (tag === 'TEXTAREA') return true;
    if (tag !== 'INPUT') return false;
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    return type !== 'checkbox' && type !== 'radio' && type !== 'file' && type !== 'button' &&
      type !== 'submit' && type !== 'reset' && type !== 'range' && type !== 'hidden' && type !== 'image';
  }

  function setMobileHeaderMenuOpen(open) {
    if (typeof document === 'undefined') return;
    const next = Boolean(open);
    isMobileHeaderMenuOpen = next;
    const panel = document.getElementById('mobile-header-menu-panel');
    const btn = document.getElementById('btn-mobile-header-menu');
    if (panel) panel.classList.toggle('hidden', !next);
    if (btn) btn.setAttribute('aria-expanded', next ? 'true' : 'false');
  }

  // اطمینان از اینکه فیلد فعال پس از باز شدن کیبورد داخل ناحیه اسکرول فرم دیده می‌شود
  function ensureFocusedFieldVisible() {
    if (typeof document === 'undefined' || !isMobileLayout()) return;
    if (document.body && document.body.classList.contains('is-printing')) return;
    const field = document.activeElement;
    if (!isEditableField(field)) return;
    const editorPanel = typeof field.closest === 'function' ? field.closest('#editor-content-panel') : null;
    const editorScrollBody = editorPanel ? document.getElementById('editor-scroll-body') : null;
    const scrollPanel = typeof field.closest === 'function'
      ? (
          (editorScrollBody && editorScrollBody.scrollHeight > editorScrollBody.clientHeight ? editorScrollBody : null) ||
          editorPanel ||
          field.closest('#auth-login-overlay') ||
          field.closest('#admin-create-counselor-panel') ||
          field.closest('#students-modal-list') ||
          field.closest('#admin-counselors-list')
        )
      : null;
    if (!scrollPanel || scrollPanel.scrollHeight <= scrollPanel.clientHeight) return;
    const vv = window.visualViewport;
    const vvOffsetTop = vv && typeof vv.offsetTop === 'number' ? Math.max(0, vv.offsetTop) : 0;
    const vvHeight = vv && typeof vv.height === 'number' ? vv.height : window.innerHeight;
    const panelRect = scrollPanel.getBoundingClientRect();
    const fieldRect = field.getBoundingClientRect();
    const visibleTop = Math.max(panelRect.top, vvOffsetTop);
    const visibleBottom = Math.min(panelRect.bottom, vvOffsetTop + vvHeight);
    const margin = 16;
    let nextScrollTop = scrollPanel.scrollTop;
    if (fieldRect.top < visibleTop + margin) {
      nextScrollTop += fieldRect.top - (visibleTop + margin);
    } else if (fieldRect.bottom > visibleBottom - margin) {
      const delta = fieldRect.bottom - (visibleBottom - margin);
      const maxDelta = Math.max(0, fieldRect.top - (visibleTop + margin));
      nextScrollTop += Math.min(delta, maxDelta);
    }
    const clampedScrollTop = Math.max(0, Math.round(nextScrollTop));
    if (clampedScrollTop !== scrollPanel.scrollTop) {
      scrollPanel.scrollTop = clampedScrollTop;
    }
  }

  function scheduleEnsureFocusedFieldVisible(delay = 260) {
    if (typeof window === 'undefined' || typeof window.setTimeout !== 'function') return;
    if (ensureFieldVisibleTimer) window.clearTimeout(ensureFieldVisibleTimer);
    ensureFieldVisibleTimer = window.setTimeout(() => {
      ensureFieldVisibleTimer = null;
      ensureFocusedFieldVisible();
    }, delay);
  }

  const maxMobileViewportHeightByOrientation = { portrait: 0, landscape: 0 };

  function getMobileOrientationKey(currentWidth, layoutHeight) {
    try {
      const orientType = window.screen && window.screen.orientation && typeof window.screen.orientation.type === 'string'
        ? window.screen.orientation.type
        : '';
      if (orientType.startsWith('landscape')) return 'landscape';
      if (orientType.startsWith('portrait')) return 'portrait';
      if (typeof window.orientation === 'number') {
        return Math.abs(window.orientation) === 90 ? 'landscape' : 'portrait';
      }
      if (typeof window.matchMedia === 'function') {
        return window.matchMedia('(orientation: landscape)').matches ? 'landscape' : 'portrait';
      }
    } catch (e) {}
    return currentWidth > layoutHeight ? 'landscape' : 'portrait';
  }

  function getFallbackOrientationHeight(orientationKey) {
    try {
      const scr = window.screen;
      if (!scr) return 0;
      const w = Number(scr.availWidth || scr.width) || 0;
      const h = Number(scr.availHeight || scr.height) || 0;
      if (w <= 0 || h <= 0) return 0;
      const shortSide = Math.min(w, h);
      const longSide = Math.max(w, h);
      return orientationKey === 'landscape'
        ? Math.max(0, shortSide - 56)
        : Math.max(0, longSide - 100);
    } catch (e) {
      return 0;
    }
  }

  // تشخیص باز بودن کیبورد مجازی موبایل (تفاوت ارتفاع بصری با ارتفاع چیدمان)
  function syncMobileKeyboardState() {
    if (typeof document === 'undefined' || !document.body) return;
    const vv = window.visualViewport;
    const layoutHeight = typeof window.innerHeight === 'number' ? window.innerHeight : 0;
    const currentWidth = typeof window.innerWidth === 'number' ? window.innerWidth : 0;
    const visualHeight = vv && typeof vv.height === 'number' ? vv.height : layoutHeight;
    const orientationKey = getMobileOrientationKey(currentWidth, layoutHeight);
    if (lastMobileViewportWidth > 0 && Math.abs(currentWidth - lastMobileViewportWidth) > 40) {
      maxMobileViewportHeight = maxMobileViewportHeightByOrientation[orientationKey] || 0;
    }
    lastMobileViewportWidth = currentWidth;
    const editableFocused = isEditableField(document.activeElement);
    if (isMobileLayout() && !editableFocused) {
      const candidateHeight = Math.max(layoutHeight, visualHeight);
      if (candidateHeight > maxMobileViewportHeight) {
        maxMobileViewportHeight = candidateHeight;
      }
      if (candidateHeight > maxMobileViewportHeightByOrientation[orientationKey]) {
        maxMobileViewportHeightByOrientation[orientationKey] = candidateHeight;
      }
    }
    const rememberedHeight = Math.max(
      maxMobileViewportHeight,
      maxMobileViewportHeightByOrientation[orientationKey] || 0
    );
    const fallbackHeight = (rememberedHeight === 0 && editableFocused)
      ? getFallbackOrientationHeight(orientationKey)
      : 0;
    const referenceHeight = Math.max(layoutHeight, rememberedHeight, fallbackHeight);
    const keyboardOpen = isMobileLayout() &&
      editableFocused &&
      (referenceHeight - visualHeight) > 120;
    if (keyboardOpen !== mobileKeyboardOpen) {
      mobileKeyboardOpen = keyboardOpen;
      document.body.classList.toggle('keyboard-open', keyboardOpen);
      if (keyboardOpen) {
        setMobileHeaderMenuOpen(false);
        scheduleEnsureFocusedFieldVisible(60);
      }
    }
  }

  function updateAppViewportHeight() {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    const vh = (vv && typeof vv.height === 'number')
      ? Math.round(vv.height)
      : window.innerHeight;
    const offsetTop = (vv && typeof vv.offsetTop === 'number')
      ? Math.max(0, Math.round(vv.offsetTop))
      : 0;
    if (typeof document !== 'undefined' && document.documentElement) {
      if (vh > 0 && vh !== lastWrittenAppHeight) {
        lastWrittenAppHeight = vh;
        document.documentElement.style.setProperty('--app-height', `${vh}px`);
      }
      if (offsetTop !== lastWrittenAppOffsetTop) {
        lastWrittenAppOffsetTop = offsetTop;
        document.documentElement.style.setProperty('--app-offset-top', `${offsetTop}px`);
      }
      if (
        isMobileLayout() &&
        !(document.body && document.body.classList.contains('is-printing')) &&
        (window.scrollY !== 0 || window.scrollX !== 0 ||
          document.documentElement.scrollTop !== 0 || document.documentElement.scrollLeft !== 0)
      ) {
        window.scrollTo(0, 0);
      }
      const previousHeight = lastAppViewportHeight;
      const previousOffsetTop = lastAppOffsetTop;
      if (Math.abs(vh - previousHeight) > 2) {
        lastAppViewportHeight = vh;
      }
      if (Math.abs(offsetTop - previousOffsetTop) > 2) {
        lastAppOffsetTop = offsetTop;
      }
      syncMobileKeyboardState();
      // فقط هنگام کوچک شدن محسوس ویوپورت یا جابجایی ناشی از کیبورد اسکرول اصلاح می‌شود
      if (
        (previousHeight > 0 && (previousHeight - vh) > 120) ||
        (offsetTop > 0 && Math.abs(offsetTop - previousOffsetTop) > 2 && isEditableField(document.activeElement))
      ) {
        scheduleEnsureFocusedFieldVisible(220);
      }
    }
  }

  function handleEditableFocusIn(event) {
    if (!isMobileLayout() || !isEditableField(event.target)) return;
    setMobileHeaderMenuOpen(false);
    if (keyboardFocusOutTimer) {
      window.clearTimeout(keyboardFocusOutTimer);
      keyboardFocusOutTimer = null;
    }
    updateAppViewportHeight();
    scheduleEnsureFocusedFieldVisible(280);
  }

  function handleEditableFocusOut(event) {
    if (!isEditableField(event.target)) return;
    if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
      if (keyboardFocusOutTimer) window.clearTimeout(keyboardFocusOutTimer);
      keyboardFocusOutTimer = window.setTimeout(() => {
        keyboardFocusOutTimer = null;
        updateAppViewportHeight();
      }, 180);
    }
  }

  updateAppViewportHeight();
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const scheduleViewportUpdate = () => {
      if (typeof requestAnimationFrame === 'function') {
        if (viewportScrollRafId !== null) return;
        viewportScrollRafId = requestAnimationFrame(() => {
          viewportScrollRafId = null;
          updateAppViewportHeight();
        });
      } else {
        updateAppViewportHeight();
      }
    };
    window.addEventListener('resize', scheduleViewportUpdate, { passive: true });
    window.addEventListener('orientationchange', () => {
      maxMobileViewportHeight = 0;
      updateAppViewportHeight();
      setTimeout(updateAppViewportHeight, 120);
      setTimeout(updateAppViewportHeight, 300);
    }, { passive: true });
    if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
      window.visualViewport.addEventListener('resize', scheduleViewportUpdate, { passive: true });
      window.visualViewport.addEventListener('scroll', scheduleViewportUpdate, { passive: true });
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('focusin', handleEditableFocusIn, true);
      document.addEventListener('focusout', handleEditableFocusOut, true);
    }
  }

  // Disable DevTools shortcuts (F12, Ctrl+Shift+I/J/C, Ctrl+U)
  document.addEventListener('keydown', (e) => {
    const isModifier = e.ctrlKey || e.metaKey;
    const key = e.key;
    if (
      key === 'F12' ||
      (isModifier && e.shiftKey && (key === 'I' || key === 'i' || key === 'J' || key === 'j' || key === 'C' || key === 'c')) ||
      (isModifier && (key === 'u' || key === 'U'))
    ) {
      e.preventDefault();
    }
  });

  // ==========================================
  // ۱. آرم رسمی و اصلی آکادمی با رنگ‌های دقیق و شفافیت ۱۰۰٪
  // ==========================================
  function getOfficialLogoUri() {
    if (typeof document !== 'undefined') {
      const favicon = document.querySelector('link[rel="icon"]') || document.querySelector('link[rel~="icon"]');
      return (favicon && (favicon.getAttribute('href') || favicon.href)) || '';
    }
    return '';
  }
  // مسیر آرم تیره، آرم روشن و تصاویر جلد فصلی؛ نسخه استندالون در scripts/build.mjs به base64 تبدیل می‌شود.
  const DARK_LOGO_SRC = "assets/academy-logo-dark-transparent.png";
  const LIGHT_LOGO_SRC = "assets/academy-logo-transparent.png";
  const AUTUMN_COVER_BG_SRC = "assets/cover-autumn-bg.jpg";
  const WINTER_COVER_BG_SRC = "assets/cover-winter-bg.jpg";

  function normalizeThemeName(theme) {
    if (theme === 'pink') return 'pink';
    if (theme === 'autumn') return 'autumn';
    if (theme === 'winter') return 'winter';
    return 'navy';
  }

  const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  const LATIN_DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

  const HAS_CONVERTIBLE_TO_PERSIAN_RE = /[0-9\u0660-\u0669]/;
  const BARE_TO_PERSIAN_RE = /[0-9\u0660-\u0669]/g;
  const PERSIAN_SIMPLE_ENTITY_RE = /&#[0-9]+;|&#x[0-9a-fA-F]+;|&[a-zA-Z]+;|[0-9\u0660-\u0669]/g;
  const MAY_HAVE_ENTITY_OR_URL_RE = /[&@:/]|www\.|t\.me\//i;
  const PERSIAN_URL_ENTITY_RE = /(?:https?:\/\/|ftp:\/\/|www\.|t\.me\/)[^\s<>"'\u0060]+|\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b|&#[0-9]+;|&#x[0-9a-fA-F]+;|&[a-zA-Z]+;|[0-9\u0660-\u0669]/gi;
  const URL_TRAILING_PUNCT_RE = /^((?:https?:\/\/|ftp:\/\/|www\.|t\.me\/)[^\s<>"'\u0060]+?)([.,،؛!?)\]]+)$/i;
  const HAS_NON_LATIN_DIGITS_RE = /[\u06F0-\u06F9\u0660-\u0669]/;
  const NON_LATIN_DIGITS_RE = /[\u06F0-\u06F9\u0660-\u0669]/g;

  function digitCharToPersian(ch) {
    const code = ch.charCodeAt(0);
    if (code >= 48 && code <= 57) {
      return PERSIAN_DIGITS[code - 48];
    }
    if (code >= 1632 && code <= 1641) {
      return PERSIAN_DIGITS[code - 1632];
    }
    return ch;
  }

  function nonLatinDigitToLatin(ch) {
    const code = ch.charCodeAt(0);
    return LATIN_DIGITS[code >= 0x06F0 ? (code - 0x06F0) : (code - 0x0660)];
  }

  function toPersianDigits(input, preserveUrls = true) {
    if (input === null || input === undefined) return '';
    const str = String(input);
    if (!str || !HAS_CONVERTIBLE_TO_PERSIAN_RE.test(str)) return str;

    if (!preserveUrls) {
      if (str.indexOf('&') === -1) {
        return str.replace(BARE_TO_PERSIAN_RE, digitCharToPersian);
      }
      return str.replace(PERSIAN_SIMPLE_ENTITY_RE, (match) => {
        if (match.charCodeAt(0) === 38) return match;
        return digitCharToPersian(match);
      });
    }

    if (!MAY_HAVE_ENTITY_OR_URL_RE.test(str)) {
      return str.replace(BARE_TO_PERSIAN_RE, digitCharToPersian);
    }

    return str.replace(PERSIAN_URL_ENTITY_RE, (match) => {
      if (match.length > 1 || match.charCodeAt(0) === 38) {
        const urlTrailingMatch = URL_TRAILING_PUNCT_RE.exec(match);
        if (urlTrailingMatch) {
          const urlPart = urlTrailingMatch[1];
          const trailingPunct = urlTrailingMatch[2];
          return urlPart + toPersianDigits(trailingPunct, false);
        }
        return match;
      }
      return digitCharToPersian(match);
    });
  }

  function toLatinDigits(input) {
    if (input === null || input === undefined) return '';
    const str = String(input);
    if (!str || !HAS_NON_LATIN_DIGITS_RE.test(str)) return str;
    return str.replace(NON_LATIN_DIGITS_RE, nonLatinDigitToLatin);
  }

  // ==========================================
  // نگارش رسمی سامانه (Single Source of Truth)
  // ==========================================
  const APP_VERSION = '2.3.4';

  function updateAppVersionBadge() {
    if (typeof document !== 'undefined') {
      const badge = document.getElementById('app-version-badge') || document.querySelector('.app-version-badge');
      if (badge) {
        badge.textContent = toPersianDigits(APP_VERSION);
      }
    }
  }
  updateAppVersionBadge();

  function getStudentFullName(student) {
    if (!student) return '';
    if (student.fullName !== undefined && student.fullName !== null && String(student.fullName).trim()) {
      return String(student.fullName).trim();
    }
    const fName = (student.firstName !== undefined && student.firstName !== null) ? String(student.firstName) : '';
    const lName = (student.lastName !== undefined && student.lastName !== null) ? String(student.lastName) : '';
    return `${fName} ${lName}`.trim();
  }

  const PERSIAN_ORDINALS = {
    1: 'اول',
    2: 'دوم',
    3: 'سوم',
    4: 'چهارم',
    5: 'پنجم',
    6: 'ششم',
    7: 'هفتم',
    8: 'هشتم',
    9: 'نهم',
    10: 'دهم',
    11: 'یازدهم',
    12: 'دوازدهم',
    13: 'سیزدهم',
    14: 'چهاردهم',
    15: 'پانزدهم',
    16: 'شانزدهم',
    17: 'هفدهم',
    18: 'هجدهم',
    19: 'نوزدهم',
    20: 'بیستم',
    21: 'بیست و یکم',
    22: 'بیست و دوم',
    23: 'بیست و سوم',
    24: 'بیست و چهارم',
    25: 'بیست و پنجم',
    26: 'بیست و ششم',
    27: 'بیست و هفتم',
    28: 'بیست و هشتم',
    29: 'بیست و نهم',
    30: 'سی‌ام',
    31: 'سی و یکم',
    32: 'سی و دوم',
    33: 'سی و سوم',
    34: 'سی و چهارم',
    35: 'سی و پنجم',
    36: 'سی و ششم',
    37: 'سی و هفتم',
    38: 'سی و هشتم',
    39: 'سی و نهم',
    40: 'چهلم',
    41: 'چهل و یکم',
    42: 'چهل و دوم',
    43: 'چهل و سوم',
    44: 'چهل و چهارم',
    45: 'چهل و پنجم',
    46: 'چهل و ششم',
    47: 'چهل و هفتم',
    48: 'چهل و هشتم',
    49: 'چهل و نهم',
    50: 'پنجاهم',
    51: 'پنجاه و یکم',
    52: 'پنجاه و دوم',
  };

  function formatWeekDisplay(val) {
    if (val === null || val === undefined || String(val).trim() === '') {
      return 'هفته اول';
    }
    let cleanStr = String(val).trim();
    cleanStr = cleanStr.replace(/^(?:هفته(?:[\s\u200c]+|(?=[0-9۰-۹٠-٩])|$))+/, '').trim();
    if (!cleanStr) {
      return 'هفته اول';
    }
    const latin = toLatinDigits(cleanStr);
    if (/^\d+$/.test(latin)) {
      const num = parseInt(latin, 10);
      if (num > 0 && PERSIAN_ORDINALS[num]) {
        return 'هفته ' + PERSIAN_ORDINALS[num];
      }
      return 'هفته ' + toPersianDigits(num);
    }
    return 'هفته ' + toPersianDigits(cleanStr);
  }

  let cachedJalaliDateFormatter = undefined;
  let cachedAcademicYearFormatter = undefined;
  let cachedDefaultJalaliRangeDay = -1;
  let cachedDefaultJalaliRangeVal = '';
  let cachedDefaultAcademicYearDay = -1;
  let cachedDefaultAcademicYearVal = '';

  function formatJalaliDate(date = new Date()) {
    try {
      if (cachedJalaliDateFormatter === undefined) {
        cachedJalaliDateFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        });
      }
      if (cachedJalaliDateFormatter) {
        return cachedJalaliDateFormatter.format(date);
      }
    } catch (e) {
      cachedJalaliDateFormatter = null;
    }
    return toPersianDigits('۱۴۰۳/۰۸/۱۷');
  }

  function getDefaultJalaliRange() {
    const start = new Date();
    const dayStamp = start.getFullYear() * 10000 + (start.getMonth() + 1) * 100 + start.getDate();
    if (dayStamp === cachedDefaultJalaliRangeDay && cachedDefaultJalaliRangeVal) {
      return cachedDefaultJalaliRangeVal;
    }
    const end = new Date(start.getTime());
    end.setDate(start.getDate() + 6);
    cachedDefaultJalaliRangeVal = `${formatJalaliDate(start)} تا ${formatJalaliDate(end)}`;
    cachedDefaultJalaliRangeDay = dayStamp;
    return cachedDefaultJalaliRangeVal;
  }

  function getDefaultAcademicYear(date) {
    const useTodayCache = (date === undefined);
    const targetDate = useTodayCache ? new Date() : date;
    const dayStamp = useTodayCache
      ? (targetDate.getFullYear() * 10000 + (targetDate.getMonth() + 1) * 100 + targetDate.getDate())
      : -1;
    if (useTodayCache && dayStamp === cachedDefaultAcademicYearDay && cachedDefaultAcademicYearVal) {
      return cachedDefaultAcademicYearVal;
    }
    try {
      if (cachedAcademicYearFormatter === undefined) {
        cachedAcademicYearFormatter = new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', month: 'numeric' });
      }
      if (cachedAcademicYearFormatter) {
        const parts = cachedAcademicYearFormatter.formatToParts(targetDate);
        const yearPart = parts.find(p => p.type === 'year');
        const monthPart = parts.find(p => p.type === 'month');
        if (yearPart && monthPart) {
          const jYear = parseInt(yearPart.value, 10);
          const jMonth = parseInt(monthPart.value, 10);
          const startYear = jMonth >= 7 ? jYear : (jYear - 1);
          const result = `${toPersianDigits(startYear)} - ${toPersianDigits(startYear + 1)}`;
          if (useTodayCache) {
            cachedDefaultAcademicYearDay = dayStamp;
            cachedDefaultAcademicYearVal = result;
          }
          return result;
        }
      }
    } catch (e) {
      cachedAcademicYearFormatter = null;
    }
    return '۱۴۰۵ - ۱۴۰۶';
  }

  const HTML_ESCAPE_TEST_RE = /[&<>"']/;
  const HTML_ESCAPE_RE = /[&<>"']/g;
  const HTML_ESCAPE_MAP = Object.freeze({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  });

  function sanitizeHtml(str) {
    if (str === null || str === undefined) return '';
    const s = String(str);
    if (!s || !HTML_ESCAPE_TEST_RE.test(s)) return s;
    return s.replace(HTML_ESCAPE_RE, (ch) => HTML_ESCAPE_MAP[ch]);
  }

  function showToast(message, type = 'info', duration) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const normalizedMessage = String(message || '');
    if (!normalizedMessage) return;

    // جلوگیری از نمایش پیام‌های تکراری هم‌زمان
    if (container.children && container.children.length > 0) {
      for (let i = 0; i < container.children.length; i++) {
        const existing = container.children[i];
        if (
          existing &&
          typeof existing.getAttribute === 'function' &&
          existing.getAttribute('data-toast-message') === normalizedMessage &&
          existing.getAttribute('data-toast-dismissed') !== 'true'
        ) {
          return;
        }
      }
    }

    const toast = document.createElement('div');
    toast.dir = 'rtl';
    if (typeof toast.setAttribute === 'function') {
      toast.setAttribute('data-toast-message', normalizedMessage);
    }
    toast.className = `toast toast-${type} toast-animate-in animate-slide-in inline-flex items-center gap-2.5 sm:gap-3 px-3.5 py-2.5 sm:px-4 sm:py-2.5 rounded-2xl shadow-xl text-xs sm:text-sm font-semibold text-white transition-all duration-200 pointer-events-auto cursor-pointer select-none w-auto max-w-[calc(100vw-2rem)] sm:max-w-sm backdrop-blur-md border`;

    let bgClass = 'bg-slate-900/95 border-slate-700/80 shadow-slate-950/30';
    let iconSvg = '';

    switch (type) {
      case 'success':
        bgClass = 'bg-emerald-800/95 border-emerald-500/40 shadow-emerald-950/25';
        iconSvg = '<svg class="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"/></svg>';
        break;
      case 'error':
        bgClass = 'bg-rose-800/95 border-rose-500/40 shadow-rose-950/25';
        iconSvg = '<svg class="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M6 18L18 6M6 6l12 12"/></svg>';
        break;
      case 'warning':
        bgClass = 'bg-amber-700/95 border-amber-400/40 shadow-amber-950/25';
        iconSvg = '<svg class="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>';
        break;
      default:
        bgClass = 'bg-slate-900/95 border-slate-700/60 shadow-slate-950/30';
        iconSvg = '<svg class="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>';
    }

    toast.className += ` ${bgClass}`;
    toast.innerHTML = `
      <span class="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center shrink-0">
        ${iconSvg}
      </span>
      <span class="toast-message flex-1 text-right text-xs sm:text-sm font-semibold leading-snug break-words"></span>
      <button class="w-6 h-6 rounded-full hover:bg-white/20 active:bg-white/30 flex items-center justify-center shrink-0 transition opacity-75 hover:opacity-100 text-white mr-1" aria-label="بستن">
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M6 18L18 6M6 6l12 12"/></svg>
      </button>
    `;

    const messageSpan = typeof toast.querySelector === 'function' ? toast.querySelector('.toast-message') : null;
    if (messageSpan) {
      messageSpan.textContent = String(message || '');
    }

    let isDismissed = false;
    let autoHideTimer = null;
    const dismiss = () => {
      if (isDismissed) return;
      isDismissed = true;
      if (typeof toast.setAttribute === 'function') {
        toast.setAttribute('data-toast-dismissed', 'true');
      }
      if (autoHideTimer) clearTimeout(autoHideTimer);
      toast.classList.remove('animate-slide-in', 'toast-animate-in');
      toast.classList.add('opacity-0', 'translate-y-2', 'scale-95');
      setTimeout(() => {
        if (typeof toast.remove === 'function') {
          toast.remove();
        } else if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 200);
    };

    toast.addEventListener('click', dismiss);

    const isMobileViewport = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 640;
    const maxVisibleToasts = isMobileViewport ? 1 : 3;
    if (container && typeof container.appendChild === 'function') {
      while (container.children && container.children.length >= maxVisibleToasts) {
        const oldest = container.firstElementChild;
        if (typeof oldest.remove === 'function') oldest.remove();
        else if (oldest.parentNode) oldest.parentNode.removeChild(oldest);
      }
      container.appendChild(toast);
    }

    // زمان ماندگاری یکپارچه و استاندارد برای تمامی پیام‌های اعلان (۴۰۰۰ میلی‌ثانیه / ۴ ثانیه)
    const STANDARD_TOAST_DURATION = 4000;
    const autoHideMs = STANDARD_TOAST_DURATION;

    autoHideTimer = setTimeout(dismiss, autoHideMs);
  }

  // محدودیت‌های مجاز طول متن در فیلدها (Single Source of Truth)
  const FIELD_MAX_LENGTHS = Object.freeze({
    meta: Object.freeze({
      academicYear: 40,
      coverQuote: 180,
      coverQuoteAuthor: 60,
    }),
    student: Object.freeze({
      fullName: 100,
      firstName: 50,
      lastName: 50,
      schoolName: 100,
      counselorName: 100,
      supervisorCounselor: 100,
      fieldOfStudy: 100,
      phone: 30,
      timeframe: 100,
      exams: 100,
      weeksPassed: 50,
      extraNotes: 15000,
      counselorPrivateNotes: 15000,
    }),
    planner: Object.freeze({
      topic: 500,
      tests: 200,
      yaldaTitle: 60,
      yaldaSubtitle: 160,
      restTitle: 60,
      restSubtitle: 160,
    }),
    report: Object.freeze({
      bookName: Infinity,
      bookTopicsCovered: Infinity,
      bookNotes: Infinity,
      progressCell: Infinity,
      videoClassSubject: 120,
      videoClassSource: 180,
      videoClassProgress: 600,
    }),
  });

  const FIELD_LENGTH_LABELS = Object.freeze({
    academicYear: 'سال تحصیلی',
    coverQuote: 'جمله انگیزشی روی جلد',
    coverQuoteAuthor: 'گوینده جمله انگیزشی',
    fullName: 'نام و نام خانوادگی',
    firstName: 'نام',
    lastName: 'نام خانوادگی',
    schoolName: 'نام مدرسه',
    counselorName: 'نام مشاور',
    supervisorCounselor: 'مشاور ناظر',
    fieldOfStudy: 'رشته تحصیلی',
    phone: 'شماره تماس',
    timeframe: 'بازه زمانی',
    exams: 'آزمون‌های آزمایشی',
    weeksPassed: 'هفته',
    extraNotes: 'توضیحات تکمیلی و نکات مهم',
    counselorPrivateNotes: 'یادداشت‌ها (برای مشاور)',
    topic: 'مبحث / کتاب',
    tests: 'توضیحات / تست',
    yaldaTitle: 'عنوان پارت یلدا',
    yaldaSubtitle: 'متن تبریک یلدا',
    restTitle: 'عنوان پارت استراحت',
    restSubtitle: 'متن پارت استراحت',
    bookName: 'نام کتاب / منبع',
    bookTopicsCovered: 'مباحث خوانده‌شده',
    bookNotes: 'یادداشت کتاب',
    progressCell: 'وضعیت / مرور جدول گزارش',
    videoClassSubject: 'نام درس (پیشروی کلاس‌ها)',
    videoClassSource: 'منبع (پیشروی کلاس‌ها)',
    videoClassProgress: 'پیشروی کلاس',
  });

  const STUDENT_STRING_LIMITS = [
    ['fullName', FIELD_MAX_LENGTHS.student.fullName, FIELD_LENGTH_LABELS.fullName],
    ['firstName', FIELD_MAX_LENGTHS.student.firstName, FIELD_LENGTH_LABELS.firstName],
    ['lastName', FIELD_MAX_LENGTHS.student.lastName, FIELD_LENGTH_LABELS.lastName],
    ['schoolName', FIELD_MAX_LENGTHS.student.schoolName, FIELD_LENGTH_LABELS.schoolName],
    ['counselorName', FIELD_MAX_LENGTHS.student.counselorName, FIELD_LENGTH_LABELS.counselorName],
    ['supervisorCounselor', FIELD_MAX_LENGTHS.student.supervisorCounselor, FIELD_LENGTH_LABELS.supervisorCounselor],
    ['fieldOfStudy', FIELD_MAX_LENGTHS.student.fieldOfStudy, FIELD_LENGTH_LABELS.fieldOfStudy],
    ['phone', FIELD_MAX_LENGTHS.student.phone, FIELD_LENGTH_LABELS.phone],
    ['timeframe', FIELD_MAX_LENGTHS.student.timeframe, FIELD_LENGTH_LABELS.timeframe],
    ['exams', FIELD_MAX_LENGTHS.student.exams, FIELD_LENGTH_LABELS.exams],
    ['weeksPassed', FIELD_MAX_LENGTHS.student.weeksPassed, FIELD_LENGTH_LABELS.weeksPassed],
    ['extraNotes', FIELD_MAX_LENGTHS.student.extraNotes, FIELD_LENGTH_LABELS.extraNotes],
    ['counselorPrivateNotes', FIELD_MAX_LENGTHS.student.counselorPrivateNotes, FIELD_LENGTH_LABELS.counselorPrivateNotes],
  ];

  const PROGRESS_GRADE_KEYS = ['grade10', 'grade11', 'grade12', 'farhangian'];
  const PROGRESS_ROW_FIELDS = ['status', 'r1', 'r2', 'r3'];

  function truncateWithWarning(value, maxLen, fieldLabel, truncations = null) {
    if (value === undefined || value === null) return '';
    const str = String(value);
    if (!Number.isFinite(maxLen) || maxLen <= 0 || str.length <= maxLen) return str;
    const visibleLen = typeof getVisibleTextLength === 'function' ? getVisibleTextLength(str) : str.length;
    if (visibleLen > maxLen) {
      if (Array.isArray(truncations)) {
        truncations.push({
          label: fieldLabel || 'این فیلد',
          maxLen,
          actualLen: visibleLen,
        });
      }
      return typeof truncateHighlightedText === 'function'
        ? truncateHighlightedText(str, maxLen)
        : str.slice(0, maxLen);
    }
    return str;
  }

  function formatTruncationWarning(items, wasTruncated = true) {
    if (!Array.isArray(items) || items.length === 0) return '';
    const unique = [];
    const seen = new Set();
    items.forEach(item => {
      const label = (item && item.label) ? String(item.label) : 'فیلد';
      if (!seen.has(label)) {
        seen.add(label);
        unique.push({ label, maxLen: item && item.maxLen ? item.maxLen : 0 });
      }
    });

    if (unique.length === 1) {
      const only = unique[0];
      return wasTruncated
        ? `توجه: متن فیلد «${only.label}» بیش از حد مجاز (حداکثر ${toPersianDigits(only.maxLen)} کاراکتر) بود و کوتاه شد.`
        : `توجه: متن فیلد «${only.label}» بیش از حد مجاز (حداکثر ${toPersianDigits(only.maxLen)} کاراکتر) است و در ذخیره‌سازی یا خروجی کوتاه خواهد شد.`;
    }

    const previewNames = unique.slice(0, 3).map(u => `«${u.label}»`).join('، ');
    const moreText = unique.length > 3 ? ` و ${toPersianDigits(unique.length - 3)} مورد دیگر` : '';
    return wasTruncated
      ? `توجه: متن ${toPersianDigits(items.length)} فیلد (${previewNames}${moreText}) بیش از حد مجاز بود و کوتاه شد.`
      : `توجه: متن ${toPersianDigits(items.length)} فیلد (${previewNames}${moreText}) بیش از حد مجاز است و در ذخیره‌سازی یا خروجی کوتاه خواهد شد.`;
  }

  let lastFieldWarnKey = '';
  let lastFieldWarnEl = null;
  let lastFieldWarnAt = 0;
  let lastPasteCheckEl = null;
  let lastPasteCheckAt = 0;

  function showFieldLengthToast(label, maxLen, isPaste = false, element = null) {
    const now = Date.now();
    const key = `${label || ''}|${maxLen}|${isPaste ? 'paste' : 'type'}`;
    if (key === lastFieldWarnKey && (!element || element === lastFieldWarnEl) && (now - lastFieldWarnAt) < 2500) {
      return;
    }
    lastFieldWarnKey = key;
    lastFieldWarnEl = element || null;
    lastFieldWarnAt = now;

    const cleanLabel = label || 'این فیلد';
    const msg = isPaste
      ? `متن جای‌گذاری‌شده در «${cleanLabel}» بیش از حد مجاز (حداکثر ${toPersianDigits(maxLen)} کاراکتر) بود و کوتاه شد.`
      : `حداکثر طول مجاز برای «${cleanLabel}» (${toPersianDigits(maxLen)} کاراکتر) تکمیل شده است.`;
    showToast(msg, 'warning');
  }

  function getInputMaxLengthInfo(target) {
    if (!target || typeof target.getAttribute !== 'function') return null;
    const tag = target.tagName;
    const isHighlightable = target.getAttribute('data-highlightable') === 'true';
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && !isHighlightable) return null;
    const rawMax = target.getAttribute('maxlength') || target.getAttribute('data-maxlength');
    if (rawMax === null || rawMax === '') return null;
    const maxLen = parseInt(rawMax, 10);
    if (!Number.isFinite(maxLen) || maxLen <= 0) return null;
    const label = target.getAttribute('data-maxlength-label') || target.getAttribute('aria-label') || 'این فیلد';
    return { maxLen, label };
  }

  // روزهای هفته به ترتیب اصلی و استاندارد (شنبه تا جمعه)
  const DAYS_OF_WEEK = [
    { key: 'sat', label: 'شنبه' },
    { key: 'sun', label: 'یکشنبه' },
    { key: 'mon', label: 'دوشنبه' },
    { key: 'tue', label: 'سه‌شنبه' },
    { key: 'wed', label: 'چهارشنبه' },
    { key: 'thu', label: 'پنج‌شنبه' },
    { key: 'fri', label: 'جمعه' },
  ];

  // کلیه کلیدهای مجاز برای ایام در برنامه‌های تا ۱۴ روز
  const ALL_PLANNER_DAY_KEYS = [
    'sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri',
    'sat_2', 'sun_2', 'mon_2', 'tue_2', 'wed_2', 'thu_2', 'fri_2'
  ];

  // رشته‌های تحصیلی استاندارد
  const FIELDS_OF_STUDY = [
    'ریاضی و فیزیک',
    'علوم تجربی',
    'ادبیات و علوم انسانی',
    'علوم و معارف اسلامی',
    'منحصرا زبان',
    'هنر',
    'تیزهوشان',
    'ماده ۲۸',
  ];

