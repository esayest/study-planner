  // AI Next-Week Planner (admin + allowlisted users, single open week only, PII-stripped)
  const PLANNER_AI_EDGE_FUNCTION = 'generate-next-plan';
  const PLANNER_AI_ALLOWED_USERNAMES = new Set(['diar']);
  const PLANNER_AI_MAX_INSTRUCTION_LEN = 1000;
  const PLANNER_AI_MAX_EXTRA_NOTES_LEN = 1200;
  const PLANNER_AI_MAX_PRIVATE_NOTES_LEN = 4000;
  const PLANNER_AI_MAX_HIGHLIGHTED_NOTES = 10;
  const PLANNER_AI_MAX_HIGHLIGHTED_NOTE_LEN = 200;
  const PLANNER_AI_CLIENT_ATTEMPT_TIMEOUT_MS = 160000;
  const PLANNER_AI_CLIENT_TOTAL_TIMEOUT_MS = 450000;
  const PLANNER_AI_STREAM_STALL_TIMEOUT_MS = 45000;
  const PLANNER_AI_MAX_CONTINUATIONS = 2;
  let plannerAiAbortController = null;
  let plannerAiElapsedTimer = null;
  let plannerAiModalState = null;
  let plannerAiRequestSeq = 0;
  let plannerAiActiveRequestId = 0;

  function scrubPhoneNumbersForAi(text, studentPhone = '') {
    if (!text) return '';
    let out = String(text);
    const nonDigitStart = '(^|[^0-9\\u06F0-\\u06F9\\u0660-\\u0669])';
    const digit = '[0-9\\u06F0-\\u06F9\\u0660-\\u0669]';
    const sep = '[\\s\\u200C\\-\\u2013\\u2014.]?';
    // Strip Iranian mobile numbers (09xxxxxxxxx / +989xxxxxxxxx / 00989xxxxxxxxx) without lookbehind (Safari < 16.4)
    const mobileRe = new RegExp(
      `${nonDigitStart}(?:(?:\\+|00|\\u06F0\\u06F0|\\u0660\\u0660)?(?:98|\\u06F9\\u06F8|\\u0669\\u0668)${sep}|(?:0|\\u06F0|\\u0660))(?:9|\\u06F9|\\u0669)(?:${sep}${digit}){9}(?!${digit})`,
      'g'
    );
    out = out.replace(mobileRe, '$1');

    // Strip non-study sensitive/administrative tokens (16-digit bank card, IR Sheba/IBAN, email, URLs)
    const cardRe = new RegExp(`${nonDigitStart}(?:${digit}{4}${sep}){3}${digit}{4}(?!${digit})`, 'g');
    out = out.replace(cardRe, '$1');
    const shebaRe = new RegExp(`(^|[^A-Za-z0-9\\u06F0-\\u06F9\\u0660-\\u0669])IR(?:[\\s\\u200C\\-\\u2013\\u2014]?${digit}){24}(?!${digit})`, 'gi');
    out = out.replace(shebaRe, '$1');
    out = out.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '');
    out = out.replace(/(?:https?:\/\/|www\.|t\.me\/)\S+/gi, '');

    const normalizedStudentDigits = toLatinDigits(String(studentPhone || '')).replace(/\D/g, '');
    if (normalizedStudentDigits.length >= 7) {
      const digitPattern = normalizedStudentDigits
        .split('')
        .map((d) => {
          const persian = String.fromCharCode(0x06F0 + Number(d));
          const arabic = String.fromCharCode(0x0660 + Number(d));
          return `[${d}${persian}${arabic}]`;
        })
        .join('[\\s\\u200C\\-\\u2013\\u2014.]*');
      try {
        out = out.replace(new RegExp(`${nonDigitStart}${digitPattern}(?!${digit})`, 'g'), '$1');
      } catch (e) {}
    }

    return out
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/^[ \t]+|[ \t]+$/gm, '');
  }

  function clampAiNotesPreservingHeadAndTail(text, maxLen) {
    const clean = String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (!clean || clean.length <= maxLen) return clean;
    const marker = '\n...\n';
    const available = maxLen - marker.length;
    if (available <= 20) return clean.slice(0, maxLen).trim();
    const headBudget = Math.floor(available * 0.4);
    const tailBudget = available - headBudget;
    let head = clean.slice(0, headBudget);
    const headBreak = head.lastIndexOf('\n');
    if (headBreak > Math.floor(headBudget * 0.6)) {
      head = head.slice(0, headBreak);
    }
    let tail = clean.slice(clean.length - tailBudget);
    const tailBreak = tail.indexOf('\n');
    if (tailBreak !== -1 && tailBreak < Math.floor(tailBudget * 0.35)) {
      tail = tail.slice(tailBreak + 1);
    }
    return `${head.trimEnd()}${marker}${tail.trimStart()}`.slice(0, maxLen);
  }

  function sanitizeAiCounselorPrivateNotes(rawNotes, studentPhone = '') {
    const plain = stripHighlightMarkup(String(rawNotes || ''));
    const scrubbed = scrubPhoneNumbersForAi(plain, studentPhone);
    return clampAiNotesPreservingHeadAndTail(scrubbed, PLANNER_AI_MAX_PRIVATE_NOTES_LEN);
  }

  function extractAiHighlightedCounselorNotes(rawNotes, studentPhone = '') {
    if (!rawNotes || typeof parseHighlightSegments !== 'function' || typeof hasHighlightMarkup !== 'function') {
      return [];
    }
    const str = String(rawNotes);
    if (!hasHighlightMarkup(str)) return [];
    const segments = parseHighlightSegments(str);
    const seen = new Set();
    const out = [];
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg || !seg.highlighted || !seg.text) continue;
      const clean = scrubPhoneNumbersForAi(seg.text, studentPhone)
        .replace(/\r\n?/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, PLANNER_AI_MAX_HIGHLIGHTED_NOTE_LEN);
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      out.push(clean);
      if (out.length >= PLANNER_AI_MAX_HIGHLIGHTED_NOTES) break;
    }
    return out;
  }

  function isPlannerAiEnabled() {
    if (!currentUserProfile) return false;
    if (currentUserProfile.role === 'admin') return true;
    const username = String(currentUserProfile.username || '').trim().toLowerCase();
    return Boolean(username && PLANNER_AI_ALLOWED_USERNAMES.has(username));
  }

  function renderPlannerAiIconSvg(className = 'w-3.5 h-3.5 shrink-0') {
    return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 3v3M20.5 4.5h-3M5 17v3M6.5 18.5h-3"/></svg>`;
  }

  function updatePlannerAiControls() {
    if (typeof document === 'undefined') return;
    const btn = document.getElementById('btn-planner-ai-next-week');
    if (!btn) return;
    const enabled = isPlannerAiEnabled();
    btn.classList.toggle('hidden', !enabled);
    btn.classList.toggle('inline-flex', enabled);
  }

  const AI_REPORT_SETTING_LABELS = Object.freeze({
    showGrade10: 'جدول پایه دهم',
    showGrade11: 'جدول پایه یازدهم',
    showGrade12: 'جدول پایه دوازدهم',
    showFarhangian: 'جدول فرهنگیان',
    showVideoClasses: 'جدول پیشروی کلاس‌ها',
  });

  // Field-of-study-specific example placeholders for the AI helper modal (form & review steps)
  const AI_MODAL_FIELD_EXAMPLES = Object.freeze({
    riyazi: Object.freeze({
      instructionNormal: 'مثلاً: از دوشنبه ۵ روزه با ۷ پارت بچین، حسابان جلسه ۲ تکرار شود، جمعه تعطیل باشد...',
      instructionReportOnly: 'مثلاً: حسابان جلسه ۲ ناتمام ماند (در صفحه ۴ ثبت نشود)، هندسه فصل ۱ مرور شد...',
      refineNormal: 'مثلاً: فیزیک دوشنبه رو بیار سه‌شنبه، تست‌های هندسه رو بکن ۳۰ تا، پنج‌شنبه سبک‌تر شه...',
      refineReportOnly: 'مثلاً: حسابان یازدهم به جلسه ۳ تغییر کنه، کتاب نشر الگو گسسته رو به‌روز نکن...',
    }),
    tajrobi: Object.freeze({
      instructionNormal: 'مثلاً: از دوشنبه ۵ روزه با ۷ پارت بچین، زیست جلسه ۲ تکرار شود، جمعه تعطیل باشد...',
      instructionReportOnly: 'مثلاً: زیست جلسه ۲ ناتمام ماند (در صفحه ۴ ثبت نشود)، شیمی فصل ۱ مرور شد...',
      refineNormal: 'مثلاً: فیزیک دوشنبه رو بیار سه‌شنبه، تست‌های زیست رو بکن ۳۰ تا، پنج‌شنبه سبک‌تر شه...',
      refineReportOnly: 'مثلاً: زیست دهم به فصل ۳ تغییر کنه، کتاب خیلی سبز شیمی رو به‌روز نکن...',
    }),
    humanities: Object.freeze({
      instructionNormal: 'مثلاً: از دوشنبه ۵ روزه با ۷ پارت بچین، فنون جلسه ۲ تکرار شود، جمعه تعطیل باشد...',
      instructionReportOnly: 'مثلاً: فنون جلسه ۲ ناتمام ماند (در صفحه ۴ ثبت نشود)، اقتصاد درس ۱ مرور شد...',
      refineNormal: 'مثلاً: فلسفه دوشنبه رو بیار سه‌شنبه، تست‌های اقتصاد رو بکن ۳۰ تا، پنج‌شنبه سبک‌تر شه...',
      refineReportOnly: 'مثلاً: فنون دهم به جلسه ۳ تغییر کنه، کتاب خیلی سبز منطق رو به‌روز نکن...',
    }),
    maaref: Object.freeze({
      instructionNormal: 'مثلاً: از دوشنبه ۵ روزه با ۷ پارت بچین، اصول و عقاید درس ۲ تکرار شود، جمعه تعطیل باشد...',
      instructionReportOnly: 'مثلاً: اصول و عقاید درس ۲ ناتمام ماند (در صفحه ۴ ثبت نشود)، احکام درس ۱ مرور شد...',
      refineNormal: 'مثلاً: علوم قرآنی دوشنبه رو بیار سه‌شنبه، تست‌های احکام رو بکن ۳۰ تا، پنج‌شنبه سبک‌تر شه...',
      refineReportOnly: 'مثلاً: احکام دهم به درس ۳ تغییر کنه، کتاب علوم قرآنی رو به‌روز نکن...',
    }),
    language: Object.freeze({
      instructionNormal: 'مثلاً: از دوشنبه ۵ روزه با ۷ پارت بچین، گرامر فصل ۲ تکرار شود، جمعه تعطیل باشد...',
      instructionReportOnly: 'مثلاً: گرامر فصل ۲ ناتمام ماند (در صفحه ۴ ثبت نشود)، واژگان ۵۰۴ درس ۱ مرور شد...',
      refineNormal: 'مثلاً: درک مطلب دوشنبه رو بیار سه‌شنبه، تست‌های کلوزتست رو بکن ۳۰ تا، پنج‌شنبه سبک‌تر شه...',
      refineReportOnly: 'مثلاً: گرامر مبتکران به فصل ۳ تغییر کنه، کتاب واژگان ۵۰۴ رو به‌روز نکن...',
    }),
    art: Object.freeze({
      instructionNormal: 'مثلاً: از دوشنبه ۵ روزه با ۷ پارت بچین، درک عمومی هنر فصل ۲ تکرار شود، جمعه تعطیل باشد...',
      instructionReportOnly: 'مثلاً: درک عمومی هنر فصل ۲ ناتمام ماند (در صفحه ۴ ثبت نشود)، خلاقیت تصویری درس ۱ مرور شد...',
      refineNormal: 'مثلاً: تاریخ هنر دوشنبه رو بیار سه‌شنبه، تست‌های خلاقیت تصویری رو بکن ۳۰ تا، پنج‌شنبه سبک‌تر شه...',
      refineReportOnly: 'مثلاً: درک عمومی هنر به فصل ۳ تغییر کنه، کتاب خواص مواد رو به‌روز نکن...',
    }),
    tizhooshan: Object.freeze({
      instructionNormal: 'مثلاً: از دوشنبه ۵ روزه با ۷ پارت بچین، هوش منطقی فصل ۲ تکرار شود، جمعه تعطیل باشد...',
      instructionReportOnly: 'مثلاً: هوش منطقی فصل ۲ ناتمام ماند (در صفحه ۴ ثبت نشود)، علوم فصل ۱ مرور شد...',
      refineNormal: 'مثلاً: هوش کلامی دوشنبه رو بیار سه‌شنبه، تست‌های هوش ریاضی رو بکن ۳۰ تا، پنج‌شنبه سبک‌تر شه...',
      refineReportOnly: 'مثلاً: هوش تصویری به فصل ۳ تغییر کنه، کتاب هوش کمپلکس رو به‌روز نکن...',
    }),
    made28: Object.freeze({
      instructionNormal: 'مثلاً: از دوشنبه ۵ روزه با ۷ پارت بچین، فنون تدریس فصل ۲ تکرار شود، جمعه تعطیل باشد...',
      instructionReportOnly: 'مثلاً: فنون تدریس فصل ۲ ناتمام ماند (در صفحه ۴ ثبت نشود)، اسناد بالادستی بخش ۱ مرور شد...',
      refineNormal: 'مثلاً: روانشناسی تربیتی دوشنبه رو بیار سه‌شنبه، تست‌های سنجش و ارزشیابی رو بکن ۳۰ تا، پنج‌شنبه سبک‌تر شه...',
      refineReportOnly: 'مثلاً: فنون تدریس به فصل ۳ تغییر کنه، کتاب اسناد بالادستی رو به‌روز نکن...',
    }),
    general: Object.freeze({
      instructionNormal: 'مثلاً: از دوشنبه ۵ روزه با ۷ پارت بچین، مبحث جلسه ۲ تکرار شود، جمعه تعطیل باشد...',
      instructionReportOnly: 'مثلاً: جلسه ۲ ناتمام ماند (در صفحه ۴ ثبت نشود)، فصل ۱ مرور شد...',
      refineNormal: 'مثلاً: درس دوشنبه رو بیار سه‌شنبه، تست‌های مرور رو بکن ۳۰ تا، پنج‌شنبه سبک‌تر شه...',
      refineReportOnly: 'مثلاً: پیشرفت منبع اول به فصل ۳ تغییر کنه، کتاب دوم رو به‌روز نکن...',
    }),
  });

  function getAiModalPlaceholders(fieldOfStudy) {
    const rawField = fieldOfStudy === undefined
      ? ((appState && appState.student && appState.student.fieldOfStudy) || '')
      : fieldOfStudy;
    const key = typeof getCoverDoodleKeyForField === 'function'
      ? getCoverDoodleKeyForField(rawField)
      : 'general';
    return AI_MODAL_FIELD_EXAMPLES[key] || AI_MODAL_FIELD_EXAMPLES.general;
  }

  function collectSanitizedReportContext(state) {
    const report = state && state.report;
    if (!report || typeof report !== 'object') return null;

    const progressEntries = [];
    const streamCfg = typeof getActiveStreamConfig === 'function' ? getActiveStreamConfig(state) : null;
    const settings = {};
    if (streamCfg) {
      if (streamCfg.allowGradeToggles) {
        settings.showGrade10 = report.showGrade10 !== false;
        settings.showGrade11 = report.showGrade11 !== false;
        settings.showGrade12 = report.showGrade12 !== false;
      }
      if (streamCfg.allowFarhangian) {
        settings.showFarhangian = report.showFarhangian !== false;
      }
      settings.showVideoClasses = Boolean(report.showVideoClasses);
    }

    if (streamCfg && streamCfg.progressKey && report[streamCfg.progressKey]) {
      const matrix = report[streamCfg.progressKey];
      const gradeKeys = Array.isArray(streamCfg.gradeKeys) ? streamCfg.gradeKeys.slice() : [];
      if (streamCfg.allowFarhangian && streamCfg.subjectsMap && streamCfg.subjectsMap.farhangian) {
        gradeKeys.push('farhangian');
      }
      gradeKeys.forEach((gradeKey) => {
        const subjects = (streamCfg.subjectsMap && streamCfg.subjectsMap[gradeKey]) || [];
        const gradeMatrix = matrix[gradeKey] || {};
        const gradeTitle = (streamCfg.grades && streamCfg.grades[gradeKey] && streamCfg.grades[gradeKey].title) || gradeKey;
        subjects.forEach((subj) => {
          const entry = (gradeMatrix[subj.id] && typeof gradeMatrix[subj.id] === 'object') ? gradeMatrix[subj.id] : {};
          progressEntries.push({
            gradeKey,
            gradeTitle,
            subjectId: subj.id,
            subject: subj.name,
            status: stripHighlightMarkup(String(entry.status || '')).trim().slice(0, 120),
            r1: stripHighlightMarkup(String(entry.r1 || '')).trim().slice(0, 80),
            r2: stripHighlightMarkup(String(entry.r2 || '')).trim().slice(0, 80),
            r3: stripHighlightMarkup(String(entry.r3 || '')).trim().slice(0, 80),
          });
        });
      });
    }

    const maxBooks = (typeof MAX_REPORT_BOOKS === 'number' && MAX_REPORT_BOOKS > 0) ? MAX_REPORT_BOOKS : 30;
    const books = Array.isArray(report.books)
      ? report.books
          .filter((b) => b && typeof b === 'object' && String(b.id || '').trim())
          .slice(0, maxBooks)
          .map((b) => ({
            id: String(b.id).trim().slice(0, 60),
            name: stripHighlightMarkup(String(b.name || '')).trim().slice(0, 140),
            topicsCovered: stripHighlightMarkup(String(b.topicsCovered || '')).trim().slice(0, 220),
            notes: stripHighlightMarkup(String(b.notes || '')).trim().slice(0, 240),
          }))
      : [];

    const maxVideos = (typeof MAX_VIDEO_CLASSES === 'number' && MAX_VIDEO_CLASSES > 0) ? MAX_VIDEO_CLASSES : 30;
    const videoClasses = Array.isArray(report.videoClasses)
      ? report.videoClasses
          .filter((vc) => vc && typeof vc === 'object' && String(vc.id || '').trim())
          .slice(0, maxVideos)
          .map((vc) => ({
            id: String(vc.id).trim().slice(0, 60),
            subject: stripHighlightMarkup(String(vc.subject || '')).trim().slice(0, 120),
            source: stripHighlightMarkup(String(vc.source || '')).trim().slice(0, 180),
            progress: stripHighlightMarkup(String(vc.progress || '')).trim().slice(0, 600),
          }))
      : [];

    return {
      streamKey: streamCfg ? streamCfg.key : '',
      ...(Object.keys(settings).length > 0 ? { settings } : {}),
      progress: progressEntries.slice(0, 60),
      books,
      videoClasses,
    };
  }

  // Builds a strictly PII-free payload from ONLY the currently open week's state.
  function buildAiNextPlanPayload(state, options = {}) {
    const src = state || appState;
    if (!src || !src.planner) {
      throw new Error('وضعیت برنامه برای ارسال به هوش مصنوعی در دسترس نیست.');
    }

    const planner = src.planner;
    const student = src.student || {};
    const meta = src.meta || {};
    const rowCount = Math.max(3, Math.min(11, parseInt(planner.rowCount, 10) || 6));
    const dayCount = Math.max(2, Math.min(14, parseInt(planner.dayCount, 10) || 7));
    const startDay = planner.startDay || 'sat';
    const hasNightRoutine = Boolean(planner.hasNightRoutine);
    const orderedDays = getOrderedDays(startDay, dayCount);
    const hiddenDays = Array.isArray(planner.hiddenDays)
      ? planner.hiddenDays.filter((k) => typeof k === 'string' && orderedDays.some((d) => d.key === k))
      : [];
    const hiddenSet = new Set(hiddenDays);
    const preserveRestParts = options.preserveRestParts !== false;
    const reportOnly = Boolean(options.reportOnly);
    const includeReportContext = reportOnly ? true : options.includeReportContext !== false;
    const advanceMetadata = options.advanceMetadata !== false;
    const includeCounselorNotes = options.includeCounselorNotes !== false;

    const sanitizedBlocks = [];
    for (let r = 0; r < rowCount; r++) {
      const srcRow = (Array.isArray(planner.blocks) && planner.blocks[r]) || {};
      const rowOut = {};
      for (let d = 0; d < orderedDays.length; d++) {
        const dayKey = orderedDays[d].key;
        const cell = srcRow[dayKey] || {};
        if (hiddenSet.has(dayKey)) {
          rowOut[dayKey] = { topic: '', tests: '', hidden: true };
        } else if (isPlannerCellRest(cell)) {
          rowOut[dayKey] = { topic: '', tests: '', rest: true };
        } else {
          rowOut[dayKey] = {
            topic: stripHighlightMarkup(String(cell.topic || '')).trim().slice(0, FIELD_MAX_LENGTHS.planner.topic),
            tests: stripHighlightMarkup(String(cell.tests || '')).trim().slice(0, FIELD_MAX_LENGTHS.planner.tests),
          };
        }
      }
      sanitizedBlocks.push(rowOut);
    }

    const currentWeeksPassed = String(student.weeksPassed || '').trim();
    const currentTimeframe = String(student.timeframe || '').trim();
    const academicYear = String(meta.academicYear || '').trim();
    const nextWeeksPassed = advanceMetadata && typeof incrementWeeksPassed === 'function'
      ? incrementWeeksPassed(currentWeeksPassed)
      : '';
    const nextTimeframeInfo = advanceMetadata && typeof advanceJalaliTimeframe === 'function'
      ? advanceJalaliTimeframe(currentTimeframe, dayCount, { academicYear })
      : null;

    const reportCtx = includeReportContext ? collectSanitizedReportContext(src) : null;
    const counselorPrivateNotes = includeCounselorNotes
      ? sanitizeAiCounselorPrivateNotes(student.counselorPrivateNotes || '', student.phone || '')
      : '';
    const counselorHighlightedNotes = includeCounselorNotes
      ? extractAiHighlightedCounselorNotes(student.counselorPrivateNotes || '', student.phone || '')
      : [];

    const payload = {
      profile: {
        fieldOfStudy: String(student.fieldOfStudy || '').trim().slice(0, 80),
        exams: String(student.exams || '').trim().slice(0, 160),
        weeksPassed: currentWeeksPassed.slice(0, 40),
        timeframe: currentTimeframe.slice(0, 80),
        academicYear: academicYear.slice(0, 40),
        extraNotes: clampAiNotesPreservingHeadAndTail(
          scrubPhoneNumbersForAi(stripHighlightMarkup(String(student.extraNotes || '')), student.phone || ''),
          PLANNER_AI_MAX_EXTRA_NOTES_LEN
        ),
        counselorPrivateNotes,
        ...(counselorHighlightedNotes.length > 0 ? { counselorHighlightedNotes } : {}),
      },
      planner: {
        rowCount,
        dayCount,
        startDay,
        hasNightRoutine,
        orderedDays: orderedDays.map((d) => ({
          key: d.key,
          label: d.label,
          cycle: d.cycle || 1,
        })),
        hiddenDays,
        blocks: sanitizedBlocks,
      },
      constraints: {
        topicMaxLength: FIELD_MAX_LENGTHS.planner.topic,
        testsMaxLength: FIELD_MAX_LENGTHS.planner.tests,
        preserveRestParts,
        advanceMetadata,
        reportOnly,
        advanceReportProgress: Boolean((includeReportContext || reportOnly) && reportCtx),
        nextWeeksPassed,
        nextTimeframe: nextTimeframeInfo ? nextTimeframeInfo.timeframe : '',
      },
      instruction: String(options.instruction || '').trim().slice(0, PLANNER_AI_MAX_INSTRUCTION_LEN),
    };

    if (reportCtx) {
      payload.report = reportCtx;
    }

    return payload;
  }

  function serializeAiDraftReportUpdatesForPayload(reportUpdates) {
    const empty = { progress: [], books: [], videoClasses: [] };
    if (!reportUpdates || typeof reportUpdates !== 'object') return empty;

    let settings;
    if (reportUpdates.settings && typeof reportUpdates.settings === 'object') {
      const cleanSettings = {};
      ['showGrade10', 'showGrade11', 'showGrade12', 'showFarhangian', 'showVideoClasses'].forEach((key) => {
        if (typeof reportUpdates.settings[key] === 'boolean') {
          cleanSettings[key] = reportUpdates.settings[key];
        }
      });
      if (Object.keys(cleanSettings).length > 0) settings = cleanSettings;
    }

    const progress = Array.isArray(reportUpdates.progress)
      ? reportUpdates.progress
          .filter((p) => p && p.gradeKey && p.subjectId && p.fields && typeof p.fields === 'object')
          .slice(0, 50)
          .map((p) => {
            const entry = {
              gradeKey: String(p.gradeKey).trim().slice(0, 24),
              subjectId: String(p.subjectId).trim().slice(0, 40),
            };
            const clearFields = [];
            ['status', 'r1', 'r2', 'r3'].forEach((field) => {
              if (!Object.prototype.hasOwnProperty.call(p.fields, field)) return;
              if (p.fields[field] === '') {
                clearFields.push(field);
              } else if (typeof p.fields[field] === 'string' && p.fields[field].trim()) {
                entry[field] = stripHighlightMarkup(p.fields[field]).trim().slice(0, 140);
              }
            });
            if (clearFields.length > 0) entry.clearFields = clearFields;
            return entry;
          })
          .filter((p) => p.status || p.r1 || p.r2 || p.r3 || (p.clearFields && p.clearFields.length > 0))
      : [];

    const books = Array.isArray(reportUpdates.books)
      ? reportUpdates.books
          .filter((b) => b && typeof b === 'object')
          .slice(0, 30)
          .map((b) => {
            const action = (b.action === 'add' || b.action === 'delete' || b.action === 'update') ? b.action : 'update';
            if (action === 'delete') {
              const id = String(b.id || '').trim().slice(0, 60);
              return id ? { action: 'delete', id } : null;
            }
            if (action === 'add') {
              const entry = { action: 'add' };
              if (b.tempId) entry.id = String(b.tempId).trim().slice(0, 60);
              if (typeof b.name === 'string' && b.name.trim()) entry.name = stripHighlightMarkup(b.name).trim().slice(0, 140);
              if (typeof b.topicsCovered === 'string' && b.topicsCovered.trim()) entry.topicsCovered = stripHighlightMarkup(b.topicsCovered).trim().slice(0, 220);
              if (typeof b.notes === 'string' && b.notes.trim()) entry.notes = stripHighlightMarkup(b.notes).trim().slice(0, 240);
              return (entry.name || entry.topicsCovered || entry.notes) ? entry : null;
            }
            const id = String(b.id || '').trim().slice(0, 60);
            if (!id) return null;
            const entry = { action: 'update', id };
            const clearFields = [];
            const fields = (b.fields && typeof b.fields === 'object') ? b.fields : {
              ...(b.nextName !== null && b.nextName !== undefined ? { name: b.nextName } : {}),
              ...(b.topicsCovered !== null && b.topicsCovered !== undefined ? { topicsCovered: b.topicsCovered } : {}),
              ...(b.notes !== null && b.notes !== undefined ? { notes: b.notes } : {}),
            };
            [['name', 140], ['topicsCovered', 220], ['notes', 240]].forEach(([field, maxLen]) => {
              if (!Object.prototype.hasOwnProperty.call(fields, field)) return;
              if (fields[field] === '') {
                clearFields.push(field);
              } else if (typeof fields[field] === 'string' && fields[field].trim()) {
                entry[field] = stripHighlightMarkup(fields[field]).trim().slice(0, maxLen);
              }
            });
            if (clearFields.length > 0) entry.clearFields = clearFields;
            return (entry.name || entry.topicsCovered || entry.notes || clearFields.length > 0) ? entry : null;
          })
          .filter(Boolean)
      : [];

    const videoClasses = Array.isArray(reportUpdates.videoClasses)
      ? reportUpdates.videoClasses
          .filter((v) => v && typeof v === 'object')
          .slice(0, 30)
          .map((v) => {
            const action = (v.action === 'add' || v.action === 'delete' || v.action === 'update') ? v.action : 'update';
            if (action === 'delete') {
              const id = String(v.id || '').trim().slice(0, 60);
              return id ? { action: 'delete', id } : null;
            }
            if (action === 'add') {
              const entry = { action: 'add' };
              if (v.tempId) entry.id = String(v.tempId).trim().slice(0, 60);
              if (typeof v.subject === 'string' && v.subject.trim()) entry.subject = stripHighlightMarkup(v.subject).trim().slice(0, 120);
              if (typeof v.source === 'string' && v.source.trim()) entry.source = stripHighlightMarkup(v.source).trim().slice(0, 180);
              if (typeof v.progress === 'string' && v.progress.trim()) entry.progress = stripHighlightMarkup(v.progress).trim().slice(0, 600);
              return (entry.subject || entry.source || entry.progress) ? entry : null;
            }
            const id = String(v.id || '').trim().slice(0, 60);
            if (!id) return null;
            const entry = { action: 'update', id };
            const clearFields = [];
            const fields = (v.fields && typeof v.fields === 'object') ? v.fields : {
              ...(v.subject !== null && v.subject !== undefined ? { subject: v.subject } : {}),
              ...(v.source !== null && v.source !== undefined ? { source: v.source } : {}),
              ...(v.progress !== null && v.progress !== undefined ? { progress: v.progress } : {}),
            };
            [['subject', 120], ['source', 180], ['progress', 600]].forEach(([field, maxLen]) => {
              if (!Object.prototype.hasOwnProperty.call(fields, field)) return;
              if (fields[field] === '') {
                clearFields.push(field);
              } else if (typeof fields[field] === 'string' && fields[field].trim()) {
                entry[field] = stripHighlightMarkup(fields[field]).trim().slice(0, maxLen);
              }
            });
            if (clearFields.length > 0) entry.clearFields = clearFields;
            return (entry.subject || entry.source || entry.progress || clearFields.length > 0) ? entry : null;
          })
          .filter(Boolean)
      : [];

    return {
      ...(settings ? { settings } : {}),
      progress,
      books,
      videoClasses,
    };
  }

  // Builds a strictly PII-free surgical refinement payload carrying the current draft + tweak instruction.
  function buildAiRefinePlanPayload(state, currentDraft, refinementInstruction, options = {}) {
    const src = state || appState;
    if (!currentDraft || typeof currentDraft !== 'object') {
      throw new Error('پیش‌نویس فعلی برای اصلاح در دسترس نیست.');
    }
    const studentPhone = (src && src.student && src.student.phone) || '';
    const cleanRefInstruction = scrubPhoneNumbersForAi(
      stripHighlightMarkup(String(refinementInstruction || '')),
      studentPhone
    ).trim().slice(0, PLANNER_AI_MAX_INSTRUCTION_LEN);
    if (!cleanRefInstruction) {
      throw new Error('لطفاً تغییر مورد نظر خود را برای اصلاح پیش‌نویس بنویسید.');
    }

    const reportOnly = Boolean(currentDraft.reportOnly || options.reportOnly);
    const basePayload = buildAiNextPlanPayload(src, {
      ...options,
      reportOnly,
      includeReportContext: true,
    });

    const draftSummary = Array.isArray(currentDraft.summary)
      ? currentDraft.summary
          .map((s) => scrubPhoneNumbersForAi(stripHighlightMarkup(String(s || '')), studentPhone).trim().slice(0, 240))
          .filter(Boolean)
          .slice(0, 5)
      : [];

    const draftPayload = {
      reportOnly,
      summary: draftSummary,
      reportUpdates: serializeAiDraftReportUpdatesForPayload(currentDraft.reportUpdates),
    };

    if (!reportOnly) {
      const ps = currentDraft.plannerSettings || {};
      const dayCount = Math.max(2, Math.min(14, parseInt(ps.dayCount ?? currentDraft.dayCount, 10) || 7));
      const rowCount = Math.max(3, Math.min(11, parseInt(ps.rowCount ?? currentDraft.rowCount, 10) || 6));
      const startDay = String(ps.startDay || currentDraft.startDay || 'sat').trim().toLowerCase();
      const hasNightRoutine = Boolean(ps.hasNightRoutine !== undefined ? ps.hasNightRoutine : currentDraft.hasNightRoutine);
      const orderedDays = Array.isArray(currentDraft.orderedDays) && currentDraft.orderedDays.length > 0
        ? currentDraft.orderedDays
        : getOrderedDays(startDay, dayCount);
      const hiddenDays = Array.isArray(ps.hiddenDays || currentDraft.hiddenDays)
        ? (ps.hiddenDays || currentDraft.hiddenDays).slice()
        : [];
      const hiddenSet = new Set(hiddenDays);
      const topicMax = FIELD_MAX_LENGTHS.planner.topic;
      const testsMax = FIELD_MAX_LENGTHS.planner.tests;

      draftPayload.plannerSettings = {
        dayCount,
        rowCount,
        startDay,
        hasNightRoutine,
        hiddenDays,
      };
      draftPayload.days = orderedDays.map((dayObj) => {
        const dayKey = dayObj.key;
        const parts = [];
        for (let r = 0; r < rowCount; r++) {
          if (hiddenSet.has(dayKey)) {
            parts.push({ topic: '', tests: '' });
            continue;
          }
          const cell = (Array.isArray(currentDraft.blocks) && currentDraft.blocks[r] && currentDraft.blocks[r][dayKey]) || {};
          if (cell.rest === true) {
            parts.push({ topic: '', tests: '', rest: true });
          } else {
            parts.push({
              topic: scrubPhoneNumbersForAi(stripHighlightMarkup(String(cell.topic || '')), studentPhone).trim().slice(0, topicMax),
              tests: scrubPhoneNumbersForAi(stripHighlightMarkup(String(cell.tests || '')), studentPhone).trim().slice(0, testsMax),
            });
          }
        }
        return { dayKey, parts };
      });
      draftPayload.planBlueprint = Array.isArray(currentDraft.blueprint)
        ? currentDraft.blueprint
            .filter((b) => b && b.subject && b.nextWeekGoal)
            .slice(0, 16)
            .map((b) => ({
              subject: scrubPhoneNumbersForAi(stripHighlightMarkup(String(b.subject || '')), studentPhone).trim().slice(0, 60),
              lastWeekEnd: scrubPhoneNumbersForAi(stripHighlightMarkup(String(b.lastWeekEnd || '')), studentPhone).trim().slice(0, 120),
              nextWeekGoal: scrubPhoneNumbersForAi(stripHighlightMarkup(String(b.nextWeekGoal || '')), studentPhone).trim().slice(0, 160),
              targetParts: Math.max(0, Math.min(50, parseInt(b.targetParts, 10) || 0)),
            }))
        : [];
    }

    return {
      ...basePayload,
      refinement: {
        instruction: cleanRefInstruction,
        draft: draftPayload,
      },
    };
  }

  function computeAiDraftRefinementDiff(prevDraft, nextDraft) {
    const empty = {
      changedCellKeys: [],
      changedDayKeys: [],
      changedCountByDay: {},
      changedCellCount: 0,
      layoutChanged: false,
      changedReportSettingKeys: [],
      changedReportProgressKeys: [],
      changedReportBookIds: [],
      changedReportVideoIds: [],
      removedReportCount: 0,
      changedReportCount: 0,
      totalChanges: 0,
    };
    if (!prevDraft || !nextDraft) return empty;

    const changedCellKeys = [];
    const changedDaySet = new Set();
    const changedCountByDay = {};
    let layoutChanged = false;

    if (!nextDraft.reportOnly && !prevDraft.reportOnly) {
      const prevHidden = Array.isArray(prevDraft.hiddenDays) ? prevDraft.hiddenDays : [];
      const nextHidden = Array.isArray(nextDraft.hiddenDays) ? nextDraft.hiddenDays : [];
      const prevHiddenSet = new Set(prevHidden);
      const nextHiddenSet = new Set(nextHidden);
      const prevHiddenSig = prevHidden.slice().sort().join(',');
      const nextHiddenSig = nextHidden.slice().sort().join(',');

      layoutChanged = Boolean(
        prevDraft.dayCount !== nextDraft.dayCount ||
        prevDraft.rowCount !== nextDraft.rowCount ||
        prevDraft.startDay !== nextDraft.startDay ||
        Boolean(prevDraft.hasNightRoutine) !== Boolean(nextDraft.hasNightRoutine) ||
        prevHiddenSig !== nextHiddenSig
      );

      const prevOrderedKeys = new Set((prevDraft.orderedDays || []).map((d) => d.key));
      const nextDays = Array.isArray(nextDraft.orderedDays) ? nextDraft.orderedDays : [];
      const nextRows = Math.max(0, parseInt(nextDraft.rowCount, 10) || 0);
      const prevRows = Math.max(0, parseInt(prevDraft.rowCount, 10) || 0);

      for (let d = 0; d < nextDays.length; d++) {
        const dayKey = nextDays[d].key;
        const wasHidden = prevHiddenSet.has(dayKey);
        const isHidden = nextHiddenSet.has(dayKey);
        if (wasHidden !== isHidden || !prevOrderedKeys.has(dayKey)) {
          changedDaySet.add(dayKey);
        }
        if (isHidden) continue;

        let dayChanges = 0;
        for (let r = 0; r < nextRows; r++) {
          const nextCell = (Array.isArray(nextDraft.blocks) && nextDraft.blocks[r] && nextDraft.blocks[r][dayKey]) || { topic: '', tests: '' };
          const prevExisted = prevOrderedKeys.has(dayKey) && !wasHidden && r < prevRows;
          const prevCell = prevExisted && Array.isArray(prevDraft.blocks) && prevDraft.blocks[r] && prevDraft.blocks[r][dayKey]
            ? prevDraft.blocks[r][dayKey]
            : { topic: '', tests: '' };

          const prevRest = Boolean(prevCell.rest === true);
          const nextRest = Boolean(nextCell.rest === true);
          const prevTopic = prevRest ? '' : String(prevCell.topic || '').trim();
          const nextTopic = nextRest ? '' : String(nextCell.topic || '').trim();
          const prevTests = prevRest ? '' : String(prevCell.tests || '').trim();
          const nextTests = nextRest ? '' : String(nextCell.tests || '').trim();

          if (!prevExisted || prevRest !== nextRest || prevTopic !== nextTopic || prevTests !== nextTests) {
            changedCellKeys.push(`${dayKey}:${r}`);
            changedDaySet.add(dayKey);
            dayChanges++;
          }
        }
        if (dayChanges > 0) {
          changedCountByDay[dayKey] = dayChanges;
        }
      }
    }

    const prevRu = prevDraft.reportUpdates || { settings: {}, progress: [], books: [], videoClasses: [] };
    const nextRu = nextDraft.reportUpdates || { settings: {}, progress: [], books: [], videoClasses: [] };
    const changedReportSettingKeys = [];
    const changedReportProgressKeys = [];
    const changedReportBookIds = [];
    const changedReportVideoIds = [];
    let removedReportCount = 0;

    const fieldSig = (obj, keys) => keys.map((k) => (
      obj && Object.prototype.hasOwnProperty.call(obj, k)
        ? (obj[k] === '' ? '__CLEAR__' : String(obj[k]))
        : '__UNSET__'
    )).join('|');

    const prevSettings = (prevRu.settings && typeof prevRu.settings === 'object') ? prevRu.settings : {};
    const nextSettings = (nextRu.settings && typeof nextRu.settings === 'object') ? nextRu.settings : {};
    const nextSettingKeys = new Set(Object.keys(nextSettings));
    Object.keys(nextSettings).forEach((k) => {
      if (!Object.prototype.hasOwnProperty.call(prevSettings, k) || prevSettings[k] !== nextSettings[k]) {
        changedReportSettingKeys.push(k);
      }
    });
    Object.keys(prevSettings).forEach((k) => {
      if (!nextSettingKeys.has(k)) removedReportCount++;
    });

    const prevProgMap = new Map();
    (prevRu.progress || []).forEach((p) => {
      const k = `${p.gradeKey}:${p.subjectId}`;
      prevProgMap.set(k, fieldSig(p.fields || {}, ['status', 'r1', 'r2', 'r3']));
    });
    const nextProgKeys = new Set();
    (nextRu.progress || []).forEach((p) => {
      const k = `${p.gradeKey}:${p.subjectId}`;
      nextProgKeys.add(k);
      const sig = fieldSig(p.fields || {}, ['status', 'r1', 'r2', 'r3']);
      if (!prevProgMap.has(k) || prevProgMap.get(k) !== sig) {
        changedReportProgressKeys.push(k);
      }
    });
    prevProgMap.forEach((_v, k) => {
      if (!nextProgKeys.has(k)) removedReportCount++;
    });

    const bookDiffKey = (b) => b.id || b.tempId || `add:${b.name || ''}|${b.topicsCovered || ''}|${b.notes || ''}`;
    const bookDiffSig = (b) => {
      const action = b.action || 'update';
      if (action === 'delete') return 'delete';
      if (action === 'add') return `add|${b.name || ''}|${b.topicsCovered || ''}|${b.notes || ''}`;
      const f = (b.fields && typeof b.fields === 'object') ? b.fields : {
        ...(b.nextName !== null && b.nextName !== undefined ? { name: b.nextName } : {}),
        ...(b.topicsCovered !== null && b.topicsCovered !== undefined ? { topicsCovered: b.topicsCovered } : {}),
        ...(b.notes !== null && b.notes !== undefined ? { notes: b.notes } : {}),
      };
      return `update|${fieldSig(f, ['name', 'topicsCovered', 'notes'])}`;
    };

    const prevBookMap = new Map();
    (prevRu.books || []).forEach((b) => {
      prevBookMap.set(bookDiffKey(b), bookDiffSig(b));
    });
    const nextBookIds = new Set();
    (nextRu.books || []).forEach((b) => {
      const key = bookDiffKey(b);
      nextBookIds.add(key);
      const sig = bookDiffSig(b);
      if (!prevBookMap.has(key) || prevBookMap.get(key) !== sig) {
        changedReportBookIds.push(key);
      }
    });
    prevBookMap.forEach((_v, id) => {
      if (!nextBookIds.has(id)) removedReportCount++;
    });

    const vidDiffKey = (v) => v.id || v.tempId || `add:${v.subject || ''}|${v.source || ''}|${v.progress || ''}`;
    const vidDiffSig = (v) => {
      const action = v.action || 'update';
      if (action === 'delete') return 'delete';
      if (action === 'add') return `add|${v.subject || ''}|${v.source || ''}|${v.progress || ''}`;
      const f = (v.fields && typeof v.fields === 'object') ? v.fields : {
        ...(v.subject !== null && v.subject !== undefined ? { subject: v.subject } : {}),
        ...(v.source !== null && v.source !== undefined ? { source: v.source } : {}),
        ...(v.progress !== null && v.progress !== undefined ? { progress: v.progress } : {}),
      };
      return `update|${fieldSig(f, ['subject', 'source', 'progress'])}`;
    };

    const prevVidMap = new Map();
    (prevRu.videoClasses || []).forEach((v) => {
      prevVidMap.set(vidDiffKey(v), vidDiffSig(v));
    });
    const nextVidIds = new Set();
    (nextRu.videoClasses || []).forEach((v) => {
      const key = vidDiffKey(v);
      nextVidIds.add(key);
      const sig = vidDiffSig(v);
      if (!prevVidMap.has(key) || prevVidMap.get(key) !== sig) {
        changedReportVideoIds.push(key);
      }
    });
    prevVidMap.forEach((_v, id) => {
      if (!nextVidIds.has(id)) removedReportCount++;
    });

    const changedReportCount =
      changedReportSettingKeys.length +
      changedReportProgressKeys.length +
      changedReportBookIds.length +
      changedReportVideoIds.length +
      removedReportCount;

    return {
      changedCellKeys,
      changedDayKeys: Array.from(changedDaySet),
      changedCountByDay,
      changedCellCount: changedCellKeys.length,
      layoutChanged,
      changedReportSettingKeys,
      changedReportProgressKeys,
      changedReportBookIds,
      changedReportVideoIds,
      removedReportCount,
      changedReportCount,
      totalChanges: changedCellKeys.length + changedReportCount + (layoutChanged ? 1 : 0),
    };
  }

  function countCurrentWeekFilledParts(state) {
    const src = state || appState;
    if (!src || !src.planner || !Array.isArray(src.planner.blocks)) return 0;
    const rowCount = Math.max(3, Math.min(11, parseInt(src.planner.rowCount, 10) || 6));
    const orderedDays = getOrderedDays(src.planner.startDay || 'sat', src.planner.dayCount || 7);
    const hiddenSet = new Set(Array.isArray(src.planner.hiddenDays) ? src.planner.hiddenDays : []);
    let count = 0;
    for (let r = 0; r < rowCount; r++) {
      const row = src.planner.blocks[r];
      if (!row) continue;
      for (let d = 0; d < orderedDays.length; d++) {
        const dayKey = orderedDays[d].key;
        if (hiddenSet.has(dayKey)) continue;
        const cell = row[dayKey];
        if (!cell || isPlannerCellRest(cell)) continue;
        if (stripHighlightMarkup(String(cell.topic || '')).trim() || stripHighlightMarkup(String(cell.tests || '')).trim()) {
          count++;
        }
      }
    }
    return count;
  }

  function normalizeAiReportUpdates(rawUpdates, state) {
    const empty = {
      progressKey: '',
      settings: {},
      settingsList: [],
      progress: [],
      books: [],
      videoClasses: [],
      totalCount: 0,
    };
    if (!rawUpdates || typeof rawUpdates !== 'object' || !state || !state.report) return empty;

    const report = state.report;
    const streamCfg = typeof getActiveStreamConfig === 'function' ? getActiveStreamConfig(state) : null;
    const progressKey = (streamCfg && streamCfg.progressKey) || '';
    const matrix = (progressKey && report[progressKey]) || null;

    const settingsOut = {};
    const settingsList = [];
    const rawSettings = (rawUpdates.settings && typeof rawUpdates.settings === 'object' && !Array.isArray(rawUpdates.settings))
      ? rawUpdates.settings
      : {};
    if (streamCfg) {
      const allowedSettings = [];
      if (streamCfg.allowGradeToggles) {
        allowedSettings.push(['showGrade10', report.showGrade10 !== false]);
        allowedSettings.push(['showGrade11', report.showGrade11 !== false]);
        allowedSettings.push(['showGrade12', report.showGrade12 !== false]);
      }
      if (streamCfg.allowFarhangian) {
        allowedSettings.push(['showFarhangian', report.showFarhangian !== false]);
      }
      allowedSettings.push(['showVideoClasses', Boolean(report.showVideoClasses)]);

      allowedSettings.forEach(([key, currentVal]) => {
        if (typeof rawSettings[key] !== 'boolean') return;
        if (rawSettings[key] === currentVal) return;
        settingsOut[key] = rawSettings[key];
        settingsList.push({
          key,
          label: AI_REPORT_SETTING_LABELS[key] || key,
          from: currentVal,
          to: rawSettings[key],
        });
      });
    }

    const progressList = [];
    if (streamCfg && matrix && Array.isArray(rawUpdates.progress)) {
      const seenProg = new Set();
      rawUpdates.progress.slice(0, 50).forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const gradeKey = String(item.gradeKey || '').trim();
        const subjectId = String(item.subjectId || '').trim();
        if (!gradeKey || !subjectId) return;
        const uniq = `${gradeKey}:${subjectId}`;
        if (seenProg.has(uniq)) return;

        const subjects = (streamCfg.subjectsMap && streamCfg.subjectsMap[gradeKey]) || [];
        const subjMeta = subjects.find((s) => s.id === subjectId);
        if (!subjMeta || !matrix[gradeKey] || !matrix[gradeKey][subjectId]) return;

        const curr = matrix[gradeKey][subjectId];
        const clearSet = new Set(Array.isArray(item.clearFields) ? item.clearFields.map((f) => String(f || '').trim()) : []);
        const nextFields = {};
        const clearedFields = [];
        let hasChange = false;
        ['status', 'r1', 'r2', 'r3'].forEach((field) => {
          const prevVal = String(curr[field] || '').trim();
          if (clearSet.has(field) || item[field] === null) {
            if (prevVal !== '') {
              nextFields[field] = '';
              clearedFields.push(field);
              hasChange = true;
            }
            return;
          }
          if (typeof item[field] !== 'string') return;
          const clean = stripHighlightMarkup(item[field]).replace(/\r\n?/g, ' ').trim().slice(0, 140);
          if (!clean) return;
          if (clean !== prevVal) {
            nextFields[field] = clean;
            hasChange = true;
          }
        });

        if (!hasChange) return;
        seenProg.add(uniq);
        progressList.push({
          gradeKey,
          gradeTitle: (streamCfg.grades && streamCfg.grades[gradeKey] && streamCfg.grades[gradeKey].title) || gradeKey,
          subjectId,
          subjectName: subjMeta.name,
          fields: nextFields,
          clearedFields,
        });
      });
    }

    const maxBooks = (typeof MAX_REPORT_BOOKS === 'number' && MAX_REPORT_BOOKS > 0) ? MAX_REPORT_BOOKS : 30;
    const existingBooks = Array.isArray(report.books) ? report.books : [];
    const bookUpdates = [];
    const bookDeletes = [];
    const bookAdds = [];
    if (Array.isArray(rawUpdates.books)) {
      const seenBookIds = new Set();
      const seenAddBookSigs = new Set();
      let addedBookSeq = 0;
      rawUpdates.books.slice(0, maxBooks).forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const rawAction = String(item.action || '').trim().toLowerCase();
        const action = (rawAction === 'add' || rawAction === 'delete' || rawAction === 'update') ? rawAction : 'update';

        if (action === 'add') {
          const cleanName = typeof item.name === 'string'
            ? stripHighlightMarkup(item.name).replace(/\r\n?/g, ' ').trim().slice(0, 140)
            : '';
          const cleanTopics = typeof item.topicsCovered === 'string'
            ? stripHighlightMarkup(item.topicsCovered).replace(/\r\n?/g, ' ').trim().slice(0, 220)
            : '';
          const cleanNotes = typeof item.notes === 'string'
            ? stripHighlightMarkup(item.notes).replace(/\r\n?/g, ' ').trim().slice(0, 240)
            : '';
          if (!cleanName && !cleanTopics && !cleanNotes) return;
          const sig = `${cleanName}|${cleanTopics}|${cleanNotes}`;
          if (seenAddBookSigs.has(sig)) return;
          seenAddBookSigs.add(sig);
          addedBookSeq++;
          const rawTempId = typeof item.id === 'string' ? item.id.trim() : '';
          const tempId = rawTempId.startsWith('ai_book_') ? rawTempId.slice(0, 60) : `ai_book_${addedBookSeq}`;
          bookAdds.push({
            action: 'add',
            tempId,
            name: cleanName,
            topicsCovered: cleanTopics,
            notes: cleanNotes,
          });
          return;
        }

        const id = String(item.id || '').trim();
        if (!id || seenBookIds.has(id)) return;
        const target = existingBooks.find((b) => b && b.id === id);
        if (!target) return;

        if (action === 'delete') {
          seenBookIds.add(id);
          bookDeletes.push({
            action: 'delete',
            id,
            name: stripHighlightMarkup(String(target.name || '')).trim() || 'منبع بدون عنوان',
          });
          return;
        }

        const clearSet = new Set(Array.isArray(item.clearFields) ? item.clearFields.map((f) => String(f || '').trim()) : []);
        const nextFields = {};
        const clearedFields = [];
        let hasChange = false;
        [['name', 140], ['topicsCovered', 220], ['notes', 240]].forEach(([field, maxLen]) => {
          const prevVal = String(target[field] || '').trim();
          if (clearSet.has(field) || item[field] === null) {
            if (prevVal !== '') {
              nextFields[field] = '';
              clearedFields.push(field);
              hasChange = true;
            }
            return;
          }
          if (typeof item[field] !== 'string') return;
          const clean = stripHighlightMarkup(item[field]).replace(/\r\n?/g, ' ').trim().slice(0, maxLen);
          if (!clean) return;
          if (clean !== prevVal) {
            nextFields[field] = clean;
            hasChange = true;
          }
        });
        if (!hasChange) return;

        seenBookIds.add(id);
        const displayName = (Object.prototype.hasOwnProperty.call(nextFields, 'name') && nextFields.name)
          ? nextFields.name
          : (stripHighlightMarkup(String(target.name || '')).trim() || 'منبع');
        bookUpdates.push({
          action: 'update',
          id,
          name: displayName,
          prevName: stripHighlightMarkup(String(target.name || '')).trim(),
          fields: nextFields,
          clearedFields,
          nextName: Object.prototype.hasOwnProperty.call(nextFields, 'name') ? nextFields.name : null,
          topicsCovered: Object.prototype.hasOwnProperty.call(nextFields, 'topicsCovered') ? nextFields.topicsCovered : null,
          notes: Object.prototype.hasOwnProperty.call(nextFields, 'notes') ? nextFields.notes : null,
        });
      });
    }
    // Preserve at least 1 book row when existing books are present and no replacements are added
    while (existingBooks.length > 0 && (existingBooks.length - bookDeletes.length + bookAdds.length) < 1 && bookDeletes.length > 0) {
      bookDeletes.pop();
    }
    const maxBookAdds = Math.max(0, maxBooks - Math.max(0, existingBooks.length - bookDeletes.length));
    const booksList = [...bookUpdates, ...bookDeletes, ...bookAdds.slice(0, maxBookAdds)];

    const maxVideos = (typeof MAX_VIDEO_CLASSES === 'number' && MAX_VIDEO_CLASSES > 0) ? MAX_VIDEO_CLASSES : 30;
    const maxSubj = (FIELD_MAX_LENGTHS && FIELD_MAX_LENGTHS.report && FIELD_MAX_LENGTHS.report.videoClassSubject) || 120;
    const maxSrc = (FIELD_MAX_LENGTHS && FIELD_MAX_LENGTHS.report && FIELD_MAX_LENGTHS.report.videoClassSource) || 180;
    const maxProg = (FIELD_MAX_LENGTHS && FIELD_MAX_LENGTHS.report && FIELD_MAX_LENGTHS.report.videoClassProgress) || 600;
    const existingVids = Array.isArray(report.videoClasses) ? report.videoClasses : [];
    const videoUpdates = [];
    const videoDeletes = [];
    const videoAdds = [];
    if (Array.isArray(rawUpdates.videoClasses)) {
      const seenVidIds = new Set();
      const seenAddVidSigs = new Set();
      let addedVidSeq = 0;
      rawUpdates.videoClasses.slice(0, maxVideos).forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const rawAction = String(item.action || '').trim().toLowerCase();
        const action = (rawAction === 'add' || rawAction === 'delete' || rawAction === 'update') ? rawAction : 'update';

        if (action === 'add') {
          const cleanSubject = typeof item.subject === 'string'
            ? stripHighlightMarkup(item.subject).replace(/\r\n?/g, ' ').trim().slice(0, maxSubj)
            : '';
          const cleanSource = typeof item.source === 'string'
            ? stripHighlightMarkup(item.source).replace(/\r\n?/g, ' ').trim().slice(0, maxSrc)
            : '';
          const cleanProgress = typeof item.progress === 'string'
            ? stripHighlightMarkup(item.progress).replace(/\r\n?/g, ' ').trim().slice(0, maxProg)
            : '';
          if (!cleanSubject && !cleanSource && !cleanProgress) return;
          const sig = `${cleanSubject}|${cleanSource}|${cleanProgress}`;
          if (seenAddVidSigs.has(sig)) return;
          seenAddVidSigs.add(sig);
          addedVidSeq++;
          const rawTempId = typeof item.id === 'string' ? item.id.trim() : '';
          const tempId = rawTempId.startsWith('ai_vc_') ? rawTempId.slice(0, 60) : `ai_vc_${addedVidSeq}`;
          videoAdds.push({
            action: 'add',
            tempId,
            label: [cleanSubject, cleanSource].filter(Boolean).join(' — ') || 'کلاس جدید',
            subject: cleanSubject,
            source: cleanSource,
            progress: cleanProgress,
          });
          return;
        }

        const id = String(item.id || '').trim();
        if (!id || seenVidIds.has(id)) return;
        const target = existingVids.find((v) => v && v.id === id);
        if (!target) return;

        if (action === 'delete') {
          seenVidIds.add(id);
          videoDeletes.push({
            action: 'delete',
            id,
            label: [
              stripHighlightMarkup(String(target.subject || '')).trim(),
              stripHighlightMarkup(String(target.source || '')).trim(),
            ].filter(Boolean).join(' — ') || 'کلاس ویدیویی',
          });
          return;
        }

        const clearSet = new Set(Array.isArray(item.clearFields) ? item.clearFields.map((f) => String(f || '').trim()) : []);
        const nextFields = {};
        const clearedFields = [];
        let hasChange = false;
        [['subject', maxSubj], ['source', maxSrc], ['progress', maxProg]].forEach(([field, maxLen]) => {
          const prevVal = String(target[field] || '').trim();
          if (clearSet.has(field) || item[field] === null) {
            if (prevVal !== '') {
              nextFields[field] = '';
              clearedFields.push(field);
              hasChange = true;
            }
            return;
          }
          if (typeof item[field] !== 'string') return;
          const clean = stripHighlightMarkup(item[field]).replace(/\r\n?/g, ' ').trim().slice(0, maxLen);
          if (!clean) return;
          if (clean !== prevVal) {
            nextFields[field] = clean;
            hasChange = true;
          }
        });
        if (!hasChange) return;

        seenVidIds.add(id);
        const effSubject = Object.prototype.hasOwnProperty.call(nextFields, 'subject')
          ? nextFields.subject
          : stripHighlightMarkup(String(target.subject || '')).trim();
        const effSource = Object.prototype.hasOwnProperty.call(nextFields, 'source')
          ? nextFields.source
          : stripHighlightMarkup(String(target.source || '')).trim();
        const prevLabel = [
          stripHighlightMarkup(String(target.subject || '')).trim(),
          stripHighlightMarkup(String(target.source || '')).trim(),
        ].filter(Boolean).join(' — ');
        videoUpdates.push({
          action: 'update',
          id,
          label: [effSubject, effSource].filter(Boolean).join(' — ') || prevLabel || 'کلاس ویدیویی',
          fields: nextFields,
          clearedFields,
          subject: Object.prototype.hasOwnProperty.call(nextFields, 'subject') ? nextFields.subject : null,
          source: Object.prototype.hasOwnProperty.call(nextFields, 'source') ? nextFields.source : null,
          progress: Object.prototype.hasOwnProperty.call(nextFields, 'progress') ? nextFields.progress : null,
        });
      });
    }
    const maxVidAdds = Math.max(0, maxVideos - Math.max(0, existingVids.length - videoDeletes.length));
    const finalVideoAdds = videoAdds.slice(0, maxVidAdds);
    const videoList = [...videoUpdates, ...videoDeletes, ...finalVideoAdds];

    // Auto-enable video classes table when AI adds rows to a stream with video classes currently hidden
    if (
      streamCfg &&
      !report.showVideoClasses &&
      finalVideoAdds.length > 0 &&
      rawSettings.showVideoClasses !== false &&
      !Object.prototype.hasOwnProperty.call(settingsOut, 'showVideoClasses')
    ) {
      settingsOut.showVideoClasses = true;
      settingsList.push({
        key: 'showVideoClasses',
        label: AI_REPORT_SETTING_LABELS.showVideoClasses,
        from: false,
        to: true,
      });
    }

    return {
      progressKey,
      settings: settingsOut,
      settingsList,
      progress: progressList,
      books: booksList,
      videoClasses: videoList,
      totalCount: settingsList.length + progressList.length + booksList.length + videoList.length,
    };
  }

  function normalizeAiPlanDraft(rawResponse, state, options = {}) {
    const src = state || appState;
    if (!src || !src.planner) {
      throw new Error('وضعیت برنامه در دسترس نیست.');
    }
    const reportOnly = Boolean(options.reportOnly || (rawResponse && rawResponse.reportOnly));
    const rawSummary = Array.isArray(rawResponse && rawResponse.summary)
      ? rawResponse.summary
      : (typeof (rawResponse && rawResponse.summary) === 'string' ? [rawResponse.summary] : []);
    const summary = rawSummary
      .map((item) => stripHighlightMarkup(String(item || '')).trim().slice(0, 240))
      .filter(Boolean)
      .slice(0, 5);

    if (reportOnly) {
      const reportUpdates = normalizeAiReportUpdates(rawResponse && rawResponse.reportUpdates, src);
      if (reportUpdates.totalCount === 0) {
        throw new Error('تغییر جدیدی برای ثبت در صفحه ۴ تشخیص داده نشد؛ در صورت نیاز توضیح بیشتری وارد کنید.');
      }
      const student = src.student || {};
      const meta = src.meta || {};
      const dayCount = Math.max(2, Math.min(14, parseInt(src.planner.dayCount, 10) || 7));
      const advanceMetadata = options.advanceMetadata !== false;
      const nextWeeksPassed = advanceMetadata && typeof incrementWeeksPassed === 'function'
        ? incrementWeeksPassed(student.weeksPassed)
        : String(student.weeksPassed || '').trim();
      const nextTimeframeObj = advanceMetadata && typeof advanceJalaliTimeframe === 'function'
        ? advanceJalaliTimeframe(student.timeframe, dayCount, { academicYear: meta.academicYear || '' })
        : null;
      const nextTimeframe = nextTimeframeObj ? nextTimeframeObj.timeframe : String(student.timeframe || '').trim();
      return {
        reportOnly: true,
        blocks: [],
        summary,
        blueprint: [],
        reportUpdates,
        model: String((rawResponse && rawResponse.model) || '').trim(),
        warnings: [],
        filledCount: 0,
        changedCount: 0,
        orderedDays: [],
        rowCount: 0,
        hasNightRoutine: Boolean(src.planner.hasNightRoutine),
        hiddenDays: [],
        advanceMetadata,
        preserveRestParts: true,
        nextWeeksPassed,
        nextTimeframe,
      };
    }

    const rawBlocks = Array.isArray(rawResponse && rawResponse.blocks)
      ? rawResponse.blocks
      : (rawResponse && rawResponse.plan && Array.isArray(rawResponse.plan.blocks) ? rawResponse.plan.blocks : null);

    if (!rawBlocks || rawBlocks.length === 0) {
      throw new Error('پاسخ هوش مصنوعی ساختار معتبر جدول برنامه را نداشت.');
    }

    const planner = src.planner;
    const student = src.student || {};
    const meta = src.meta || {};
    const prevRowCount = Math.max(3, Math.min(11, parseInt(planner.rowCount, 10) || 6));
    const prevDayCount = Math.max(2, Math.min(14, parseInt(planner.dayCount, 10) || 7));
    const prevStartDay = planner.startDay || 'sat';
    const prevHasNightRoutine = Boolean(planner.hasNightRoutine);
    const prevHiddenDays = Array.isArray(planner.hiddenDays) ? planner.hiddenDays.slice() : [];

    const rawSettings = (rawResponse && rawResponse.plannerSettings && typeof rawResponse.plannerSettings === 'object')
      ? rawResponse.plannerSettings
      : null;
    const rowCount = rawSettings
      ? Math.max(3, Math.min(11, parseInt(rawSettings.rowCount, 10) || prevRowCount))
      : prevRowCount;
    const dayCount = rawSettings
      ? Math.max(2, Math.min(14, parseInt(rawSettings.dayCount, 10) || prevDayCount))
      : prevDayCount;
    const candidateStartDay = rawSettings && typeof rawSettings.startDay === 'string'
      ? rawSettings.startDay.trim().toLowerCase()
      : '';
    const startDay = (candidateStartDay && DAYS_OF_WEEK.some((d) => d.key === candidateStartDay))
      ? candidateStartDay
      : prevStartDay;
    const hasNightRoutine = (rawSettings && typeof rawSettings.hasNightRoutine === 'boolean')
      ? rawSettings.hasNightRoutine
      : prevHasNightRoutine;
    const orderedDays = getOrderedDays(startDay, dayCount);
    const validOrderedKeys = new Set(orderedDays.map((d) => d.key));

    const preserveRestParts = options.preserveRestParts !== false && !options.isRefinement;
    let nextHiddenDays = (preserveRestParts || options.isRefinement)
      ? prevHiddenDays.filter((k) => validOrderedKeys.has(k))
      : [];
    if (rawSettings && Array.isArray(rawSettings.hiddenDays)) {
      nextHiddenDays = Array.from(
        new Set(
          rawSettings.hiddenDays
            .map((k) => String(k || '').trim().toLowerCase().replace(/\s+/g, '').replace(/^([a-z]{3})(?:[_-]?(?:w|week)?2)$/, '$1_2'))
            .filter((k) => validOrderedKeys.has(k))
        )
      );
    }
    if (nextHiddenDays.length >= orderedDays.length) {
      nextHiddenDays = nextHiddenDays.slice(0, Math.max(0, orderedDays.length - 1));
    }
    const hiddenSet = new Set(nextHiddenDays);

    const prevHiddenSig = prevHiddenDays.filter((k) => validOrderedKeys.has(k)).slice().sort().join(',');
    const nextHiddenSig = nextHiddenDays.slice().sort().join(',');
    const layoutChanged = Boolean(
      rowCount !== prevRowCount ||
      dayCount !== prevDayCount ||
      startDay !== prevStartDay ||
      hasNightRoutine !== prevHasNightRoutine ||
      nextHiddenSig !== prevHiddenSig
    );

    const layoutChanges = [];
    if (dayCount !== prevDayCount) {
      layoutChanges.push(`تعداد روز: ${toPersianDigits(prevDayCount)} ← ${toPersianDigits(dayCount)}`);
    }
    if (rowCount !== prevRowCount) {
      layoutChanges.push(`تعداد پارت: ${toPersianDigits(prevRowCount)} ← ${toPersianDigits(rowCount)}`);
    }
    if (startDay !== prevStartDay) {
      const prevStartLabel = (DAYS_OF_WEEK.find((d) => d.key === prevStartDay) || {}).label || prevStartDay;
      const nextStartLabel = (DAYS_OF_WEEK.find((d) => d.key === startDay) || {}).label || startDay;
      layoutChanges.push(`روز شروع: ${prevStartLabel} ← ${nextStartLabel}`);
    }
    if (hasNightRoutine !== prevHasNightRoutine) {
      layoutChanges.push(hasNightRoutine ? 'روتین شبانه: فعال شد' : 'روتین شبانه: غیرفعال شد');
    }
    if (nextHiddenSig !== prevHiddenSig) {
      if (nextHiddenDays.length === 0) {
        layoutChanges.push('روزهای تعطیل: همگی فعال شدند');
      } else {
        const labels = nextHiddenDays.map((k) => {
          const found = orderedDays.find((d) => d.key === k);
          return found ? found.label : k;
        });
        layoutChanges.push(`روز تعطیل: ${labels.join('، ')}`);
      }
    }

    const advanceMetadata = options.advanceMetadata !== false;
    const includeReportContext = options.includeReportContext !== false;
    const topicMax = FIELD_MAX_LENGTHS.planner.topic;
    const testsMax = FIELD_MAX_LENGTHS.planner.tests;

    const normalizedBlocks = [];
    const warnings = [];
    let filledCount = 0;
    let changedCount = 0;

    for (let r = 0; r < rowCount; r++) {
      const currentRow = (Array.isArray(planner.blocks) && planner.blocks[r]) || {};
      const aiRow = (rawBlocks[r] && typeof rawBlocks[r] === 'object') ? rawBlocks[r] : {};
      const nextRow = {};

      for (let d = 0; d < orderedDays.length; d++) {
        const dayObj = orderedDays[d];
        const dayKey = dayObj.key;
        const currCell = currentRow[dayKey] || { topic: '', tests: '' };
        const currRest = isPlannerCellRest(currCell);
        const currTopic = String(currCell.topic || '');
        const currTests = String(currCell.tests || '');

        if (hiddenSet.has(dayKey)) {
          nextRow[dayKey] = currRest
            ? { topic: currTopic, tests: currTests, rest: true }
            : { topic: currTopic, tests: currTests };
          continue;
        }

        if (preserveRestParts && !layoutChanged && currRest) {
          nextRow[dayKey] = { topic: currTopic, tests: currTests, rest: true };
          continue;
        }

        const aiCell = (aiRow[dayKey] && typeof aiRow[dayKey] === 'object') ? aiRow[dayKey] : {};
        const rawTopic = stripHighlightMarkup(String(aiCell.topic ?? '')).replace(/\r\n?/g, '\n').trim();
        const rawTests = stripHighlightMarkup(String(aiCell.tests ?? '')).replace(/\r\n?/g, '\n').trim();
        const isRestLabelOnly = !rawTopic || /^(?:پارت\s*)?(?:استراحت|تفریح|وقت\s*آزاد|تایم\s*آزاد)$/i.test(rawTopic);
        const nextRest = Boolean(aiCell.rest === true && isRestLabelOnly && !rawTests);
        const nextTopic = nextRest ? '' : rawTopic.slice(0, topicMax);
        const nextTests = nextRest ? '' : rawTests.slice(0, testsMax);

        const cellOut = nextRest
          ? { topic: '', tests: '', rest: true }
          : { topic: nextTopic, tests: nextTests };
        nextRow[dayKey] = cellOut;

        if (!nextRest && (nextTopic || nextTests)) {
          filledCount++;
          const warning = typeof getPlannerCellEmptyUnitWarning === 'function'
            ? getPlannerCellEmptyUnitWarning(cellOut)
            : null;
          if (warning) {
            warnings.push({
              dayKey,
              dayLabel: dayObj.label,
              rowIndex: r,
              partLabel: (hasNightRoutine && r === rowCount - 1) ? 'روتین شبانه' : ('پارت ' + toPersianDigits(r + 1)),
              message: warning.message,
            });
          }
        }

        if (nextTopic !== currTopic || nextTests !== currTests || nextRest !== currRest) {
          changedCount++;
        }
      }

      normalizedBlocks.push(nextRow);
    }

    if (filledCount === 0 && changedCount === 0) {
      throw new Error('هوش مصنوعی هیچ پارت جدیدی تولید نکرد؛ لطفاً توضیح بیشتری وارد کنید و دوباره تلاش کنید.');
    }

    const rawBlueprint = Array.isArray(rawResponse && rawResponse.planBlueprint)
      ? rawResponse.planBlueprint
      : [];
    const blueprint = rawBlueprint
      .filter((item) => item && typeof item === 'object')
      .map((item) => ({
        subject: stripHighlightMarkup(String(item.subject || '')).trim().slice(0, 60),
        lastWeekEnd: stripHighlightMarkup(String(item.lastWeekEnd || '')).trim().slice(0, 120),
        nextWeekGoal: stripHighlightMarkup(String(item.nextWeekGoal || '')).trim().slice(0, 160),
        targetParts: Math.max(0, Math.min(50, parseInt(item.targetParts, 10) || 0)),
      }))
      .filter((item) => item.subject && item.nextWeekGoal)
      .slice(0, 16);

    const reportUpdates = includeReportContext
      ? normalizeAiReportUpdates(rawResponse && rawResponse.reportUpdates, src)
      : { progressKey: '', settings: {}, settingsList: [], progress: [], books: [], videoClasses: [], totalCount: 0 };

    const nextWeeksPassed = advanceMetadata && typeof incrementWeeksPassed === 'function'
      ? incrementWeeksPassed(student.weeksPassed)
      : String(student.weeksPassed || '').trim();
    const nextTimeframeObj = advanceMetadata && typeof advanceJalaliTimeframe === 'function'
      ? advanceJalaliTimeframe(student.timeframe, dayCount, { academicYear: meta.academicYear || '' })
      : null;
    const nextTimeframe = nextTimeframeObj ? nextTimeframeObj.timeframe : String(student.timeframe || '').trim();

    const qualityWarnings = Array.isArray(rawResponse && rawResponse.qualityWarnings)
      ? rawResponse.qualityWarnings
          .filter((w) => w && typeof w === 'object' && typeof w.message === 'string' && w.message.trim())
          .slice(0, 8)
          .map((w) => ({
            severity: w.severity === 'error' ? 'error' : 'warning',
            code: String(w.code || '').trim().slice(0, 40),
            dayKey: typeof w.dayKey === 'string' ? w.dayKey.trim().slice(0, 16) : '',
            dayLabel: typeof w.dayLabel === 'string' ? stripHighlightMarkup(w.dayLabel).trim().slice(0, 40) : '',
            message: stripHighlightMarkup(w.message).trim().slice(0, 220),
          }))
      : [];

    return {
      reportOnly: false,
      plannerSettings: {
        dayCount,
        rowCount,
        startDay,
        hasNightRoutine,
        hiddenDays: nextHiddenDays,
      },
      layoutChanged,
      layoutChanges,
      blocks: normalizedBlocks,
      summary,
      blueprint,
      reportUpdates,
      model: String((rawResponse && rawResponse.model) || '').trim(),
      warnings,
      qualityWarnings,
      humanitiesExpertApplied: Boolean(rawResponse && rawResponse.humanitiesExpertApplied),
      humanitiesStyle: String((rawResponse && rawResponse.humanitiesStyle) || '').trim(),
      humanitiesAutoRepaired: Boolean(rawResponse && rawResponse.humanitiesAutoRepaired),
      filledCount,
      changedCount,
      orderedDays,
      rowCount,
      dayCount,
      startDay,
      hasNightRoutine,
      hiddenDays: nextHiddenDays,
      advanceMetadata,
      preserveRestParts,
      nextWeeksPassed,
      nextTimeframe,
    };
  }

  function applyAiNextPlanDraft(draft, options = {}) {
    if (!draft || !appState || !appState.planner) {
      return false;
    }
    const isReportOnly = Boolean(draft.reportOnly);
    if (!isReportOnly && !Array.isArray(draft.blocks)) {
      return false;
    }

    if (isCopyMode || isMultiSelectMode) {
      resetPlannerCopying(true);
    }
    if (isRestMode && typeof exitRestMode === 'function') {
      exitRestMode({ skipVisualUpdate: true });
    }
    if (typeof hideHighlightToolbar === 'function') {
      hideHighlightToolbar();
    }

    const prevRowCount = appState.planner.rowCount || 6;
    const prevDayCount = appState.planner.dayCount || 7;
    const prevStartDay = appState.planner.startDay || 'sat';
    const prevHasNightRoutine = Boolean(appState.planner.hasNightRoutine);
    const prevHiddenDays = Array.isArray(appState.planner.hiddenDays) ? appState.planner.hiddenDays.slice() : [];
    const hasLayoutUpdate = Boolean(!isReportOnly && draft.layoutChanged && draft.plannerSettings);

    let prevPlannerSnapshot = null;
    if (hasLayoutUpdate) {
      prevPlannerSnapshot = {
        rowCount: prevRowCount,
        dayCount: prevDayCount,
        startDay: prevStartDay,
        hasNightRoutine: prevHasNightRoutine,
        hiddenDays: prevHiddenDays,
        blocks: Array.isArray(appState.planner.blocks)
          ? appState.planner.blocks.map((row) => {
              const copy = createEmptyBlock();
              ALL_PLANNER_DAY_KEYS.forEach((k) => {
                const c = row && row[k];
                if (c && typeof c === 'object') {
                  copy[k] = c.rest === true
                    ? { topic: c.topic || '', tests: c.tests || '', rest: true }
                    : { topic: c.topic || '', tests: c.tests || '' };
                }
              });
              return copy;
            })
          : [],
      };

      const ps = draft.plannerSettings;
      appState.planner.rowCount = Math.max(3, Math.min(11, parseInt(ps.rowCount, 10) || prevRowCount));
      appState.planner.dayCount = Math.max(2, Math.min(14, parseInt(ps.dayCount, 10) || prevDayCount));
      appState.planner.startDay = DAYS_OF_WEEK.some((d) => d.key === ps.startDay) ? ps.startDay : prevStartDay;
      appState.planner.hasNightRoutine = Boolean(ps.hasNightRoutine);
      appState.planner.hiddenDays = Array.isArray(ps.hiddenDays) ? ps.hiddenDays.slice() : [];
      if (typeof ensureAtLeastOneVisibleDay === 'function') {
        ensureAtLeastOneVisibleDay(appState.planner);
      }
      if (!Array.isArray(appState.planner.blocks)) {
        appState.planner.blocks = [];
      }
      while (appState.planner.blocks.length < appState.planner.rowCount) {
        appState.planner.blocks.push(createEmptyBlock());
      }
      appState.planner.blocks.forEach((b) => {
        ALL_PLANNER_DAY_KEYS.forEach((k) => {
          if (!b[k]) b[k] = { topic: '', tests: '' };
        });
      });
    }

    const rowCount = appState.planner.rowCount || 6;
    const orderedDays = getOrderedDays(appState.planner.startDay || 'sat', appState.planner.dayCount || 7);
    const applyRows = isReportOnly ? 0 : Math.min(rowCount, draft.blocks.length);
    const previousCells = [];
    const touchedDays = new Set();

    for (let r = 0; r < applyRows; r++) {
      if (!appState.planner.blocks[r]) {
        appState.planner.blocks[r] = createEmptyBlock();
      }
      const targetRow = appState.planner.blocks[r];
      const draftRow = draft.blocks[r] || {};

      for (let d = 0; d < orderedDays.length; d++) {
        const dayKey = orderedDays[d].key;
        if (!Object.prototype.hasOwnProperty.call(draftRow, dayKey)) continue;
        const currCell = targetRow[dayKey] || { topic: '', tests: '' };
        const nextCell = draftRow[dayKey] || { topic: '', tests: '' };
        const prevTopic = currCell.topic || '';
        const prevTests = currCell.tests || '';
        const prevRest = isPlannerCellRest(currCell);
        const nextTopic = nextCell.topic || '';
        const nextTests = nextCell.tests || '';
        const nextRest = Boolean(nextCell.rest === true);

        if (prevTopic === nextTopic && prevTests === nextTests && prevRest === nextRest) {
          continue;
        }

        previousCells.push({
          destRow: r,
          destDayKey: dayKey,
          prevTopic,
          prevTests,
          prevRest,
        });
        targetRow[dayKey] = nextRest
          ? { topic: nextTopic, tests: nextTests, rest: true }
          : { topic: nextTopic, tests: nextTests };
        touchedDays.add(dayKey);
      }
    }

    const shouldAdvanceMeta = options.advanceMetadata !== undefined
      ? Boolean(options.advanceMetadata)
      : Boolean(draft.advanceMetadata);
    let prevStudentMeta = null;
    let studentMetaChanged = false;

    if (shouldAdvanceMeta && appState.student) {
      const prevWeeks = String(appState.student.weeksPassed || '');
      const prevTimeframe = String(appState.student.timeframe || '');
      const nextWeeks = typeof draft.nextWeeksPassed === 'string' ? draft.nextWeeksPassed : prevWeeks;
      const nextTimeframe = typeof draft.nextTimeframe === 'string' ? draft.nextTimeframe : prevTimeframe;
      const weeksChanged = Boolean(nextWeeks && nextWeeks !== prevWeeks);
      const timeframeChanged = Boolean(nextTimeframe && nextTimeframe !== prevTimeframe);

      if (weeksChanged || timeframeChanged) {
        prevStudentMeta = {
          hasWeeksPassed: weeksChanged,
          weeksPassed: prevWeeks,
          hasTimeframe: timeframeChanged,
          timeframe: prevTimeframe,
        };
        if (weeksChanged) appState.student.weeksPassed = nextWeeks;
        if (timeframeChanged) appState.student.timeframe = nextTimeframe;
        studentMetaChanged = true;
      }
    }

    const shouldApplyReport = options.applyReportUpdates !== false;
    let prevReportPatch = null;
    let reportChanged = false;
    let reportSettingsChanged = false;
    const ru = draft.reportUpdates;

    if (shouldApplyReport && ru && ru.totalCount > 0 && appState.report) {
      const savedSettings = [];
      const savedProgress = [];
      let prevBooksSnapshot = null;
      let prevVideoClassesSnapshot = null;

      if (ru.settings && typeof ru.settings === 'object') {
        Object.keys(ru.settings).forEach((key) => {
          if (typeof ru.settings[key] !== 'boolean') return;
          savedSettings.push({
            key,
            hadOwnProp: Object.prototype.hasOwnProperty.call(appState.report, key),
            prevValue: appState.report[key],
          });
          appState.report[key] = ru.settings[key];
          reportSettingsChanged = true;
          reportChanged = true;
        });
      }

      if (ru.progressKey && appState.report[ru.progressKey] && Array.isArray(ru.progress)) {
        const matrix = appState.report[ru.progressKey];
        ru.progress.forEach((item) => {
          const target = matrix[item.gradeKey] && matrix[item.gradeKey][item.subjectId];
          if (!target) return;
          savedProgress.push({
            gradeKey: item.gradeKey,
            subjectId: item.subjectId,
            prev: {
              status: target.status || '',
              r1: target.r1 || '',
              r2: target.r2 || '',
              r3: target.r3 || '',
            },
          });
          Object.keys(item.fields).forEach((k) => {
            target[k] = item.fields[k];
          });
          reportChanged = true;
        });
      }

      if (Array.isArray(ru.books) && ru.books.length > 0) {
        if (!Array.isArray(appState.report.books)) {
          appState.report.books = [];
        }
        const booksBefore = appState.report.books.map((b) => ({
          id: b && b.id ? b.id : generateUniqueBookId(),
          name: (b && b.name) || '',
          topicsCovered: (b && b.topicsCovered) || '',
          notes: (b && b.notes) || '',
        }));
        let booksMutated = false;

        ru.books.forEach((item) => {
          const action = item.action || 'update';
          if (action !== 'update') return;
          const target = appState.report.books.find((b) => b && b.id === item.id);
          if (!target) return;
          const fields = (item.fields && typeof item.fields === 'object') ? item.fields : {
            ...(item.nextName !== null && item.nextName !== undefined ? { name: item.nextName } : {}),
            ...(item.topicsCovered !== null && item.topicsCovered !== undefined ? { topicsCovered: item.topicsCovered } : {}),
            ...(item.notes !== null && item.notes !== undefined ? { notes: item.notes } : {}),
          };
          ['name', 'topicsCovered', 'notes'].forEach((k) => {
            if (Object.prototype.hasOwnProperty.call(fields, k)) {
              target[k] = fields[k];
              booksMutated = true;
            }
          });
        });

        const deleteIds = new Set(ru.books.filter((item) => item.action === 'delete' && item.id).map((item) => item.id));
        const addItems = ru.books.filter((item) => item.action === 'add');
        if (deleteIds.size > 0) {
          const nextBooks = appState.report.books.filter((b) => !(b && deleteIds.has(b.id)));
          if (nextBooks.length > 0 || addItems.length > 0 || booksBefore.length === 0) {
            if (nextBooks.length !== appState.report.books.length) {
              appState.report.books = nextBooks;
              booksMutated = true;
            }
          }
        }

        const maxBooks = (typeof MAX_REPORT_BOOKS === 'number' && MAX_REPORT_BOOKS > 0) ? MAX_REPORT_BOOKS : 30;
        addItems.forEach((item) => {
          if (appState.report.books.length >= maxBooks) return;
          appState.report.books.push({
            id: typeof generateUniqueBookId === 'function' ? generateUniqueBookId() : ('book_' + Date.now() + '_' + appState.report.books.length),
            name: item.name || '',
            topicsCovered: item.topicsCovered || '',
            notes: item.notes || '',
          });
          booksMutated = true;
        });

        if (booksMutated) {
          prevBooksSnapshot = booksBefore;
          reportChanged = true;
        }
      }

      if (Array.isArray(ru.videoClasses) && ru.videoClasses.length > 0) {
        if (!Array.isArray(appState.report.videoClasses)) {
          appState.report.videoClasses = [];
        }
        const vidsBefore = appState.report.videoClasses.map((v) => ({
          id: v && v.id ? v.id : generateUniqueVideoClassId(),
          subject: (v && v.subject) || '',
          source: (v && v.source) || '',
          progress: (v && v.progress) || '',
        }));
        let vidsMutated = false;

        ru.videoClasses.forEach((item) => {
          const action = item.action || 'update';
          if (action !== 'update') return;
          const target = appState.report.videoClasses.find((v) => v && v.id === item.id);
          if (!target) return;
          const fields = (item.fields && typeof item.fields === 'object') ? item.fields : {
            ...(item.subject !== null && item.subject !== undefined ? { subject: item.subject } : {}),
            ...(item.source !== null && item.source !== undefined ? { source: item.source } : {}),
            ...(item.progress !== null && item.progress !== undefined ? { progress: item.progress } : {}),
          };
          ['subject', 'source', 'progress'].forEach((k) => {
            if (Object.prototype.hasOwnProperty.call(fields, k)) {
              target[k] = fields[k];
              vidsMutated = true;
            }
          });
        });

        const deleteIds = new Set(ru.videoClasses.filter((item) => item.action === 'delete' && item.id).map((item) => item.id));
        if (deleteIds.size > 0) {
          const nextVids = appState.report.videoClasses.filter((v) => !(v && deleteIds.has(v.id)));
          if (nextVids.length !== appState.report.videoClasses.length) {
            appState.report.videoClasses = nextVids;
            vidsMutated = true;
          }
        }

        const maxVideos = (typeof MAX_VIDEO_CLASSES === 'number' && MAX_VIDEO_CLASSES > 0) ? MAX_VIDEO_CLASSES : 30;
        ru.videoClasses.filter((item) => item.action === 'add').forEach((item) => {
          if (appState.report.videoClasses.length >= maxVideos) return;
          appState.report.videoClasses.push({
            id: typeof generateUniqueVideoClassId === 'function' ? generateUniqueVideoClassId() : ('video_' + Date.now() + '_' + appState.report.videoClasses.length),
            subject: item.subject || '',
            source: item.source || '',
            progress: item.progress || '',
          });
          vidsMutated = true;
        });

        if (vidsMutated) {
          prevVideoClassesSnapshot = vidsBefore;
          reportChanged = true;
        }
      }

      if (reportChanged) {
        if (typeof resetReportBudgets === 'function') {
          resetReportBudgets();
        }
        if (reportSettingsChanged && typeof resolveStreamActiveGrade === 'function' && Array.isArray(REPORT_STREAM_ORDER)) {
          REPORT_STREAM_ORDER.forEach((key) => {
            resolveStreamActiveGrade(key, appState);
          });
        }
        prevReportPatch = {
          progressKey: ru.progressKey,
          settings: savedSettings,
          progress: savedProgress,
          prevBooksSnapshot,
          prevVideoClassesSnapshot,
        };
      }
    }

    if (previousCells.length === 0 && !hasLayoutUpdate && !studentMetaChanged && !reportChanged) {
      showToast('تغییری برای اعمال در برنامه وجود نداشت.', 'info');
      return false;
    }

    if (previousCells.length > 0 || hasLayoutUpdate) {
      lastPlannerUndoAction = {
        type: 'ai-generate',
        cells: previousCells,
        pastedCount: previousCells.length || (draft.filledCount || 0),
        prevPlannerSnapshot,
        prevStudentMeta,
        prevReportPatch,
        timestamp: Date.now(),
      };
    } else if ((reportChanged && prevReportPatch) || (studentMetaChanged && prevStudentMeta)) {
      lastPlannerUndoAction = {
        type: 'ai-report-only',
        cells: [],
        pastedCount: (ru && ru.totalCount) || 0,
        prevPlannerSnapshot: null,
        prevStudentMeta,
        prevReportPatch,
        timestamp: Date.now(),
      };
    } else {
      lastPlannerUndoAction = null;
    }

    if (hasLayoutUpdate) {
      cachedMeasuredHeights = {};
      resetPlannerBudgets();
      try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
    } else if (touchedDays.size > 0) {
      touchedDays.forEach((dayKey) => {
        if (cachedMeasuredHeights[rowCount]) {
          delete cachedMeasuredHeights[rowCount][dayKey];
        }
      });
      resetPlannerBudgets();
    }

    if (typeof document !== 'undefined') {
      if (activeTab === 'planner' && (previousCells.length > 0 || hasLayoutUpdate)) {
        if (hasLayoutUpdate && typeof renderEditorPanel === 'function') {
          renderEditorPanel();
        } else if (typeof refreshPlannerEditorPreservingScroll === 'function') {
          refreshPlannerEditorPreservingScroll();
        } else if (typeof renderEditorPanel === 'function') {
          renderEditorPanel();
        }
      } else if (activeTab === 'report' && reportChanged && typeof renderEditorPanel === 'function') {
        renderEditorPanel();
      }
      if (studentMetaChanged) {
        const weeksInput = document.querySelector('[data-prop="weeksPassed"]');
        if (weeksInput && 'value' in weeksInput) weeksInput.value = appState.student.weeksPassed || '';
        const timeframeInput = document.querySelector('[data-prop="timeframe"]');
        if (timeframeInput && 'value' in timeframeInput) timeframeInput.value = appState.student.timeframe || '';
      }
      if ((previousCells.length > 0 || hasLayoutUpdate) && typeof updateDesktopRestSetupChip === 'function') {
        updateDesktopRestSetupChip();
      }
      if (typeof updateClipboardBar === 'function') {
        updateClipboardBar();
      }
      if ((previousCells.length > 0 || hasLayoutUpdate) && typeof syncPlannerDayRowHeights === 'function') {
        syncPlannerDayRowHeights();
      }
    }

    if (previousCells.length > 0 || hasLayoutUpdate) {
      patchPreviewPage('planner');
    }
    if (studentMetaChanged) {
      patchPreviewPage('cover');
      patchPreviewPage('student');
      if (typeof updateActiveStudentBarUI === 'function') {
        updateActiveStudentBarUI();
      }
    }
    if (reportChanged) {
      patchPreviewPage('report');
    }
    debouncedSaveToLocalStorage(appState);
    if (!options.silent) {
      showToast(
        isReportOnly
          ? 'گزارش پیشرفت صفحه ۴ با هوش مصنوعی تکمیل شد. برای بازگشت روی «بازگردانی (Undo)» کلیک کنید.'
          : 'برنامه هفته بعد با هوش مصنوعی اعمال شد. برای بازگشت روی «بازگردانی (Undo)» کلیک کنید.',
        'success'
      );
    }
    return true;
  }

  function buildAiHttpError(status, serverMsg = '') {
    const cleanMsg = typeof serverMsg === 'string' ? serverMsg.trim() : '';
    if (status === 401) return new Error(cleanMsg || 'نشست کاربری معتبر نیست؛ لطفاً مجدداً وارد شوید.');
    if (status === 403) return new Error(cleanMsg || 'دسترسی به این قابلیت فقط برای کاربران مجاز فعال است.');
    if (status === 429) return new Error(cleanMsg || 'محدودیت سهمیه موقت هوش مصنوعی تکمیل شده است؛ لطفاً چند لحظه بعد دوباره تلاش کنید.');
    if (status === 503) return new Error(cleanMsg || 'سرویس هوش مصنوعی موقتاً شلوغ است؛ لطفاً چند لحظه بعد دوباره تلاش کنید.');
    if (status === 504 || status === 524 || status === 546) return new Error(cleanMsg || 'زمان پاسخ‌دهی سرویس هوش مصنوعی به پایان رسید؛ لطفاً دوباره تلاش کنید.');
    return new Error(cleanMsg || `خطا در ارتباط با سرویس هوش مصنوعی (HTTP ${status})`);
  }

  async function resolveFreshAiAccessToken(sb, { forceRefresh = false } = {}) {
    const { data: sessionRes, error: sessionErr } = await sb.auth.getSession();
    let session = sessionRes && sessionRes.session;
    const isExpired = !session || !session.access_token ||
      (typeof isAuthSessionTokenExpired === 'function' && isAuthSessionTokenExpired(session, 60));

    if ((forceRefresh || isExpired) && typeof sb.auth.refreshSession === 'function') {
      try {
        const refreshed = await sb.auth.refreshSession();
        if (refreshed && !refreshed.error && refreshed.data && refreshed.data.session && refreshed.data.session.access_token) {
          session = refreshed.data.session;
          if (typeof currentAuthSession !== 'undefined') {
            currentAuthSession = session;
          }
        }
      } catch (e) {}
    }

    const token = session && session.access_token;
    if ((sessionErr && !token) || !token) {
      throw new Error('نشست کاربری منقضی شده است؛ لطفاً مجدداً وارد شوید.');
    }
    return token;
  }

  async function requestAiNextPlan(payload, { signal, onProgress, totalTimeoutMs, stallTimeoutMs } = {}) {
    if (!isPlannerAiEnabled()) {
      throw new Error('این قابلیت فعلاً فقط برای کاربران مجاز فعال است.');
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('اتصال اینترنت برقرار نیست؛ برای ساخت برنامه با هوش مصنوعی باید آنلاین باشید.');
    }
    const sb = initSupabaseClient();
    if (!sb || !currentAuthSession) {
      throw new Error('نشست کاربری فعال نیست؛ لطفاً ابتدا وارد سامانه شوید.');
    }

    const hasExplicitTotalTimeout = Number(totalTimeoutMs) > 0;
    const effectiveTotalTimeoutMs = Math.max(50, Number(totalTimeoutMs) || PLANNER_AI_CLIENT_TOTAL_TIMEOUT_MS);
    const effectiveStallTimeoutMs = Math.max(50, Number(stallTimeoutMs) || PLANNER_AI_STREAM_STALL_TIMEOUT_MS);
    const endpoint = `${SUPABASE_URL}/functions/v1/${PLANNER_AI_EDGE_FUNCTION}`;
    const overallStartedAt = Date.now();

    const executeRequest = async (accessToken, allowAuthRetry, requestBody, invocationTimeoutMs) => {
      const hasAbortController = typeof AbortController !== 'undefined';
      const internalController = hasAbortController ? new AbortController() : null;
      let abortReason = '';
      let reader = null;
      let totalTimer = null;
      let stallTimer = null;

      const triggerInternalAbort = (reason) => {
        if (!abortReason) abortReason = reason;
        if (reader && typeof reader.cancel === 'function') {
          try { reader.cancel().catch(() => {}); } catch (e) {}
        }
        if (internalController) {
          try { internalController.abort(); } catch (e) {}
        }
      };

      const onExternalAbort = () => triggerInternalAbort('user');
      if (signal) {
        if (signal.aborted) {
          const cancelledErr = new Error('درخواست لغو شد.');
          cancelledErr.name = 'AbortError';
          cancelledErr.userCancelled = true;
          throw cancelledErr;
        }
        if (typeof signal.addEventListener === 'function') {
          signal.addEventListener('abort', onExternalAbort, { once: true });
        }
      }

      const clearTimers = () => {
        if (totalTimer !== null) {
          clearTimeout(totalTimer);
          totalTimer = null;
        }
        if (stallTimer !== null) {
          clearTimeout(stallTimer);
          stallTimer = null;
        }
      };

      const resetStallTimer = () => {
        if (stallTimer !== null) clearTimeout(stallTimer);
        stallTimer = setTimeout(() => triggerInternalAbort('stall'), effectiveStallTimeoutMs);
      };

      totalTimer = setTimeout(() => triggerInternalAbort('timeout'), Math.max(50, invocationTimeoutMs));

      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/x-ndjson, application/json',
            'apikey': SUPABASE_PUBLISHABLE_KEY,
            'Authorization': `Bearer ${accessToken}`,
          },
          body: JSON.stringify(requestBody),
          signal: internalController ? internalController.signal : signal,
        });

        if (res.status === 401 && allowAuthRetry && typeof sb.auth.refreshSession === 'function') {
          clearTimers();
          if (signal && typeof signal.removeEventListener === 'function') {
            signal.removeEventListener('abort', onExternalAbort);
          }
          const refreshedToken = await resolveFreshAiAccessToken(sb, { forceRefresh: true });
          const remainingAfter401 = effectiveTotalTimeoutMs - (Date.now() - overallStartedAt);
          if (remainingAfter401 <= 0) {
            const timeoutErr = new Error('زمان پاسخ‌دهی سرویس هوش مصنوعی به پایان رسید؛ لطفاً دوباره تلاش کنید.');
            timeoutErr.code = 'PLANNER_AI_TIMEOUT';
            throw timeoutErr;
          }
          const retryTimeoutMs = hasExplicitTotalTimeout
            ? remainingAfter401
            : Math.min(PLANNER_AI_CLIENT_ATTEMPT_TIMEOUT_MS, remainingAfter401);
          return executeRequest(refreshedToken, false, requestBody, retryTimeoutMs);
        }

        const contentType = res.headers && typeof res.headers.get === 'function'
          ? String(res.headers.get('content-type') || '').toLowerCase()
          : '';
        const isNdjsonStream = Boolean(
          res.ok &&
          contentType.includes('application/x-ndjson') &&
          res.body &&
          typeof res.body.getReader === 'function'
        );

        if (isNdjsonStream) {
          reader = res.body.getReader();
          const decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
          let buffer = '';
          let finalResult = null;
          let continuationEvent = null;
          let streamError = null;

          const decodeBytes = (chunk, isFinal) => {
            if (typeof chunk === 'string') return chunk;
            if (decoder) return decoder.decode(chunk, { stream: !isFinal });
            let out = '';
            for (let i = 0; i < chunk.length; i++) out += String.fromCharCode(chunk[i]);
            return out;
          };

          const handleNdjsonLine = (rawLine) => {
            const line = String(rawLine || '').trim();
            if (!line) return;
            let evt = null;
            try {
              evt = JSON.parse(line);
            } catch (e) {
              return;
            }
            if (!evt || typeof evt !== 'object') return;
            if (evt.type === 'status' || evt.type === 'heartbeat') {
              if (typeof onProgress === 'function') {
                try { onProgress(evt); } catch (e) {}
              }
            } else if (evt.type === 'continue') {
              continuationEvent = evt;
              if (typeof onProgress === 'function') {
                try { onProgress(evt); } catch (e) {}
              }
            } else if (evt.type === 'result') {
              finalResult = evt.data;
            } else if (evt.type === 'error') {
              streamError = buildAiHttpError(Number(evt.status) || 502, evt.error || '');
            }
          };

          resetStallTimer();

          while (true) {
            const step = await reader.read();
            if (step.done) break;
            resetStallTimer();
            if (step.value) {
              buffer += decodeBytes(step.value, false);
              const lines = buffer.split(/\r?\n/);
              buffer = lines.pop() || '';
              for (let i = 0; i < lines.length; i++) {
                handleNdjsonLine(lines[i]);
                if (streamError || finalResult !== null || continuationEvent !== null) break;
              }
              if (streamError || finalResult !== null || continuationEvent !== null) break;
            }
          }

          if (decoder) {
            buffer += decoder.decode();
          }
          if (!streamError && finalResult === null && continuationEvent === null && buffer.trim()) {
            handleNdjsonLine(buffer);
          }

          if (streamError) throw streamError;
          if (finalResult !== null && typeof finalResult === 'object') {
            return { done: true, data: finalResult };
          }
          if (continuationEvent !== null) {
            return { done: false, continueEvent: continuationEvent };
          }
          if (abortReason === 'stall') {
            throw new Error('ارتباط شبکه با سرویس هوش مصنوعی متوقف یا قطع شد؛ اتصال اینترنت یا فیلترشکن را بررسی کرده و دوباره تلاش کنید.');
          }
          if (abortReason === 'timeout') {
            throw new Error('زمان پاسخ‌دهی سرویس هوش مصنوعی به پایان رسید؛ لطفاً دوباره تلاش کنید.');
          }
          throw new Error('ارتباط با سرویس هوش مصنوعی پیش از دریافت پاسخ کامل قطع شد؛ لطفاً دوباره تلاش کنید.');
        }

        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw buildAiHttpError(res.status, json && json.error);
        }
        return { done: true, data: json };
      } catch (err) {
        if (abortReason === 'user' || (signal && signal.aborted)) {
          const cancelledErr = new Error('درخواست لغو شد.');
          cancelledErr.name = 'AbortError';
          cancelledErr.userCancelled = true;
          throw cancelledErr;
        }
        if (abortReason === 'stall') {
          const stallErr = new Error('ارتباط شبکه با سرویس هوش مصنوعی متوقف یا قطع شد؛ اتصال اینترنت یا فیلترشکن را بررسی کرده و دوباره تلاش کنید.');
          stallErr.code = 'PLANNER_AI_STALL';
          throw stallErr;
        }
        if (abortReason === 'timeout') {
          const timeoutErr = new Error('زمان پاسخ‌دهی سرویس هوش مصنوعی به پایان رسید؛ لطفاً دوباره تلاش کنید.');
          timeoutErr.code = 'PLANNER_AI_TIMEOUT';
          throw timeoutErr;
        }
        if (
          err &&
          (
            err.name === 'TypeError' ||
            /failed to fetch|load failed|networkerror|network request failed/i.test(String(err.message || ''))
          )
        ) {
          throw new Error('خطا در برقراری ارتباط با سرور هوش مصنوعی؛ اتصال اینترنت یا فیلترشکن خود را بررسی کرده و دوباره تلاش کنید.');
        }
        throw err;
      } finally {
        clearTimers();
        if (signal && typeof signal.removeEventListener === 'function') {
          signal.removeEventListener('abort', onExternalAbort);
        }
        if (reader && typeof reader.cancel === 'function') {
          try { reader.cancel().catch(() => {}); } catch (e) {}
        }
      }
    };

    const baseConstraints = (payload && payload.constraints && typeof payload.constraints === 'object')
      ? payload.constraints
      : {};
    let startModelIndex = 0;
    let continuationCount = 0;

    while (true) {
      const remainingTotalMs = effectiveTotalTimeoutMs - (Date.now() - overallStartedAt);
      if (remainingTotalMs <= 0) {
        const timeoutErr = new Error('زمان پاسخ‌دهی سرویس هوش مصنوعی به پایان رسید؛ لطفاً دوباره تلاش کنید.');
        timeoutErr.code = 'PLANNER_AI_TIMEOUT';
        throw timeoutErr;
      }
      const invocationTimeoutMs = hasExplicitTotalTimeout
        ? remainingTotalMs
        : Math.min(PLANNER_AI_CLIENT_ATTEMPT_TIMEOUT_MS, remainingTotalMs);
      const token = await resolveFreshAiAccessToken(sb, { forceRefresh: false });
      const requestBody = {
        ...(payload && typeof payload === 'object' ? payload : {}),
        constraints: {
          ...baseConstraints,
          allowContinuation: true,
          ...(startModelIndex > 0 ? { startModelIndex } : {}),
        },
      };

      const outcome = await executeRequest(token, true, requestBody, invocationTimeoutMs);
      if (outcome && outcome.done) {
        return outcome.data;
      }

      const nextIdx = outcome && outcome.continueEvent
        ? parseInt(outcome.continueEvent.nextModelIndex, 10)
        : NaN;
      if (
        !Number.isFinite(nextIdx) ||
        nextIdx <= startModelIndex ||
        continuationCount >= PLANNER_AI_MAX_CONTINUATIONS
      ) {
        const timeoutErr = new Error('زمان پاسخ‌دهی سرویس هوش مصنوعی به پایان رسید؛ لطفاً دوباره تلاش کنید.');
        timeoutErr.code = 'PLANNER_AI_TIMEOUT';
        throw timeoutErr;
      }

      startModelIndex = nextIdx;
      continuationCount++;
    }
  }

  function stopPlannerAiElapsedTimer() {
    if (plannerAiElapsedTimer !== null) {
      clearInterval(plannerAiElapsedTimer);
      plannerAiElapsedTimer = null;
    }
  }

  function closePlannerAiModal() {
    plannerAiActiveRequestId = 0;
    stopPlannerAiElapsedTimer();
    if (plannerAiAbortController) {
      try { plannerAiAbortController.abort(); } catch (e) {}
      plannerAiAbortController = null;
    }
    plannerAiModalState = null;
    if (typeof document === 'undefined') return;
    document.querySelectorAll('#planner-ai-modal-overlay').forEach((el) => {
      if (typeof el._closeModal === 'function') {
        el._closeModal();
      } else {
        el.remove();
      }
    });
  }

  function renderAiDraftPreviewDaysHtml(draft, refinementDiff = null) {
    if (!draft || !Array.isArray(draft.orderedDays)) return '';
    const hiddenSet = new Set(draft.hiddenDays || []);
    const changedCellSet = new Set((refinementDiff && Array.isArray(refinementDiff.changedCellKeys)) ? refinementDiff.changedCellKeys : []);
    const changedDaySet = new Set((refinementDiff && Array.isArray(refinementDiff.changedDayKeys)) ? refinementDiff.changedDayKeys : []);
    const changedCountByDay = (refinementDiff && refinementDiff.changedCountByDay) || {};
    const editedBadgeHtml = '<span class="planner-ai-edited-badge text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 shrink-0">اصلاح‌شده</span>';

    return draft.orderedDays.map((day) => {
      if (hiddenSet.has(day.key)) {
        const hiddenEdited = changedDaySet.has(day.key);
        return `<div class="planner-ai-preview-day ${hiddenEdited ? 'planner-ai-preview-row-edited bg-indigo-50/60 border-indigo-200/80' : 'border-slate-200/80 bg-slate-50/60'} rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2"><span class="text-[11.5px] font-bold text-slate-500">${sanitizeHtml(day.label)}</span><div class="flex items-center gap-1.5">${hiddenEdited ? editedBadgeHtml : ''}<span class="text-[10.5px] text-slate-400">روز تعطیل</span></div></div>`;
      }
      const rowsHtml = [];
      let filledRowsCount = 0;
      for (let r = 0; r < draft.rowCount; r++) {
        const cell = draft.blocks[r] && draft.blocks[r][day.key];
        if (!cell) continue;
        const isEdited = changedCellSet.has(`${day.key}:${r}`);
        const rowEditedCls = isEdited ? ' planner-ai-preview-row-edited bg-indigo-50/70' : '';
        const partTitle = (draft.hasNightRoutine && r === draft.rowCount - 1)
          ? 'شبانه'
          : ('پارت ' + toPersianDigits(r + 1));
        if (cell.rest === true) {
          filledRowsCount++;
          rowsHtml.push(`<div class="planner-ai-preview-row${rowEditedCls} py-1.5 px-3.5 flex items-baseline gap-2.5 text-[11px]"><span class="text-[10px] font-bold text-slate-400 w-12 shrink-0">${partTitle}</span><div class="min-w-0 flex-1 flex items-center justify-between gap-2"><span class="text-teal-700 font-semibold">پارت استراحت</span>${isEdited ? editedBadgeHtml : ''}</div></div>`);
        } else if (cell.topic || cell.tests) {
          filledRowsCount++;
          const topicStr = sanitizeHtml(toPersianDigits(cell.topic || '—'));
          const testsStr = cell.tests ? `<span class="text-slate-500 font-normal"> — ${sanitizeHtml(toPersianDigits(cell.tests))}</span>` : '';
          rowsHtml.push(`<div class="planner-ai-preview-row${rowEditedCls} py-1.5 px-3.5 flex items-baseline gap-2.5 text-[11px] leading-relaxed"><span class="text-[10px] font-bold text-slate-400 w-12 shrink-0">${partTitle}</span><div class="min-w-0 flex-1 flex items-baseline justify-between gap-2"><div class="min-w-0 flex-1"><span class="font-semibold text-slate-800">${topicStr}</span>${testsStr}</div>${isEdited ? editedBadgeHtml : ''}</div></div>`);
        } else if (isEdited) {
          rowsHtml.push(`<div class="planner-ai-preview-row${rowEditedCls} py-1.5 px-3.5 flex items-baseline gap-2.5 text-[11px]"><span class="text-[10px] font-bold text-slate-400 w-12 shrink-0">${partTitle}</span><div class="min-w-0 flex-1 flex items-center justify-between gap-2"><span class="text-slate-400 italic">خالی شد</span>${editedBadgeHtml}</div></div>`);
        }
      }
      const dayChangeCount = Number(changedCountByDay[day.key]) || 0;
      const dayBadgeHtml = dayChangeCount > 0
        ? `<span class="planner-ai-edited-badge text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">${toPersianDigits(dayChangeCount)} اصلاح</span>`
        : '';
      return `<div class="planner-ai-preview-day rounded-xl border border-slate-200/90 bg-white overflow-hidden"><div class="planner-ai-preview-day-head px-3.5 py-2 bg-slate-50/80 border-b border-slate-200/70 flex items-center justify-between gap-2"><span class="text-[11.5px] font-bold text-slate-800">${sanitizeHtml(day.label)}</span><div class="flex items-center gap-1.5">${dayBadgeHtml}<span class="text-[10px] font-medium text-slate-400">${toPersianDigits(filledRowsCount)} پارت</span></div></div>${rowsHtml.length > 0 ? `<div class="divide-y divide-slate-100">${rowsHtml.join('')}</div>` : '<div class="px-3.5 py-2 text-[10.5px] text-slate-400">بدون برنامه</div>'}</div>`;
    }).join('');
  }

  function renderAiReportUpdatesPreviewHtml(reportUpdates, { refinementDiff = null } = {}) {
    if (!reportUpdates || reportUpdates.totalCount === 0) return '';
    const fieldLabels = { status: 'وضعیت', r1: 'مرور ۱', r2: 'مرور ۲', r3: 'مرور ۳' };
    const editedSettingSet = new Set((refinementDiff && Array.isArray(refinementDiff.changedReportSettingKeys)) ? refinementDiff.changedReportSettingKeys : []);
    const editedProgSet = new Set((refinementDiff && Array.isArray(refinementDiff.changedReportProgressKeys)) ? refinementDiff.changedReportProgressKeys : []);
    const editedBookSet = new Set((refinementDiff && Array.isArray(refinementDiff.changedReportBookIds)) ? refinementDiff.changedReportBookIds : []);
    const editedVidSet = new Set((refinementDiff && Array.isArray(refinementDiff.changedReportVideoIds)) ? refinementDiff.changedReportVideoIds : []);
    const badgeHtml = ' <span class="planner-ai-edited-badge inline-block text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 align-middle mr-1">اصلاح‌شده</span>';
    const addedBadgeHtml = '<span class="planner-ai-added-badge inline-block text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 align-middle ml-1">جدید</span>';
    const removedBadgeHtml = '<span class="planner-ai-removed-badge inline-block text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 align-middle ml-1">حذف</span>';
    const clearedTagHtml = '<span class="planner-ai-cleared-tag text-rose-600 font-semibold">پاک شود</span>';
    const lines = [];

    (reportUpdates.settingsList || []).forEach((s) => {
      const isEdited = editedSettingSet.has(s.key);
      const stateTag = s.to
        ? '<span class="planner-ai-added-badge inline-block text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 align-middle">فعال شود</span>'
        : '<span class="planner-ai-removed-badge inline-block text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 align-middle">مخفی شود</span>';
      lines.push(`<li class="text-[11px] text-slate-600 leading-relaxed"><strong class="text-slate-800">${sanitizeHtml(s.label)}</strong> — ${stateTag}${isEdited ? badgeHtml : ''}</li>`);
    });

    (reportUpdates.progress || []).forEach((p) => {
      const desc = Object.keys(p.fields)
        .map((k) => {
          const lbl = sanitizeHtml(fieldLabels[k] || k);
          return p.fields[k] === ''
            ? `${lbl}: ${clearedTagHtml}`
            : `${lbl}: ${sanitizeHtml(toPersianDigits(p.fields[k]))}`;
        })
        .join(' • ');
      const isEdited = editedProgSet.has(`${p.gradeKey}:${p.subjectId}`);
      lines.push(`<li class="text-[11px] text-slate-600 leading-relaxed"><strong class="text-slate-800">${sanitizeHtml(p.subjectName)}</strong> — ${desc}${isEdited ? badgeHtml : ''}</li>`);
    });

    (reportUpdates.books || []).forEach((b) => {
      const action = b.action || 'update';
      const diffKey = b.id || b.tempId || `add:${b.name || ''}|${b.topicsCovered || ''}|${b.notes || ''}`;
      const isEdited = editedBookSet.has(diffKey);
      if (action === 'delete') {
        lines.push(`<li class="text-[11px] text-slate-600 leading-relaxed">${removedBadgeHtml}<strong class="text-slate-800">${sanitizeHtml(toPersianDigits(b.name || 'منبع'))}</strong>${isEdited ? badgeHtml : ''}</li>`);
        return;
      }
      if (action === 'add') {
        const parts = [];
        if (b.topicsCovered) parts.push(`مباحث: ${sanitizeHtml(toPersianDigits(b.topicsCovered))}`);
        if (b.notes) parts.push(`یادداشت: ${sanitizeHtml(toPersianDigits(b.notes))}`);
        const detail = parts.length > 0 ? ` — ${parts.join(' • ')}` : '';
        lines.push(`<li class="text-[11px] text-slate-600 leading-relaxed">${addedBadgeHtml}<strong class="text-slate-800">${sanitizeHtml(toPersianDigits(b.name || 'منبع جدید'))}</strong>${detail}${isEdited ? badgeHtml : ''}</li>`);
        return;
      }
      const fields = (b.fields && typeof b.fields === 'object') ? b.fields : {
        ...(b.nextName !== null && b.nextName !== undefined ? { name: b.nextName } : {}),
        ...(b.topicsCovered !== null && b.topicsCovered !== undefined ? { topicsCovered: b.topicsCovered } : {}),
        ...(b.notes !== null && b.notes !== undefined ? { notes: b.notes } : {}),
      };
      const parts = [];
      if (Object.prototype.hasOwnProperty.call(fields, 'name')) {
        parts.push(fields.name === '' ? `نام: ${clearedTagHtml}` : `نام جدید: ${sanitizeHtml(toPersianDigits(fields.name))}`);
      }
      if (Object.prototype.hasOwnProperty.call(fields, 'topicsCovered')) {
        parts.push(fields.topicsCovered === '' ? `مباحث: ${clearedTagHtml}` : `مباحث: ${sanitizeHtml(toPersianDigits(fields.topicsCovered))}`);
      }
      if (Object.prototype.hasOwnProperty.call(fields, 'notes')) {
        parts.push(fields.notes === '' ? `یادداشت: ${clearedTagHtml}` : `یادداشت: ${sanitizeHtml(toPersianDigits(fields.notes))}`);
      }
      lines.push(`<li class="text-[11px] text-slate-600 leading-relaxed"><strong class="text-slate-800">${sanitizeHtml(toPersianDigits(b.prevName || b.name || 'منبع'))}</strong> — ${parts.join(' • ')}${isEdited ? badgeHtml : ''}</li>`);
    });

    (reportUpdates.videoClasses || []).forEach((v) => {
      const action = v.action || 'update';
      const diffKey = v.id || v.tempId || `add:${v.subject || ''}|${v.source || ''}|${v.progress || ''}`;
      const isEdited = editedVidSet.has(diffKey);
      if (action === 'delete') {
        lines.push(`<li class="text-[11px] text-slate-600 leading-relaxed">${removedBadgeHtml}<strong class="text-slate-800">${sanitizeHtml(toPersianDigits(v.label || 'کلاس ویدیویی'))}</strong>${isEdited ? badgeHtml : ''}</li>`);
        return;
      }
      if (action === 'add') {
        const detail = v.progress ? ` — پیشروی: ${sanitizeHtml(toPersianDigits(v.progress))}` : '';
        lines.push(`<li class="text-[11px] text-slate-600 leading-relaxed">${addedBadgeHtml}<strong class="text-slate-800">${sanitizeHtml(toPersianDigits(v.label || 'کلاس جدید'))}</strong>${detail}${isEdited ? badgeHtml : ''}</li>`);
        return;
      }
      const fields = (v.fields && typeof v.fields === 'object') ? v.fields : {
        ...(v.subject !== null && v.subject !== undefined ? { subject: v.subject } : {}),
        ...(v.source !== null && v.source !== undefined ? { source: v.source } : {}),
        ...(v.progress !== null && v.progress !== undefined ? { progress: v.progress } : {}),
      };
      const parts = [];
      if (Object.prototype.hasOwnProperty.call(fields, 'subject')) {
        parts.push(fields.subject === '' ? `درس: ${clearedTagHtml}` : `درس: ${sanitizeHtml(toPersianDigits(fields.subject))}`);
      }
      if (Object.prototype.hasOwnProperty.call(fields, 'source')) {
        parts.push(fields.source === '' ? `منبع: ${clearedTagHtml}` : `منبع: ${sanitizeHtml(toPersianDigits(fields.source))}`);
      }
      if (Object.prototype.hasOwnProperty.call(fields, 'progress')) {
        parts.push(fields.progress === '' ? `پیشروی: ${clearedTagHtml}` : `پیشروی: ${sanitizeHtml(toPersianDigits(fields.progress))}`);
      }
      lines.push(`<li class="text-[11px] text-slate-600 leading-relaxed"><strong class="text-slate-800">${sanitizeHtml(toPersianDigits(v.label || 'کلاس ویدیویی'))}</strong> — ${parts.join(' • ')}${isEdited ? badgeHtml : ''}</li>`);
    });

    return `
      <div class="planner-ai-report-box rounded-xl border border-slate-200/80 bg-white overflow-hidden">
        <div class="planner-ai-preview-day-head px-3.5 py-2 bg-slate-50/80 border-b border-slate-200/70">
          <div class="min-w-0">
            <span class="text-[11px] font-bold text-slate-800 block">تغییرات صفحه ۴ (${toPersianDigits(reportUpdates.totalCount)} مورد)</span>
            <span class="text-[10px] text-slate-400">پیشرفت هفته گذشته، منابع، کلاس‌ها و تنظیمات نمایش جداول</span>
          </div>
        </div>
        <ul id="planner-ai-report-list" class="list-disc pr-6 pl-3.5 py-2.5 space-y-1">${lines.join('')}</ul>
      </div>
    `;
  }

  function formatAiLoadingLabelText(stage, startedAt, { isReportOnly = false, isRefine = false } = {}) {
    const baseLabel = stage === 'repairing'
      ? 'در حال کنترل کیفیت و اصلاح خودکار...'
      : (stage === 'fallback'
          ? 'تلاش با مدل جایگزین...'
          : (stage === 'retry'
              ? 'تلاش مجدد خودکار...'
              : (isRefine
                  ? 'در حال اصلاح پیش‌نویس...'
                  : (isReportOnly ? 'در حال تکمیل صفحه ۴...' : 'در حال طراحی هفته بعد...'))));
    const elapsedSec = startedAt
      ? Math.max(0, Math.floor((Date.now() - startedAt) / 1000))
      : 0;
    if (elapsedSec < 3) return baseLabel;
    if (elapsedSec < 60) return `${baseLabel} (${toPersianDigits(elapsedSec)} ثانیه)`;
    const mins = Math.floor(elapsedSec / 60);
    const rem = String(elapsedSec % 60).padStart(2, '0');
    return `${baseLabel} (${toPersianDigits(mins)}:${toPersianDigits(rem)})`;
  }

  function formatAiRefinementDiffSummary(diff, isReportOnly = false) {
    if (!diff || typeof diff !== 'object') return '';
    const parts = [];
    if (!isReportOnly && diff.changedCellCount > 0) {
      parts.push(`${toPersianDigits(diff.changedCellCount)} پارت اصلاح شد`);
    }
    if (!isReportOnly && diff.layoutChanged) {
      parts.push('ساختار جدول تغییر کرد');
    }
    if (diff.changedReportCount > 0) {
      parts.push(`${toPersianDigits(diff.changedReportCount)} مورد صفحه ۴ تغییر کرد`);
    }
    if (parts.length === 0) {
      return 'تغییری نسبت به نسخه قبل ثبت نشد';
    }
    return parts.join(' • ');
  }

  function renderAiBlueprintDetailsHtml(blueprint) {
    if (!Array.isArray(blueprint) || blueprint.length === 0) return '';
    return `
      <details class="planner-ai-blueprint-details rounded-xl border border-slate-200/80 bg-white overflow-hidden">
        <summary class="px-3.5 py-2 text-[11px] font-bold text-slate-700 cursor-pointer select-none flex items-center justify-between gap-2 hover:bg-slate-50/70 transition-colors">
          <span>منطق پیشروی دروس (${toPersianDigits(blueprint.length)} درس)</span>
          <span class="text-[10px] font-medium text-slate-400">مشاهده</span>
        </summary>
        <div class="divide-y divide-slate-100 border-t border-slate-200/70">
          ${blueprint.map((b) => `
            <div class="px-3.5 py-2 text-[11px] space-y-0.5 leading-relaxed">
              <div class="flex items-center justify-between gap-2">
                <span class="font-bold text-slate-800">${sanitizeHtml(toPersianDigits(b.subject))}</span>
                ${b.targetParts > 0 ? `<span class="text-[10px] font-medium text-slate-400">${toPersianDigits(b.targetParts)} پارت</span>` : ''}
              </div>
              <div class="text-slate-600">${sanitizeHtml(toPersianDigits(b.nextWeekGoal))}</div>
            </div>
          `).join('')}
        </div>
      </details>
    `;
  }

  function renderAiToggleRowHtml({ id, label, checked, disabled, rowId = '' }) {
    return `
      <label ${rowId ? `id="${rowId}"` : ''} for="${id}" class="planner-ai-option-row flex items-center gap-2.5 px-3.5 py-2.5 cursor-pointer select-none transition-all hover:bg-slate-50/80 ${disabled ? 'opacity-50 pointer-events-none' : ''}">
        <input type="checkbox" class="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 transition cursor-pointer accent-indigo-600 shrink-0" id="${id}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''} />
        <span class="text-[11.5px] font-medium text-slate-700 leading-snug">${label}</span>
      </label>
    `;
  }

  function shouldAutoFocusPlannerAiInstruction() {
    if (typeof isMobileLayout === 'function' && isMobileLayout()) return false;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        if (window.matchMedia('(pointer: coarse)').matches) return false;
      } catch (e) {}
    }
    return true;
  }

  function openPlannerAiModal() {
    if (typeof document === 'undefined') return false;
    if (!isPlannerAiEnabled()) {
      showToast('این قابلیت فعلاً فقط برای کاربران مجاز فعال است.', 'warning');
      return false;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      showToast('اتصال اینترنت برقرار نیست؛ برای استفاده از هوش مصنوعی آنلاین شوید.', 'warning');
      return false;
    }
    if (isCopyMode || isMultiSelectMode) {
      resetPlannerCopying(true);
    }
    if (isRestMode && typeof exitRestMode === 'function') {
      exitRestMode();
    }
    if (typeof hideHighlightToolbar === 'function') {
      hideHighlightToolbar();
    }
    const autoFocusInstruction = shouldAutoFocusPlannerAiInstruction();
    if (!autoFocusInstruction && document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }

    closePlannerAiModal();

    const student = (appState && appState.student) || {};
    const planner = (appState && appState.planner) || {};
    const meta = (appState && appState.meta) || {};
    const dayCount = Math.max(2, Math.min(14, parseInt(planner.dayCount, 10) || 7));
    const currentWeeks = String(student.weeksPassed || '').trim();
    const nextWeeks = typeof incrementWeeksPassed === 'function' ? incrementWeeksPassed(currentWeeks) : '';
    const currentTimeframe = String(student.timeframe || '').trim();
    const nextTfObj = typeof advanceJalaliTimeframe === 'function'
      ? advanceJalaliTimeframe(currentTimeframe, dayCount, { academicYear: meta.academicYear || '' })
      : null;
    const filledNow = countCurrentWeekFilledParts(appState);
    const counselorNotesText = sanitizeAiCounselorPrivateNotes(student.counselorPrivateNotes || '', student.phone || '');
    const counselorNotesLineCount = counselorNotesText
      ? counselorNotesText.split('\n').filter((line) => line.trim()).length
      : 0;

    plannerAiModalState = {
      step: 'form',
      loading: false,
      refining: false,
      loadingStage: '',
      loadingStartedAt: 0,
      error: '',
      instruction: '',
      refineInstruction: '',
      reportOnly: false,
      advanceMetadata: true,
      preserveRestParts: false,
      draft: null,
      draftHistory: [],
      refinementDiff: null,
      currentWeeks,
      nextWeeks,
      currentTimeframe,
      nextTimeframe: nextTfObj ? nextTfObj.timeframe : '',
      fieldOfStudy: String(student.fieldOfStudy || '').trim(),
      filledNow,
      counselorNotesText,
      counselorNotesLineCount,
      includeCounselorNotes: Boolean(counselorNotesText),
      counselorNotesExpanded: false,
      dayCount,
      rowCount: Math.max(3, Math.min(11, parseInt(planner.rowCount, 10) || 6)),
    };

    const overlay = document.createElement('div');
    overlay.id = 'planner-ai-modal-overlay';
    overlay.className = 'no-print fixed inset-0 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center z-[92] p-3 sm:p-4';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (plannerAiModalState && plannerAiModalState.refining) {
          plannerAiActiveRequestId = 0;
          stopPlannerAiElapsedTimer();
          if (plannerAiAbortController) {
            try { plannerAiAbortController.abort(); } catch (err) {}
            plannerAiAbortController = null;
          }
          plannerAiModalState.refining = false;
          plannerAiModalState.loadingStage = '';
          plannerAiModalState.error = '';
          renderModal();
          return;
        }
        closePlannerAiModal();
      }
    };

    const cleanupModal = () => {
      document.removeEventListener('keydown', handleKeyDown);
      overlay._closeModal = null;
      overlay.remove();
    };
    overlay._closeModal = cleanupModal;

    const card = document.createElement('div');
    card.id = 'planner-ai-modal-card';
    card.setAttribute('dir', 'rtl');
    card.className = 'bg-white rounded-2xl border border-slate-200/90 shadow-2xl max-w-xl w-full max-h-[88vh] text-right flex flex-col overflow-hidden animate-scale-up';
    overlay.appendChild(card);

    let hasRenderedOnce = false;
    const renderModal = () => {
      const st = plannerAiModalState;
      if (!st) return;

      const isReview = st.step === 'review' && Boolean(st.draft);
      const isReviewReportOnly = Boolean(isReview && st.draft && st.draft.reportOnly);
      const modalPlaceholders = getAiModalPlaceholders(st.fieldOfStudy);
      if (hasRenderedOnce) {
        card.classList.remove('animate-scale-up');
      }
      hasRenderedOnce = true;
      card.classList.toggle('max-w-2xl', isReview && !isReviewReportOnly);
      card.classList.toggle('max-w-xl', !isReview || isReviewReportOnly);
      const weekTransitionText = st.currentWeeks && st.nextWeeks && st.nextWeeks !== st.currentWeeks
        ? `هفته ${toPersianDigits(st.currentWeeks)} ← هفته ${toPersianDigits(st.nextWeeks)}`
        : (st.currentWeeks ? `هفته ${toPersianDigits(st.currentWeeks)}` : 'هفته جدید');
      const tfTransitionText = st.currentTimeframe && st.nextTimeframe
        ? `${toPersianDigits(st.currentTimeframe)} ← ${toPersianDigits(st.nextTimeframe)}`
        : (st.currentTimeframe ? toPersianDigits(st.currentTimeframe) : '');
      const headerDayCount = (isReview && !isReviewReportOnly && st.draft && st.draft.dayCount) ? st.draft.dayCount : st.dayCount;
      const headerRowCount = (isReview && !isReviewReportOnly && st.draft && st.draft.rowCount) ? st.draft.rowCount : st.rowCount;
      const subtitleParts = [
        st.fieldOfStudy || '',
        `${toPersianDigits(headerDayCount)} روز، ${toPersianDigits(headerRowCount)} پارت`,
      ].filter(Boolean);

      const headerHtml = `
        <div class="px-5 sm:px-6 pt-5 sm:pt-6 pb-3.5 border-b border-slate-200/80 flex items-start justify-between gap-3 shrink-0">
          <div class="min-w-0 space-y-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="planner-ai-header-icon text-indigo-600 inline-flex items-center shrink-0">${renderPlannerAiIconSvg('w-4 h-4')}</span>
              <h3 class="font-peyda text-sm sm:text-[15px] font-bold text-slate-900 leading-snug">برنامه هفته بعد با هوش مصنوعی</h3>
              <span class="planner-ai-beta-tag text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">آزمایشی</span>
            </div>
            <p class="text-[11px] text-slate-500 truncate">${sanitizeHtml(subtitleParts.join(' • '))}</p>
          </div>
          <button type="button" id="btn-planner-ai-close-x" class="planner-ai-close-btn w-7 h-7 rounded-lg bg-slate-200/70 hover:bg-slate-200 active:scale-95 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer shrink-0" aria-label="بستن"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M6 18L18 6M6 6l12 12"/></svg></button>
        </div>
      `;

      const errorHtml = st.error
        ? `<div class="planner-ai-error-box rounded-xl border border-rose-200 bg-rose-50/90 px-3.5 py-2.5 text-[11.5px] font-medium text-rose-700 leading-relaxed">${sanitizeHtml(st.error)}</div>`
        : '';

      let bodyHtml = '';
      let footerHtml = '';

      if (isReview) {
        const draft = st.draft;
        const isRefining = Boolean(st.refining);
        const revisionNum = (Array.isArray(st.draftHistory) ? st.draftHistory.length : 0) + 1;
        const hasPrevRevision = Array.isArray(st.draftHistory) && st.draftHistory.length > 0;
        const refinementDiff = st.refinementDiff || null;
        const diffSummaryText = hasPrevRevision && refinementDiff
          ? formatAiRefinementDiffSummary(refinementDiff, isReviewReportOnly)
          : '';
        const warningsHtml = draft.warnings.length > 0
          ? `<div class="planner-ai-warning-box rounded-xl border border-amber-200/90 bg-amber-50/70 px-3.5 py-2.5 space-y-1.5"><div class="flex items-center gap-1.5 text-[11px] font-bold text-amber-900"><svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v4m0 4h.01M10.29 3.86l-7.5 13A1.75 1.75 0 004.31 19.5h15.38a1.75 1.75 0 001.52-2.64l-7.5-13a1.75 1.75 0 00-3.42 0z"/></svg><span>هشدار دروس حذفی یا آزاد (${toPersianDigits(draft.warnings.length)} مورد)</span></div><ul class="list-disc pr-4 space-y-0.5 text-[10.5px] text-amber-900/90">${draft.warnings.slice(0, 4).map((w) => `<li><strong>${sanitizeHtml(w.dayLabel)} (${sanitizeHtml(w.partLabel)}):</strong> ${sanitizeHtml(w.message)}</li>`).join('')}</ul></div>`
          : '';
        const qualityWarningsList = Array.isArray(draft.qualityWarnings) ? draft.qualityWarnings : [];
        const qualityWarningsHtml = (!isReviewReportOnly && qualityWarningsList.length > 0)
          ? `<div class="planner-ai-warning-box rounded-xl border border-amber-200/90 bg-amber-50/70 px-3.5 py-2.5 space-y-1.5"><div class="flex items-center gap-1.5 text-[11px] font-bold text-amber-900"><svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v4m0 4h.01M10.29 3.86l-7.5 13A1.75 1.75 0 004.31 19.5h15.38a1.75 1.75 0 001.52-2.64l-7.5-13a1.75 1.75 0 00-3.42 0z"/></svg><span>نکات کنترل کیفیت انسانی (${toPersianDigits(qualityWarningsList.length)} مورد)</span></div><ul class="list-disc pr-4 space-y-0.5 text-[10.5px] text-amber-900/90">${qualityWarningsList.slice(0, 5).map((w) => `<li>${sanitizeHtml(toPersianDigits(w.message))}</li>`).join('')}</ul></div>`
          : '';
        const humanitiesBadgeHtml = (!isReviewReportOnly && draft.humanitiesExpertApplied)
          ? `<span class="planner-ai-added-badge text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700">${draft.humanitiesAutoRepaired ? 'تخصصی انسانی • اصلاح خودکار' : 'تخصصی انسانی'}</span>`
          : '';
        const summaryHtml = draft.summary.length > 0
          ? `<div class="planner-ai-summary-box rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-3 space-y-2"><div class="flex items-center justify-between gap-2 flex-wrap"><span class="text-[11px] font-bold text-slate-800">${hasPrevRevision ? 'خلاصه آخرین اصلاح' : 'خلاصه تغییرات پیشنهادی'}</span><div class="flex items-center gap-1.5 flex-wrap">${humanitiesBadgeHtml}${hasPrevRevision ? `<span class="planner-ai-revision-pill text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700">نسخه ${toPersianDigits(revisionNum)}</span>` : ''}${draft.model ? `<span class="planner-ai-model-chip text-[10px] font-mono px-2 py-0.5 rounded-md bg-white text-slate-600 border border-slate-200/80" dir="ltr">${sanitizeHtml(draft.model)}</span>` : ''}</div></div><ul class="list-disc pr-4 space-y-1 text-[11.5px] text-slate-600 leading-relaxed">${draft.summary.map((s) => `<li>${sanitizeHtml(toPersianDigits(s))}</li>`).join('')}</ul></div>`
          : '';
        const reviewTfText = st.currentTimeframe && draft.nextTimeframe
          ? `${toPersianDigits(st.currentTimeframe)} ← ${toPersianDigits(draft.nextTimeframe)}`
          : tfTransitionText;
        const reviewMetaItems = [
          st.advanceMetadata && draft.nextWeeksPassed ? weekTransitionText : '',
          st.advanceMetadata && draft.nextTimeframe && reviewTfText ? reviewTfText : '',
        ].filter(Boolean);
        const layoutChangesHtml = (!isReviewReportOnly && Array.isArray(draft.layoutChanges) && draft.layoutChanges.length > 0)
          ? `<div class="planner-ai-summary-box rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 flex items-center gap-2 flex-wrap text-[11px]"><span class="font-bold text-slate-800 shrink-0">تغییر ساختار جدول:</span><span class="text-slate-600">${sanitizeHtml(draft.layoutChanges.join(' • '))}</span></div>`
          : '';

        const refinePlaceholder = isReviewReportOnly
          ? modalPlaceholders.refineReportOnly
          : modalPlaceholders.refineNormal;
        const refineLoadingLabel = formatAiLoadingLabelText(st.loadingStage, st.loadingStartedAt, {
          isReportOnly: isReviewReportOnly,
          isRefine: true,
        });
        const refineBoxHtml = `
          <div class="planner-ai-refine-box rounded-xl border border-indigo-200/80 bg-indigo-50/45 px-3.5 py-3 space-y-2.5">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <label for="planner-ai-refine-instruction" class="text-[11px] font-bold text-slate-800 inline-flex items-center gap-1.5">
                <svg class="w-3.5 h-3.5 text-indigo-600 planner-ai-header-icon shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                <span>اصلاح همین پیش‌نویس</span>
              </label>
              <div class="flex items-center gap-2">
                ${hasPrevRevision ? `<button type="button" id="btn-planner-ai-revert-draft" ${isRefining ? 'disabled' : ''} class="planner-ai-revert-btn text-[10.5px] font-semibold text-indigo-700 hover:text-indigo-900 hover:underline disabled:opacity-50 cursor-pointer transition">بازگشت به نسخه قبل</button>` : '<span class="text-[10px] text-slate-500">فقط بخش درخواستی تغییر می‌کند</span>'}
              </div>
            </div>
            <textarea id="planner-ai-refine-instruction" rows="2" maxlength="${PLANNER_AI_MAX_INSTRUCTION_LEN}" ${isRefining ? 'disabled' : ''} placeholder="${sanitizeHtml(refinePlaceholder)}" class="w-full rounded-lg border border-slate-200/90 bg-white px-3 py-2 text-xs text-slate-800 leading-5 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none resize-none transition disabled:opacity-60">${sanitizeHtml(st.refineInstruction || '')}</textarea>
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="text-[10.5px] font-medium text-indigo-700 planner-ai-diff-summary min-w-0">${diffSummaryText ? sanitizeHtml(diffSummaryText) : ''}</div>
              <div class="flex flex-wrap-reverse sm:flex-nowrap items-center justify-end gap-1.5 mr-auto max-w-full">
                ${isRefining ? '<button type="button" id="btn-planner-ai-refine-cancel" class="planner-ai-secondary-btn whitespace-nowrap inline-flex items-center justify-center px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 text-[11px] font-semibold transition cursor-pointer">لغو اصلاح</button>' : ''}
                <button type="button" id="btn-planner-ai-refine" ${isRefining ? 'disabled' : ''} class="max-w-full min-w-0 whitespace-nowrap px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-70 text-white text-[11px] font-bold shadow-xs transition cursor-pointer active:scale-95 inline-flex items-center justify-center gap-1.5">
                  ${isRefining
                    ? `<svg class="w-3 h-3 animate-spin shrink-0" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.5" stroke-opacity="0.3"/><path d="M21 12a9 9 0 00-9-9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg><span id="planner-ai-refine-loading-label" class="truncate">${sanitizeHtml(refineLoadingLabel)}</span>`
                    : `${renderPlannerAiIconSvg('w-3 h-3 shrink-0')}<span class="truncate">اعمال اصلاح</span>`}
                </button>
              </div>
            </div>
          </div>
        `;

        bodyHtml = `
          <div class="planner-ai-modal-body space-y-3.5 overflow-y-auto overscroll-contain flex-1 min-h-0 px-5 sm:px-6 py-4">
            ${errorHtml}
            ${reviewMetaItems.length > 0 ? `<div class="text-[11px] font-semibold text-slate-600 flex items-center gap-2 flex-wrap">${reviewMetaItems.map((t, i) => `${i > 0 ? '<span class="text-slate-300">•</span>' : ''}<span>${sanitizeHtml(t)}</span>`).join('')}</div>` : ''}
            ${layoutChangesHtml}
            ${summaryHtml}
            ${refineBoxHtml}
            ${isReviewReportOnly ? '' : renderAiBlueprintDetailsHtml(draft.blueprint)}
            ${warningsHtml}
            ${qualityWarningsHtml}
            ${isReviewReportOnly ? '' : `
              <div class="space-y-2">
                <div class="text-[11px] font-bold text-slate-700">پیش‌نمایش برنامه جدید</div>
                <div class="space-y-2">${renderAiDraftPreviewDaysHtml(draft, refinementDiff)}</div>
              </div>
            `}
            ${renderAiReportUpdatesPreviewHtml(draft.reportUpdates, { refinementDiff })}
          </div>
        `;

        footerHtml = `
          <div class="px-5 sm:px-6 pt-3.5 pb-5 sm:pb-6 border-t border-slate-200/80 flex flex-wrap-reverse sm:flex-nowrap items-center justify-between gap-2 shrink-0">
            <button type="button" id="btn-planner-ai-back" ${isRefining ? 'disabled' : ''} class="planner-ai-secondary-btn flex-auto sm:flex-none whitespace-nowrap inline-flex items-center justify-center px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 disabled:opacity-50 text-slate-700 text-xs font-semibold transition cursor-pointer active:scale-95">تولید مجدد از ابتدا</button>
            <div class="flex flex-wrap-reverse sm:flex-nowrap items-center justify-end gap-2 flex-auto sm:flex-none">
              <button type="button" id="btn-planner-ai-cancel" class="planner-ai-secondary-btn flex-auto sm:flex-none whitespace-nowrap inline-flex items-center justify-center px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-semibold transition cursor-pointer active:scale-95">انصراف</button>
              <button type="button" id="btn-planner-ai-apply" ${isRefining ? 'disabled' : ''} class="flex-auto sm:flex-none max-w-full min-w-0 whitespace-nowrap px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition cursor-pointer active:scale-95 inline-flex items-center justify-center gap-1.5"><span class="truncate">${isReviewReportOnly ? 'اعمال در صفحه ۴' : 'اعمال در برنامه'}</span></button>
            </div>
          </div>
        `;
      } else {
        const isReportOnly = Boolean(st.reportOnly);
        const showNextMeta = Boolean(st.advanceMetadata);
        const currentPartCls = showNextMeta ? 'text-slate-500 font-semibold' : 'text-slate-800 font-bold';
        const nextPartHiddenCls = showNextMeta ? '' : 'hidden';
        const hasTfTransition = Boolean(st.currentTimeframe && st.nextTimeframe);
        const tfDisplayHtml = hasTfTransition
          ? `<span class="planner-ai-current-part whitespace-nowrap ${currentPartCls}">${sanitizeHtml(toPersianDigits(st.currentTimeframe))}</span><span class="planner-ai-next-part text-slate-400 shrink-0 ${nextPartHiddenCls}" aria-hidden="true">←</span><span class="planner-ai-next-part whitespace-nowrap text-slate-900 font-bold ${nextPartHiddenCls}">${sanitizeHtml(toPersianDigits(st.nextTimeframe))}</span>`
          : `<span class="text-slate-800 font-bold">${sanitizeHtml(toPersianDigits(st.currentTimeframe))}</span>`;
        const hasWeekTransition = Boolean(st.currentWeeks && st.nextWeeks && st.nextWeeks !== st.currentWeeks);
        const weekDisplayHtml = hasWeekTransition
          ? `<span class="planner-ai-current-part whitespace-nowrap ${currentPartCls}">هفته ${toPersianDigits(st.currentWeeks)}</span><span class="planner-ai-next-part text-slate-400 shrink-0 ${nextPartHiddenCls}" aria-hidden="true">←</span><span class="planner-ai-next-part whitespace-nowrap text-slate-900 font-bold ${nextPartHiddenCls}">هفته ${toPersianDigits(st.nextWeeks)}</span>`
          : `<span class="whitespace-nowrap text-slate-800 font-bold">${sanitizeHtml(weekTransitionText)}</span>`;

        const metaStripHtml = `
          <div class="planner-ai-meta-strip rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-0">
            <div class="shrink-0 ${st.currentTimeframe ? 'sm:pl-4' : ''}">
              <div class="text-[10px] font-medium text-slate-400 mb-1">شماره هفته</div>
              <div class="text-xs flex items-center gap-1.5 flex-wrap leading-snug">${weekDisplayHtml}</div>
            </div>
            ${st.currentTimeframe ? `
              <div class="planner-ai-meta-divider min-w-0 flex-1 pt-2 border-t border-slate-200/70 sm:pt-0 sm:border-t-0 sm:border-r sm:border-slate-200/80 sm:pr-4">
                <div class="text-[10px] font-medium text-slate-400 mb-1">بازه زمانی</div>
                <div class="text-xs flex items-center gap-1.5 flex-wrap leading-snug">${tfDisplayHtml}</div>
              </div>
            ` : ''}
          </div>
        `;

        const instrPlaceholderNormal = modalPlaceholders.instructionNormal;
        const instrPlaceholderReportOnly = modalPlaceholders.instructionReportOnly;
        const includeCounselorNotes = Boolean(st.counselorNotesText && st.includeCounselorNotes);
        const counselorNotesExpanded = Boolean(st.counselorNotesExpanded);
        const counselorNotesBoxHtml = st.counselorNotesText
          ? `
            <div id="planner-ai-counselor-notes-box" data-included="${includeCounselorNotes ? 'true' : 'false'}" class="planner-ai-counselor-notes-box rounded-xl border overflow-hidden transition-colors ${includeCounselorNotes ? 'border-amber-300/80 bg-amber-50/55' : 'border-slate-200/80 bg-slate-50/60'}">
              <div class="planner-ai-counselor-notes-header px-3.5 py-2 flex items-center justify-between gap-2 transition-colors ${includeCounselorNotes ? 'hover:bg-amber-100/45' : 'hover:bg-slate-100/70'}">
                <label for="planner-ai-opt-counselor-notes" class="flex items-center gap-2.5 min-w-0 flex-1 select-none ${st.loading ? 'opacity-50 pointer-events-none' : 'cursor-pointer'}">
                  <input type="checkbox" class="w-3.5 h-3.5 rounded text-amber-600 focus:ring-amber-500 border-slate-300 transition cursor-pointer accent-amber-600 shrink-0" id="planner-ai-opt-counselor-notes" ${includeCounselorNotes ? 'checked' : ''} ${st.loading ? 'disabled' : ''} />
                  <span id="planner-ai-counselor-notes-title" class="text-[11px] font-bold truncate transition-colors ${includeCounselorNotes ? 'text-amber-950' : 'text-slate-600'}">لحاظ شدن یادداشت‌های مشاور (${toPersianDigits(st.counselorNotesLineCount)} یادداشت)</span>
                </label>
                <button type="button" id="btn-planner-ai-toggle-counselor-notes" aria-expanded="${counselorNotesExpanded ? 'true' : 'false'}" aria-controls="planner-ai-counselor-notes-preview" class="text-[10px] font-semibold shrink-0 px-1.5 py-0.5 rounded-md transition-colors cursor-pointer ${includeCounselorNotes ? 'text-amber-800 hover:bg-amber-200/50' : 'text-slate-500 hover:bg-slate-200/60'}">${counselorNotesExpanded ? 'بستن' : 'مشاهده'}</button>
              </div>
              <div id="planner-ai-counselor-notes-preview" class="planner-ai-counselor-notes-preview border-t transition-colors ${counselorNotesExpanded ? '' : 'hidden'} ${includeCounselorNotes ? 'border-amber-200/80' : 'border-slate-200/80'}">
                <div id="planner-ai-counselor-notes-text" class="px-3.5 py-2.5 text-[11px] leading-relaxed whitespace-pre-line max-h-32 overflow-y-auto overscroll-contain transition-opacity ${includeCounselorNotes ? 'text-amber-950/90' : 'text-slate-600 opacity-65'}">${sanitizeHtml(toPersianDigits(st.counselorNotesText))}</div>
              </div>
            </div>
          `
          : '';

        bodyHtml = `
          <div class="planner-ai-modal-body space-y-3.5 overflow-y-auto overscroll-contain flex-1 min-h-0 px-5 sm:px-6 py-4">
            ${errorHtml}
            ${metaStripHtml}
            ${st.filledNow === 0 ? '<div class="text-[11px] text-amber-800/90 font-medium px-0.5">برنامه هفته فعلی خالی است؛ برای نتیجه دقیق‌تر، مباحث مورد نظر را پایین بنویسید.</div>' : ''}

            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <label id="planner-ai-instruction-label" for="planner-ai-instruction" class="text-[11.5px] font-bold text-slate-800">${isReportOnly ? 'نکات تکمیل صفحه ۴' : 'نکات و تغییرات برنامه'}</label>
                <span class="text-[10px] font-medium text-slate-400">اختیاری</span>
              </div>
              <textarea id="planner-ai-instruction" rows="3" maxlength="${PLANNER_AI_MAX_INSTRUCTION_LEN}" ${st.loading ? 'disabled' : ''} placeholder="${sanitizeHtml(isReportOnly ? instrPlaceholderReportOnly : instrPlaceholderNormal)}" class="w-full rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-xs text-slate-800 leading-6 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none resize-none transition disabled:opacity-60">${sanitizeHtml(st.instruction)}</textarea>
            </div>

            ${counselorNotesBoxHtml}

            <div class="planner-ai-options-card rounded-xl border border-slate-200/80 bg-white divide-y divide-slate-100 overflow-hidden">
              ${renderAiToggleRowHtml({
                rowId: 'planner-ai-row-advance',
                id: 'planner-ai-opt-advance',
                label: 'افزایش خودکار شماره هفته و بازه زمانی',
                checked: st.advanceMetadata,
                disabled: st.loading,
              })}
              ${renderAiToggleRowHtml({
                rowId: 'planner-ai-row-rest',
                id: 'planner-ai-opt-rest',
                label: 'حفظ پارت‌های استراحت و روزهای تعطیل فعلی',
                checked: isReportOnly || st.preserveRestParts,
                disabled: st.loading || isReportOnly,
              })}
              ${renderAiToggleRowHtml({
                rowId: 'planner-ai-row-report-only',
                id: 'planner-ai-opt-report-only',
                label: 'فقط تکمیل صفحه ۴ (بدون تغییر برنامه درسی)',
                checked: isReportOnly,
                disabled: st.loading,
              })}
            </div>
          </div>
        `;

        const formatLoadingLabel = () => formatAiLoadingLabelText(st.loadingStage, st.loadingStartedAt, {
          isReportOnly,
          isRefine: false,
        });

        footerHtml = `
          <div class="px-5 sm:px-6 pt-3.5 pb-5 sm:pb-6 border-t border-slate-200/80 flex flex-wrap-reverse sm:flex-nowrap items-center justify-end gap-2 shrink-0">
            <button type="button" id="btn-planner-ai-cancel" class="planner-ai-secondary-btn flex-auto sm:flex-none whitespace-nowrap inline-flex items-center justify-center px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-semibold transition cursor-pointer active:scale-95">${st.loading ? 'لغو درخواست' : 'انصراف'}</button>
            <button type="button" id="btn-planner-ai-generate" ${st.loading ? 'disabled' : ''} class="flex-auto sm:flex-none max-w-full min-w-0 whitespace-nowrap px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-70 text-white text-xs font-bold shadow-xs transition cursor-pointer active:scale-95 inline-flex items-center justify-center gap-1.5">
              ${st.loading
                ? `<svg class="w-3.5 h-3.5 animate-spin shrink-0" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.5" stroke-opacity="0.3"/><path d="M21 12a9 9 0 00-9-9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg><span id="planner-ai-loading-label" class="truncate">${sanitizeHtml(formatLoadingLabel())}</span>`
                : `${renderPlannerAiIconSvg('w-3.5 h-3.5 shrink-0')}<span id="planner-ai-generate-label" class="truncate">${isReportOnly ? 'تکمیل صفحه ۴ با هوش مصنوعی' : 'تولید پیش‌نویس هفته بعد'}</span>`}
            </button>
          </div>
        `;
      }

      card.innerHTML = `${headerHtml}${bodyHtml}${footerHtml}`;

      card.querySelector('#btn-planner-ai-close-x')?.addEventListener('click', () => closePlannerAiModal());
      card.querySelector('#btn-planner-ai-cancel')?.addEventListener('click', () => closePlannerAiModal());

      const instrEl = card.querySelector('#planner-ai-instruction');
      if (instrEl) {
        instrEl.addEventListener('input', (e) => {
          if (plannerAiModalState) plannerAiModalState.instruction = e.target.value;
        });
      }
      const syncMetaNextIndicatorsInPlace = () => {
        const showNextMeta = Boolean(plannerAiModalState && plannerAiModalState.advanceMetadata);
        card.querySelectorAll('.planner-ai-next-part').forEach((el) => {
          el.classList.toggle('hidden', !showNextMeta);
        });
        card.querySelectorAll('.planner-ai-current-part').forEach((el) => {
          el.classList.toggle('text-slate-500', showNextMeta);
          el.classList.toggle('font-semibold', showNextMeta);
          el.classList.toggle('text-slate-800', !showNextMeta);
          el.classList.toggle('font-bold', !showNextMeta);
        });
      };

      const syncReportOnlyUiInPlace = (reportOnly) => {
        syncMetaNextIndicatorsInPlace();
        [
          ['#planner-ai-row-rest', '#planner-ai-opt-rest', 'preserveRestParts'],
        ].forEach(([rowSel, inpSel, stateKey]) => {
          const rowEl = card.querySelector(rowSel);
          const inpEl = card.querySelector(inpSel);
          if (rowEl) {
            rowEl.classList.toggle('opacity-50', reportOnly);
            rowEl.classList.toggle('pointer-events-none', reportOnly);
          }
          if (inpEl) {
            inpEl.disabled = reportOnly;
            inpEl.checked = reportOnly ? true : Boolean(plannerAiModalState && plannerAiModalState[stateKey]);
          }
        });
        const labelEl = card.querySelector('#planner-ai-instruction-label');
        if (labelEl) labelEl.textContent = reportOnly ? 'نکات تکمیل صفحه ۴' : 'نکات و تغییرات برنامه';
        if (instrEl) {
          instrEl.placeholder = reportOnly
            ? modalPlaceholders.instructionReportOnly
            : modalPlaceholders.instructionNormal;
        }
        const genLabel = card.querySelector('#planner-ai-generate-label');
        if (genLabel) genLabel.textContent = reportOnly ? 'تکمیل صفحه ۴ با هوش مصنوعی' : 'تولید پیش‌نویس هفته بعد';
      };

      const syncCounselorNotesUiInPlace = (included) => {
        const boxEl = card.querySelector('#planner-ai-counselor-notes-box');
        if (boxEl) {
          boxEl.setAttribute('data-included', included ? 'true' : 'false');
          boxEl.classList.toggle('border-amber-300/80', included);
          boxEl.classList.toggle('bg-amber-50/55', included);
          boxEl.classList.toggle('border-slate-200/80', !included);
          boxEl.classList.toggle('bg-slate-50/60', !included);
        }
        const headerEl = card.querySelector('.planner-ai-counselor-notes-header');
        if (headerEl) {
          headerEl.classList.toggle('hover:bg-amber-100/45', included);
          headerEl.classList.toggle('hover:bg-slate-100/70', !included);
        }
        const titleEl = card.querySelector('#planner-ai-counselor-notes-title');
        if (titleEl) {
          titleEl.classList.toggle('text-amber-950', included);
          titleEl.classList.toggle('text-slate-600', !included);
        }
        const toggleBtnEl = card.querySelector('#btn-planner-ai-toggle-counselor-notes');
        if (toggleBtnEl) {
          toggleBtnEl.classList.toggle('text-amber-800', included);
          toggleBtnEl.classList.toggle('hover:bg-amber-200/50', included);
          toggleBtnEl.classList.toggle('text-slate-500', !included);
          toggleBtnEl.classList.toggle('hover:bg-slate-200/60', !included);
        }
        const previewEl = card.querySelector('#planner-ai-counselor-notes-preview');
        if (previewEl) {
          previewEl.classList.toggle('border-amber-200/80', included);
          previewEl.classList.toggle('border-slate-200/80', !included);
        }
        const textEl = card.querySelector('#planner-ai-counselor-notes-text');
        if (textEl) {
          textEl.classList.toggle('text-amber-950/90', included);
          textEl.classList.toggle('text-slate-600', !included);
          textEl.classList.toggle('opacity-65', !included);
        }
      };

      card.querySelector('#planner-ai-opt-counselor-notes')?.addEventListener('change', (e) => {
        if (!plannerAiModalState) return;
        const checked = Boolean(e.target.checked);
        plannerAiModalState.includeCounselorNotes = checked;
        syncCounselorNotesUiInPlace(checked);
      });
      card.querySelector('#btn-planner-ai-toggle-counselor-notes')?.addEventListener('click', () => {
        if (!plannerAiModalState) return;
        const expanded = !plannerAiModalState.counselorNotesExpanded;
        plannerAiModalState.counselorNotesExpanded = expanded;
        const previewEl = card.querySelector('#planner-ai-counselor-notes-preview');
        if (previewEl) previewEl.classList.toggle('hidden', !expanded);
        const toggleBtnEl = card.querySelector('#btn-planner-ai-toggle-counselor-notes');
        if (toggleBtnEl) {
          toggleBtnEl.setAttribute('aria-expanded', expanded ? 'true' : 'false');
          toggleBtnEl.textContent = expanded ? 'بستن' : 'مشاهده';
        }
      });

      card.querySelector('#planner-ai-opt-report-only')?.addEventListener('change', (e) => {
        if (!plannerAiModalState) return;
        const checked = Boolean(e.target.checked);
        plannerAiModalState.reportOnly = checked;
        syncReportOnlyUiInPlace(checked);
      });
      card.querySelector('#planner-ai-opt-advance')?.addEventListener('change', (e) => {
        if (!plannerAiModalState) return;
        plannerAiModalState.advanceMetadata = Boolean(e.target.checked);
        syncMetaNextIndicatorsInPlace();
      });
      card.querySelector('#planner-ai-opt-rest')?.addEventListener('change', (e) => {
        if (plannerAiModalState) plannerAiModalState.preserveRestParts = Boolean(e.target.checked);
      });

      card.querySelector('#btn-planner-ai-generate')?.addEventListener('click', async () => {
        if (!plannerAiModalState || plannerAiModalState.loading) return;
        const modalStateRef = plannerAiModalState;
        const reqId = ++plannerAiRequestSeq;
        plannerAiActiveRequestId = reqId;
        const isCurrentRequest = () => (
          plannerAiModalState === modalStateRef && plannerAiActiveRequestId === reqId
        );

        modalStateRef.loading = true;
        modalStateRef.loadingStage = 'starting';
        modalStateRef.loadingStartedAt = Date.now();
        modalStateRef.error = '';
        renderModal();

        const updateLoadingLabelInPlace = () => {
          if (!isCurrentRequest() || !modalStateRef.loading) return;
          const labelEl = card.querySelector('#planner-ai-loading-label');
          if (!labelEl) return;
          labelEl.textContent = formatAiLoadingLabelText(modalStateRef.loadingStage, modalStateRef.loadingStartedAt, {
            isReportOnly: Boolean(modalStateRef.reportOnly),
            isRefine: false,
          });
        };

        stopPlannerAiElapsedTimer();
        plannerAiElapsedTimer = setInterval(updateLoadingLabelInPlace, 1000);

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        plannerAiAbortController = controller;

        try {
          const isReportOnly = Boolean(modalStateRef.reportOnly);
          const payload = buildAiNextPlanPayload(appState, {
            instruction: modalStateRef.instruction,
            reportOnly: isReportOnly,
            advanceMetadata: modalStateRef.advanceMetadata,
            preserveRestParts: isReportOnly ? true : modalStateRef.preserveRestParts,
            includeReportContext: true,
            includeCounselorNotes: Boolean(modalStateRef.includeCounselorNotes && modalStateRef.counselorNotesText),
          });
          const rawRes = await requestAiNextPlan(payload, {
            signal: controller ? controller.signal : undefined,
            onProgress: (evt) => {
              if (!isCurrentRequest() || !modalStateRef.loading) return;
              if (evt && typeof evt.stage === 'string' && evt.stage) {
                modalStateRef.loadingStage = evt.stage;
              }
              updateLoadingLabelInPlace();
            },
          });
          if (!isCurrentRequest()) return;
          const draft = normalizeAiPlanDraft(rawRes, appState, {
            reportOnly: isReportOnly,
            advanceMetadata: modalStateRef.advanceMetadata,
            preserveRestParts: isReportOnly ? true : modalStateRef.preserveRestParts,
            includeReportContext: true,
          });
          modalStateRef.draft = draft;
          modalStateRef.draftHistory = [];
          modalStateRef.refinementDiff = null;
          modalStateRef.refineInstruction = '';
          modalStateRef.refining = false;
          modalStateRef.step = 'review';
          modalStateRef.loading = false;
          modalStateRef.loadingStage = '';
          stopPlannerAiElapsedTimer();
          renderModal();
        } catch (err) {
          if (!isCurrentRequest()) return;
          stopPlannerAiElapsedTimer();
          const isUserCancelled = Boolean(
            err && (err.userCancelled || (err.name === 'AbortError' && controller && controller.signal && controller.signal.aborted))
          );
          if (isUserCancelled) return;
          modalStateRef.loading = false;
          modalStateRef.loadingStage = '';
          modalStateRef.error = (err && err.message) ? err.message : 'خطای غیرمنتظره در تولید برنامه.';
          renderModal();
        } finally {
          if (isCurrentRequest()) {
            stopPlannerAiElapsedTimer();
            plannerAiActiveRequestId = 0;
          }
          if (plannerAiAbortController === controller) {
            plannerAiAbortController = null;
          }
        }
      });

      const refineInputEl = card.querySelector('#planner-ai-refine-instruction');
      const runDraftRefinement = async () => {
        if (!plannerAiModalState || plannerAiModalState.refining || !plannerAiModalState.draft) return;
        const tweakText = String(plannerAiModalState.refineInstruction || '').trim();
        if (!tweakText) {
          plannerAiModalState.error = 'لطفاً تغییر مورد نظر خود را برای اصلاح پیش‌نویس بنویسید.';
          renderModal();
          if (shouldAutoFocusPlannerAiInstruction()) {
            card.querySelector('#planner-ai-refine-instruction')?.focus();
          }
          return;
        }

        const modalStateRef = plannerAiModalState;
        const reqId = ++plannerAiRequestSeq;
        plannerAiActiveRequestId = reqId;
        const isCurrentRequest = () => (
          plannerAiModalState === modalStateRef && plannerAiActiveRequestId === reqId
        );

        const prevDraft = modalStateRef.draft;
        const isReportOnly = Boolean(prevDraft.reportOnly);
        modalStateRef.refining = true;
        modalStateRef.loadingStage = 'starting';
        modalStateRef.loadingStartedAt = Date.now();
        modalStateRef.error = '';
        renderModal();

        const updateRefineLoadingLabelInPlace = () => {
          if (!isCurrentRequest() || !modalStateRef.refining) return;
          const labelEl = card.querySelector('#planner-ai-refine-loading-label');
          if (!labelEl) return;
          labelEl.textContent = formatAiLoadingLabelText(modalStateRef.loadingStage, modalStateRef.loadingStartedAt, {
            isReportOnly,
            isRefine: true,
          });
        };

        stopPlannerAiElapsedTimer();
        plannerAiElapsedTimer = setInterval(updateRefineLoadingLabelInPlace, 1000);

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        plannerAiAbortController = controller;

        try {
          const payload = buildAiRefinePlanPayload(appState, prevDraft, tweakText, {
            instruction: modalStateRef.instruction,
            reportOnly: isReportOnly,
            advanceMetadata: modalStateRef.advanceMetadata,
            preserveRestParts: isReportOnly ? true : modalStateRef.preserveRestParts,
            includeReportContext: true,
            includeCounselorNotes: Boolean(modalStateRef.includeCounselorNotes && modalStateRef.counselorNotesText),
          });
          const rawRes = await requestAiNextPlan(payload, {
            signal: controller ? controller.signal : undefined,
            onProgress: (evt) => {
              if (!isCurrentRequest() || !modalStateRef.refining) return;
              if (evt && typeof evt.stage === 'string' && evt.stage) {
                modalStateRef.loadingStage = evt.stage;
              }
              updateRefineLoadingLabelInPlace();
            },
          });
          if (!isCurrentRequest()) return;
          const refinedDraft = normalizeAiPlanDraft(rawRes, appState, {
            reportOnly: isReportOnly,
            advanceMetadata: modalStateRef.advanceMetadata,
            preserveRestParts: false,
            includeReportContext: true,
            isRefinement: true,
          });
          const diff = computeAiDraftRefinementDiff(prevDraft, refinedDraft);
          const nextHistory = Array.isArray(modalStateRef.draftHistory)
            ? modalStateRef.draftHistory.slice(-9)
            : [];
          nextHistory.push({
            draft: prevDraft,
            diff: modalStateRef.refinementDiff || null,
          });

          modalStateRef.draftHistory = nextHistory;
          modalStateRef.draft = refinedDraft;
          modalStateRef.refinementDiff = diff;
          modalStateRef.refineInstruction = '';
          modalStateRef.refining = false;
          modalStateRef.loadingStage = '';
          stopPlannerAiElapsedTimer();
          renderModal();
        } catch (err) {
          if (!isCurrentRequest()) return;
          stopPlannerAiElapsedTimer();
          const isUserCancelled = Boolean(
            err && (err.userCancelled || (err.name === 'AbortError' && controller && controller.signal && controller.signal.aborted))
          );
          modalStateRef.refining = false;
          modalStateRef.loadingStage = '';
          if (isUserCancelled) {
            modalStateRef.error = '';
          } else {
            modalStateRef.error = (err && err.message) ? err.message : 'خطای غیرمنتظره در اصلاح پیش‌نویس.';
          }
          renderModal();
        } finally {
          if (isCurrentRequest()) {
            stopPlannerAiElapsedTimer();
            plannerAiActiveRequestId = 0;
          }
          if (plannerAiAbortController === controller) {
            plannerAiAbortController = null;
          }
        }
      };

      if (refineInputEl) {
        refineInputEl.addEventListener('input', (e) => {
          if (plannerAiModalState) plannerAiModalState.refineInstruction = e.target.value;
        });
        refineInputEl.addEventListener('keydown', (e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            runDraftRefinement();
          }
        });
      }

      card.querySelector('#btn-planner-ai-refine')?.addEventListener('click', () => {
        runDraftRefinement();
      });

      card.querySelector('#btn-planner-ai-refine-cancel')?.addEventListener('click', () => {
        plannerAiActiveRequestId = 0;
        stopPlannerAiElapsedTimer();
        if (plannerAiAbortController) {
          try { plannerAiAbortController.abort(); } catch (e) {}
          plannerAiAbortController = null;
        }
        if (plannerAiModalState && plannerAiModalState.refining) {
          plannerAiModalState.refining = false;
          plannerAiModalState.loadingStage = '';
          plannerAiModalState.error = '';
          renderModal();
        }
      });

      card.querySelector('#btn-planner-ai-revert-draft')?.addEventListener('click', () => {
        if (!plannerAiModalState || plannerAiModalState.refining) return;
        if (!Array.isArray(plannerAiModalState.draftHistory) || plannerAiModalState.draftHistory.length === 0) return;
        const prevEntry = plannerAiModalState.draftHistory.pop();
        if (prevEntry && prevEntry.draft) {
          plannerAiModalState.draft = prevEntry.draft;
          plannerAiModalState.refinementDiff = prevEntry.diff || null;
          plannerAiModalState.error = '';
          renderModal();
        }
      });

      overlay.querySelector('#btn-planner-ai-back')?.addEventListener('click', () => {
        if (!plannerAiModalState || plannerAiModalState.refining) return;
        plannerAiModalState.step = 'form';
        plannerAiModalState.error = '';
        renderModal();
      });

      overlay.querySelector('#btn-planner-ai-apply')?.addEventListener('click', () => {
        if (!plannerAiModalState || plannerAiModalState.refining || !plannerAiModalState.draft) return;
        const draftToApply = plannerAiModalState.draft;
        const advanceMeta = plannerAiModalState.advanceMetadata;
        closePlannerAiModal();
        applyAiNextPlanDraft(draftToApply, {
          advanceMetadata: advanceMeta,
          applyReportUpdates: true,
        });
      });
    };

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        closePlannerAiModal();
      }
    });

    document.addEventListener('keydown', handleKeyDown);
    document.body.appendChild(overlay);
    renderModal();
    if (autoFocusInstruction) {
      setTimeout(() => {
        overlay.querySelector('#planner-ai-instruction')?.focus();
      }, 30);
    }
    return true;
  }
