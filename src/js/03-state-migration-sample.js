    // ==========================================
  // مدیریت نسخه‌های ساختار داده (Schema Versioning & Migration)
  // ==========================================
  const isPlainObject = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));
  const hasProgressData = (entry) =>
    isPlainObject(entry) && ['status', 'r1', 'r2', 'r3'].some(k => String(entry[k] ?? '').trim() !== '');

  // نرمال‌سازی حروف فارسی و عربی (تبدیل ي/ى و ك و حذف فواصل نامرئی)
  function normalizePersianText(str) {
    if (typeof str !== 'string') return '';
    return str
      .replace(/[\u064A\u0649]/g, '\u06CC') // ي / ى -> ی
      .replace(/\u0643/g, '\u06A9') // ك -> ک
      .replace(/[\u200C\u200B\uFEFF]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function getFirstDefinedProp(obj, keys) {
    if (!obj || typeof obj !== 'object') return undefined;
    for (const k of keys) {
      if (obj[k] !== undefined && obj[k] !== null) {
        return obj[k];
      }
    }
    return undefined;
  }

  // استخراج خودکار و جامع فیلدهای مشخصات دانش‌آموز از نسخه‌های قدیمی و مترادف‌های فارسی و انگلیسی
  function normalizeLegacyStudent(src) {
    if (!src || typeof src !== 'object') return {};
    const s = { ...src };
    const getFirst = (keys) => getFirstDefinedProp(s, keys);
    const out = {};

    // ۱. نام و نام خانوادگی
    const rawFullName = getFirst([
      'fullName', 'full_name', 'name', 'studentName', 'student_name',
      'نام_کامل', 'نام کامل', 'نام_و_نام_خانوادگی', 'نام و نام خانوادگی',
      'نام_دانش_آموز', 'نام دانش آموز', 'دانش‌آموز', 'دانش آموز'
    ]);

    const rawFirstName = getFirst(['firstName', 'first_name', 'fname', 'نام_کوچک', 'نام کوچک', 'نام']);
    const rawLastName = getFirst(['lastName', 'last_name', 'family', 'familyName', 'family_name', 'lname', 'نام_خانوادگی', 'نام خانوادگی', 'فامیلی']);

    if (rawFullName !== undefined || rawFirstName !== undefined || rawLastName !== undefined) {
      let fullName = String(rawFullName ?? '').trim();
      let firstName = String(rawFirstName ?? '').trim();
      let lastName = String(rawLastName ?? '').trim();

      if (!fullName && (firstName || lastName)) {
        fullName = `${firstName} ${lastName}`.trim();
      } else if (fullName && (!firstName && !lastName)) {
        const parts = fullName.split(/\s+/);
        firstName = parts[0] || '';
        lastName = parts.slice(1).join(' ') || '';
      }

      out.fullName = fullName;
      out.firstName = firstName;
      out.lastName = lastName;
    }

    // ۲. نام مدرسه
    const rawSchoolName = getFirst([
      'schoolName', 'school_name', 'school', 'schoolTitle', 'school_title',
      'مدرسه', 'نام_مدرسه', 'نام مدرسه', 'دبیرستان'
    ]);
    if (rawSchoolName !== undefined) {
      out.schoolName = String(rawSchoolName).trim();
    }

    // ۳. رشته تحصیلی (با نرمال‌سازی حروف عربی و نیم‌فاصله)
    const rawField = getFirst([
      'fieldOfStudy', 'field_of_study', 'field', 'major', 'studyField', 'study_field', 'branch', 'reshteh',
      'رشته', 'رشته_تحصیلی', 'رشته تحصیلی'
    ]);
    if (rawField !== undefined) {
      let fieldOfStudy = normalizePersianText(String(rawField));
      if (fieldOfStudy) {
        if (/تجربی/.test(fieldOfStudy)) fieldOfStudy = 'علوم تجربی';
        else if (/ریاضی/.test(fieldOfStudy)) fieldOfStudy = 'ریاضی و فیزیک';
        else if (/انسانی/.test(fieldOfStudy)) fieldOfStudy = 'ادبیات و علوم انسانی';
        else if (/معارف/.test(fieldOfStudy)) fieldOfStudy = 'علوم و معارف اسلامی';
        else if (/زبان/.test(fieldOfStudy)) fieldOfStudy = 'منحصرا زبان';
        else if (/(?:^|\s)هنر(?:\s|$)/.test(fieldOfStudy)) fieldOfStudy = 'هنر';
        else if (/تیزهوشان|سمپاد/i.test(fieldOfStudy)) fieldOfStudy = 'تیزهوشان';
        else if (/ماده\s*[2۲٢][8۸٨]/i.test(fieldOfStudy)) fieldOfStudy = 'ماده ۲۸';
      }
      out.fieldOfStudy = fieldOfStudy;
    }

    // ۴. مشاور و مشاور ناظر (مقادیر پیش‌فرض سازمانی در صورت نبود کلید از defaults.student خوانده می‌شوند)
    const rawCounselor = getFirst([
      'counselorName', 'counselor_name', 'counselor', 'advisor', 'consultant', 'moshaver',
      'مشاور', 'نام_مشاور', 'نام مشاور', 'مشاور_تحصیلی'
    ]);
    if (rawCounselor !== undefined) {
      out.counselorName = String(rawCounselor).trim();
    }

    const rawSupervisor = getFirst([
      'supervisorCounselor', 'supervisor_counselor', 'supervisor', 'mentor', 'nazer',
      'مشاور_ناظر', 'مشاور ناظر', 'ناظر', 'سرپرست'
    ]);
    if (rawSupervisor !== undefined) {
      out.supervisorCounselor = String(rawSupervisor).trim();
    }

    // ۵. تلفن همراه
    const rawPhone = getFirst([
      'phone', 'phone_number', 'phoneNumber', 'mobile', 'mobileNumber', 'mobile_number',
      'tel', 'cell', 'contact', 'تلفن', 'شماره_تماس', 'شماره تماس', 'موبایل',
      'شماره_موبایل', 'شماره همراه'
    ]);
    if (rawPhone !== undefined) {
      out.phone = String(rawPhone).trim();
    }

    // ۶. آزمون آزمایشی
    const rawExams = getFirst([
      'exams', 'exam', 'targetExam', 'target_exam', 'tests', 'azmoon',
      'آزمون', 'نام_آزمون', 'آزمون_هدف', 'آزمون آزمایشی'
    ]);
    if (rawExams !== undefined) {
      out.exams = String(rawExams).trim();
    }

    // ۷. هفته مطالعاتی
    const rawWeeks = getFirst([
      'weeksPassed', 'weeks_passed', 'week', 'weekNumber', 'week_number', 'currentWeek', 'current_week',
      'هفته', 'هفته_مطالعاتی', 'هفته مطالعاتی', 'شماره_هفته'
    ]);
    if (rawWeeks !== undefined) {
      out.weeksPassed = String(rawWeeks).trim();
    }

    // ۸. بازه زمانی برنامه
    const rawTimeframe = getFirst([
      'timeframe', 'time_frame', 'dateRange', 'date_range', 'period', 'dates', 'date', 'baze',
      'بازه', 'بازه_زمانی', 'بازه زمانی', 'تاریخ', 'تاریخ_برنامه'
    ]);
    if (rawTimeframe !== undefined) {
      out.timeframe = String(rawTimeframe).trim();
    }

    // ۹. یادداشت‌ها و استراتژی مشاور
    const rawExtraNotes = getFirst([
      'extraNotes', 'extra_notes', 'notes', 'description', 'strategy', 'advice',
      'counselorNotes', 'counselor_notes', 'comments', 'توضیحات', 'یادداشت',
      'استراتژی', 'نکات_مشاور', 'نکات مهم'
    ]);
    if (rawExtraNotes !== undefined) {
      out.extraNotes = String(rawExtraNotes).trim();
    }

    return out;
  }

  // سازگاری کامل جدول برنامه‌ریزی هفتگی با فرمت‌های قدیمی
  function normalizeLegacyPlanner(rawPlanner, defaults, truncations = null) {
    if (!rawPlanner || typeof rawPlanner !== 'object') {
      return defaults.planner;
    }
    const p = { ...rawPlanner };

    let rawBlocks = p.blocks || p.schedule || p.rows || p.table || p.plan || [];

    // اگر جدول به صورت ستونی ذخیره شده باشد (مثلا { sat: [...], sun: [...] })
    if (!Array.isArray(rawBlocks) && typeof rawBlocks === 'object' && rawBlocks !== null) {
      const dayKeys = ALL_PLANNER_DAY_KEYS;
      const maxLen = Math.max(...dayKeys.map(k => Array.isArray(rawBlocks[k]) ? rawBlocks[k].length : 0), 0);
      if (maxLen > 0) {
        const transposed = [];
        for (let r = 0; r < maxLen; r++) {
          const row = {};
          dayKeys.forEach(k => {
            row[k] = (Array.isArray(rawBlocks[k]) && rawBlocks[k][r]) ? rawBlocks[k][r] : { topic: '', tests: '' };
          });
          transposed.push(row);
        }
        rawBlocks = transposed;
      }
    }

    if ((!Array.isArray(rawBlocks) || rawBlocks.length === 0) && isPlainObject(p.days)) {
      const dayKeys = ALL_PLANNER_DAY_KEYS;
      const maxLen = Math.max(...dayKeys.map(k => Array.isArray(p.days[k]) ? p.days[k].length : 0), 0);
      if (maxLen > 0) {
        const transposed = [];
        for (let r = 0; r < maxLen; r++) {
          const row = {};
          dayKeys.forEach(k => {
            row[k] = (Array.isArray(p.days[k]) && p.days[k][r]) ? p.days[k][r] : { topic: '', tests: '' };
          });
          transposed.push(row);
        }
        rawBlocks = transposed;
      }
    }

    const cleanBlocks = (Array.isArray(rawBlocks) && rawBlocks.length > 0 ? rawBlocks : defaults.planner.blocks).map(b => {
      const row = {};
      ALL_PLANNER_DAY_KEYS.forEach(day => {
        const val = b ? b[day] : null;
        if (typeof val === 'string') {
          const str = val.trim();
          const testMatch = str.match(/([0-9۰-۹\u06F0-\u06F9\u0660-\u0669]+\s*تست|تست\s*[0-9۰-۹\u06F0-\u06F9\u0660-\u0669]+)/);
          if (testMatch) {
            const matchIdx = testMatch.index ?? str.indexOf(testMatch[0]);
            let rawBefore = str.slice(0, matchIdx);
            let rawAfter = str.slice(matchIdx + testMatch[0].length);
            if (/\(\s*$/.test(rawBefore) && /^\s*\)/.test(rawAfter)) {
              rawBefore = rawBefore.replace(/\(\s*$/, '');
              rawAfter = rawAfter.replace(/^\s*\)/, '');
            }
            const before = rawBefore.replace(/[\s\-–—,،]+$/, '').trim();
            const after = rawAfter.replace(/^[\s\-–—,،]+/, '').trim();
            const topic = [before, after].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
            row[day] = {
              topic: truncateWithWarning(topic, FIELD_MAX_LENGTHS.planner.topic, FIELD_LENGTH_LABELS.topic, truncations),
              tests: truncateWithWarning(testMatch[0].trim(), FIELD_MAX_LENGTHS.planner.tests, FIELD_LENGTH_LABELS.tests, truncations),
            };
          } else {
            row[day] = {
              topic: truncateWithWarning(str, FIELD_MAX_LENGTHS.planner.topic, FIELD_LENGTH_LABELS.topic, truncations),
              tests: '',
            };
          }
        } else if (val && typeof val === 'object') {
          const topic = val.topic ?? val.lesson ?? val.subject ?? val.title ?? val.name ?? val.dars ?? val.mabhas ?? '';
          const tests = val.tests ?? val.count ?? val.test ?? val.testCount ?? val.test_count ?? val.tedad ?? '';
          row[day] = {
            topic: truncateWithWarning(topic ?? '', FIELD_MAX_LENGTHS.planner.topic, FIELD_LENGTH_LABELS.topic, truncations),
            tests: truncateWithWarning(tests ?? '', FIELD_MAX_LENGTHS.planner.tests, FIELD_LENGTH_LABELS.tests, truncations),
          };
        } else {
          row[day] = { topic: '', tests: '' };
        }
      });
      return row;
    });

    let startDay = String(p.startDay || p.start_day || p.firstDay || 'sat').toLowerCase().trim();
    const dayMap = {
      'شنبه': 'sat', 'saturday': 'sat', '0': 'sat',
      'یکشنبه': 'sun', 'sunday': 'sun', '1': 'sun',
      'دوشنبه': 'mon', 'monday': 'mon', '2': 'mon',
      'سه‌شنبه': 'tue', 'سه شنبه': 'tue', 'tuesday': 'tue', '3': 'tue',
      'چهارشنبه': 'wed', 'wednesday': 'wed', '4': 'wed',
      'پنج‌شنبه': 'thu', 'پنج شنبه': 'thu', 'thursday': 'thu', '5': 'thu',
      'جمعه': 'fri', 'friday': 'fri', '6': 'fri',
    };
    if (dayMap[startDay]) startDay = dayMap[startDay];
    if (!DAYS_OF_WEEK.some(d => d.key === startDay)) startDay = 'sat';

    const dayCount = Math.max(2, Math.min(14, parseInt(p.dayCount || p.day_count || p.daysCount || p.totalDays, 10) || 7));
    const rowCount = Math.max(3, Math.min(11, parseInt(p.rowCount || p.row_count || p.partCount || cleanBlocks.length, 10) || 6));
    const hasNightRoutine = Boolean(p.hasNightRoutine ?? p.nightRoutine ?? p.routine ?? false);
    const hiddenDays = Array.isArray(p.hiddenDays)
      ? p.hiddenDays.filter(k => typeof k === 'string' && ALL_PLANNER_DAY_KEYS.includes(k))
      : [];

    while (cleanBlocks.length < rowCount) {
      cleanBlocks.push(createEmptyBlock());
    }
    while (cleanBlocks.length > 11) {
      cleanBlocks.pop();
    }

    const plannerObj = {
      startDay,
      dayCount,
      rowCount,
      hasNightRoutine,
      hiddenDays,
      blocks: cleanBlocks,
    };
    ensureAtLeastOneVisibleDay(plannerObj);
    return plannerObj;
  }

  function ensureAtLeastOneVisibleDay(planner) {
    if (!planner || !Array.isArray(planner.hiddenDays) || planner.hiddenDays.length === 0) return;
    const ordered = getOrderedDays(planner.startDay || 'sat', planner.dayCount || 7);
    const hasVisible = ordered.some(d => !planner.hiddenDays.includes(d.key));
    if (!hasVisible && ordered.length > 0) {
      planner.hiddenDays = planner.hiddenDays.filter(k => k !== ordered[0].key);
    }
  }

  // سازگاری کامل بخش منابع و کتب گزارش
  function normalizeLegacyReport(rawReport, defaults) {
    const r = (rawReport && typeof rawReport === 'object') ? { ...rawReport } : {};
    let books = r.books || r.resources || r.sources || r.readingList || defaults.report.books;

    if (Array.isArray(books)) {
      books = books.map((b, idx) => {
        if (typeof b === 'string') {
          return {
            id: `book_${idx + 1}`,
            name: b.trim(),
            topicsCovered: '',
            notes: ''
          };
        }
        if (b && typeof b === 'object') {
          return {
            id: String(b.id || `book_${idx + 1}`).trim(),
            name: String(b.name ?? b.title ?? b.bookName ?? b.subject ?? b.ketab ?? ''),
            topicsCovered: String(b.topicsCovered ?? b.topics ?? b.chapters ?? b.mabahes ?? ''),
            notes: String(b.notes ?? b.description ?? b.desc ?? b.tozihat ?? ''),
          };
        }
        return { id: `book_${idx + 1}`, name: '', topicsCovered: '', notes: '' };
      });
    } else {
      books = defaults.report.books;
    }

    delete r.bannerText;
    delete r.counselorOverallAnalysis;
    delete r.prioritiesForNextCycle;

    const showFarhangian = r.showFarhangian !== undefined
      ? Boolean(r.showFarhangian)
      : (r.hasFarhangian !== undefined ? Boolean(r.hasFarhangian) : defaults.report.showFarhangian);
    const showVideoClasses = r.showVideoClasses !== undefined
      ? Boolean(r.showVideoClasses)
      : Boolean(defaults.report.showVideoClasses);

    return {
      showFarhangian,
      showVideoClasses,
      videoClasses: Array.isArray(r.videoClasses) ? r.videoClasses : defaults.report.videoClasses,
      books,
      humanitiesProgress: isPlainObject(r.humanitiesProgress) ? r.humanitiesProgress : defaults.report.humanitiesProgress,
      maarefProgress: isPlainObject(r.maarefProgress) ? r.maarefProgress : defaults.report.maarefProgress,
      tajrobiProgress: isPlainObject(r.tajrobiProgress) ? r.tajrobiProgress : defaults.report.tajrobiProgress,
      riyaziProgress: isPlainObject(r.riyaziProgress) ? r.riyaziProgress : defaults.report.riyaziProgress,
      tizhooshanProgress: isPlainObject(r.tizhooshanProgress) ? r.tizhooshanProgress : defaults.report.tizhooshanProgress,
    };
  }

  // استخراج ساختار داده از انواع فایل‌های ورودی (آرایه، ریشه تک‌نفره، کپسوله‌شده)
  function extractImportPayload(data) {
    if (!data) return {};
    if (Array.isArray(data)) {
      data = data.find(item => isPlainObject(item)) || {};
    }
    if (!isPlainObject(data)) return {};

    // اگر ورودی درون پوشه { data: { meta, student, planner, report } } کپسوله شده باشد، ابتدا آن را باز می‌کنیم
    const isStateEnvelope = (obj) => isPlainObject(obj) && Boolean(
      obj.student || obj.planner || obj.report || obj.meta ||
      obj.studentInfo || obj.student_info || obj.profile || obj.studentData
    );
    if (isPlainObject(data.data) && !data.student && !data.planner && !data.report && isStateEnvelope(data.data)) {
      data = data.data;
    }

    const wrapper = data.studentInfo || data.student_info || data.profile || data.data || data.studentData;
    if (isPlainObject(wrapper) && !data.student) {
      data = { ...data, student: wrapper };
    }

    const hasRootStudentFields = Boolean(
      data.fullName || data.full_name || data.name || data.studentName || data.student_name ||
      data.firstName || data.first_name || data.lastName || data.last_name ||
      data.schoolName || data.school || data.fieldOfStudy || data.field || data.major ||
      data.phone || data.counselorName || data.counselor || data.supervisorCounselor || data.supervisor ||
      data['نام'] || data['نام خانوادگی'] || data['نام و نام خانوادگی'] || data['رشته'] || data['مدرسه']
    );

    if (hasRootStudentFields && !data.student) {
      data = {
        ...data,
        student: { ...data }
      };
    }

    if ((data.books || data.resources || data.sources) && (!data.report || !data.report.books)) {
      data = {
        ...data,
        report: {
          ...(isPlainObject(data.report) ? data.report : {}),
          books: data.books || data.resources || data.sources
        }
      };
    }

    if ((data.blocks || data.schedule || data.rows || data.table) && (!data.planner || !data.planner.blocks)) {
      const existingPlanner = isPlainObject(data.planner) ? data.planner : {};
      data = {
        ...data,
        planner: {
          ...existingPlanner,
          blocks: data.blocks || data.schedule || data.rows || data.table,
          startDay: existingPlanner.startDay ?? data.startDay ?? data.start_day,
          dayCount: existingPlanner.dayCount ?? data.dayCount ?? data.day_count,
          rowCount: existingPlanner.rowCount ?? data.rowCount ?? data.row_count,
          hasNightRoutine: existingPlanner.hasNightRoutine ?? data.hasNightRoutine ?? data.nightRoutine,
        }
      };
    }

    return data;
  }

  const CURRENT_SCHEMA_VERSION = 6;

  function clonePlainData(value) {
    if (typeof structuredClone === 'function') {
      try {
        return structuredClone(value);
      } catch (e) {}
    }
    return JSON.parse(JSON.stringify(value));
  }

  const MIGRATIONS = {
    // ارتقای داده‌های نسخه‌های قدیمی (بدون schemaVersion یا نسخه ۰) به نسخه ۱
    0: (data) => {
      const next = isPlainObject(data) ? data : {};
      next.meta = isPlainObject(next.meta) ? { ...next.meta, schemaVersion: 1 } : { schemaVersion: 1 };

      // اطمینان از آرایه بودن روزهای تعطیل در برنامه هفتگی
      if (isPlainObject(next.planner) && !Array.isArray(next.planner.hiddenDays)) {
        next.planner.hiddenDays = [];
      }

      // ۱. استانداردسازی نام دانش‌آموز (تفکیک نام و نام خانوادگی <-> نام کامل)
      if (isPlainObject(next.student)) {
        if (!next.student.fullName && (next.student.firstName || next.student.lastName)) {
          next.student.fullName = `${next.student.firstName || ''} ${next.student.lastName || ''}`.trim();
        }
        if (!next.student.firstName && !next.student.lastName && next.student.fullName && typeof next.student.fullName === 'string') {
          const parts = next.student.fullName.trim().split(/\s+/);
          next.student.firstName = parts[0] || '';
          next.student.lastName = parts.slice(1).join(' ') || '';
        }
      }

      // ۲. مهاجرت کلیدهای قدیمی فارسی یا دارای فاصله پایانی در ماتریس انسانی به شناسه استاندارد (subj.id)
      if (isPlainObject(next.report) && isPlainObject(next.report.humanitiesProgress)) {
        ['grade10', 'grade11', 'grade12', 'farhangian'].forEach((gradeKey) => {
          const oldGrade = isPlainObject(next.report.humanitiesProgress[gradeKey])
            ? next.report.humanitiesProgress[gradeKey]
            : {};
          const migratedGrade = {};
          (HUMANITIES_SUBJECTS[gradeKey] || []).forEach((subj) => {
            const baseName = subj.name.replace(/\s*(?:۱۰|۱۱|۱۲|دهم|یازدهم|دوازدهم)\s*$/, '');
            const trimmedKeys = Object.keys(oldGrade);

            const candidateKeys = [
              subj.id,
              subj.name,
              subj.name + ' ',
              baseName,
              baseName ? baseName + ' ' : null,
            ];
            trimmedKeys.forEach(k => {
              if (k.trim() === subj.name || k.trim() === subj.id || (baseName && k.trim() === baseName)) {
                if (!candidateKeys.includes(k)) {
                  candidateKeys.push(k);
                }
              }
            });

            const candidates = candidateKeys
              .filter(Boolean)
              .map(k => oldGrade[k])
              .filter(isPlainObject);

            const chosen = candidates.find(c => hasProgressData(c)) || candidates[0] || null;

            if (chosen) {
              migratedGrade[subj.id] = {
                status: (chosen.status !== undefined && chosen.status !== null) ? String(chosen.status) : '',
                r1: (chosen.r1 !== undefined && chosen.r1 !== null) ? String(chosen.r1) : '',
                r2: (chosen.r2 !== undefined && chosen.r2 !== null) ? String(chosen.r2) : '',
                r3: (chosen.r3 !== undefined && chosen.r3 !== null) ? String(chosen.r3) : '',
              };
            }
          });
          next.report.humanitiesProgress[gradeKey] = migratedGrade;
        });
      }

      // ۳. حذف فیلدهای منسوخ گزارش
      if (isPlainObject(next.report)) {
        delete next.report.bannerText;
        delete next.report.counselorOverallAnalysis;
        delete next.report.prioritiesForNextCycle;
      }

      return next;
    },
    // ارتقای داده‌های نسخه ۱ به نسخه ۲: افزودن جدول اختیاری پیشروی کلاس‌ها
    1: (data) => {
      const next = isPlainObject(data) ? data : {};
      next.meta = isPlainObject(next.meta) ? { ...next.meta, schemaVersion: 2 } : { schemaVersion: 2 };
      next.report = isPlainObject(next.report) ? next.report : {};
      if (next.report.showVideoClasses === undefined) {
        next.report.showVideoClasses = false;
      }
      if (!Array.isArray(next.report.videoClasses)) {
        next.report.videoClasses = [];
      }
      return next;
    },
    // ارتقای داده‌های نسخه ۲ به نسخه ۳: افزودن ماتریس دروس تیزهوشان
    2: (data) => {
      const next = isPlainObject(data) ? data : {};
      next.meta = isPlainObject(next.meta) ? { ...next.meta, schemaVersion: 3 } : { schemaVersion: 3 };
      next.report = isPlainObject(next.report) ? next.report : {};
      if (!isPlainObject(next.report.tizhooshanProgress)) {
        next.report.tizhooshanProgress = getInitialTizhooshanProgress();
      }
      return next;
    },
    // ارتقای داده‌های نسخه ۳ به نسخه ۴: تفکیک ماتریس تیزهوشان به «استعداد تحصیلی» و «استعداد تحلیلی»
    3: (data) => {
      const next = isPlainObject(data) ? data : {};
      next.meta = isPlainObject(next.meta) ? { ...next.meta, schemaVersion: 4 } : { schemaVersion: 4 };
      next.report = isPlainObject(next.report) ? next.report : {};
      const tp = next.report.tizhooshanProgress;
      if (isPlainObject(tp) && isPlainObject(tp.main)) {
        const migrated = getInitialTizhooshanProgress();
        Object.keys(TIZHOOSHAN_SUBJECTS).forEach((groupKey) => {
          const existingGroup = isPlainObject(tp[groupKey]) ? tp[groupKey] : {};
          TIZHOOSHAN_SUBJECTS[groupKey].forEach((subj) => {
            const src = isPlainObject(existingGroup[subj.id]) && hasProgressData(existingGroup[subj.id])
              ? existingGroup[subj.id]
              : (isPlainObject(tp.main[subj.id]) ? tp.main[subj.id] : existingGroup[subj.id]);
            if (isPlainObject(src)) {
              migrated[groupKey][subj.id] = {
                status: (src.status !== undefined && src.status !== null) ? String(src.status) : '',
                r1: (src.r1 !== undefined && src.r1 !== null) ? String(src.r1) : '',
                r2: (src.r2 !== undefined && src.r2 !== null) ? String(src.r2) : '',
                r3: (src.r3 !== undefined && src.r3 !== null) ? String(src.r3) : '',
              };
            }
          });
        });
        next.report.tizhooshanProgress = migrated;
      } else if (!isPlainObject(tp)) {
        next.report.tizhooshanProgress = getInitialTizhooshanProgress();
      }
      return next;
    },
    // ارتقای داده‌های نسخه ۴ به نسخه ۵: افزودن ماتریس دروس علوم و معارف اسلامی
    4: (data) => {
      const next = isPlainObject(data) ? data : {};
      next.meta = isPlainObject(next.meta) ? { ...next.meta, schemaVersion: 5 } : { schemaVersion: 5 };
      next.report = isPlainObject(next.report) ? next.report : {};
      if (!isPlainObject(next.report.maarefProgress)) {
        next.report.maarefProgress = getInitialMaarefProgress();
      }
      return next;
    },
    // ارتقای داده‌های نسخه ۵ به نسخه ۶: افزودن جمله انگیزشی اختیاری روی صفحه جلد
    5: (data) => {
      const next = isPlainObject(data) ? data : {};
      next.meta = isPlainObject(next.meta) ? { ...next.meta, schemaVersion: 6 } : { schemaVersion: 6 };
      const rawQuote = (next.meta.coverQuote !== undefined && next.meta.coverQuote !== null)
        ? String(next.meta.coverQuote)
        : '';
      const rawAuthor = (next.meta.coverQuoteAuthor !== undefined && next.meta.coverQuoteAuthor !== null)
        ? String(next.meta.coverQuoteAuthor)
        : '';
      if (next.meta.showCoverQuote === undefined) {
        next.meta.showCoverQuote = Boolean(rawQuote.trim());
      }
      next.meta.coverQuote = rawQuote;
      next.meta.coverQuoteAuthor = rawAuthor;
      return next;
    },
  };

  function migrateState(raw) {
    if (!isPlainObject(raw)) return getInitialState();

    const rawVersion = Number(raw.meta && raw.meta.schemaVersion);
    let version = Number.isFinite(rawVersion) ? rawVersion : 0;

    // هشدار در صورت باز شدن فایل ساخته‌شده با نسخه جدیدتر سامانه
    if (version > CURRENT_SCHEMA_VERSION) {
      if (typeof showToast === 'function') {
        showToast('این فایل با نسخه جدیدتری از سامانه ساخته شده است و ممکن است برخی بخش‌ها نمایش داده نشوند.', 'warning');
      }
      return clonePlainData(raw);
    }

    if (version < 0) {
      version = 0;
    } else if (!Number.isInteger(version)) {
      version = Math.floor(version);
    }

    // یک‌بار کلون عمیق تا ورودی اصلی در هیچ مسیری (چه نیازمند مهاجرت و چه به‌روز) تغییر نکند
    let current = clonePlainData(raw);
    if (version >= CURRENT_SCHEMA_VERSION || !MIGRATIONS[version]) {
      return current;
    }

    while (version < CURRENT_SCHEMA_VERSION) {
      const migrateFn = MIGRATIONS[version];
      if (!migrateFn) break;
      current = migrateFn(current);
      const nextVer = Number(current.meta && current.meta.schemaVersion);
      version = (Number.isInteger(nextVer) && nextVer > version) ? nextVer : (version + 1);
    }

    return current;
  }

  function getInitialState() {
    const rowCount = 6;
    const blocks = [];
    for (let i = 0; i < rowCount; i++) {
      blocks.push(createEmptyBlock());
    }

    return {
      meta: {
        id: `plan_${Date.now()}`,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        updatedAt: new Date().toISOString(),
        academicYear: getDefaultAcademicYear(),
        theme: 'navy',
        showCoverDoodles: true,
        showCoverQuote: false,
        coverQuote: '',
        coverQuoteAuthor: '',
      },
      student: {
        fullName: '',
        firstName: '',
        lastName: '',
        schoolName: '',
        exams: 'قلم‌چی و ماز',
        phone: '',
        supervisorCounselor: 'دکتر شهروز فروتن کیا',
        counselorName: 'دکتر فروتن کیا',
        fieldOfStudy: 'علوم تجربی',
        weeksPassed: '۱',
        timeframe: getDefaultJalaliRange(),
        extraNotes: '۱. مطالعه دقیق کتاب درسی و درسنامه پیش از شروع تست‌زنی الزامی است.\n۲. تحلیل آزمون‌ها در روزهای جمعه بلافاصله پس از دریافت کارنامه انجام شود.\n۳. تست‌های نشان‌دار هفته‌های گذشته در روز پنج‌شنبه مرور گردند.',
      },
      planner: {
        rowCount: rowCount, // تعداد پارت‌های مطالعاتی (ستون‌ها) بین ۳ تا ۱۱
        startDay: 'sat', // روز شروع در جدول برنامه‌ریزی
        dayCount: 7, // تعداد روزهای برنامه (بین ۲ تا ۱۴ روز - پیش‌فرض: ۷ روز)
        hasNightRoutine: false, // تبدیل پارت آخر به روتین شبانه
        hiddenDays: [], // روزهای تعطیل / مخفی‌شده از پیش‌نمایش
        blocks: blocks,
      },
      report: {
        showFarhangian: false,
        showVideoClasses: false,
        videoClasses: [],
        humanitiesProgress: getInitialHumanitiesProgress(),
        maarefProgress: getInitialMaarefProgress(),
        tajrobiProgress: getInitialTajrobiProgress(),
        riyaziProgress: getInitialRiyaziProgress(),
        tizhooshanProgress: getInitialTizhooshanProgress(),
        books: [
          {
            id: 'b1',
            name: 'زیست‌شناسی جامع (خیلی سبز)',
            topicsCovered: 'فصل ۱ و ۲ دوازدهم کامل',
            notes: 'تسلط ۸۰٪، نیازمند مرور شکل‌ها و قیدها',
          },
          {
            id: 'b2',
            name: 'فیزیک دوازدهم (میکرو گاج)',
            topicsCovered: 'حرکت بر خط راست تا انتهای شتاب ثابت',
            notes: 'مسائل نمودار سرعت-زمان نیاز به تست بیشتر دارد',
          },
          {
            id: 'b3',
            name: 'شیمی جامع (مبتکران)',
            topicsCovered: 'ساختار اتم و جدول تناوبی + اسید و باز',
            notes: 'وضعیت تسلط بسیار مطلوب، بازدهی عالی',
          },
          {
            id: 'b4',
            name: 'ریاضیات تجربی (نشر الگو)',
            topicsCovered: 'تابع و معادلات مثلثاتی',
            notes: 'فرمول‌های مثلثاتی مرور شوند',
          },
        ],
      },
    };
  }

  function getSampleState() {
    const sample = {
        "meta": {
            "id": "plan_1794089894761",
            "schemaVersion": 6,
            "updatedAt": "2026-11-10T20:56:36.542Z",
            "academicYear": "۱۴۰۵ - ۱۴۰۶",
            "theme": "navy",
            "showCoverDoodles": true,
            "showCoverQuote": true,
            "coverQuote": "رهرو آن نیست که گهی تند و گهی خسته رود\nرهرو آن است که آهسته و پیوسته رود",
            "coverQuoteAuthor": "سعدی"
        },
        "student": {
            "fullName": "علیرضا محمدی",
            "firstName": "علیرضا",
            "lastName": "محمدی",
            "schoolName": "شیخ انصاری (تیزهوشان) - دزفول",
            "exams": "قلم‌چی، آکادمی",
            "phone": "09160174812",
            "supervisorCounselor": "دکتر شهروز فروتن کیا",
            "counselorName": "محمد شکیبا",
            "fieldOfStudy": "ادبیات و علوم انسانی",
            "weeksPassed": "1",
            "timeframe": "۱۷ آبان تا ۲۳ آبان",
            "extraNotes": "لطفا گزارش کار خود را هر شب برای مشاور خود ارسال کنید.\nزدن حاضری صبح فراموش نشود.\nگزارش هفتگی خود را در روز اتمام برنامه ارسال کنید.\nتست‌های آموزشی را بلافاصله بعد از مطالعه درس بزنید.\nدر تست‌های مروری ابتدا تست بزنید و تحلیل کنید، سپس کتاب درسی را مرور کنید.\nسوالات و ابهامات خود را به مشاور منتقل کنید."
        },
        "planner": {
            "rowCount": 6,
            "startDay": "sun",
            "dayCount": 7,
            "hasNightRoutine": true,
            "hiddenDays": [],
            "blocks": [
                {
                    "sat": {
                        "topic": "عربی",
                        "tests": "فلاح جلسه ۲"
                    },
                    "sun": {
                        "topic": "علوم و فنون",
                        "tests": "جلسه ۱ عطری"
                    },
                    "mon": {
                        "topic": "علوم و فنون",
                        "tests": "مرور ج۱ + ۱۵ تست مروری"
                    },
                    "tue": {
                        "topic": "عربی",
                        "tests": "فلاح جلسه ۱"
                    },
                    "wed": {
                        "topic": "عربی",
                        "tests": "مرور ج۱ + ۱۵ تست مروری"
                    },
                    "thu": {
                        "topic": "علوم و فنون",
                        "tests": "عطری جلسه ۲"
                    },
                    "fri": {
                        "topic": "علوم و فنون",
                        "tests": "مرور ج۲ + ۱۵ تست مروری"
                    }
                },
                {
                    "sat": {
                        "topic": "عربی",
                        "tests": "ادامه جلسه ۲"
                    },
                    "sun": {
                        "topic": "علوم و فنون",
                        "tests": "ادامه جلسه ۱"
                    },
                    "mon": {
                        "topic": "ریاضی",
                        "tests": "کرمی جلسه ۱"
                    },
                    "tue": {
                        "topic": "عربی",
                        "tests": "ادامه جلسه ۱"
                    },
                    "wed": {
                        "topic": "ریاضی",
                        "tests": "مرور ج۱ + ۱۰ تست مروری"
                    },
                    "thu": {
                        "topic": "علوم و فنون",
                        "tests": "ادامه جلسه ۲"
                    },
                    "fri": {
                        "topic": "ریاضی",
                        "tests": "کرمی جلسه ۲"
                    }
                },
                {
                    "sat": {
                        "topic": "جامعه دوازدهم",
                        "tests": "درس ۱ + ۱۵ تست آموزشی"
                    },
                    "sun": {
                        "topic": "جامعه دهم درس ۱",
                        "tests": "۱۵ تست آموزشی"
                    },
                    "mon": {
                        "topic": "منطق درس ۱",
                        "tests": "۱۵ تست آموزشی"
                    },
                    "tue": {
                        "topic": "جامعه دهم درس ۲",
                        "tests": "۱۵ تست آموزشی"
                    },
                    "wed": {
                        "topic": "منطق درس ۱",
                        "tests": "۲۰ تست مروری"
                    },
                    "thu": {
                        "topic": "جامعه دهم مرور ۱و۲",
                        "tests": "۳۰ تست مروری"
                    },
                    "fri": {
                        "topic": "منطق درس ۲",
                        "tests": "۱۵ تست آموزشی"
                    }
                },
                {
                    "sat": {
                        "topic": "تاریخ دوازدهم درس ۱",
                        "tests": "۱۵ تست آموزشی"
                    },
                    "sun": {
                        "topic": "تاریخ دهم درس ۱",
                        "tests": "۱۵ تست آموزشی"
                    },
                    "mon": {
                        "topic": "جغرافیا دهم درس ۱",
                        "tests": "۱۵ تست آموزشی"
                    },
                    "tue": {
                        "topic": "تاریخ دهم درس ۱",
                        "tests": "۱۵ تست آموزشی"
                    },
                    "wed": {
                        "topic": "جغرافیا دهم درس ۱",
                        "tests": "۲۰ تست مروری"
                    },
                    "thu": {
                        "topic": "تاریخ دهم مرور ۱و۲",
                        "tests": "۳۰ تست مروری"
                    },
                    "fri": {
                        "topic": "جغرافیا دهم درس ۲",
                        "tests": "۱۵ تست آموزشی"
                    }
                },
                {
                    "sat": {
                        "topic": "اقتصاد درس ۳",
                        "tests": "۱۵ تست آموزشی"
                    },
                    "sun": {
                        "topic": "اقتصاد درس ۱",
                        "tests": "۱۵ تست آموزشی"
                    },
                    "mon": {
                        "topic": "روانشناسی درس ۱",
                        "tests": "مطالعه درس ۱ تا نیمه"
                    },
                    "tue": {
                        "topic": "اقتصاد درس ۲",
                        "tests": "۱۵ تست آموزشی"
                    },
                    "wed": {
                        "topic": "روانشناسی درس ۱",
                        "tests": "تکمیل ۱ + ۱۵ تست آ"
                    },
                    "thu": {
                        "topic": "اقتصاد مرور ۱و۲",
                        "tests": "۳۰ تست مروری"
                    },
                    "fri": {
                        "topic": "روانشناسی مرور ۱",
                        "tests": "۳۰ تست مروری"
                    }
                },
                {
                    "sat": {
                        "topic": "تست قرابت",
                        "tests": "۵ تست + تحلیل"
                    },
                    "sun": {
                        "topic": "تست قرابت",
                        "tests": "۵ تست + تحلیل"
                    },
                    "mon": {
                        "topic": "لغات عربی",
                        "tests": "درس ۱ دهم"
                    },
                    "tue": {
                        "topic": "تست قرابت",
                        "tests": "۵ تست + تحلیل"
                    },
                    "wed": {
                        "topic": "لغات عربی",
                        "tests": "درس ۲ دهم"
                    },
                    "thu": {
                        "topic": "تست قرابت",
                        "tests": "۵ تست + تحلیل"
                    },
                    "fri": {
                        "topic": "لغات عربی",
                        "tests": "مرور لغات سخت"
                    }
                }
            ]
        },
        "report": {
            "showFarhangian": true,
            "humanitiesProgress": getInitialHumanitiesProgress(),
            "maarefProgress": getInitialMaarefProgress(),
            "tajrobiProgress": getInitialTajrobiProgress(),
            "riyaziProgress": getInitialRiyaziProgress(),
            "tizhooshanProgress": getInitialTizhooshanProgress(),
            "books": [
                {
                    "id": "b1",
                    "name": "زیست‌شناسی جامع (خیلی سبز)",
                    "topicsCovered": "فصل ۱ و ۲ دوازدهم کامل",
                    "notes": "تسلط ۸۰٪، نیازمند مرور شکل‌ها و قیدها"
                },
                {
                    "id": "b2",
                    "name": "فیزیک دوازدهم (میکرو گاج)",
                    "topicsCovered": "حرکت بر خط راست تا انتهای شتاب ثابت",
                    "notes": "مسائل نمودار سرعت-زمان نیاز به تست بیشتر دارد"
                },
                {
                    "id": "b3",
                    "name": "شیمی جامع (مبتکران)",
                    "topicsCovered": "ساختار اتم و جدول تناوبی + اسید و باز",
                    "notes": "وضعیت تسلط بسیار مطلوب، بازدهی عالی"
                },
                {
                    "id": "b4",
                    "name": "ریاضیات تجربی (نشر الگو)",
                    "topicsCovered": "تابع و معادلات مثلثاتی",
                    "notes": "فرمول‌های مثلثاتی مرور شوند"
                }
            ]
        }
    };
    if (sample && sample.planner && Array.isArray(sample.planner.blocks)) {
      sample.planner.blocks.forEach(block => {
        ALL_PLANNER_DAY_KEYS.forEach(key => {
          if (!block[key]) {
            block[key] = { topic: '', tests: '' };
          }
        });
      });
    }
    return sample;
  }
