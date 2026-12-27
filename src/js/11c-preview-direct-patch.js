  let patchRafId = null;
  let patchDebounceTimer = null;
  let patchBurstDeadline = 0;
  const DEFAULT_PATCH_THROTTLE_MS = 100;
  const pendingPatchPages = new Set();
  let previewIsDirty = false;
  let directOverflowRafId = null;
  let directOverflowTimer = null;
  let directOverflowBurstDeadline = 0;
  const DIRECT_OVERFLOW_THROTTLE_MS = 120;
  let pendingPlannerHeaderOverflowCheck = false;
  let pendingDirectStudentOverflowCheck = false;
  const pendingDirectPlannerDays = new Set();
  const pendingDirectReportRows = new Set();

  // Lightweight DOM node caches for O(1) preview updates during typing
  const plannerPreviewCellCache = new Map();
  const plannerPreviewDayRowCache = new Map();
  const reportPreviewCellCache = new Map();
  const tableRowCellCache = new Map();
  const previewMetaNodesCache = new Map();

  function invalidatePreviewDomCache(section = null) {
    previewMetaNodesCache.clear();
    if (!section || section === 'planner') {
      plannerPreviewCellCache.clear();
      plannerPreviewDayRowCache.clear();
    }
    if (!section || section === 'report') {
      reportPreviewCellCache.clear();
      tableRowCellCache.clear();
    }
  }

  // Coalesce student notes grid updates during rapid typing
  let studentNotesDirectTimer = null;
  let studentNotesDirectRafId = null;
  let studentNotesDirectBurstDeadline = 0;
  let pendingStudentNotesDirectPatch = false;
  const STUDENT_NOTES_DIRECT_THROTTLE_MS = 48;

  function cancelPendingStudentNotesDirectPatch() {
    if (studentNotesDirectTimer) {
      clearTimeout(studentNotesDirectTimer);
      studentNotesDirectTimer = null;
    }
    studentNotesDirectBurstDeadline = 0;
    if (studentNotesDirectRafId) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(studentNotesDirectRafId);
      } else {
        clearTimeout(studentNotesDirectRafId);
      }
      studentNotesDirectRafId = null;
    }
    pendingStudentNotesDirectPatch = false;
  }

  function runPendingStudentNotesDirectPatch() {
    studentNotesDirectRafId = null;
    if (studentNotesDirectTimer) {
      clearTimeout(studentNotesDirectTimer);
      studentNotesDirectTimer = null;
    }
    studentNotesDirectBurstDeadline = 0;
    if (!pendingStudentNotesDirectPatch) return;
    pendingStudentNotesDirectPatch = false;
    if (isPreviewHiddenForUpdates()) {
      previewIsDirty = true;
      if (typeof scheduleDossierNotesCounterUpdate === 'function') {
        scheduleDossierNotesCounterUpdate(120);
      }
      return;
    }
    const patched = patchStudentNotesDirect();
    if (!patched) {
      resetStudentBudgets();
      patchPreviewPage('student');
    }
  }

  function scheduleStudentNotesDirectPatch() {
    if (isPreviewHiddenForUpdates()) {
      previewIsDirty = true;
      cancelPendingStudentNotesDirectPatch();
      if (typeof scheduleDossierNotesCounterUpdate === 'function') {
        scheduleDossierNotesCounterUpdate(120);
      }
      return true;
    }
    pendingStudentNotesDirectPatch = true;
    const queueRaf = () => {
      if (studentNotesDirectRafId) return;
      if (typeof requestAnimationFrame === 'function') {
        studentNotesDirectRafId = requestAnimationFrame(runPendingStudentNotesDirectPatch);
      } else {
        studentNotesDirectRafId = setTimeout(runPendingStudentNotesDirectPatch, 16);
      }
    };
    const now = Date.now();
    if (!studentNotesDirectBurstDeadline) {
      studentNotesDirectBurstDeadline = now + STUDENT_NOTES_DIRECT_THROTTLE_MS;
    }
    const remaining = Math.max(0, studentNotesDirectBurstDeadline - now);
    if (remaining === 0) {
      if (studentNotesDirectTimer) {
        clearTimeout(studentNotesDirectTimer);
        studentNotesDirectTimer = null;
      }
      studentNotesDirectBurstDeadline = 0;
      queueRaf();
      return true;
    }
    if (studentNotesDirectTimer) {
      clearTimeout(studentNotesDirectTimer);
    }
    studentNotesDirectTimer = setTimeout(() => {
      studentNotesDirectTimer = null;
      studentNotesDirectBurstDeadline = 0;
      queueRaf();
    }, remaining);
    return true;
  }

  function isPreviewHiddenForUpdates() {
    const isMobile = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024;
    return (isMobile && mobileView === 'editor') || isPcEditorFullscreen();
  }

  function isPreviewDomHidden() {
    if (typeof document === 'undefined') return false;
    if (document.body && document.body.classList.contains('is-printing')) return false;
    if (!isPreviewHiddenForUpdates()) return false;
    const previewWrapper = document.getElementById('preview-panel-wrapper');
    return Boolean(previewWrapper && (previewWrapper.offsetParent === null || previewWrapper.style.display === 'none'));
  }

  function cancelScheduledPagePatch() {
    cancelPendingStudentNotesDirectPatch();
    if (patchDebounceTimer) {
      clearTimeout(patchDebounceTimer);
      patchDebounceTimer = null;
    }
    patchBurstDeadline = 0;
    if (patchRafId) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(patchRafId);
      } else {
        clearTimeout(patchRafId);
      }
      patchRafId = null;
    }
    if (directOverflowTimer) {
      clearTimeout(directOverflowTimer);
      directOverflowTimer = null;
    }
    directOverflowBurstDeadline = 0;
    if (directOverflowRafId) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(directOverflowRafId);
      } else {
        clearTimeout(directOverflowRafId);
      }
      directOverflowRafId = null;
    }
    pendingPlannerHeaderOverflowCheck = false;
    pendingDirectStudentOverflowCheck = false;
    pendingDirectPlannerDays.clear();
    pendingDirectReportRows.forEach(tr => {
      if (tr) delete tr._prevDirectRowH;
    });
    pendingDirectReportRows.clear();
  }

  function runPendingDirectOverflowChecks() {
    directOverflowRafId = null;
    if (directOverflowTimer) {
      clearTimeout(directOverflowTimer);
      directOverflowTimer = null;
    }
    directOverflowBurstDeadline = 0;
    const checkPlannerHeader = pendingPlannerHeaderOverflowCheck;
    pendingPlannerHeaderOverflowCheck = false;
    const checkStudentOverflow = pendingDirectStudentOverflowCheck;
    pendingDirectStudentOverflowCheck = false;
    const plannerDays = Array.from(pendingDirectPlannerDays);
    pendingDirectPlannerDays.clear();
    const reportRows = Array.from(pendingDirectReportRows);
    pendingDirectReportRows.clear();

    if (isPreviewHiddenForUpdates() || typeof document === 'undefined') {
      reportRows.forEach(tr => {
        if (tr) delete tr._prevDirectRowH;
      });
      return;
    }

    const container = document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelector !== 'function') {
      reportRows.forEach(tr => {
        if (tr) delete tr._prevDirectRowH;
      });
      return;
    }

    let plannerOverflowFixed = false;
    let anyDirectZoomNeeded = false;
    if (plannerDays.length > 0 && appState && appState.planner) {
      const rowCount = appState.planner.rowCount || 6;
      if (!isPlainObject(cachedMeasuredHeights)) {
        cachedMeasuredHeights = {};
      }
      if (!isPlainObject(cachedMeasuredHeights[rowCount])) {
        cachedMeasuredHeights[rowCount] = {};
      }
      let needsPlannerOverflowFix = false;
      const changedDays = [];

      for (const dayKey of plannerDays) {
        let dayCache = plannerPreviewDayRowCache.get(dayKey);
        if (!dayCache || dayCache.container !== container || !dayCache.tr || dayCache.tr.isConnected === false) {
          const foundTr = container.querySelector(`.page-planner tbody tr[data-day="${dayKey}"]`);
          if (!foundTr) {
            plannerPreviewDayRowCache.delete(dayKey);
            needsPlannerOverflowFix = true;
            changedDays.push(dayKey);
            continue;
          }
          const foundPage = typeof foundTr.closest === 'function' ? foundTr.closest('.page-planner') : null;
          dayCache = {
            container,
            tr: foundTr,
            page: foundPage,
            tbody: foundPage && typeof foundPage.querySelector === 'function' ? foundPage.querySelector('tbody') : null,
            tableWrapper: foundPage && typeof foundPage.querySelector === 'function' ? foundPage.querySelector('.planner-table-wrapper') : null,
          };
          plannerPreviewDayRowCache.set(dayKey, dayCache);
        }
        const { tr, page, tbody, tableWrapper } = dayCache;
        const rawOffsetH = tr.offsetHeight || 0;
        const minRowFloor = rowCount >= 10 ? 80 : 88;
        const domH = rawOffsetH > 0 ? Math.max(minRowFloor, Math.ceil(rawOffsetH)) : 0;
        const oldEntry = cachedMeasuredHeights[rowCount][dayKey];
        const oldH = (isPlainObject(oldEntry) && typeof oldEntry.height === 'number' && Number.isFinite(oldEntry.height))
          ? oldEntry.height
          : (typeof oldEntry === 'number' && Number.isFinite(oldEntry) ? oldEntry : 0);
        const heightChanged = domH <= 0 || oldH <= 0 || Math.abs(domH - oldH) >= 2;

        let pageOverflowing = false;
        if (page) {
          const tbodyH = tbody ? Math.max(tbody.offsetHeight || 0, tbody.scrollHeight || 0) : 0;
          const tableWrapperH = tableWrapper ? Math.max(tableWrapper.offsetHeight || 0, tableWrapper.scrollHeight || 0) : 0;
          pageOverflowing = page.scrollHeight > 797 || tbodyH > 684 || tableWrapperH > 720;
        }

        if (pageOverflowing || heightChanged) {
          const hasSiblingPlannerPage = Boolean(
            page && (
              (page.previousElementSibling && page.previousElementSibling.classList && page.previousElementSibling.classList.contains('page-planner')) ||
              (page.nextElementSibling && page.nextElementSibling.classList && page.nextElementSibling.classList.contains('page-planner'))
            )
          );
          if (page && !pageOverflowing && !hasSiblingPlannerPage && domH > 0) {
            cachedMeasuredHeights[rowCount][dayKey] = {
              sig: getDayContentSignature(dayKey, appState.planner),
              height: domH,
            };
            schedulePersistMeasuredHeights();
          } else {
            needsPlannerOverflowFix = true;
            changedDays.push(dayKey);
          }
        } else {
          cachedMeasuredHeights[rowCount][dayKey] = {
            sig: getDayContentSignature(dayKey, appState.planner),
            height: oldH,
          };
        }
      }

      if (needsPlannerOverflowFix) {
        changedDays.forEach(dKey => {
          if (cachedMeasuredHeights[rowCount]) {
            delete cachedMeasuredHeights[rowCount][dKey];
          }
        });
        resetPlannerBudgets();
        if (checkAndFixPlannerDomOverflow(0, null, null, true)) {
          anyDirectZoomNeeded = true;
        }
        plannerOverflowFixed = true;
      }
    }

    if (checkPlannerHeader && !plannerOverflowFixed && appState && appState.planner) {
      const plannerPages = container.querySelectorAll('.page-planner');
      let needsHeaderFix = false;
      for (let i = 0; i < plannerPages.length; i++) {
        const page = plannerPages[i];
        if (!page || page.offsetHeight === 0) continue;
        const tableWrapper = page.querySelector('.planner-table-wrapper');
        const tbody = page.querySelector('tbody');
        const tbodyH = tbody ? Math.max(tbody.offsetHeight || 0, tbody.scrollHeight || 0) : 0;
        const tableWrapperH = tableWrapper ? Math.max(tableWrapper.offsetHeight || 0, tableWrapper.scrollHeight || 0) : 0;
        if (page.scrollHeight > 797 || tbodyH > 684 || tableWrapperH > 720) {
          needsHeaderFix = true;
          break;
        }
        if (i === 0 && lastMeasuredPlannerHeaderH > 0 && tableWrapper && tableWrapper.previousElementSibling) {
          const headerH = tableWrapper.previousElementSibling.offsetHeight || 0;
          if (headerH > 0 && headerH < lastMeasuredPlannerHeaderH - 4) {
            needsHeaderFix = true;
            break;
          }
        }
      }
      if (needsHeaderFix) {
        resetPlannerBudgets();
        if (checkAndFixPlannerDomOverflow(0, null, null, true)) {
          anyDirectZoomNeeded = true;
        }
      }
    }

    if (checkStudentOverflow && appState && appState.student) {
      const studentPage = container.querySelector('.page-student');
      if (!studentPage || (studentPage.offsetHeight > 0 && studentPage.scrollHeight > 797)) {
        resetStudentBudgets();
        if (checkAndFixStudentDomOverflow(0, null, true)) {
          anyDirectZoomNeeded = true;
        }
        updateDossierNotesCounter();
      } else if (studentPage.offsetHeight > 0) {
        verifiedOverflowSections.student = true;
      }
    }

    if (reportRows.length > 0) {
      let needsReportRepatch = false;
      for (const tr of reportRows) {
        if (!tr) continue;
        const prevH = tr._prevDirectRowH;
        delete tr._prevDirectRowH;
        if (!tr.isConnected) {
          needsReportRepatch = true;
          continue;
        }
        const nextH = tr.offsetHeight || 0;
        if (nextH > 0) tr._knownRowH = nextH;
        const page = tr.closest('.page-report');
        const pageOverflowing = Boolean(page && page.scrollHeight > 797);
        const heightChanged = (typeof prevH !== 'number') || nextH <= 0 || Math.abs(nextH - prevH) >= 2;
        if (pageOverflowing || nextH <= 0) {
          needsReportRepatch = true;
        } else if (heightChanged) {
          const hasSiblingReportPage = Boolean(
            page && (
              (page.previousElementSibling && page.previousElementSibling.classList && page.previousElementSibling.classList.contains('page-report')) ||
              (page.nextElementSibling && page.nextElementSibling.classList && page.nextElementSibling.classList.contains('page-report'))
            )
          );
          if (!page || hasSiblingReportPage) {
            needsReportRepatch = true;
          }
        }
      }
      if (needsReportRepatch) {
        resetReportBudgets();
        patchPreviewPage('report');
        anyDirectZoomNeeded = false;
      } else {
        verifiedOverflowSections.report = true;
      }
    }
    if (anyDirectZoomNeeded) {
      setZoom(currentZoom);
    }
  }

  function scheduleDirectOverflowCheck() {
    const queueRaf = () => {
      if (directOverflowRafId) return;
      if (typeof requestAnimationFrame === 'function') {
        directOverflowRafId = requestAnimationFrame(runPendingDirectOverflowChecks);
      } else {
        directOverflowRafId = setTimeout(runPendingDirectOverflowChecks, 16);
      }
    };

    const now = Date.now();
    if (!directOverflowBurstDeadline) {
      directOverflowBurstDeadline = now + DIRECT_OVERFLOW_THROTTLE_MS;
    }
    const remaining = Math.max(0, directOverflowBurstDeadline - now);
    if (remaining === 0) {
      if (directOverflowTimer) {
        clearTimeout(directOverflowTimer);
        directOverflowTimer = null;
      }
      directOverflowBurstDeadline = 0;
      queueRaf();
      return;
    }
    if (directOverflowTimer) {
      clearTimeout(directOverflowTimer);
    }
    directOverflowTimer = setTimeout(() => {
      directOverflowTimer = null;
      directOverflowBurstDeadline = 0;
      queueRaf();
    }, remaining);
  }

  function flushScheduledPagePatches() {
    if (pendingStudentNotesDirectPatch) {
      runPendingStudentNotesDirectPatch();
    }
    const hadDirectChecks = pendingPlannerHeaderOverflowCheck || pendingDirectStudentOverflowCheck || pendingDirectPlannerDays.size > 0 || pendingDirectReportRows.size > 0;
    if (hadDirectChecks) {
      if (directOverflowTimer) {
        clearTimeout(directOverflowTimer);
        directOverflowTimer = null;
      }
      directOverflowBurstDeadline = 0;
      if (directOverflowRafId) {
        if (typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(directOverflowRafId);
        } else {
          clearTimeout(directOverflowRafId);
        }
        directOverflowRafId = null;
      }
      runPendingDirectOverflowChecks();
    }
    cancelScheduledPagePatch();
    if (pendingPatchPages.size === 0) return;
    const pagesToPatch = Array.from(pendingPatchPages);
    pendingPatchPages.clear();
    for (const key of pagesToPatch) {
      patchPreviewPage(key);
    }
  }

  const PREVIEW_META_FIELD_PAGES = Object.freeze({
    academicYear: Object.freeze(['cover']),
    fullName: Object.freeze(['student', 'cover', 'planner', 'report']),
    schoolName: Object.freeze(['student', 'cover']),
    weeksPassed: Object.freeze(['student', 'cover', 'report']),
    phone: Object.freeze(['student']),
    supervisorCounselor: Object.freeze(['student']),
    counselorName: Object.freeze(['student', 'cover', 'planner']),
    exams: Object.freeze(['student']),
    timeframe: Object.freeze(['student', 'cover', 'planner']),
  });

  function patchPreviewMetadataFieldDirect(prop) {
    if (isPreviewHiddenForUpdates() || typeof document === 'undefined' || !appState) return false;
    const affectedPages = PREVIEW_META_FIELD_PAGES[prop];
    if (!affectedPages) return false;
    for (let i = 0; i < affectedPages.length; i++) {
      if (pendingPatchPages.has(affectedPages[i])) return false;
    }
    const container = document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelectorAll !== 'function') return false;
    let cachedMeta = previewMetaNodesCache.get(prop);
    let nodes = null;
    if (
      cachedMeta &&
      cachedMeta.container === container &&
      cachedMeta.nodes.length > 0 &&
      cachedMeta.nodes[0].isConnected !== false
    ) {
      nodes = cachedMeta.nodes;
    } else {
      const found = container.querySelectorAll(`[data-preview-field="${prop}"]`);
      if (!found || found.length === 0) return false;
      nodes = Array.from(found);
      previewMetaNodesCache.set(prop, { container, nodes });
    }

    const student = appState.student || {};
    let rawForTitle = '';
    let formattedValue = '';

    switch (prop) {
      case 'academicYear':
        formattedValue = toPersianDigits((appState.meta && appState.meta.academicYear) || '');
        rawForTitle = formattedValue;
        break;
      case 'fullName':
        rawForTitle = getStudentFullName(student);
        formattedValue = rawForTitle;
        break;
      case 'schoolName':
        formattedValue = student.schoolName ? toPersianDigits(student.schoolName) : '';
        rawForTitle = formattedValue;
        break;
      case 'weeksPassed':
        formattedValue = formatWeekDisplay(student.weeksPassed);
        rawForTitle = formattedValue;
        break;
      case 'phone':
        formattedValue = student.phone ? toPersianDigits(student.phone) : '';
        rawForTitle = formattedValue;
        break;
      case 'supervisorCounselor':
        rawForTitle = student.supervisorCounselor || '';
        formattedValue = rawForTitle;
        break;
      case 'counselorName':
        rawForTitle = student.counselorName || '';
        formattedValue = rawForTitle;
        break;
      case 'exams':
        formattedValue = student.exams ? toPersianDigits(student.exams) : '';
        rawForTitle = formattedValue;
        break;
      case 'timeframe':
        formattedValue = toPersianDigits(student.timeframe || '');
        rawForTitle = formattedValue;
        break;
      default:
        return false;
    }

    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      const fallback = prop === 'academicYear'
        ? ''
        : (el.hasAttribute('data-preview-fallback') ? (el.getAttribute('data-preview-fallback') || '') : '-');
      const displayText = formattedValue || fallback;
      if (el.textContent !== displayText) {
        el.textContent = displayText;
      }
      const titleMode = el.getAttribute('data-preview-title');
      if (titleMode === 'raw') {
        if (el.getAttribute('title') !== rawForTitle) el.setAttribute('title', rawForTitle);
      } else if (titleMode === 'display') {
        if (el.getAttribute('title') !== displayText) el.setAttribute('title', displayText);
      }
    }

    if (prop === 'fullName' || prop === 'counselorName' || prop === 'timeframe') {
      verifiedOverflowSections.planner = false;
      pendingPlannerHeaderOverflowCheck = true;
      scheduleDirectOverflowCheck();
    }
    return true;
  }

  function patchStudentNotesDirect() {
    if (isPreviewHiddenForUpdates() || typeof document === 'undefined' || !appState || !appState.student) return false;
    if (pendingPatchPages.has('student')) return false;
    const container = document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelectorAll !== 'function') return false;
    const existingPages = container.querySelectorAll('.page-student');
    if (!existingPages || existingPages.length !== 1) return false;
    const pageEl = existingPages[0];
    const gridWrap = pageEl && typeof pageEl.querySelector === 'function'
      ? pageEl.querySelector('[data-student-notes-grid="0"]')
      : null;
    if (!gridWrap) return false;

    const notesText = appState.student.extraNotes || '';
    const pages = partitionStudentNotes(notesText, (pageIdx) => getStudentPageBudget(pageIdx));
    if (pages.length !== 1) return false;

    const themeName = normalizeThemeName(appState.meta && appState.meta.theme);
    const pageNotes = pages[0] || [];
    lastStudentNotesPartitionStats = {
      text: notesText,
      budgetVersion: studentBudgetVersion,
      pageCount: 1,
      totalRenderedCards: pageNotes.length,
    };
    gridWrap.innerHTML = renderStrategicNotesGrid(pageNotes, false, themeName, 0);
    updateDossierNotesCounter();
    verifiedOverflowSections.student = false;
    pendingDirectStudentOverflowCheck = true;
    scheduleDirectOverflowCheck();
    return true;
  }

  function patchCoverQuoteDirect(field) {
    if (isPreviewHiddenForUpdates() || typeof document === 'undefined' || !appState) return false;
    if (pendingPatchPages.has('cover')) return false;
    const container = document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelector !== 'function') return false;
    const activeQuote = typeof getActiveCoverQuote === 'function' ? getActiveCoverQuote(appState) : null;
    if (!activeQuote) return false;

    if (field === 'coverQuote') {
      const blockquoteEl = container.querySelector('.page-cover [data-preview-field="coverQuote"]');
      if (!blockquoteEl) return false;
      const wasShort = blockquoteEl.getAttribute('data-quote-short') === '1';
      if (wasShort !== activeQuote.isShort) return false;
      blockquoteEl.innerHTML = renderCoverQuoteLinesHtml(activeQuote.lines);
      return true;
    }

    if (field === 'coverQuoteAuthor') {
      if (!activeQuote.author) return false;
      const authorEl = container.querySelector('.page-cover [data-preview-field="coverQuoteAuthor"]');
      if (!authorEl) return false;
      const nextAuthor = toPersianDigits(activeQuote.author);
      if (authorEl.textContent !== nextAuthor) {
        authorEl.textContent = nextAuthor;
      }
      return true;
    }

    return false;
  }

  function patchPlannerPreviewCellDirect(dayKey, rowIdx, field, rawValue) {
    if (isPreviewHiddenForUpdates() || typeof document === 'undefined') return false;
    if (isPlannerCellSpecial(appState?.planner?.blocks?.[rowIdx]?.[dayKey])) return false;
    const container = document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelector !== 'function') return false;

    const cacheKey = `${dayKey}:${rowIdx}`;
    let entry = plannerPreviewCellCache.get(cacheKey);
    if (!entry || entry.container !== container || !entry.td || entry.td.isConnected === false) {
      if (entry && entry.td && entry.td.isConnected === false) {
        plannerPreviewDayRowCache.delete(dayKey);
      }
      let dayCache = plannerPreviewDayRowCache.get(dayKey);
      let tr = (dayCache && dayCache.container === container && dayCache.tr && dayCache.tr.isConnected !== false)
        ? dayCache.tr
        : null;
      let td = tr ? tr.querySelector(`td[data-row="${rowIdx}"]`) : null;
      if (!tr || !td || td.isConnected === false) {
        plannerPreviewDayRowCache.delete(dayKey);
        tr = container.querySelector(`.page-planner tbody tr[data-day="${dayKey}"]`);
        if (!tr) return false;
        const foundPage = typeof tr.closest === 'function' ? tr.closest('.page-planner') : null;
        plannerPreviewDayRowCache.set(dayKey, {
          container,
          tr,
          page: foundPage,
          tbody: foundPage && typeof foundPage.querySelector === 'function' ? foundPage.querySelector('tbody') : null,
          tableWrapper: foundPage && typeof foundPage.querySelector === 'function' ? foundPage.querySelector('.planner-table-wrapper') : null,
        });
        td = tr.querySelector(`td[data-row="${rowIdx}"]`);
      }
      if (!td || td.hasAttribute('data-rest-span')) return false;
      const testBar = td.querySelector('.planner-test-bar');
      const testBadge = (testBar && typeof testBar.querySelector === 'function')
        ? testBar.querySelector('.planner-test-badge[title]')
        : null;
      entry = {
        container,
        tr,
        td,
        topicText: td.querySelector('.planner-topic-text'),
        topicInner: td.querySelector('.planner-topic-inner'),
        testBar,
        testBadge,
        testInner: testBadge ? testBadge.firstElementChild : null,
      };
      plannerPreviewCellCache.set(cacheKey, entry);
    }
    const { td } = entry;
    if (td.hasAttribute('data-rest-span')) {
      plannerPreviewCellCache.delete(cacheKey);
      return false;
    }

    const rawStr = (rawValue !== undefined && rawValue !== null) ? String(rawValue) : '';
    const hasHl = hasHighlightMarkup(rawStr);
    const plainVal = hasHl ? stripHighlightMarkup(rawStr) : rawStr;
    const hasContent = plainVal.trim() !== '';
    const isPlainSingleLine = !hasHl && rawStr.indexOf('\n') === -1 && rawStr.indexOf('\r') === -1;
    let updated = false;

    if (field === 'topic') {
      const topicText = entry.topicText || td.querySelector('.planner-topic-text');
      const topicInner = entry.topicInner || td.querySelector('.planner-topic-inner');
      const persianPlain = plainVal ? toPersianDigits(plainVal) : '';
      if (topicText) {
        if (topicText.getAttribute('title') !== persianPlain) {
          topicText.setAttribute('title', persianPlain);
        }
      }
      if (topicInner) {
        if (!hasContent) {
          topicInner.innerHTML = '<span class="text-slate-300 font-normal text-[10px]">-</span>';
        } else if (isPlainSingleLine) {
          topicInner.textContent = persianPlain;
        } else {
          topicInner.innerHTML = renderPreviewHighlightedHtml(rawStr);
        }
        updated = true;
      }
    } else if (field === 'tests') {
      const testBar = entry.testBar || td.querySelector('.planner-test-bar');
      if (testBar) {
        let existingBadge = (hasContent && entry.testBadge && entry.testBadge.isConnected !== false)
          ? entry.testBadge
          : (hasContent && typeof testBar.querySelector === 'function' ? testBar.querySelector('.planner-test-badge[title]') : null);
        let existingInner = (existingBadge && existingBadge === entry.testBadge && entry.testInner && entry.testInner.isConnected !== false)
          ? entry.testInner
          : (existingBadge ? existingBadge.firstElementChild : null);
        if (hasContent && existingBadge && existingInner) {
          entry.testBadge = existingBadge;
          entry.testInner = existingInner;
          const persianPlain = toPersianDigits(plainVal);
          if (existingBadge.getAttribute('title') !== persianPlain) {
            existingBadge.setAttribute('title', persianPlain);
          }
          if (isPlainSingleLine) {
            existingInner.textContent = persianPlain;
          } else {
            existingInner.innerHTML = renderPreviewHighlightedHtml(rawStr);
          }
          updated = true;
        } else {
          const rowCount = (appState && appState.planner && appState.planner.rowCount) || 6;
          const hasNightRoutine = Boolean(appState && appState.planner && appState.planner.hasNightRoutine);
          const isNight = Boolean(hasNightRoutine && rowIdx === rowCount - 1);
          const themeName = normalizeThemeName(appState && appState.meta && appState.meta.theme);
          const cfg = getThemeConfig(themeName);
          const theme = getDayTheme(dayKey, themeName);
          const testFontSizeClass = rowCount <= 5
            ? 'text-[12px]'
            : rowCount <= 7
              ? 'text-[11px]'
              : rowCount <= 9
                ? 'text-[10.5px]'
                : rowCount === 10
                  ? 'text-[9.5px]'
                  : 'text-[9px]';
          const testBadgeClass = (isNight && hasContent)
            ? cfg.plannerNightTestBadge
            : (hasContent ? `border ${theme.testBadge} font-bold` : '');
          if (hasContent) {
            const persianPlain = toPersianDigits(plainVal);
            const escapedTitle = sanitizeHtml(persianPlain);
            const innerHtml = isPlainSingleLine ? escapedTitle : renderPreviewHighlightedHtml(rawStr);
            testBar.innerHTML = `<span class="planner-test-badge ${testBadgeClass} px-1.5 py-0.5 rounded w-full ${testFontSizeClass} shadow-2xs" title="${escapedTitle}"><span class="w-full text-center">${innerHtml}</span></span>`;
            const newBadge = typeof testBar.querySelector === 'function' ? testBar.querySelector('.planner-test-badge[title]') : null;
            entry.testBadge = newBadge;
            entry.testInner = newBadge ? newBadge.firstElementChild : null;
          } else {
            testBar.innerHTML = `<span class="planner-test-badge text-slate-300 font-bold w-full ${testFontSizeClass}">-</span>`;
            entry.testBadge = null;
            entry.testInner = null;
          }
          updated = true;
        }
      }
    }

    if (updated) {
      verifiedOverflowSections.planner = false;
      pendingDirectPlannerDays.add(dayKey);
      scheduleDirectOverflowCheck();
    }
    return updated;
  }

  function patchReportPreviewCellDirect(streamKey, gradeKey, subjectId, rowKey, rawValue) {
    if (isPreviewHiddenForUpdates() || typeof document === 'undefined') return false;
    const container = document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelector !== 'function') return false;
    const cacheKey = `${gradeKey}:${subjectId}:${rowKey}`;
    let cached = reportPreviewCellCache.get(cacheKey);
    if (!cached || cached.container !== container || !cached.td || cached.td.isConnected === false) {
      const foundTd = container.querySelector(`.page-report td[data-grade="${gradeKey}"][data-subject="${subjectId}"][data-row="${rowKey}"]`);
      if (!foundTd) return false;
      cached = { container, td: foundTd, tr: foundTd.closest('tr') };
      reportPreviewCellCache.set(cacheKey, cached);
    }
    const { td, tr } = cached;
    if (tr && tr._prevDirectRowH === undefined) {
      tr._prevDirectRowH = (typeof tr._knownRowH === 'number' && tr._knownRowH > 0)
        ? tr._knownRowH
        : (tr.offsetHeight || 0);
    }

    const themeName = normalizeThemeName(appState && appState.meta && appState.meta.theme);
    const rawStr = (rawValue !== undefined && rawValue !== null) ? String(rawValue) : '';
    const hasHl = hasHighlightMarkup(rawStr);
    const plainVal = hasHl ? stripHighlightMarkup(rawStr) : rawStr;
    const hasVal = plainVal.trim() !== '';

    if (cached.lastHasVal !== hasVal || cached.lastTheme !== themeName) {
      const cfg = getThemeConfig(themeName);
      let nextClassName = '';
      if (gradeKey === 'farhangian') {
        nextClassName = `py-2 px-1 text-center break-words whitespace-normal align-middle ${hasVal ? 'font-bold ' + cfg.humanitiesFarhangianCellActive + ' text-[11.5px]' : 'text-slate-300 font-normal'}`;
      } else {
        const streamCfg = REPORT_STREAM_CONFIGS[streamKey];
        if (!streamCfg) return false;
        const gradeCfg = (streamCfg.grades && (streamCfg.grades[gradeKey] || streamCfg.grades[streamCfg.defaultActiveGrade])) || {};
        const slot = STREAM_PREVIEW_STYLE_SLOTS[gradeCfg.styleSlot || 'g10'] || STREAM_PREVIEW_STYLE_SLOTS.g10;
        const statusCell = cfg[slot.statusCell];
        const colWidth = gradeCfg.previewColWidth || 'w-[10%]';
        const cellPadCls = streamCfg.previewCellPaddingClass || 'py-1.5 px-1';
        const cellValTextCls = streamCfg.previewCellValTextClass || 'text-[11.5px]';
        const cellCls = hasVal ? ('font-bold ' + statusCell + ' ' + cfg.reportActiveCellBg + ' ' + cellValTextCls) : 'text-slate-300 font-normal';
        nextClassName = `${cellPadCls} ${colWidth} text-center break-words whitespace-normal align-middle ${cellCls}`;
      }
      if (td.className !== nextClassName) {
        td.className = nextClassName;
      }
      cached.lastHasVal = hasVal;
      cached.lastTheme = themeName;
    }

    if (!hasVal) {
      td.textContent = '-';
    } else if (!hasHl && rawStr.indexOf('\n') === -1 && rawStr.indexOf('\r') === -1) {
      td.textContent = toPersianDigits(rawStr);
    } else {
      td.innerHTML = renderPreviewHighlightedHtml(rawStr);
    }
    if (tr) {
      verifiedOverflowSections.report = false;
      pendingDirectReportRows.add(tr);
      scheduleDirectOverflowCheck();
    }
    return true;
  }

  function patchTableRowCellByIdDirect(rowAttr, rowId, field, rawValue, { convertNewlines = true } = {}) {
    if (isPreviewHiddenForUpdates() || typeof document === 'undefined' || pendingPatchPages.has('report')) return false;
    const container = document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelectorAll !== 'function') return false;
    const idStr = String(rowId ?? '');
    const cacheKey = `${rowAttr}:${idStr}:${field}`;
    let cached = tableRowCellCache.get(cacheKey);
    if (!cached || cached.container !== container || !cached.td || cached.td.isConnected === false || !cached.tr || cached.tr.isConnected === false) {
      const rows = container.querySelectorAll(`.page-report tr[${rowAttr}]`);
      let targetRow = null;
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].getAttribute(rowAttr) === idStr) {
          targetRow = rows[i];
          break;
        }
      }
      if (!targetRow || typeof targetRow.querySelector !== 'function') return false;
      const foundTd = targetRow.querySelector(`td[data-field="${field}"]`);
      if (!foundTd) return false;
      cached = { container, tr: targetRow, td: foundTd };
      tableRowCellCache.set(cacheKey, cached);
    }
    const { tr: targetRow, td } = cached;

    if (targetRow._prevDirectRowH === undefined) {
      targetRow._prevDirectRowH = (typeof targetRow._knownRowH === 'number' && targetRow._knownRowH > 0)
        ? targetRow._knownRowH
        : (targetRow.offsetHeight || 0);
    }

    const valStr = (rawValue !== undefined && rawValue !== null) ? String(rawValue) : '';
    const hasHl = hasHighlightMarkup(valStr);
    const plainVal = hasHl ? stripHighlightMarkup(valStr) : valStr;
    const hasVal = plainVal.trim() !== '';
    if (!hasVal) {
      td.textContent = '-';
    } else if (!hasHl && (!convertNewlines || (valStr.indexOf('\n') === -1 && valStr.indexOf('\r') === -1))) {
      td.textContent = toPersianDigits(valStr);
    } else {
      td.innerHTML = renderPreviewHighlightedHtml(valStr, { convertNewlines });
    }

    verifiedOverflowSections.report = false;
    pendingDirectReportRows.add(targetRow);
    scheduleDirectOverflowCheck();
    return true;
  }

  function patchVideoClassPreviewCellDirect(videoClassId, field, rawValue) {
    return patchTableRowCellByIdDirect('data-video-class-id', videoClassId, field, rawValue, { convertNewlines: true });
  }

  function patchGeneralBookPreviewCellDirect(bookId, field, rawValue) {
    return patchTableRowCellByIdDirect('data-book-id', bookId, field, rawValue, { convertNewlines: false });
  }

