  function normalizeProgressMatrix(rawMatrix, subjectsMap, truncations = null) {
    if (!isPlainObject(rawMatrix)) {
      return createInitialProgressMatrix(subjectsMap);
    }
    const maxLen = FIELD_MAX_LENGTHS.report.progressCell;
    const hasFiniteLimit = Number.isFinite(maxLen) && maxLen > 0;
    const cellLabel = FIELD_LENGTH_LABELS.progressCell;
    const clonedMatrix = {};
    for (const gradeKey in subjectsMap) {
      if (!Object.prototype.hasOwnProperty.call(subjectsMap, gradeKey)) continue;
      const gradeObj = rawMatrix[gradeKey];
      const hasGradeObj = isPlainObject(gradeObj);
      const subjects = subjectsMap[gradeKey] || [];
      const clonedGrade = {};
      for (let s = 0; s < subjects.length; s++) {
        const subjId = subjects[s].id;
        const entry = hasGradeObj ? gradeObj[subjId] : null;
        if (!isPlainObject(entry)) {
          clonedGrade[subjId] = { status: '', r1: '', r2: '', r3: '' };
        } else if (!hasFiniteLimit) {
          const st = entry.status;
          const r1 = entry.r1;
          const r2 = entry.r2;
          const r3 = entry.r3;
          clonedGrade[subjId] = {
            status: typeof st === 'string' ? st : ((st === undefined || st === null) ? '' : String(st)),
            r1: typeof r1 === 'string' ? r1 : ((r1 === undefined || r1 === null) ? '' : String(r1)),
            r2: typeof r2 === 'string' ? r2 : ((r2 === undefined || r2 === null) ? '' : String(r2)),
            r3: typeof r3 === 'string' ? r3 : ((r3 === undefined || r3 === null) ? '' : String(r3)),
          };
        } else {
          const st = entry.status;
          const r1 = entry.r1;
          const r2 = entry.r2;
          const r3 = entry.r3;
          clonedGrade[subjId] = {
            status: (typeof st === 'string' && st.length <= maxLen) ? st : truncateWithWarning(st, maxLen, cellLabel, truncations),
            r1: (typeof r1 === 'string' && r1.length <= maxLen) ? r1 : truncateWithWarning(r1, maxLen, cellLabel, truncations),
            r2: (typeof r2 === 'string' && r2.length <= maxLen) ? r2 : truncateWithWarning(r2, maxLen, cellLabel, truncations),
            r3: (typeof r3 === 'string' && r3.length <= maxLen) ? r3 : truncateWithWarning(r3, maxLen, cellLabel, truncations),
          };
        }
      }
      clonedMatrix[gradeKey] = clonedGrade;
    }
    return clonedMatrix;
  }

  function normalizeState(raw, truncations = null) {
    if (!raw || typeof raw !== 'object') {
      return getInitialState();
    }

    const payload = extractImportPayload(raw);
    const rawVersion = Number(payload.meta && payload.meta.schemaVersion);
    // Current-schema payloads skip extra clone because normalizeState rebuilds all sub-objects
    const migrated = (rawVersion === CURRENT_SCHEMA_VERSION) ? payload : migrateState(payload);

    const hasExistingBlocks = Boolean(
      isPlainObject(migrated.planner) && Array.isArray(migrated.planner.blocks) && migrated.planner.blocks.length > 0
    );
    const hasExistingBooks = Boolean(
      isPlainObject(migrated.report) && Array.isArray(migrated.report.books) && migrated.report.books.length > 0
    );
    const hasExistingDates = Boolean(
      isPlainObject(migrated.meta) && migrated.meta.academicYear &&
      isPlainObject(migrated.student) && migrated.student.timeframe !== undefined && migrated.student.timeframe !== null
    );
    const hasExistingMetaTimestamps = Boolean(
      isPlainObject(migrated.meta) && migrated.meta.id && migrated.meta.updatedAt
    );
    const defaults = getInitialState({
      includeBlocks: !hasExistingBlocks,
      includeProgressMatrices: false,
      includeDefaultBooks: !hasExistingBooks,
      includeDefaultDates: !hasExistingDates,
      includeMetaTimestamps: !hasExistingMetaTimestamps,
    });

    const rawStudent = isPlainObject(migrated.student)
      ? migrated.student
      : (isPlainObject(payload.student) ? payload.student : {});
    const legacyStudent = normalizeLegacyStudent(rawStudent);
    const student = {
      ...defaults.student,
      ...legacyStudent,
    };

    if (isPlainObject(student)) {
      const hasFullName = Boolean(String(student.fullName ?? '').trim());
      for (let i = 0; i < STUDENT_STRING_LIMITS.length; i++) {
        const limitEntry = STUDENT_STRING_LIMITS[i];
        const prop = limitEntry[0];
        const maxLen = limitEntry[1];
        const curVal = student[prop];
        if (typeof curVal === 'string' && curVal.length <= maxLen) continue;
        const trackTruncations = (hasFullName && (prop === 'firstName' || prop === 'lastName')) ? null : truncations;
        student[prop] = truncateWithWarning(curVal, maxLen, limitEntry[2], trackTruncations);
      }
    }

    const rawPlanner = isPlainObject(migrated.planner)
      ? migrated.planner
      : (isPlainObject(payload.planner) ? payload.planner : {});
    const planner = normalizeLegacyPlanner(rawPlanner, defaults, truncations);

    const rawReport = isPlainObject(migrated.report)
      ? migrated.report
      : (isPlainObject(payload.report) ? payload.report : {});
    const report = normalizeLegacyReport(rawReport, defaults);

    const seenBookIds = new Set();
    const normalizeBook = (b) => {
      const isObj = isPlainObject(b);
      let bookId = (isObj && b.id !== undefined && b.id !== null) ? String(b.id).trim() : '';
      if (!bookId || seenBookIds.has(bookId)) {
        bookId = generateUniqueBookId();
      }
      seenBookIds.add(bookId);

      return {
        id: bookId,
        name: isObj ? truncateWithWarning(b.name, FIELD_MAX_LENGTHS.report.bookName, FIELD_LENGTH_LABELS.bookName, truncations) : '',
        topicsCovered: isObj ? truncateWithWarning(b.topicsCovered, FIELD_MAX_LENGTHS.report.bookTopicsCovered, FIELD_LENGTH_LABELS.bookTopicsCovered, truncations) : '',
        notes: isObj ? truncateWithWarning(b.notes, FIELD_MAX_LENGTHS.report.bookNotes, FIELD_LENGTH_LABELS.bookNotes, truncations) : '',
      };
    };

    if (!Array.isArray(report.books) || report.books.length === 0) {
      report.books = defaults.report.books.map(normalizeBook);
    } else {
      report.books = report.books.slice(0, MAX_REPORT_BOOKS).map(normalizeBook);
    }

    const seenVideoClassIds = new Set();
    const normalizeVideoClass = (row) => {
      const isObj = isPlainObject(row);
      let rowId = (isObj && row.id !== undefined && row.id !== null) ? String(row.id).trim() : '';
      if (!rowId || seenVideoClassIds.has(rowId)) {
        rowId = generateUniqueVideoClassId();
      }
      seenVideoClassIds.add(rowId);
      return {
        id: rowId,
        subject: isObj ? truncateWithWarning(row.subject, FIELD_MAX_LENGTHS.report.videoClassSubject, FIELD_LENGTH_LABELS.videoClassSubject, truncations) : '',
        source: isObj ? truncateWithWarning(row.source, FIELD_MAX_LENGTHS.report.videoClassSource, FIELD_LENGTH_LABELS.videoClassSource, truncations) : '',
        progress: isObj ? truncateWithWarning(row.progress, FIELD_MAX_LENGTHS.report.videoClassProgress, FIELD_LENGTH_LABELS.videoClassProgress, truncations) : '',
      };
    };

    report.showVideoClasses = Boolean(report.showVideoClasses);
    report.showGrade10 = report.showGrade10 !== false;
    report.showGrade11 = report.showGrade11 !== false;
    report.showGrade12 = report.showGrade12 !== false;
    if (!Array.isArray(report.videoClasses)) {
      report.videoClasses = [];
    } else {
      report.videoClasses = report.videoClasses.slice(0, MAX_VIDEO_CLASSES).map(normalizeVideoClass);
    }

    report.humanitiesProgress = normalizeProgressMatrix(
      report.humanitiesProgress,
      HUMANITIES_SUBJECTS,
      truncations
    );
    report.maarefProgress = normalizeProgressMatrix(
      report.maarefProgress,
      MAAREF_SUBJECTS,
      truncations
    );
    report.tajrobiProgress = normalizeProgressMatrix(
      report.tajrobiProgress,
      TAJROBI_SUBJECTS,
      truncations
    );
    report.riyaziProgress = normalizeProgressMatrix(
      report.riyaziProgress,
      RIYAZI_SUBJECTS,
      truncations
    );
    report.tizhooshanProgress = normalizeProgressMatrix(
      report.tizhooshanProgress,
      TIZHOOSHAN_SUBJECTS,
      truncations
    );

    const rawMetaSrc = isPlainObject(migrated.meta) ? migrated.meta : (isPlainObject(payload.meta) ? payload.meta : {});
    let rawMeta = rawMetaSrc;
    // Deep-clone rawMeta if it holds nested objects in the fast path
    if (migrated === payload && rawMetaSrc) {
      const metaKeys = Object.keys(rawMetaSrc);
      for (let i = 0; i < metaKeys.length; i++) {
        const val = rawMetaSrc[metaKeys[i]];
        if (val && typeof val === 'object') {
          rawMeta = clonePlainData(rawMetaSrc);
          break;
        }
      }
    }
    const academicYear = rawMeta.academicYear || payload.academicYear || payload['سال_تحصیلی'] || defaults.meta.academicYear;
    const theme = normalizeThemeName(rawMeta.theme || payload.theme);
    const rawCoverQuote = rawMeta.coverQuote !== undefined
      ? rawMeta.coverQuote
      : (payload.coverQuote !== undefined ? payload.coverQuote : defaults.meta.coverQuote);
    const rawCoverQuoteAuthor = rawMeta.coverQuoteAuthor !== undefined
      ? rawMeta.coverQuoteAuthor
      : (payload.coverQuoteAuthor !== undefined ? payload.coverQuoteAuthor : defaults.meta.coverQuoteAuthor);
    const coverQuote = truncateWithWarning(
      String(rawCoverQuote ?? ''),
      FIELD_MAX_LENGTHS.meta.coverQuote,
      FIELD_LENGTH_LABELS.coverQuote,
      truncations
    );
    const coverQuoteAuthor = truncateWithWarning(
      String(rawCoverQuoteAuthor ?? ''),
      FIELD_MAX_LENGTHS.meta.coverQuoteAuthor,
      FIELD_LENGTH_LABELS.coverQuoteAuthor,
      truncations
    );
    const showCoverDoodles = rawMeta.showCoverDoodles !== undefined
      ? Boolean(rawMeta.showCoverDoodles)
      : (payload.showCoverDoodles !== undefined ? Boolean(payload.showCoverDoodles) : true);
    const showCoverQuote = rawMeta.showCoverQuote !== undefined
      ? Boolean(rawMeta.showCoverQuote)
      : (payload.showCoverQuote !== undefined ? Boolean(payload.showCoverQuote) : Boolean(coverQuote.trim()));

    const normalized = {
      meta: {
        ...defaults.meta,
        ...rawMeta,
        academicYear: truncateWithWarning(
          String(academicYear || defaults.meta.academicYear).trim(),
          FIELD_MAX_LENGTHS.meta.academicYear,
          FIELD_LENGTH_LABELS.academicYear,
          truncations
        ),
        theme,
        showCoverDoodles,
        showCoverQuote,
        coverQuote,
        coverQuoteAuthor,
        schemaVersion: CURRENT_SCHEMA_VERSION,
      },
      student,
      planner,
      report,
    };

    return normalized;
  }

  function sanitizeMeasuredHeightsCache(raw) {
    const clean = {};
    if (!isPlainObject(raw)) return clean;
    Object.keys(raw).forEach((rowKey) => {
      const bucket = raw[rowKey];
      if (!isPlainObject(bucket)) return;
      const cleanBucket = {};
      Object.keys(bucket).forEach((dayKey) => {
        const entry = bucket[dayKey];
        if (
          isPlainObject(entry) &&
          typeof entry.sig === 'string' &&
          typeof entry.height === 'number' &&
          Number.isFinite(entry.height) &&
          entry.height > 0
        ) {
          cleanBucket[dayKey] = { sig: entry.sig, height: entry.height };
        }
      });
      if (Object.keys(cleanBucket).length > 0) {
        clean[rowKey] = cleanBucket;
      }
    });
    return clean;
  }

  function showCorruptLocalBackupModalIfNeeded() {
    if (!corruptStorageBackupInfo) return false;
    const backupData = corruptStorageBackupInfo;
    corruptStorageBackupInfo = null;
    showConfirmModal({
      title: 'هشدار: آسیب‌دیدگی اطلاعات ذخیره‌شده قبلی',
      message: 'اطلاعات ذخیره‌شده قبلی در مرورگر به دلیل نقص ساختاری قابل بازیابی نبود.',
      subMessage: 'یک نسخه پشتیبان اضطراری از داده‌های خام ذخیره شد. برای جلوگیری از دست رفتن اطلاعات، می‌توانید محتوای خام را دریافت کنید.',
      subMessageType: 'danger',
      confirmText: 'دانلود فایل خام پشتیبان',
      cancelText: 'متوجه شدم (شروع برنامه خام)',
      type: 'danger',
      icon: '⚠️',
      onConfirm: () => {
        try {
          const blob = new Blob(['\uFEFF' + backupData.rawString], { type: 'text/plain;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `emergency_corrupt_backup_${Date.now()}.txt`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => {
            try { URL.revokeObjectURL(url); } catch (e) {}
          }, 1500);
          showToast('فایل پشتیبان اضطراری با موفقیت ذخیره شد.', 'success');
        } catch (err) {
          showToast('خطا در دانلود فایل: ' + err.message, 'error');
        }
      }
    });
    return true;
  }

