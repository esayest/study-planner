  // ==========================================
  // ۲. اعتبارسنجی (Validation)
  // ==========================================
  function validateState(state) {
    const errors = [];
    const warnings = [];

    if (!isPlainObject(state)) {
      return { isValid: false, errors: ['داده‌های برنامه معتبر نیستند.'], warnings: [] };
    }

    const student = isPlainObject(state.student) ? state.student : {};
    const fullName = getStudentFullName(student);
    if (!fullName) {
      errors.push('لطفاً «نام و نام خانوادگی دانش‌آموز» را وارد نمایید.');
    }
    if (typeof student.counselorName !== 'string' || !student.counselorName.trim()) {
      errors.push('لطفاً «نام مشاور» را وارد نمایید.');
    }
    if (typeof student.supervisorCounselor !== 'string' || !student.supervisorCounselor.trim()) {
      errors.push('لطفاً «مشاور ناظر» را وارد نمایید.');
    }
    if (typeof student.fieldOfStudy !== 'string' || !student.fieldOfStudy.trim()) {
      errors.push('لطفاً «رشته تحصیلی» را مشخص کنید.');
    }

    const planner = isPlainObject(state.planner) ? state.planner : {};
    const rowCountRaw = planner.rowCount;
    const rowCount = (rowCountRaw === '' || rowCountRaw === null || rowCountRaw === undefined || typeof rowCountRaw === 'boolean')
      ? NaN
      : Number(rowCountRaw);
    if (!Number.isInteger(rowCount) || rowCount < 3 || rowCount > 11) {
      errors.push('تعداد پارت‌های مطالعه در روز باید بین ۳ تا ۱۱ پارت باشد.');
    }

    const dayCountRaw = planner.dayCount;
    const dayCount = (dayCountRaw === '' || dayCountRaw === null || dayCountRaw === undefined || typeof dayCountRaw === 'boolean')
      ? NaN
      : Number(dayCountRaw);
    if (!Number.isInteger(dayCount) || dayCount < 2 || dayCount > 14) {
      errors.push('تعداد روزهای برنامه باید بین ۲ تا ۱۴ روز باشد.');
    }

    const hasStudentFullName = Boolean(student.fullName !== undefined && student.fullName !== null && String(student.fullName).trim());
    const lengthIssues = [];
    const metaYear = state.meta && state.meta.academicYear;
    if (metaYear !== undefined && metaYear !== null && String(metaYear).length > FIELD_MAX_LENGTHS.meta.academicYear) {
      lengthIssues.push({ label: FIELD_LENGTH_LABELS.academicYear, maxLen: FIELD_MAX_LENGTHS.meta.academicYear, actualLen: String(metaYear).length });
    }
    const metaQuote = state.meta && state.meta.coverQuote;
    if (metaQuote !== undefined && metaQuote !== null && String(metaQuote).length > FIELD_MAX_LENGTHS.meta.coverQuote) {
      lengthIssues.push({ label: FIELD_LENGTH_LABELS.coverQuote, maxLen: FIELD_MAX_LENGTHS.meta.coverQuote, actualLen: String(metaQuote).length });
    }
    const metaQuoteAuthor = state.meta && state.meta.coverQuoteAuthor;
    if (metaQuoteAuthor !== undefined && metaQuoteAuthor !== null && String(metaQuoteAuthor).length > FIELD_MAX_LENGTHS.meta.coverQuoteAuthor) {
      lengthIssues.push({ label: FIELD_LENGTH_LABELS.coverQuoteAuthor, maxLen: FIELD_MAX_LENGTHS.meta.coverQuoteAuthor, actualLen: String(metaQuoteAuthor).length });
    }
    STUDENT_STRING_LIMITS.forEach(([prop, maxLen, label]) => {
      if (hasStudentFullName && (prop === 'firstName' || prop === 'lastName')) return;
      const val = student[prop];
      if (val !== undefined && val !== null) {
        const visibleLen = (prop === 'extraNotes' || prop === 'counselorPrivateNotes')
          ? getVisibleTextLength(val)
          : String(val).length;
        if (visibleLen > maxLen) {
          lengthIssues.push({ label, maxLen, actualLen: visibleLen });
        }
      }
    });

    if (planner.yaldaTitle !== undefined && planner.yaldaTitle !== null && String(planner.yaldaTitle).length > FIELD_MAX_LENGTHS.planner.yaldaTitle) {
      lengthIssues.push({
        label: FIELD_LENGTH_LABELS.yaldaTitle,
        maxLen: FIELD_MAX_LENGTHS.planner.yaldaTitle,
        actualLen: String(planner.yaldaTitle).length,
      });
    }
    if (planner.yaldaSubtitle !== undefined && planner.yaldaSubtitle !== null && String(planner.yaldaSubtitle).length > FIELD_MAX_LENGTHS.planner.yaldaSubtitle) {
      lengthIssues.push({
        label: FIELD_LENGTH_LABELS.yaldaSubtitle,
        maxLen: FIELD_MAX_LENGTHS.planner.yaldaSubtitle,
        actualLen: String(planner.yaldaSubtitle).length,
      });
    }
    if (planner.restTitle !== undefined && planner.restTitle !== null && String(planner.restTitle).length > FIELD_MAX_LENGTHS.planner.restTitle) {
      lengthIssues.push({
        label: FIELD_LENGTH_LABELS.restTitle,
        maxLen: FIELD_MAX_LENGTHS.planner.restTitle,
        actualLen: String(planner.restTitle).length,
      });
    }
    if (planner.restSubtitle !== undefined && planner.restSubtitle !== null && String(planner.restSubtitle).length > FIELD_MAX_LENGTHS.planner.restSubtitle) {
      lengthIssues.push({
        label: FIELD_LENGTH_LABELS.restSubtitle,
        maxLen: FIELD_MAX_LENGTHS.planner.restSubtitle,
        actualLen: String(planner.restSubtitle).length,
      });
    }

    if (Array.isArray(planner.blocks)) {
      planner.blocks.forEach(block => {
        if (!block || typeof block !== 'object') return;
        ALL_PLANNER_DAY_KEYS.forEach(dayKey => {
          const cell = block[dayKey];
          if (typeof cell === 'string') {
            const trimmedLen = stripHighlightMarkup(cell).trim().length;
            if (trimmedLen > FIELD_MAX_LENGTHS.planner.topic) {
              lengthIssues.push({
                label: FIELD_LENGTH_LABELS.topic,
                maxLen: FIELD_MAX_LENGTHS.planner.topic,
                actualLen: trimmedLen,
              });
            }
          } else if (isPlainObject(cell)) {
            if (cell.topic !== undefined && cell.topic !== null && getVisibleTextLength(cell.topic) > FIELD_MAX_LENGTHS.planner.topic) {
              lengthIssues.push({
                label: FIELD_LENGTH_LABELS.topic,
                maxLen: FIELD_MAX_LENGTHS.planner.topic,
                actualLen: getVisibleTextLength(cell.topic),
              });
            }
            if (cell.tests !== undefined && cell.tests !== null && getVisibleTextLength(cell.tests) > FIELD_MAX_LENGTHS.planner.tests) {
              lengthIssues.push({
                label: FIELD_LENGTH_LABELS.tests,
                maxLen: FIELD_MAX_LENGTHS.planner.tests,
                actualLen: getVisibleTextLength(cell.tests),
              });
            }
          }
        });
      });
    }

    const report = isPlainObject(state.report) ? state.report : {};
    if (Array.isArray(report.books)) {
      report.books.forEach(book => {
        if (typeof book === 'string') {
          const trimmedLen = book.trim().length;
          if (trimmedLen > FIELD_MAX_LENGTHS.report.bookName) {
            lengthIssues.push({
              label: FIELD_LENGTH_LABELS.bookName,
              maxLen: FIELD_MAX_LENGTHS.report.bookName,
              actualLen: trimmedLen,
            });
          }
        } else if (isPlainObject(book)) {
          if (book.name !== undefined && book.name !== null && String(book.name).length > FIELD_MAX_LENGTHS.report.bookName) {
            lengthIssues.push({
              label: FIELD_LENGTH_LABELS.bookName,
              maxLen: FIELD_MAX_LENGTHS.report.bookName,
              actualLen: String(book.name).length,
            });
          }
          if (book.topicsCovered !== undefined && book.topicsCovered !== null && String(book.topicsCovered).length > FIELD_MAX_LENGTHS.report.bookTopicsCovered) {
            lengthIssues.push({
              label: FIELD_LENGTH_LABELS.bookTopicsCovered,
              maxLen: FIELD_MAX_LENGTHS.report.bookTopicsCovered,
              actualLen: String(book.topicsCovered).length,
            });
          }
          if (book.notes !== undefined && book.notes !== null && String(book.notes).length > FIELD_MAX_LENGTHS.report.bookNotes) {
            lengthIssues.push({
              label: FIELD_LENGTH_LABELS.bookNotes,
              maxLen: FIELD_MAX_LENGTHS.report.bookNotes,
              actualLen: String(book.notes).length,
            });
          }
        }
      });
    }

    if (Array.isArray(report.videoClasses)) {
      const videoClassLimits = [
        ['subject', FIELD_MAX_LENGTHS.report.videoClassSubject, FIELD_LENGTH_LABELS.videoClassSubject],
        ['source', FIELD_MAX_LENGTHS.report.videoClassSource, FIELD_LENGTH_LABELS.videoClassSource],
        ['progress', FIELD_MAX_LENGTHS.report.videoClassProgress, FIELD_LENGTH_LABELS.videoClassProgress],
      ];
      report.videoClasses.forEach(vc => {
        if (!isPlainObject(vc)) return;
        videoClassLimits.forEach(([prop, maxLen, label]) => {
          const val = vc[prop];
          if (val !== undefined && val !== null && getVisibleTextLength(val) > maxLen) {
            lengthIssues.push({
              label,
              maxLen,
              actualLen: getVisibleTextLength(val),
            });
          }
        });
      });
    }

    [
      [report.humanitiesProgress, HUMANITIES_SUBJECTS],
      [report.maarefProgress, MAAREF_SUBJECTS],
      [report.tajrobiProgress, TAJROBI_SUBJECTS],
      [report.riyaziProgress, RIYAZI_SUBJECTS],
      [report.tizhooshanProgress, TIZHOOSHAN_SUBJECTS],
    ].forEach(([matrix, subjectsMap]) => {
      if (!isPlainObject(matrix)) return;
      Object.keys(subjectsMap).forEach(gradeKey => {
        const gradeObj = matrix[gradeKey];
        if (!isPlainObject(gradeObj)) return;
        const subjects = subjectsMap[gradeKey] || [];
        subjects.forEach(subj => {
          const entry = gradeObj[subj.id];
          if (!isPlainObject(entry)) return;
          PROGRESS_ROW_FIELDS.forEach(field => {
            const val = entry[field];
            if (val !== undefined && val !== null && String(val).length > FIELD_MAX_LENGTHS.report.progressCell) {
              lengthIssues.push({
                label: FIELD_LENGTH_LABELS.progressCell,
                maxLen: FIELD_MAX_LENGTHS.report.progressCell,
                actualLen: String(val).length,
              });
            }
          });
        });
      });
    });

    if (lengthIssues.length > 0) {
      warnings.push(formatTruncationWarning(lengthIssues, false));
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  }

  // ==========================================
  // ۳. محاسبات برنامه هفتگی (Planner Calculations)
  // ==========================================
  function setPlannerRowCount(state, newCount) {
    cachedMeasuredHeights = {};
    resetPlannerBudgets();
    try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
    const count = Math.min(11, Math.max(3, parseInt(newCount, 10) || 6));
    if (!state || !state.planner) return;
    if (!Array.isArray(state.planner.blocks)) {
      state.planner.blocks = [];
    }
    state.planner.rowCount = count;
    while (state.planner.blocks.length < count) {
      state.planner.blocks.push(createEmptyBlock());
    }
    state.planner.blocks.forEach(block => {
      ALL_PLANNER_DAY_KEYS.forEach(key => {
        if (!block[key]) {
          block[key] = { topic: '', tests: '' };
        }
      });
    });
    resetPlannerCopying();
    if (typeof lastYaldaCoord !== 'undefined') lastYaldaCoord = null;
    if (typeof lastRestCoord !== 'undefined') lastRestCoord = null;
  }

  function setPlannerDayCount(state, newDayCount) {
    cachedMeasuredHeights = {};
    resetPlannerBudgets();
    try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
    if (!state || !state.planner) return;
    const count = Math.min(14, Math.max(2, parseInt(newDayCount, 10) || 7));
    state.planner.dayCount = count;
    ensureAtLeastOneVisibleDay(state.planner);
    if (Array.isArray(state.planner.blocks)) {
      state.planner.blocks.forEach(block => {
        ALL_PLANNER_DAY_KEYS.forEach(key => {
          if (!block[key]) {
            block[key] = { topic: '', tests: '' };
          }
        });
      });
    }
    resetPlannerCopying();
    if (typeof lastYaldaCoord !== 'undefined') lastYaldaCoord = null;
    if (typeof lastRestCoord !== 'undefined') lastRestCoord = null;
  }

  function setPlannerStartDay(state, dayKey) {
    const valid = DAYS_OF_WEEK.some(d => d.key === dayKey);
    if (!valid || !state || !state.planner) return;

    const oldStartDay = state.planner.startDay || 'sat';
    if (oldStartDay === dayKey) return;

    const oldOrderedDays = getOrderedDays(oldStartDay, 14);
    const newOrderedDays = getOrderedDays(dayKey, 14);

    cachedMeasuredHeights = {};
    resetPlannerBudgets();
    try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
    resetPlannerCopying();
    if (typeof lastYaldaCoord !== 'undefined') lastYaldaCoord = null;
    if (typeof lastRestCoord !== 'undefined') lastRestCoord = null;

    // تغییر روز شروع فقط برچسب روزها را جابه‌جا می‌کند؛ داده‌های هر ردیف در همان ردیف می‌مانند و روزهای پنهان دست‌نخورده باقی می‌مانند
    if (Array.isArray(state.planner.blocks)) {
      state.planner.blocks.forEach(block => {
        if (!block || typeof block !== 'object') return;
        ALL_PLANNER_DAY_KEYS.forEach(key => {
          if (!block[key]) {
            block[key] = { topic: '', tests: '' };
          }
        });
        const rowCells = oldOrderedDays.map(day => {
          const cell = block[day.key] || {};
          const nextCell = { topic: cell.topic || '', tests: cell.tests || '' };
          if (cell.yalda === true) nextCell.yalda = true;
          else if (cell.rest === true) nextCell.rest = true;
          return nextCell;
        });
        newOrderedDays.forEach((day, index) => {
          block[day.key] = rowCells[index];
        });
      });
    }

    state.planner.startDay = dayKey;
    ensureAtLeastOneVisibleDay(state.planner);
  }

  function setPlannerNightRoutine(state, enabled) {
    if (state && state.planner) {
      cachedMeasuredHeights = {};
      resetPlannerBudgets();
      try { localStorage.removeItem(STORAGE_KEY_MEASURED_HEIGHTS); } catch (e) {}
      state.planner.hasNightRoutine = Boolean(enabled);
      resetPlannerCopying();
    }
  }

  function setPlannerCellYalda(state, dayKey, rowIdx, enabled) {
    if (!state || !state.planner || !dayKey) return false;
    const rowCount = state.planner.rowCount || 6;
    if (!Number.isInteger(rowIdx) || rowIdx < 0 || rowIdx >= rowCount) return false;
    if (!Array.isArray(state.planner.blocks)) {
      state.planner.blocks = [];
    }
    while (state.planner.blocks.length <= rowIdx) {
      state.planner.blocks.push(createEmptyBlock());
    }
    if (!state.planner.blocks[rowIdx]) {
      state.planner.blocks[rowIdx] = createEmptyBlock();
    }
    if (!state.planner.blocks[rowIdx][dayKey] || typeof state.planner.blocks[rowIdx][dayKey] !== 'object') {
      state.planner.blocks[rowIdx][dayKey] = { topic: '', tests: '' };
    }
    const cell = state.planner.blocks[rowIdx][dayKey];
    const nextVal = Boolean(enabled);
    const prevVal = isPlannerCellYalda(cell);
    const hadRest = isPlannerCellRest(cell);
    if (prevVal === nextVal && !(nextVal && hadRest)) return false;
    if (nextVal) {
      cell.yalda = true;
      delete cell.rest;
    } else {
      delete cell.yalda;
    }
    return true;
  }

  function setPlannerCellRest(state, dayKey, rowIdx, enabled) {
    if (!state || !state.planner || !dayKey) return false;
    const rowCount = state.planner.rowCount || 6;
    if (!Number.isInteger(rowIdx) || rowIdx < 0 || rowIdx >= rowCount) return false;
    if (!Array.isArray(state.planner.blocks)) {
      state.planner.blocks = [];
    }
    while (state.planner.blocks.length <= rowIdx) {
      state.planner.blocks.push(createEmptyBlock());
    }
    if (!state.planner.blocks[rowIdx]) {
      state.planner.blocks[rowIdx] = createEmptyBlock();
    }
    if (!state.planner.blocks[rowIdx][dayKey] || typeof state.planner.blocks[rowIdx][dayKey] !== 'object') {
      state.planner.blocks[rowIdx][dayKey] = { topic: '', tests: '' };
    }
    const cell = state.planner.blocks[rowIdx][dayKey];
    const nextVal = Boolean(enabled);
    const prevVal = isPlannerCellRest(cell);
    const hadYalda = isPlannerCellYalda(cell);
    if (prevVal === nextVal && !(nextVal && hadYalda)) return false;
    if (nextVal) {
      cell.rest = true;
      delete cell.yalda;
    } else {
      delete cell.rest;
    }
    return true;
  }

  function setPlannerYaldaMessage(state, { title, subtitle } = {}) {
    if (!state || !state.planner) return;
    if (title !== undefined) {
      state.planner.yaldaTitle = truncateWithWarning(
        String(title),
        FIELD_MAX_LENGTHS.planner.yaldaTitle,
        FIELD_LENGTH_LABELS.yaldaTitle
      );
    }
    if (subtitle !== undefined) {
      state.planner.yaldaSubtitle = truncateWithWarning(
        String(subtitle),
        FIELD_MAX_LENGTHS.planner.yaldaSubtitle,
        FIELD_LENGTH_LABELS.yaldaSubtitle
      );
    }
  }

  function setPlannerRestMessage(state, { title, subtitle } = {}) {
    if (!state || !state.planner) return;
    if (title !== undefined) {
      state.planner.restTitle = truncateWithWarning(
        String(title),
        FIELD_MAX_LENGTHS.planner.restTitle,
        FIELD_LENGTH_LABELS.restTitle
      );
    }
    if (subtitle !== undefined) {
      state.planner.restSubtitle = truncateWithWarning(
        String(subtitle),
        FIELD_MAX_LENGTHS.planner.restSubtitle,
        FIELD_LENGTH_LABELS.restSubtitle
      );
    }
  }

  // ==========================================
  // ۴. مدیریت گزارش وضعیت (Report Logic)
  // ==========================================
  const MAX_REPORT_BOOKS = 30;
  let bookIdCounter = 0;
  function generateUniqueBookId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return 'book_' + crypto.randomUUID();
    }
    return 'book_' + Date.now() + '_' + (++bookIdCounter);
  }

  function addBookToReport(state) {
    if (state.report.books.length >= MAX_REPORT_BOOKS) {
      showToast(`برای حفظ نظم استاندارد، حداکثر ${toPersianDigits(MAX_REPORT_BOOKS)} منبع مجاز است.`, 'warning');
      return;
    }
    state.report.books.push({
      id: generateUniqueBookId(),
      name: '',
      topicsCovered: '',
      notes: '',
    });
  }

  function removeBookFromReport(state, bookId) {
    if (state.report.books.length <= 1) {
      showToast('حداقل وجود یک منبع مطالعاتی در گزارش الزامی است.', 'warning');
      return;
    }
    state.report.books = state.report.books.filter(b => b.id !== bookId);
  }

  const MAX_VIDEO_CLASSES = 30;
  let videoClassIdCounter = 0;
  let videoClassesPageBudget = 560;
  let forceVideoClassesNewPage = false;
  let attachedVideoBudgetShrink = 0;

  function generateUniqueVideoClassId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return 'video_' + crypto.randomUUID();
    }
    return 'video_' + Date.now() + '_' + (++videoClassIdCounter);
  }

  function createEmptyVideoClass() {
    return {
      id: generateUniqueVideoClassId(),
      subject: '',
      source: '',
      progress: '',
    };
  }

  function isVideoClassesEnabled(state) {
    return Boolean(state && state.report && state.report.showVideoClasses);
  }

  function addVideoClassToReport(state) {
    if (!state.report) state.report = {};
    if (!Array.isArray(state.report.videoClasses)) state.report.videoClasses = [];
    if (state.report.videoClasses.length >= MAX_VIDEO_CLASSES) {
      showToast(`برای حفظ نظم استاندارد، حداکثر ${toPersianDigits(MAX_VIDEO_CLASSES)} ردیف پیشروی کلاس مجاز است.`, 'warning');
      return;
    }
    state.report.videoClasses.push(createEmptyVideoClass());
  }

  function removeVideoClassFromReport(state, videoClassId) {
    if (!state.report || !Array.isArray(state.report.videoClasses)) return;
    state.report.videoClasses = state.report.videoClasses.filter(row => row.id !== videoClassId);
  }

  function resetVideoClassesLayoutState() {
    videoClassesPageBudget = 560;
    forceVideoClassesNewPage = false;
    attachedVideoBudgetShrink = 0;
  }

