
  const JALALI_MONTH_NAMES = [
    '',
    'فروردین',
    'اردیبهشت',
    'خرداد',
    'تیر',
    'مرداد',
    'شهریور',
    'مهر',
    'آبان',
    'آذر',
    'دی',
    'بهمن',
    'اسفند',
  ];

  // Normalized Persian month names including common typos
  const JALALI_MONTH_ALIASES = [
    { month: 1, patterns: ['فروردین', 'فروردن'] },
    { month: 2, patterns: ['اردیبهشت', 'اردی بهشت', 'اردبیهشت', 'اردیبهش'] },
    { month: 3, patterns: ['خرداد'] },
    { month: 4, patterns: ['تیر'] },
    { month: 5, patterns: ['امرداد', 'مرداد'] },
    { month: 6, patterns: ['شهریور', 'شهریو'] },
    { month: 7, patterns: ['مهر'] },
    { month: 8, patterns: ['ابان'] },
    { month: 9, patterns: ['اذر', 'ادر', 'ذر'] },
    { month: 10, patterns: ['دی'] },
    { month: 11, patterns: ['بهمن'] },
    { month: 12, patterns: ['اسفند', 'سپند'] },
  ];

  const JALALI_MONTH_LOOKUP = (() => {
    const map = {};
    JALALI_MONTH_ALIASES.forEach(({ month, patterns }) => {
      patterns.forEach((p) => {
        map[p.replace(/\s+/g, '')] = month;
      });
    });
    return map;
  })();

  const JALALI_MONTH_REGEX_ALTERNATIVES = JALALI_MONTH_ALIASES
    .flatMap((entry) => entry.patterns)
    .sort((a, b) => b.length - a.length)
    .map((p) => p.replace(/\s+/g, '\\s*'))
    .join('|');

  // Borkowski/Jalaali algorithm for zero-dependency Jalali <-> Gregorian conversion
  const JALALI_BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];

  function jDiv(a, b) {
    return Math.trunc(a / b);
  }

  function jMod(a, b) {
    return a - jDiv(a, b) * b;
  }

  function jalCal(jy) {
    const bl = JALALI_BREAKS.length;
    const gy = jy + 621;
    let leapJ = -14;
    let jp = JALALI_BREAKS[0];
    let jm = 0;
    let jump = 0;

    if (jy < jp || jy >= JALALI_BREAKS[bl - 1]) {
      return null;
    }

    for (let i = 1; i < bl; i++) {
      jm = JALALI_BREAKS[i];
      jump = jm - jp;
      if (jy < jm) break;
      leapJ = leapJ + jDiv(jump, 33) * 8 + jDiv(jMod(jump, 33), 4);
      jp = jm;
    }
    let n = jy - jp;
    leapJ = leapJ + jDiv(n, 33) * 8 + jDiv(jMod(n, 33) + 3, 4);
    if (jMod(jump, 33) === 4 && (jump - n) === 4) {
      leapJ += 1;
    }

    const leapG = jDiv(gy, 4) - jDiv((jDiv(gy, 100) + 1) * 3, 4) - 150;
    const march = 20 + leapJ - leapG;

    if (jump - n < 6) {
      n = n - jump + jDiv(jump + 4, 33) * 33;
    }
    let leap = jMod(jMod(n + 1, 33) - 1, 4);
    if (leap === -1) leap = 4;

    return { leap, gy, march };
  }

  function isJalaliLeapYear(jy) {
    const cal = jalCal(jy);
    return Boolean(cal && cal.leap === 0);
  }

  function getJalaliMonthLength(jy, jm) {
    if (jm < 1 || jm > 12) return 0;
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    return isJalaliLeapYear(jy) ? 30 : 29;
  }

  function g2d(gy, gm, gd) {
    let d = jDiv((gy + jDiv(gm - 8, 6) + 100100) * 1461, 4)
      + jDiv(153 * jMod(gm + 9, 12) + 2, 5)
      + gd - 34840408;
    d = d - jDiv(jDiv(gy + 100100 + jDiv(gm - 8, 6), 100) * 3, 4) + 752;
    return d;
  }

  function d2g(jdn) {
    let j = 4 * jdn + 139361631;
    j = j + jDiv(jDiv(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
    const i = jDiv(jMod(j, 1461), 4) * 5 + 308;
    const gd = jDiv(jMod(i, 153), 5) + 1;
    const gm = jMod(jDiv(i, 153), 12) + 1;
    const gy = jDiv(j, 1461) - 100100 + jDiv(8 - gm, 6);
    return { gy, gm, gd };
  }

  function j2d(jy, jm, jd) {
    const r = jalCal(jy);
    if (!r) return null;
    return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - jDiv(jm, 7) * (jm - 7) + jd - 1;
  }

  function d2j(jdn) {
    const gy = d2g(jdn).gy;
    let jy = gy - 621;
    const r = jalCal(jy);
    if (!r) return null;
    const jdn1f = g2d(gy, 3, r.march);
    let k = jdn - jdn1f;
    let jm, jd;
    if (k >= 0) {
      if (k <= 185) {
        jm = 1 + jDiv(k, 31);
        jd = jMod(k, 31) + 1;
        return { jy, jm, jd };
      }
      k -= 186;
    } else {
      jy -= 1;
      k += 179;
      if (r.leap === 1) k += 1;
    }
    jm = 7 + jDiv(k, 30);
    jd = jMod(k, 30) + 1;
    return { jy, jm, jd };
  }

  function isValidJalaliDate(jy, jm, jd) {
    if (!Number.isInteger(jy) || !Number.isInteger(jm) || !Number.isInteger(jd)) return false;
    if (jy < 1300 || jy > 1599 || jm < 1 || jm > 12 || jd < 1) return false;
    return jd <= getJalaliMonthLength(jy, jm);
  }

  function jalaliToGregorian(jy, jm, jd) {
    if (!isValidJalaliDate(jy, jm, jd)) return null;
    const jdn = j2d(jy, jm, jd);
    if (jdn === null) return null;
    return d2g(jdn);
  }

  function gregorianToJalali(gy, gm, gd) {
    if (!Number.isInteger(gy) || !Number.isInteger(gm) || !Number.isInteger(gd)) return null;
    return d2j(g2d(gy, gm, gd));
  }

  function formatGregorianIso(gy, gm, gd) {
    return `${String(gy).padStart(4, '0')}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
  }

  function jalaliToIsoDate(jy, jm, jd) {
    const g = jalaliToGregorian(jy, jm, jd);
    if (!g) return null;
    return formatGregorianIso(g.gy, g.gm, g.gd);
  }

  let cachedTehranGregorianFormatter = undefined;

  function getTehranGregorianParts(date = new Date()) {
    try {
      if (cachedTehranGregorianFormatter === undefined) {
        cachedTehranGregorianFormatter = new Intl.DateTimeFormat('en-US', {
          timeZone: 'Asia/Tehran',
          year: 'numeric',
          month: 'numeric',
          day: 'numeric',
        });
      }
      if (cachedTehranGregorianFormatter) {
        const parts = cachedTehranGregorianFormatter.formatToParts(date);
        let gy = NaN;
        let gm = NaN;
        let gd = NaN;
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i];
          if (p.type === 'year') gy = parseInt(p.value, 10);
          else if (p.type === 'month') gm = parseInt(p.value, 10);
          else if (p.type === 'day') gd = parseInt(p.value, 10);
        }
        if (Number.isInteger(gy) && Number.isInteger(gm) && Number.isInteger(gd)) {
          return { gy, gm, gd };
        }
      }
    } catch (e) {
      cachedTehranGregorianFormatter = null;
    }
    return {
      gy: date.getFullYear(),
      gm: date.getMonth() + 1,
      gd: date.getDate(),
    };
  }

  function getTodayJalali(date = new Date()) {
    const g = getTehranGregorianParts(date);
    return gregorianToJalali(g.gy, g.gm, g.gd) || { jy: 1405, jm: 9, jd: 1 };
  }

  function formatJalaliDateLabel(jy, jm, jd) {
    const monthName = JALALI_MONTH_NAMES[jm] || '';
    if (!monthName) return '';
    return `${toPersianDigits(jd)} ${monthName} ${toPersianDigits(jy)}`;
  }

  function parseAcademicYearSpan(academicYearStr) {
    if (!academicYearStr) return null;
    const latin = toLatinDigits(String(academicYearStr));
    const years = latin.match(/\b1[345]\d{2}\b/g);
    if (!years || years.length === 0) return null;
    const nums = years.map((y) => parseInt(y, 10)).filter((y) => y >= 1300 && y <= 1599);
    if (nums.length >= 2) {
      const startYear = Math.min(nums[0], nums[1]);
      const endYear = Math.max(nums[0], nums[1]);
      if (endYear === startYear + 1) {
        return { startYear, endYear };
      }
    }
    return { startYear: nums[0], endYear: nums[0] + 1 };
  }

  function getReferenceJalaliYear(opts = {}) {
    const todayJ = getTodayJalali(opts && opts.referenceDate ? opts.referenceDate : new Date());
    if (todayJ && Number.isInteger(todayJ.jy)) return todayJ.jy;
    const span = parseAcademicYearSpan(opts && opts.academicYear);
    return span ? span.startYear : 1405;
  }

  function expandShortJalaliYear(y) {
    if (!Number.isInteger(y)) return null;
    if (y >= 1300 && y <= 1599) return y;
    if (y >= 0 && y <= 99) return y >= 80 ? (1300 + y) : (1400 + y);
    return null;
  }

  function resolveInferredJalaliYear(jm, jd, { academicYear = '', referenceDate = new Date() } = {}) {
    const refG = getTehranGregorianParts(referenceDate);
    const refJdn = g2d(refG.gy, refG.gm, refG.gd);
    const todayJ = gregorianToJalali(refG.gy, refG.gm, refG.gd) || { jy: 1405, jm: 9, jd: 1 };

    // 1. Prefer cover academicYear (Mehr-Esfand = year 1, Farvardin-Shahrivar = year 2)
    const span = parseAcademicYearSpan(academicYear);
    if (span) {
      const candidateYear = jm >= 7 ? span.startYear : span.endYear;
      if (isValidJalaliDate(candidateYear, jm, jd)) {
        const candJdn = j2d(candidateYear, jm, jd);
        if (candJdn !== null && Math.abs(candJdn - refJdn) <= 270) {
          return candidateYear;
        }
      }
    }

    // 2. Otherwise pick nearest valid year to Tehran today (handles Esfand -> Farvardin rollover)
    const candidates = [todayJ.jy - 1, todayJ.jy, todayJ.jy + 1].filter((y) => isValidJalaliDate(y, jm, jd));
    if (candidates.length === 0) return null;

    let bestYear = candidates[0];
    let bestScore = Infinity;
    candidates.forEach((y) => {
      const candJdn = j2d(y, jm, jd);
      if (candJdn === null) return;
      const diff = candJdn - refJdn;
      const score = Math.abs(diff) + (diff < -120 ? 15 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestYear = y;
      }
    });
    return bestYear;
  }

  function normalizeTimeframeInput(rawStr) {
    if (rawStr === null || rawStr === undefined) return '';
    return toLatinDigits(String(rawStr))
      .replace(/[\u064A\u0649]/g, '\u06CC')
      .replace(/\u0643/g, '\u06A9')
      .replace(/[\u0622\u0623\u0625]/g, '\u0627')
      .replace(/[\u200C\u200B\uFEFF]/g, ' ')
      .replace(/\u0640+/g, '-')
      .replace(/[–—−]/g, '-')
      .replace(/\\/g, '/')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const TRAILING_RANGE_SEP_RE = /(?:(?:^|[^\u0600-\u06FFa-zA-Z])(?:تا|الی|اای|به|until|to)|-)\s*$/i;
  const NUMERIC_TIMEFRAME_TOKEN_RE = /(\d+)\s*[/.]\s*(\d+)(?:\s*[/.]\s*(\d+))?/g;
  const AFTER_DAY_RANGE_RE = /^(?:تا|الی|اای|به|until|to|-)\s*(\d{1,2})(?!\s*[/.])(?!\d)(?:\s*(?:ام|م(?![\u0600-\u06FF])))?(?:\s*(?:ماه)?\s*(?:سال\s*)?(1[345]\d{2})(?!\d))?/i;
  const BEFORE_DAY_RANGE_RE = /(?:^|[^\d/.])(\d{1,2})\s*(?:ام|م)?\s*(?:تا|الی|اای|به|until|to|-)\s*$/i;
  const NAMED_MONTH_TOKEN_RE = new RegExp(
    `(\\d+)\\s*(?:ام|م)?\\s*(${JALALI_MONTH_REGEX_ALTERNATIVES})(?:\\s*ماه)?(?![\\u0600-\\u06FF])(?:\\s*(?:سال\\s*)?(1[345]\\d{2})(?!\\d))?`,
    'g'
  );

  function hasTrailingRangeSeparator(normalized) {
    return TRAILING_RANGE_SEP_RE.test(normalized);
  }

  function tryAppendBareNumericEndDay(normalized, parsed) {
    if (!Array.isArray(parsed) || parsed.length !== 1) return;
    const only = parsed[0];
    const after = normalized.slice(only.endIndex).trim();
    const afterDayMatch = AFTER_DAY_RANGE_RE.exec(after);
    if (afterDayMatch) {
      const endJd = parseInt(afterDayMatch[1], 10);
      const endExplicitYear = afterDayMatch[2] ? parseInt(afterDayMatch[2], 10) : only.jy;
      const builtEnd = buildParsedDateObject(endExplicitYear, only.jm, endJd);
      if (builtEnd) parsed.push(builtEnd);
    }
  }

  function buildParsedDateObject(jy, jm, jd) {
    if (!isValidJalaliDate(jy, jm, jd)) return null;
    const isoDate = jalaliToIsoDate(jy, jm, jd);
    if (!isoDate) return null;
    return {
      isoDate,
      jy,
      jm,
      jd,
      label: formatJalaliDateLabel(jy, jm, jd),
    };
  }

  function parseNumericTimeframeDates(normalized, opts, { allowBareEndDay = false } = {}) {
    // No lookbehind (Safari < 16.4)
    NUMERIC_TIMEFRAME_TOKEN_RE.lastIndex = 0;
    const rawTokens = [];
    let match;
    while ((match = NUMERIC_TIMEFRAME_TOKEN_RE.exec(normalized)) !== null) {
      if (match.index > 0) {
        const prevCode = normalized.charCodeAt(match.index - 1);
        if (prevCode >= 48 && prevCode <= 57) continue;
      }
      if (match[1].length > 4 || match[2].length > 2 || (match[3] !== undefined && match[3].length > 4)) continue;
      rawTokens.push({
        a: parseInt(match[1], 10),
        b: parseInt(match[2], 10),
        c: match[3] !== undefined ? parseInt(match[3], 10) : null,
        index: match.index,
        endIndex: match.index + match[0].length,
      });
    }
    if (rawTokens.length === 0) return [];
    if (rawTokens.length === 1 && hasTrailingRangeSeparator(normalized)) return [];

    // Detect 2-part numeric order (MM/DD vs DD/MM)
    const twoPartTokens = rawTokens.filter((t) => t.c === null);
    let twoPartOrder = 'MD';
    if (twoPartTokens.length > 0) {
      const anyDayFirst = twoPartTokens.some((t) => t.a > 12 && t.b <= 12);
      const anyMonthFirst = twoPartTokens.some((t) => t.b > 12 && t.a <= 12);
      if (anyDayFirst && !anyMonthFirst) {
        twoPartOrder = 'DM';
      } else if (anyMonthFirst && !anyDayFirst) {
        twoPartOrder = 'MD';
      } else if (
        twoPartTokens.length >= 2 &&
        twoPartTokens[0].b === twoPartTokens[1].b &&
        twoPartTokens[0].a !== twoPartTokens[1].a
      ) {
        twoPartOrder = 'DM';
      }
    }

    // Default 3-part year-last to DD/MM/YYYY unless clearly MM/DD/YYYY
    const yearLastTokens = rawTokens.filter((t) => t.c !== null && t.c >= 1300 && t.c <= 1599);
    let yearLastOrder = 'DM';
    if (yearLastTokens.length > 0) {
      const anyDayFirst = yearLastTokens.some((t) => t.a > 12 && t.b <= 12);
      const anyMonthFirst = yearLastTokens.some((t) => t.b > 12 && t.a <= 12);
      if (anyMonthFirst && !anyDayFirst) {
        yearLastOrder = 'MD';
      } else if (anyDayFirst && !anyMonthFirst) {
        yearLastOrder = 'DM';
      } else if (
        yearLastTokens.length >= 2 &&
        yearLastTokens[0].a === yearLastTokens[1].a &&
        yearLastTokens[0].b !== yearLastTokens[1].b &&
        yearLastTokens[0].a >= 1 &&
        yearLastTokens[0].a <= 12
      ) {
        yearLastOrder = 'MD';
      }
    }

    // Distinguish 2-digit year order (YY/MM/DD vs DD/MM/YY)
    const shortYearTokens = rawTokens.filter(
      (t) => t.c !== null && !(t.a >= 1300 && t.a <= 1599) && !(t.c >= 1300 && t.c <= 1599)
    );
    let shortYearOrder = 'YMD';
    if (shortYearTokens.length > 0) {
      const refJy = getReferenceJalaliYear(opts);
      const refShortYear = refJy % 100;
      const yearDist = (v) => Math.abs(v - refShortYear);
      const allValidDMY = shortYearTokens.every((t) => t.c >= 0 && t.c <= 99 && t.b >= 1 && t.b <= 12 && t.a >= 1 && t.a <= 31);
      const allValidYMD = shortYearTokens.every((t) => t.a >= 0 && t.a <= 99 && t.b >= 1 && t.b <= 12 && t.c >= 1 && t.c <= 31);
      if (allValidDMY && !allValidYMD) {
        shortYearOrder = 'DMY';
      } else if (allValidDMY && allValidYMD) {
        if (
          shortYearTokens.length >= 2 &&
          shortYearTokens[0].c === shortYearTokens[1].c &&
          shortYearTokens[0].a !== shortYearTokens[1].a &&
          yearDist(shortYearTokens[0].c) <= 2
        ) {
          shortYearOrder = 'DMY';
        } else if (
          shortYearTokens.length >= 2 &&
          shortYearTokens[0].a === shortYearTokens[1].a &&
          shortYearTokens[0].c !== shortYearTokens[1].c &&
          yearDist(shortYearTokens[0].a) <= 2
        ) {
          shortYearOrder = 'YMD';
        } else {
          const totalDistA = shortYearTokens.reduce((sum, t) => sum + yearDist(t.a), 0);
          const totalDistC = shortYearTokens.reduce((sum, t) => sum + yearDist(t.c), 0);
          if (totalDistC < totalDistA) {
            shortYearOrder = 'DMY';
          }
        }
      }
    }

    const parsed = [];
    rawTokens.forEach((t) => {
      let jy = null;
      let jm = null;
      let jd = null;
      let hasExplicitYear = false;

      if (t.c !== null) {
        if (t.a >= 1300 && t.a <= 1599) {
          jy = t.a;
          jm = t.b;
          jd = t.c;
          hasExplicitYear = true;
        } else if (t.c >= 1300 && t.c <= 1599) {
          jy = t.c;
          hasExplicitYear = true;
          if (yearLastOrder === 'MD') {
            jm = t.a;
            jd = t.b;
          } else {
            jd = t.a;
            jm = t.b;
          }
        } else if (shortYearOrder === 'DMY' && t.c >= 0 && t.c <= 99 && t.b >= 1 && t.b <= 12 && t.a >= 1 && t.a <= 31) {
          jy = expandShortJalaliYear(t.c);
          jm = t.b;
          jd = t.a;
          hasExplicitYear = true;
        } else if (t.a >= 0 && t.a <= 99 && t.b >= 1 && t.b <= 12 && t.c >= 1 && t.c <= 31) {
          jy = expandShortJalaliYear(t.a);
          jm = t.b;
          jd = t.c;
          hasExplicitYear = true;
        }
      } else {
        if (twoPartOrder === 'DM') {
          jd = t.a;
          jm = t.b;
        } else {
          jm = t.a;
          jd = t.b;
        }
        if (jm >= 1 && jm <= 12 && jd >= 1 && jd <= 31) {
          jy = resolveInferredJalaliYear(jm, jd, opts);
        }
      }

      const built = buildParsedDateObject(jy, jm, jd);
      if (built) {
        parsed.push({
          ...built,
          index: t.index,
          endIndex: t.endIndex,
          hasExplicitYear,
        });
      }
    });

    if (allowBareEndDay && parsed.length === 1) {
      tryAppendBareNumericEndDay(normalized, parsed);
    }

    return parsed;
  }

  function parseNamedTimeframeDates(normalized, opts, { excludeSpans = [], allowBareDay = true, fallbackExplicitYear = null } = {}) {
    if (hasTrailingRangeSeparator(normalized)) return [];

    // No lookbehind (Safari < 16.4)
    NAMED_MONTH_TOKEN_RE.lastIndex = 0;

    const matches = [];
    let m;
    while ((m = NAMED_MONTH_TOKEN_RE.exec(normalized)) !== null) {
      if (m.index > 0) {
        const prevCode = normalized.charCodeAt(m.index - 1);
        if (prevCode >= 48 && prevCode <= 57) continue;
      }
      if (m[1].length > 2) continue;
      const startIdx = m.index;
      const endIdx = m.index + m[0].length;
      if (excludeSpans.some((sp) => startIdx < sp.endIndex && endIdx > sp.index)) continue;
      const jd = parseInt(m[1], 10);
      const monthKey = m[2].replace(/\s+/g, '');
      const jm = JALALI_MONTH_LOOKUP[monthKey] || null;
      const explicitYear = m[3] ? parseInt(m[3], 10) : null;
      if (jm && jd >= 1 && jd <= 31) {
        matches.push({
          jd,
          jm,
          explicitYear,
          index: startIdx,
          endIndex: endIdx,
        });
      }
    }

    const resolveNamedYear = (jm, jd, explicitYear) => {
      if (explicitYear) return explicitYear;
      if (fallbackExplicitYear && fallbackExplicitYear.jy) {
        if (fallbackExplicitYear.jm >= 11 && jm <= 2) {
          return fallbackExplicitYear.jy + 1;
        }
        if (fallbackExplicitYear.jm <= 2 && jm >= 11) {
          return fallbackExplicitYear.jy - 1;
        }
        return fallbackExplicitYear.jy;
      }
      return resolveInferredJalaliYear(jm, jd, opts);
    };

    const parsed = [];
    matches.forEach((item) => {
      const jy = resolveNamedYear(item.jm, item.jd, item.explicitYear);
      const built = buildParsedDateObject(jy, item.jm, item.jd);
      if (built) parsed.push(built);
    });

    if (allowBareDay && matches.length === 1) {
      const only = matches[0];
      const before = normalized.slice(0, only.index).trim();
      const after = normalized.slice(only.endIndex).trim();

      const afterDayMatch = AFTER_DAY_RANGE_RE.exec(after);
      if (afterDayMatch) {
        const endJd = parseInt(afterDayMatch[1], 10);
        const endExplicitYear = afterDayMatch[2] ? parseInt(afterDayMatch[2], 10) : only.explicitYear;
        const endJy = resolveNamedYear(only.jm, endJd, endExplicitYear);
        const builtEnd = buildParsedDateObject(endJy, only.jm, endJd);
        if (builtEnd) parsed.push(builtEnd);
      } else {
        const beforeDayMatch = BEFORE_DAY_RANGE_RE.exec(before);
        if (beforeDayMatch) {
          const startJd = parseInt(beforeDayMatch[1], 10);
          const startJy = resolveNamedYear(only.jm, startJd, only.explicitYear);
          const builtStart = buildParsedDateObject(startJy, only.jm, startJd);
          if (builtStart) parsed.unshift(builtStart);
        }
      }
    }

    return parsed;
  }

  function parseTimeframeEndDate(timeframeStr, { academicYear = '', referenceDate = new Date() } = {}) {
    const normalized = normalizeTimeframeInput(timeframeStr);
    if (!normalized) return null;

    const opts = { academicYear, referenceDate };

    const numericExplicit = parseNumericTimeframeDates(normalized, opts, { allowBareEndDay: false });
    const numericFallbackYear = numericExplicit.length === 1 && numericExplicit[0].hasExplicitYear
      ? { jy: numericExplicit[0].jy, jm: numericExplicit[0].jm }
      : null;
    const namedDates = parseNamedTimeframeDates(normalized, opts, {
      excludeSpans: numericExplicit,
      allowBareDay: numericExplicit.length === 0,
      fallbackExplicitYear: numericFallbackYear,
    });

    let dates;
    if (numericExplicit.length > 0 && namedDates.length > 0) {
      dates = [...numericExplicit, ...namedDates];
    } else if (numericExplicit.length > 0) {
      if (numericExplicit.length === 1) {
        tryAppendBareNumericEndDay(normalized, numericExplicit);
      }
      dates = numericExplicit;
    } else {
      dates = namedDates;
    }

    if (dates.length === 0) return null;

    // Sort ascending by ISO date so reversed ranges still yield the end date
    dates.sort((a, b) => a.isoDate.localeCompare(b.isoDate));
    const end = dates[dates.length - 1];
    const start = dates.length >= 2 ? dates[0] : null;

    return {
      isoDate: end.isoDate,
      jy: end.jy,
      jm: end.jm,
      jd: end.jd,
      label: end.label,
      startIsoDate: start ? start.isoDate : null,
    };
  }

  function incrementWeeksPassed(rawWeeks) {
    if (rawWeeks === null || rawWeeks === undefined) return '';
    const str = String(rawWeeks).trim();
    if (!str) return '';
    const matches = Array.from(str.matchAll(/[0-9\u06F0-\u06F9\u0660-\u0669]+/g));
    if (matches.length === 0) return str;
    const last = matches[matches.length - 1];
    const token = last[0];
    const parsed = parseInt(toLatinDigits(token), 10);
    if (!Number.isFinite(parsed) || parsed < 0) return str;
    const nextNum = parsed + 1;
    const usePersianDigits = /[\u06F0-\u06F9\u0660-\u0669]/.test(token);
    const formatted = usePersianDigits ? toPersianDigits(nextNum) : String(nextNum);
    return str.slice(0, last.index) + formatted + str.slice(last.index + token.length);
  }

  function advanceJalaliTimeframe(timeframeStr, dayCount = 7, { academicYear = '', referenceDate = new Date() } = {}) {
    const raw = typeof timeframeStr === 'string' ? timeframeStr.trim() : '';
    if (!raw) return null;
    const parsedEnd = parseTimeframeEndDate(raw, { academicYear, referenceDate });
    if (!parsedEnd) return null;

    const endJdn = j2d(parsedEnd.jy, parsedEnd.jm, parsedEnd.jd);
    if (endJdn === null) return null;

    const safeDays = Math.max(1, Math.min(14, parseInt(dayCount, 10) || 7));
    const nextStart = d2j(endJdn + 1);
    const nextEnd = d2j(endJdn + safeDays);
    if (!nextStart || !nextEnd) return null;

    const normalized = normalizeTimeframeInput(raw);
    const hasMonthName = new RegExp(`(?:${JALALI_MONTH_REGEX_ALTERNATIVES})`).test(normalized);
    const hasExplicitYear = /\b1[345]\d{2}\b/.test(normalized);
    const crossesYear = nextStart.jy !== nextEnd.jy;
    const includeYear = hasExplicitYear || crossesYear;
    const usePersianDigits = !/[0-9]/.test(raw) || /[\u06F0-\u06F9]/.test(raw);

    let nextTimeframe = '';
    if (hasMonthName) {
      const startMonth = JALALI_MONTH_NAMES[nextStart.jm] || '';
      const endMonth = JALALI_MONTH_NAMES[nextEnd.jm] || '';
      const fmtDay = (n) => (usePersianDigits ? toPersianDigits(n) : String(n));
      const fmtYear = (y) => (usePersianDigits ? toPersianDigits(y) : String(y));
      const startLabel = includeYear
        ? `${fmtDay(nextStart.jd)} ${startMonth} ${fmtYear(nextStart.jy)}`
        : `${fmtDay(nextStart.jd)} ${startMonth}`;
      const endLabel = includeYear
        ? `${fmtDay(nextEnd.jd)} ${endMonth} ${fmtYear(nextEnd.jy)}`
        : `${fmtDay(nextEnd.jd)} ${endMonth}`;
      nextTimeframe = safeDays === 1 ? startLabel : `${startLabel} تا ${endLabel}`;
    } else {
      const sepMatch = raw.match(/[\/\-]/);
      const sep = sepMatch ? sepMatch[0] : '/';
      const fmtPart = (n) => {
        const padded = String(n).padStart(2, '0');
        return usePersianDigits ? toPersianDigits(padded) : padded;
      };
      const fmtNumDate = (d) => {
        const yr = usePersianDigits ? toPersianDigits(d.jy) : String(d.jy);
        return includeYear
          ? `${yr}${sep}${fmtPart(d.jm)}${sep}${fmtPart(d.jd)}`
          : `${fmtPart(d.jm)}${sep}${fmtPart(d.jd)}`;
      };
      nextTimeframe = safeDays === 1 ? fmtNumDate(nextStart) : `${fmtNumDate(nextStart)} تا ${fmtNumDate(nextEnd)}`;
    }

    return {
      timeframe: nextTimeframe,
      start: nextStart,
      end: nextEnd,
      startIsoDate: jalaliToIsoDate(nextStart.jy, nextStart.jm, nextStart.jd),
      endIsoDate: jalaliToIsoDate(nextEnd.jy, nextEnd.jm, nextEnd.jd),
    };
  }
