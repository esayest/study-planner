  // Empty/optional textbook unit detector for planner warnings
  const EMPTY_BOOK_UNITS = Object.freeze({
    jameeh: Object.freeze({
      label: 'جامعه‌شناسی',
      grades: Object.freeze({
        10: Object.freeze([14]),
      }),
    }),
    farsi: Object.freeze({
      label: 'فارسی',
      grades: Object.freeze({
        10: Object.freeze([4, 15]),
        11: Object.freeze([4, 13]),
        12: Object.freeze([4, 15]),
      }),
    }),
  });

  const EMPTY_UNIT_GRADE_LABELS = Object.freeze({
    10: 'دهم',
    11: 'یازدهم',
    12: 'دوازدهم',
  });

  const EMPTY_UNIT_WORD_NUMBERS = Object.freeze({
    'یک': 1, 'یکم': 1, 'اول': 1,
    'دو': 2, 'دوم': 2,
    'سه': 3, 'سوم': 3,
    'چهار': 4, 'چهارم': 4, 'چار': 4, 'چارم': 4,
    'پنج': 5, 'پنجم': 5,
    'شش': 6, 'ششم': 6, 'شیش': 6, 'شیشم': 6,
    'هفت': 7, 'هفتم': 7,
    'هشت': 8, 'هشتم': 8,
    'نهم': 9,
    'ده': 10, 'دهم': 10,
    'یازده': 11, 'یازدهم': 11,
    'دوازده': 12, 'دوازدهم': 12,
    'سیزده': 13, 'سیزدهم': 13,
    'چهارده': 14, 'چهاردهم': 14,
    'پانزده': 15, 'پانزدهم': 15, 'پونزده': 15, 'پونزدهم': 15,
    'شانزده': 16, 'شانزدهم': 16, 'شونزده': 16, 'شونزدهم': 16,
    'هفده': 17, 'هفدهم': 17, 'هیفده': 17, 'هیفدهم': 17,
    'هجده': 18, 'هجدهم': 18, 'هیجده': 18, 'هیجدهم': 18,
    'نوزده': 19, 'نوزدهم': 19,
    'بیست': 20, 'بیستم': 20,
  });

  const EMPTY_UNIT_EXPLICIT_GRADE_WORDS = Object.freeze({
    'دهم': 10,
    'یازدهم': 11,
    'دوازدهم': 12,
  });

  const EMPTY_UNIT_CARDINAL_GRADE_WORDS = Object.freeze({
    'ده': 10,
    'یازده': 11,
    'دوازده': 12,
  });

  const EMPTY_UNIT_NON_HS_GRADE_WORDS = Object.freeze({
    'اول': 1,
    'دوم': 2,
    'سوم': 3,
    'چهارم': 4,
    'پنجم': 5,
    'ششم': 6,
    'هفتم': 7,
    'هشتم': 8,
    'نهم': 9,
  });

  const EMPTY_UNIT_GRADE_PREFIXES = new Set(['پایه', 'سال', 'کلاس']);
  const EMPTY_UNIT_STRICT_LESSON_WORDS = new Set(['درس', 'دروس', 'درسها', 'درسهای', 'درسای']);
  const EMPTY_UNIT_LESSON_SUFFIXES = new Set(['ها', 'های', 'ای', 'ی', 'شماره']);
  const EMPTY_UNIT_REVIEW_WORDS = new Set([
    'مرور', 'مطالعه', 'خواندن', 'خوندن', 'تکمیل', 'بازخوانی', 'پیشخوانی', 'جمعبندی', 'تورق',
  ]);
  const EMPTY_UNIT_NON_UNIT_PREFIXES = new Set([
    'جلسه', 'جلسات', 'ج', 'کلاس', 'فیلم', 'ویدیو', 'ویدئو', 'قسمت', 'اپیزود', 'پارت', 'باکس', 'نوبت',
    'صفحه', 'صفحات', 'ص', 'فصل', 'فصول', 'ف', 'گفتار', 'بخش',
    'آزمون', 'ازمون', 'امتحان', 'کوئیز', 'کوییز',
    'تست', 'تستها', 'تستهای', 'تستای', 'ت',
    'سوال', 'سؤال', 'سوالات', 'سؤالات', 'تمرین', 'مثال', 'نکته', 'نکات', 'شماره', 'مبحث', 'بیت', 'ابیات',
    'کارگاه', 'گام', 'مرحله', 'سطح', 'تیپ', 'دوره', 'دور', 'بار', 'مرتبه', 'دفعه',
    'جلد', 'نسخه', 'چاپ', 'گزینه', 'هفته', 'روز', 'ماه', 'ساعت', 'دقیقه', 'ثانیه',
  ]);
  const EMPTY_UNIT_TRAILING_QUANTIFIERS = new Set([
    'تست', 'تستی', 'تستها', 'تستهای', 'تستای',
    'سوال', 'سؤال', 'سوالات', 'سؤالات', 'تمرین', 'مثال',
    'صفحه', 'صفحات', 'ص',
    'دقیقه', 'دق', 'ساعت', 'ساعته', 'ساعتی', 'ثانیه', 'ربع', 'نیم',
    'صبح', 'ظهر', 'عصر', 'شب', 'بامداد', 'بعدازظهر',
    'پارت', 'باکس', 'بار', 'مرتبه', 'دفعه', 'دور', 'مرحله', 'عدد', 'مورد',
    'بیت', 'ابیات', 'شعر', 'لغت', 'لغات', 'کلمه', 'واژه', 'نکته', 'نکات', 'خط', 'پاراگراف',
    'آزمون', 'ازمون', 'امتحان', 'جلسه', 'جلسات', 'فصل', 'فصول', 'بخش', 'گفتار',
    'کتاب', 'جلد', 'روز', 'هفته', 'ماه', 'سال', 'درصد', '%', '٪',
    'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'ابان', 'آذر', 'اذر', 'دی', 'بهمن', 'اسفند',
  ]);
  const EMPTY_UNIT_OTHER_SUBJECTS = new Set([
    'عربی', 'عرب', 'فنون', 'نگارش',
    'تاریخ', 'جغرافیا', 'جغرافی', 'منطق', 'اقتصاد', 'فلسفه', 'روانشناسی',
    'دینی', 'دین', 'معارف', 'قرآن', 'قران', 'احکام', 'اصول', 'عقاید', 'اخلاق',
    'ریاضی', 'ریاضیات', 'حسابان', 'هندسه', 'گسسته', 'آمار', 'امار', 'احتمال',
    'فیزیک', 'شیمی', 'زیست', 'زیستشناسی', 'زمین', 'زمینشناسی', 'علوم',
    'زبان', 'انگلیسی', 'سلامت', 'بهداشت', 'هویت', 'مدیریت', 'تفکر',
    'مطالعات', 'پیامها', 'هوش', 'مهارت', 'تعلیم', 'تربیت', 'انشا', 'انشاء',
  ]);
  const EMPTY_UNIT_CLAUSE_SEPARATORS = new Set(['\n', '+', ';', '؛', '|']);
  const EMPTY_UNIT_LIST_CONNECTORS = new Set(['و', '،', ',']);
  const EMPTY_UNIT_RANGE_CONNECTORS = new Set(['تا', 'الی', '-', '–', '—']);
  const EMPTY_UNIT_SINGLE_EXCLUSIONS = new Set(['بجز', 'جز', 'بدون', 'منهای', 'منها', 'غیراز', 'حذف', 'حذفی']);

  function normalizeEmptyUnitText(raw) {
    if (raw === null || raw === undefined) return '';
    let s = stripHighlightMarkup(String(raw));
    if (!s) return '';
    s = toLatinDigits(s);
    s = s
      .replace(/[\u064A\u0649\u06CC\u06D0\u06CD]/g, 'ی')
      .replace(/[\u0643\u06AA]/g, 'ک')
      .replace(/[\u0629\u06C0\u06C1\u06C2]/g, 'ه')
      .replace(/[\u0623\u0625\u0671]/g, 'ا')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
      .replace(/[\u200C\u00A0]/g, ' ')
      .replace(/\r\n?/g, '\n');

    // Split common joined Persian tokens without lookbehind (Safari < 16.4)
    s = s
      .replace(/(^|[^آ-ی])جامعه(?=شناسی|دهم|یازدهم|دوازدهم|درس|دروس|مرور)/g, '$1جامعه ')
      .replace(/(^|[^آ-ی])فارسی(?=دهم|یازدهم|دوازدهم|درس|دروس|مرور)/g, '$1فارسی ')
      .replace(/(^|[^آ-ی])مرور(?=درس|دروس|فارسی|ادبیات|جامعه|چهار(?:م|ده|دهم)?|سیزده(?:م)?|پانزده(?:م)?|پونزده(?:م)?)/g, '$1مرور ')
      .replace(/(^|[^آ-ی])دروس(?=فارسی|ادبیات|جامعه)/g, '$1دروس ')
      .replace(/(^|[^آ-ی])درس(?=فارسی|ادبیات|جامعه)/g, '$1درس ');

    return s;
  }

  const EMPTY_UNIT_FAST_SUBJECT_RE = /(?:ف[\u0627\u0623\u0625\u0671]رس|[\u0627\u0623\u0625\u0671]دب[\u064A\u0649\u06CC\u06D0\u06CD][\u0627\u0623\u0625\u0671]ت|ج[\u0627\u0623\u0625\u0671]مع)/;
  // Exclude ZWNJ (\u200C) so normal Persian text stays on fast path (normalized to space)
  const EMPTY_UNIT_COMPLEX_MARKERS_RE = /\[\[\/?hl\]\]|[\u064B-\u065F\u0670\u0640\u200B\u200D-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/;
  const EMPTY_UNIT_TOKEN_RE = /(\n)|(\d{4}\/\d{1,2}\/\d{1,2}|\d{1,2}\/\d{1,2}\/\d{2,4})|(\d{1,2}:\d{2}(?::\d{2})?)|(\d+\.\d+)|(\d+)|([آ-یa-zA-Z]+)|([+\-–—\/,:،؛;()\[\]%٪|.])/g;

  function mayContainEmptyUnitSubject(topicStr, testsStr) {
    if (
      (topicStr && EMPTY_UNIT_COMPLEX_MARKERS_RE.test(topicStr)) ||
      (testsStr && EMPTY_UNIT_COMPLEX_MARKERS_RE.test(testsStr))
    ) {
      return true;
    }
    return Boolean(
      (topicStr && EMPTY_UNIT_FAST_SUBJECT_RE.test(topicStr)) ||
      (testsStr && EMPTY_UNIT_FAST_SUBJECT_RE.test(testsStr))
    );
  }

  function tokenizeEmptyUnitText(normalized) {
    const tokens = [];
    if (!normalized) return tokens;
    EMPTY_UNIT_TOKEN_RE.lastIndex = 0;
    let m;
    while ((m = EMPTY_UNIT_TOKEN_RE.exec(normalized)) !== null) {
      if (m[1]) {
        tokens.push({ type: 'sep', text: '\n' });
      } else if (m[2]) {
        tokens.push({ type: 'date', text: m[2] });
      } else if (m[3]) {
        tokens.push({ type: 'time', text: m[3] });
      } else if (m[4]) {
        tokens.push({ type: 'decimal', text: m[4] });
      } else if (m[5]) {
        tokens.push({ type: 'int', text: m[5], num: parseInt(m[5], 10) });
      } else if (m[6]) {
        tokens.push({ type: 'word', text: m[6].toLowerCase() });
      } else if (m[7]) {
        const ch = m[7];
        tokens.push({
          type: EMPTY_UNIT_CLAUSE_SEPARATORS.has(ch) ? 'sep' : 'punct',
          text: ch,
        });
      }
    }
    return tokens;
  }

  function getEmptyUnitTokenNumber(tok) {
    if (!tok) return null;
    if (tok.type === 'int') return tok.num;
    if (tok.type === 'word' && Object.prototype.hasOwnProperty.call(EMPTY_UNIT_WORD_NUMBERS, tok.text)) {
      return EMPTY_UNIT_WORD_NUMBERS[tok.text];
    }
    return null;
  }

  function peekNextNonParenIndex(tokens, idx) {
    let j = idx;
    while (j < tokens.length && tokens[j].type === 'punct' && (tokens[j].text === '(' || tokens[j].text === ')' || tokens[j].text === '[' || tokens[j].text === ']')) {
      j++;
    }
    return j;
  }

  function isUnitNumberTokenAt(tokens, idx) {
    const n = getEmptyUnitTokenNumber(tokens[idx]);
    return n !== null && n >= 1 && n <= 30;
  }

  function isShortLessonPrefixAt(tokens, idx) {
    const tok = tokens[idx];
    if (!tok || tok.type !== 'word' || tok.text !== 'د') return false;
    let j = idx + 1;
    if (j < tokens.length && tokens[j].type === 'punct' && (tokens[j].text === '.' || tokens[j].text === ':')) {
      j++;
    }
    return isUnitNumberTokenAt(tokens, j);
  }

  function matchStrictLessonKeywordAt(tokens, idx) {
    const tok = tokens[idx];
    if (!tok || tok.type !== 'word') return 0;
    if (EMPTY_UNIT_STRICT_LESSON_WORDS.has(tok.text)) {
      let consumed = 1;
      if (tok.text === 'درس' && idx + 1 < tokens.length && tokens[idx + 1].type === 'word' && EMPTY_UNIT_LESSON_SUFFIXES.has(tokens[idx + 1].text)) {
        consumed++;
      }
      if (idx + consumed < tokens.length && tokens[idx + consumed].type === 'word' && tokens[idx + consumed].text === 'شماره') {
        consumed++;
      }
      return consumed;
    }
    if (isShortLessonPrefixAt(tokens, idx)) {
      let consumed = 1;
      if (idx + 1 < tokens.length && tokens[idx + 1].type === 'punct' && (tokens[idx + 1].text === '.' || tokens[idx + 1].text === ':')) {
        consumed++;
      }
      return consumed;
    }
    return 0;
  }

  function matchReviewKeywordAt(tokens, idx) {
    const tok = tokens[idx];
    if (!tok || tok.type !== 'word') return 0;
    if (EMPTY_UNIT_REVIEW_WORDS.has(tok.text)) return 1;
    const next = tokens[idx + 1];
    if (next && next.type === 'word') {
      if (tok.text === 'جمع' && next.text === 'بندی') return 2;
      if (tok.text === 'پیش' && (next.text === 'خوانی' || next.text === 'خوندن')) return 2;
      if (tok.text === 'باز' && next.text === 'خوانی') return 2;
    }
    return 0;
  }

  function matchExclusionKeywordAt(tokens, idx) {
    const tok = tokens[idx];
    if (!tok || tok.type !== 'word') return 0;
    if (EMPTY_UNIT_SINGLE_EXCLUSIONS.has(tok.text)) return 1;
    const next = tokens[idx + 1];
    const next2 = tokens[idx + 2];
    if (next && next.type === 'word') {
      if (tok.text === 'به' && next.text === 'جز') return 2;
      if (tok.text === 'غیر' && next.text === 'از') return 2;
      if (tok.text === 'بغیر' && next.text === 'از') return 2;
      if (tok.text === 'به' && next.text === 'غیر') {
        return (next2 && next2.type === 'word' && next2.text === 'از') ? 3 : 2;
      }
    }
    return 0;
  }

  function matchSubjectAt(tokens, idx) {
    const tok = tokens[idx];
    if (!tok || tok.type !== 'word') return null;
    const w0 = tok.text;
    const w1 = (tokens[idx + 1] && tokens[idx + 1].type === 'word') ? tokens[idx + 1].text : '';
    const w2 = (tokens[idx + 2] && tokens[idx + 2].type === 'word') ? tokens[idx + 2].text : '';
    const w3 = (tokens[idx + 3] && tokens[idx + 3].type === 'word') ? tokens[idx + 3].text : '';

    if (w0 === 'علوم' && w1 === 'و' && w2 === 'فنون') {
      return { subject: 'other', consumed: w3 === 'ادبی' ? 4 : 3 };
    }
    if (w0 === 'علوم' && w1 === 'فنون') {
      return { subject: 'other', consumed: w2 === 'ادبی' ? 3 : 2 };
    }
    if (w0 === 'تاریخ' && w1 === 'ادبیات') {
      if (w2 === 'فارسی') {
        return { subject: 'farsi', consumed: 3 };
      }
      // Standalone "tarikh adabiat" without "farsi" belongs to literary arts (other)
      return { subject: 'other', consumed: 2 };
    }
    if (w0 === 'نگارش' && w1 === 'فارسی') {
      return { subject: 'other', consumed: 2 };
    }
    if (w0 === 'فارسی' && w1 === 'و' && w2 === 'نگارش') {
      return { subject: 'other', consumed: 3 };
    }
    if (w0 === 'ادبیات' && w1 === 'فارسی') {
      return { subject: 'farsi', consumed: 2 };
    }
    if (w0 === 'فارسی' && w1 === 'و' && w2 === 'ادبیات') {
      return { subject: 'farsi', consumed: 3 };
    }
    if (w0 === 'ادبیات' && w1 === 'عمومی') {
      return { subject: 'farsi', consumed: 2 };
    }
    if (w0 === 'ادبیات' && (w1 === 'اختصاصی' || w1 === 'تخصصی' || w1 === 'عربی' || w1 === 'عرب' || w1 === 'انگلیسی' || w1 === 'انسانی')) {
      return { subject: 'other', consumed: 2 };
    }
    if (w0 === 'ادبیات' && w1 === 'و' && w2 === 'علوم' && w3 === 'انسانی') {
      return { subject: 'other', consumed: 4 };
    }
    if (w0 === 'جامعه' && w1 === 'شناسی') {
      return { subject: 'jameeh', consumed: w2 === 'ی' ? 3 : 2 };
    }
    if (w0 === 'جامعهشناسی') {
      return { subject: 'jameeh', consumed: w1 === 'ی' ? 2 : 1 };
    }
    if (
      (w0 === 'دین' && w1 === 'و' && w2 === 'زندگی') ||
      (w0 === 'سلامت' && w1 === 'و' && w2 === 'بهداشت') ||
      (w0 === 'اصول' && w1 === 'و' && w2 === 'عقاید') ||
      (w0 === 'آمار' && w1 === 'و' && w2 === 'احتمال') ||
      (w0 === 'امار' && w1 === 'و' && w2 === 'احتمال') ||
      (w0 === 'ریاضی' && w1 === 'و' && w2 === 'آمار') ||
      (w0 === 'ریاضی' && w1 === 'و' && w2 === 'امار') ||
      (w0 === 'انسان' && w1 === 'و' && w2 === 'محیط')
    ) {
      return { subject: 'other', consumed: 3 };
    }
    if (
      (w0 === 'روان' && w1 === 'شناسی') ||
      (w0 === 'زیست' && w1 === 'شناسی') ||
      (w0 === 'زمین' && w1 === 'شناسی') ||
      (w0 === 'هویت' && w1 === 'اجتماعی') ||
      (w0 === 'مطالعات' && w1 === 'اجتماعی') ||
      (w0 === 'علوم' && (w1 === 'اجتماعی' || w1 === 'قرآنی' || w1 === 'قرانی' || w1 === 'انسانی')) ||
      (w0 === 'زبان' && w1 === 'انگلیسی') ||
      (w0 === 'پیام' && (w1 === 'ها' || w1 === 'های'))
    ) {
      return { subject: 'other', consumed: 2 };
    }

    if (w0 === 'جامعه') {
      return { subject: 'jameeh', consumed: w1 === 'ی' ? 2 : 1 };
    }
    if (w0 === 'فارسی') {
      return { subject: 'farsi', consumed: 1 };
    }
    if (w0 === 'ادبیات') {
      const prev = idx > 0 ? tokens[idx - 1] : null;
      if (prev && prev.type === 'word' && (prev.text === 'رشته' || prev.text === 'تاریخ')) {
        return { subject: 'other', consumed: 1 };
      }
      return { subject: 'farsi', consumed: 1 };
    }
    if (EMPTY_UNIT_OTHER_SUBJECTS.has(w0)) {
      return { subject: 'other', consumed: 1 };
    }
    return null;
  }

  const EMPTY_UNIT_STRICT_LESSON_TRAILING_ASPECTS = new Set([
    'تست', 'تستی', 'تستها', 'تستهای', 'تستای',
    'سوال', 'سؤال', 'سوالات', 'سؤالات', 'تمرین', 'مثال',
    'بیت', 'ابیات', 'شعر', 'لغت', 'لغات', 'کلمه', 'واژه', 'نکته', 'نکات',
  ]);

  function isTrailingQuantifierAt(tokens, numIdx, { allowTestAfterStrictLesson = false, afterStrictLesson = false, allowLessonPrefixAfter = false } = {}) {
    let qIdx = numIdx + 1;
    if (qIdx < tokens.length && tokens[qIdx].type === 'punct' && (tokens[qIdx].text === ')' || tokens[qIdx].text === ']')) {
      qIdx++;
    }
    const next = tokens[qIdx];
    if (!next) return false;
    const t = next.text;

    if (t === '%' || t === '٪') return true;
    if (next.type !== 'word') return false;

    // Treat "<N> dars" as lesson count unless preceded by grade/lesson keyword
    if ((t === 'درس' || t === 'دروس' || EMPTY_UNIT_STRICT_LESSON_WORDS.has(t)) && !afterStrictLesson) {
      if (allowLessonPrefixAfter) {
        const kwLen = matchStrictLessonKeywordAt(tokens, qIdx);
        if (kwLen > 0) {
          let afterKw = qIdx + kwLen;
          while (afterKw < tokens.length && tokens[afterKw].type === 'punct' && (tokens[afterKw].text === ':' || tokens[afterKw].text === '-' || tokens[afterKw].text === '–' || tokens[afterKw].text === '(')) {
            afterKw++;
          }
          if (isUnitNumberTokenAt(tokens, afterKw)) {
            return false;
          }
        }
      }
      return true;
    }
    if (t === 'د' && !isShortLessonPrefixAt(tokens, qIdx)) {
      return true;
    }
    if (t === 'تا') {
      let afterTa = qIdx + 1;
      const nestedStrict = matchStrictLessonKeywordAt(tokens, afterTa);
      if (nestedStrict > 0) afterTa += nestedStrict;
      return !isUnitNumberTokenAt(tokens, afterTa);
    }
    if (t === 'یا' && isUnitNumberTokenAt(tokens, qIdx + 1)) {
      return isTrailingQuantifierAt(tokens, qIdx + 1, { allowTestAfterStrictLesson: false, afterStrictLesson: false });
    }
    if (t === 'صفحه' || t === 'صفحات' || t === 'ص') {
      return !isUnitNumberTokenAt(tokens, qIdx + 1);
    }
    if (allowTestAfterStrictLesson && EMPTY_UNIT_STRICT_LESSON_TRAILING_ASPECTS.has(t)) {
      return false;
    }
    if (EMPTY_UNIT_TRAILING_QUANTIFIERS.has(t)) {
      return true;
    }
    return false;
  }

  function isGradeSwitchingAfterConnector(tokens, idx) {
    const tok = tokens[idx];
    if (!tok || tok.type !== 'word') return false;
    if (!Object.prototype.hasOwnProperty.call(EMPTY_UNIT_EXPLICIT_GRADE_WORDS, tok.text)) return false;
    const nextIdx = peekNextNonParenIndex(tokens, idx + 1);
    if (nextIdx >= tokens.length) return false;
    if (matchStrictLessonKeywordAt(tokens, nextIdx) > 0) return true;
    if (matchReviewKeywordAt(tokens, nextIdx) > 0) return true;
    if (matchSubjectAt(tokens, nextIdx)) return true;
    return false;
  }

  function hasExplicitUnitKeywordAheadInClause(tokens, startIdx) {
    for (let j = startIdx; j < tokens.length; j++) {
      const t = tokens[j];
      if (t.type === 'sep') break;
      if (matchSubjectAt(tokens, j)) break;
      if (matchStrictLessonKeywordAt(tokens, j) > 0 || matchReviewKeywordAt(tokens, j) > 0) {
        return true;
      }
    }
    return false;
  }

  function parseUnitList(tokens, startIdx, { strictLesson = false, afterStrictLesson = false } = {}) {
    const units = [];
    let i = startIdx;
    let first = true;

    while (i < tokens.length) {
      const numVal = getEmptyUnitTokenNumber(tokens[i]);
      if (numVal === null || numVal < 1 || numVal > 30) break;

      // Ignore date/fraction pairs like 4/15 outside explicit lesson clauses
      if (!strictLesson && tokens[i + 1] && tokens[i + 1].type === 'punct' && tokens[i + 1].text === '/' && isUnitNumberTokenAt(tokens, i + 2)) {
        i += 3;
        break;
      }

      const allowTest = first && strictLesson && afterStrictLesson;
      if (isTrailingQuantifierAt(tokens, i, { allowTestAfterStrictLesson: allowTest, afterStrictLesson: first && afterStrictLesson })) {
        i += 1;
        break;
      }

      const nextTok = tokens[i + 1];
      if (nextTok && EMPTY_UNIT_RANGE_CONNECTORS.has(nextTok.text)) {
        let afterRangeIdx = i + 2;
        const rangeStrict = matchStrictLessonKeywordAt(tokens, afterRangeIdx);
        if (rangeStrict > 0) afterRangeIdx += rangeStrict;
        if (isUnitNumberTokenAt(tokens, afterRangeIdx)) {
          if (isTrailingQuantifierAt(tokens, afterRangeIdx, { allowTestAfterStrictLesson: false, afterStrictLesson: rangeStrict > 0 })) {
            i = afterRangeIdx + 1;
            break;
          }
          // Record only range endpoints to avoid false positives on wide ranges (e.g. 1..10)
          units.push(numVal);
          units.push(getEmptyUnitTokenNumber(tokens[afterRangeIdx]));
          i = afterRangeIdx + 1;
          first = false;
          if (i < tokens.length && (EMPTY_UNIT_LIST_CONNECTORS.has(tokens[i].text) || (strictLesson && tokens[i].text === '/') || (tokens[i].text === '-' || tokens[i].text === '–' || tokens[i].text === '—'))) {
            let probe = i + 1;
            const subStrict = matchStrictLessonKeywordAt(tokens, probe);
            if (subStrict > 0) probe += subStrict;
            if (!isGradeSwitchingAfterConnector(tokens, probe) && isUnitNumberTokenAt(tokens, probe)) {
              i = probe;
              continue;
            }
          }
          break;
        }
      }

      units.push(numVal);
      i += 1;
      first = false;

      if (i < tokens.length && (EMPTY_UNIT_LIST_CONNECTORS.has(tokens[i].text) || (strictLesson && tokens[i].text === '/'))) {
        let probe = i + 1;
        const subStrict = matchStrictLessonKeywordAt(tokens, probe);
        if (subStrict > 0) probe += subStrict;
        if (isGradeSwitchingAfterConnector(tokens, probe)) {
          break;
        }
        if (isUnitNumberTokenAt(tokens, probe)) {
          i = probe;
          continue;
        }
      }
      break;
    }

    return { units, nextIdx: i };
  }

  function skipNonUnitNumbers(tokens, startIdx) {
    let i = startIdx;
    if (i < tokens.length && tokens[i].type === 'punct' && (tokens[i].text === '.' || tokens[i].text === ':')) {
      i++;
    }
    while (i < tokens.length) {
      if (tokens[i].type === 'int' || tokens[i].type === 'decimal' || tokens[i].type === 'date' || tokens[i].type === 'time' || getEmptyUnitTokenNumber(tokens[i]) !== null) {
        i++;
        if (i < tokens.length && (EMPTY_UNIT_LIST_CONNECTORS.has(tokens[i].text) || EMPTY_UNIT_RANGE_CONNECTORS.has(tokens[i].text) || tokens[i].text === '/')) {
          const probe = i + 1;
          if (probe < tokens.length && (tokens[probe].type === 'int' || getEmptyUnitTokenNumber(tokens[probe]) !== null) && !isGradeSwitchingAfterConnector(tokens, probe)) {
            i = probe;
            continue;
          }
        }
      }
      break;
    }
    return i;
  }

  function detectEmptyPlannerUnits(topicRaw, testsRaw) {
    const topicStr = (topicRaw === null || topicRaw === undefined) ? '' : String(topicRaw);
    const testsStr = (testsRaw === null || testsRaw === undefined) ? '' : String(testsRaw);
    if (!topicStr && !testsStr) return [];
    if (!mayContainEmptyUnitSubject(topicStr, testsStr)) return [];

    const matchesByKey = new Map();

    const recordUnitMatches = (subject, grades, unitNum) => {
      const book = EMPTY_BOOK_UNITS[subject];
      if (!book || !Array.isArray(grades) || grades.length === 0) return;
      for (let g = 0; g < grades.length; g++) {
        const grade = grades[g];
        const emptyList = book.grades[grade];
        if (emptyList && emptyList.includes(unitNum)) {
          const key = `${subject}:${grade}:${unitNum}`;
          if (!matchesByKey.has(key)) {
            const gradeLabel = EMPTY_UNIT_GRADE_LABELS[grade] || toPersianDigits(grade);
            matchesByKey.set(key, {
              subjectKey: subject,
              subjectLabel: book.label,
              grade,
              gradeLabel,
              unit: unitNum,
              label: `${book.label} ${gradeLabel} درس ${toPersianDigits(unitNum)}`,
            });
          }
        }
      }
    };

    const ctx = {
      subject: null,
      grades: [],
      gradeFromBookNum: false,
      hasUnitSinceGrade: false,
      pendingUnits: [],
      leadingReviewActive: false,
      justSawSubject: false,
      sawConnectorSinceGrade: false,
    };

    const flushPendingUnits = () => {
      if (!ctx.subject || ctx.subject === 'other' || ctx.grades.length === 0 || ctx.pendingUnits.length === 0) {
        return;
      }
      for (let k = 0; k < ctx.pendingUnits.length; k++) {
        const entry = ctx.pendingUnits[k];
        if (ctx.gradeFromBookNum && !entry.explicitKeyword) continue;
        recordUnitMatches(ctx.subject, ctx.grades, entry.unit);
      }
      ctx.pendingUnits = [];
      ctx.hasUnitSinceGrade = true;
    };

    const applyGrade = (gradeList, fromBookNum) => {
      if (ctx.hasUnitSinceGrade || ctx.gradeFromBookNum || fromBookNum || !ctx.sawConnectorSinceGrade || ctx.grades.length === 0) {
        ctx.grades = gradeList.slice();
        ctx.hasUnitSinceGrade = false;
        ctx.gradeFromBookNum = Boolean(fromBookNum);
      } else {
        for (let g = 0; g < gradeList.length; g++) {
          if (!ctx.grades.includes(gradeList[g])) {
            ctx.grades.push(gradeList[g]);
          }
        }
      }
      ctx.sawConnectorSinceGrade = false;
      ctx.justSawSubject = false;
      flushPendingUnits();
    };

    const emitUnits = (units, explicitKeyword) => {
      if (!Array.isArray(units) || units.length === 0) return;
      ctx.justSawSubject = false;
      ctx.sawConnectorSinceGrade = false;
      if (ctx.subject === 'other') return;
      if (ctx.subject && ctx.grades.length > 0) {
        if (ctx.gradeFromBookNum && !explicitKeyword) return;
        for (let u = 0; u < units.length; u++) {
          recordUnitMatches(ctx.subject, ctx.grades, units[u]);
        }
        ctx.hasUnitSinceGrade = true;
      } else {
        for (let u = 0; u < units.length; u++) {
          ctx.pendingUnits.push({ unit: units[u], explicitKeyword: Boolean(explicitKeyword) });
        }
      }
    };

    const scanField = (rawText, allowBareUnit) => {
      const normalized = normalizeEmptyUnitText(rawText);
      if (!normalized) return;
      const tokens = tokenizeEmptyUnitText(normalized);
      if (tokens.length === 0) return;

      for (let i = 0; i < tokens.length; ) {
        const tok = tokens[i];

        if (tok.type === 'sep') {
          ctx.pendingUnits = [];
          ctx.leadingReviewActive = false;
          ctx.justSawSubject = false;
          ctx.sawConnectorSinceGrade = false;
          if (ctx.grades.length > 0) {
            ctx.hasUnitSinceGrade = true;
          }
          i++;
          continue;
        }

        if (tok.type === 'date' || tok.type === 'time' || tok.type === 'decimal') {
          ctx.justSawSubject = false;
          ctx.sawConnectorSinceGrade = false;
          i++;
          continue;
        }

        if (tok.type === 'punct') {
          if (tok.text === '،' || tok.text === ',') {
            ctx.sawConnectorSinceGrade = ctx.grades.length > 0 && !ctx.hasUnitSinceGrade;
          } else if (tok.text !== '(' && tok.text !== ')' && tok.text !== '[' && tok.text !== ']' && tok.text !== ':' && tok.text !== '-' && tok.text !== '–' && tok.text !== '—') {
            ctx.justSawSubject = false;
          }
          i++;
          continue;
        }

        if (tok.type === 'word' && tok.text === 'و') {
          if (ctx.grades.length > 0 && !ctx.hasUnitSinceGrade) {
            ctx.sawConnectorSinceGrade = true;
          }
          i++;
          continue;
        }

        const exclLen = matchExclusionKeywordAt(tokens, i);
        if (exclLen > 0) {
          let probe = i + exclLen;
          if (probe < tokens.length && tokens[probe].type === 'punct' && tokens[probe].text === ':') {
            probe++;
          }
          const subStrict = matchStrictLessonKeywordAt(tokens, probe);
          if (subStrict > 0 && isUnitNumberTokenAt(tokens, probe + subStrict)) {
            const skipped = parseUnitList(tokens, probe + subStrict, { strictLesson: true, afterStrictLesson: true });
            i = skipped.nextIdx;
            continue;
          }
          if (isUnitNumberTokenAt(tokens, probe)) {
            const skipped = parseUnitList(tokens, probe, { strictLesson: false, afterStrictLesson: false });
            i = skipped.nextIdx;
            continue;
          }
          i += exclLen;
          continue;
        }

        const subjMatch = matchSubjectAt(tokens, i);
        if (subjMatch) {
          if (subjMatch.subject === 'other') {
            ctx.subject = 'other';
            ctx.grades = [];
            ctx.gradeFromBookNum = false;
            ctx.hasUnitSinceGrade = false;
            ctx.pendingUnits = [];
            ctx.justSawSubject = false;
            ctx.sawConnectorSinceGrade = false;
          } else if (ctx.subject === null) {
            ctx.subject = subjMatch.subject;
            ctx.justSawSubject = true;
            flushPendingUnits();
          } else {
            ctx.subject = subjMatch.subject;
            ctx.grades = [];
            ctx.gradeFromBookNum = false;
            ctx.hasUnitSinceGrade = false;
            ctx.pendingUnits = [];
            ctx.justSawSubject = true;
            ctx.sawConnectorSinceGrade = false;
          }
          i += subjMatch.consumed;
          continue;
        }

        if (tok.type === 'word' && EMPTY_UNIT_GRADE_PREFIXES.has(tok.text)) {
          let probe = i + 1;
          if (probe < tokens.length && tokens[probe].type === 'word' && tokens[probe].text === 'ی') {
            probe++;
          }
          if (probe < tokens.length) {
            const gTok = tokens[probe];
            if (gTok.type === 'int' && gTok.num >= 1 && gTok.num <= 12) {
              applyGrade([gTok.num], false);
              i = probe + 1;
              continue;
            }
            if (gTok.type === 'word') {
              if (Object.prototype.hasOwnProperty.call(EMPTY_UNIT_EXPLICIT_GRADE_WORDS, gTok.text)) {
                applyGrade([EMPTY_UNIT_EXPLICIT_GRADE_WORDS[gTok.text]], false);
                i = probe + 1;
                continue;
              }
              if (Object.prototype.hasOwnProperty.call(EMPTY_UNIT_CARDINAL_GRADE_WORDS, gTok.text)) {
                applyGrade([EMPTY_UNIT_CARDINAL_GRADE_WORDS[gTok.text]], false);
                i = probe + 1;
                continue;
              }
              if (Object.prototype.hasOwnProperty.call(EMPTY_UNIT_NON_HS_GRADE_WORDS, gTok.text)) {
                applyGrade([EMPTY_UNIT_NON_HS_GRADE_WORDS[gTok.text]], false);
                i = probe + 1;
                continue;
              }
            }
          }
          i++;
          continue;
        }

        const strictLen = matchStrictLessonKeywordAt(tokens, i);
        if (strictLen > 0) {
          let probe = i + strictLen;
          while (probe < tokens.length && tokens[probe].type === 'punct' && (tokens[probe].text === ':' || tokens[probe].text === '-' || tokens[probe].text === '–' || tokens[probe].text === '(')) {
            probe++;
          }
          const parsed = parseUnitList(tokens, probe, { strictLesson: true, afterStrictLesson: true });
          emitUnits(parsed.units, true);
          i = Math.max(i + strictLen, parsed.nextIdx);
          continue;
        }

        const revLen = matchReviewKeywordAt(tokens, i);
        if (revLen > 0) {
          let probe = i + revLen;
          while (probe < tokens.length && (
            (tokens[probe].type === 'punct' && (tokens[probe].text === ':' || tokens[probe].text === '-' || tokens[probe].text === '–' || tokens[probe].text === '(')) ||
            (tokens[probe].type === 'word' && (tokens[probe].text === 'از' || tokens[probe].text === 'روی' || tokens[probe].text === 'بر'))
          )) {
            probe++;
          }
          const nestedStrict = matchStrictLessonKeywordAt(tokens, probe);
          if (nestedStrict > 0) {
            let numProbe = probe + nestedStrict;
            while (numProbe < tokens.length && tokens[numProbe].type === 'punct' && (tokens[numProbe].text === ':' || tokens[numProbe].text === '-' || tokens[numProbe].text === '(')) {
              numProbe++;
            }
            const parsed = parseUnitList(tokens, numProbe, { strictLesson: true, afterStrictLesson: true });
            emitUnits(parsed.units, true);
            i = Math.max(probe + nestedStrict, parsed.nextIdx);
            continue;
          }
          if (probe < tokens.length && tokens[probe].type === 'word' && EMPTY_UNIT_NON_UNIT_PREFIXES.has(tokens[probe].text)) {
            i = probe;
            continue;
          }
          if (probe < tokens.length && (matchSubjectAt(tokens, probe) || (tokens[probe].type === 'word' && (Object.prototype.hasOwnProperty.call(EMPTY_UNIT_EXPLICIT_GRADE_WORDS, tokens[probe].text) || EMPTY_UNIT_GRADE_PREFIXES.has(tokens[probe].text))))) {
            ctx.leadingReviewActive = true;
            i = probe;
            continue;
          }
          if (isUnitNumberTokenAt(tokens, probe)) {
            const parsed = parseUnitList(tokens, probe, { strictLesson: false, afterStrictLesson: false });
            emitUnits(parsed.units, true);
            i = Math.max(i + revLen, parsed.nextIdx);
            continue;
          }
          i += revLen;
          continue;
        }

        if (tok.type === 'word' && EMPTY_UNIT_NON_UNIT_PREFIXES.has(tok.text)) {
          ctx.justSawSubject = false;
          ctx.sawConnectorSinceGrade = false;
          i = skipNonUnitNumbers(tokens, i + 1);
          continue;
        }

        if (tok.type === 'word' && Object.prototype.hasOwnProperty.call(EMPTY_UNIT_EXPLICIT_GRADE_WORDS, tok.text)) {
          applyGrade([EMPTY_UNIT_EXPLICIT_GRADE_WORDS[tok.text]], false);
          i++;
          continue;
        }

        if (tok.type === 'word' && Object.prototype.hasOwnProperty.call(EMPTY_UNIT_NON_HS_GRADE_WORDS, tok.text)) {
          if (ctx.grades.length === 0) {
            applyGrade([EMPTY_UNIT_NON_HS_GRADE_WORDS[tok.text]], false);
            i++;
            continue;
          }
        }

        if (ctx.justSawSubject && (ctx.subject === 'farsi' || ctx.subject === 'jameeh')) {
          let candidateGrade = null;
          let isBookNum = false;
          if (tok.type === 'int') {
            if (tok.num === 10 || tok.num === 11 || tok.num === 12) {
              candidateGrade = tok.num;
            } else if (tok.num === 1 || tok.num === 2 || tok.num === 3) {
              candidateGrade = tok.num + 9;
              isBookNum = true;
            } else if (tok.num >= 7 && tok.num <= 9 && hasExplicitUnitKeywordAheadInClause(tokens, i + 1)) {
              candidateGrade = tok.num;
            }
          } else if (tok.type === 'word' && Object.prototype.hasOwnProperty.call(EMPTY_UNIT_CARDINAL_GRADE_WORDS, tok.text)) {
            candidateGrade = EMPTY_UNIT_CARDINAL_GRADE_WORDS[tok.text];
          }

          if (candidateGrade !== null && !isTrailingQuantifierAt(tokens, i, { allowTestAfterStrictLesson: false, afterStrictLesson: false, allowLessonPrefixAfter: true })) {
            const afterNumIdx = peekNextNonParenIndex(tokens, i + 1);
            const afterTok = tokens[afterNumIdx];
            const isRangeAfter = Boolean(afterTok && EMPTY_UNIT_RANGE_CONNECTORS.has(afterTok.text) && isUnitNumberTokenAt(tokens, afterNumIdx + 1));
            const isSlashAfter = Boolean(afterTok && afterTok.type === 'punct' && afterTok.text === '/' && isUnitNumberTokenAt(tokens, afterNumIdx + 1));
            const isListAfter = Boolean(afterTok && EMPTY_UNIT_LIST_CONNECTORS.has(afterTok.text) && isUnitNumberTokenAt(tokens, afterNumIdx + 1));

            if (!isRangeAfter && !isSlashAfter) {
              if (!isListAfter) {
                applyGrade([candidateGrade], isBookNum);
                i++;
                continue;
              }
              const hasExplicitKw = ctx.pendingUnits.some(p => p.explicitKeyword) || hasExplicitUnitKeywordAheadInClause(tokens, afterNumIdx + 1);
              if (hasExplicitKw) {
                const multiGrades = [candidateGrade];
                let probe = afterNumIdx;
                let allValidGrades = true;
                while (probe < tokens.length && EMPTY_UNIT_LIST_CONNECTORS.has(tokens[probe].text)) {
                  const gTok = tokens[probe + 1];
                  if (!gTok) {
                    allValidGrades = false;
                    break;
                  }
                  let gVal = null;
                  if (isBookNum) {
                    if (gTok.type === 'int' && gTok.num >= 1 && gTok.num <= 3) gVal = gTok.num + 9;
                  } else if (gTok.type === 'int' && gTok.num >= 10 && gTok.num <= 12) {
                    gVal = gTok.num;
                  } else if (gTok.type === 'word' && Object.prototype.hasOwnProperty.call(EMPTY_UNIT_EXPLICIT_GRADE_WORDS, gTok.text)) {
                    gVal = EMPTY_UNIT_EXPLICIT_GRADE_WORDS[gTok.text];
                  }
                  if (gVal === null) {
                    allValidGrades = false;
                    break;
                  }
                  multiGrades.push(gVal);
                  probe += 2;
                }
                if (allValidGrades && multiGrades.length > 1) {
                  applyGrade(multiGrades, isBookNum);
                  i = probe;
                  continue;
                }
              }
            }
          }
        }

        if ((allowBareUnit || ctx.leadingReviewActive) && isUnitNumberTokenAt(tokens, i) && ctx.subject && ctx.subject !== 'other' && ctx.grades.length > 0 && !ctx.gradeFromBookNum) {
          const parsed = parseUnitList(tokens, i, { strictLesson: false, afterStrictLesson: false });
          emitUnits(parsed.units, ctx.leadingReviewActive);
          i = Math.max(i + 1, parsed.nextIdx);
          continue;
        }

        if (tok.type === 'word' && tok.text !== 'ی' && tok.text !== 'کتاب') {
          ctx.justSawSubject = false;
        }
        ctx.sawConnectorSinceGrade = false;
        i++;
      }
    };

    scanField(topicRaw, true);
    // Carry subject/grade context into tests box, but disallow bare numbers as units there
    ctx.pendingUnits = [];
    ctx.leadingReviewActive = false;
    ctx.justSawSubject = Boolean(ctx.justSawSubject && ctx.grades.length === 0);
    ctx.sawConnectorSinceGrade = false;
    if (ctx.grades.length > 0) {
      ctx.hasUnitSinceGrade = true;
    }
    scanField(testsRaw, false);

    return Array.from(matchesByKey.values());
  }

  const EMPTY_UNIT_WARNING_CACHE_MAX = 512;
  const emptyUnitWarningCache = new Map();

  function getPlannerCellEmptyUnitWarning(item) {
    if (!item || typeof item !== 'object') return null;
    if (typeof isPlannerCellSpecial === 'function' && isPlannerCellSpecial(item)) return null;
    if (typeof isPlannerCellRest === 'function' && isPlannerCellRest(item)) return null;
    const topicStr = item.topic ? String(item.topic) : '';
    const testsStr = item.tests ? String(item.tests) : '';
    if (!topicStr && !testsStr) return null;
    if (!mayContainEmptyUnitSubject(topicStr, testsStr)) return null;

    const cacheKey = topicStr + '\u0000' + testsStr;
    if (emptyUnitWarningCache.has(cacheKey)) {
      return emptyUnitWarningCache.get(cacheKey);
    }

    const matches = detectEmptyPlannerUnits(topicStr, testsStr);
    let result = null;
    if (matches.length > 0) {
      const quotedLabels = matches.map(m => `«${m.label}»`);
      const joined = quotedLabels.length === 1
        ? quotedLabels[0]
        : `${quotedLabels.slice(0, -1).join('، ')} و ${quotedLabels[quotedLabels.length - 1]}`;
      const verb = matches.length === 1 ? 'است' : 'هستند';
      const message = `هشدار: ${joined} درس آزاد (بدون محتوا و اختیاری) ${verb}.`;
      const signature = matches.map(m => `${m.subjectKey}:${m.grade}:${m.unit}`).join('|');

      result = {
        hasWarning: true,
        matches,
        signature,
        message,
      };
    }

    if (emptyUnitWarningCache.size >= EMPTY_UNIT_WARNING_CACHE_MAX) {
      emptyUnitWarningCache.clear();
    }
    emptyUnitWarningCache.set(cacheKey, result);
    return result;
  }
