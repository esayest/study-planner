  // ===============================================================
  // ۶. رندر پیش‌نمایش ۴ صفحه A4
  // ===============================================================
  function getDayContentSignature(dKey, planner) {
    if (!planner || !planner.blocks) return '';
    const parts = [];
    const count = planner.rowCount || 6;
    let hasYaldaOnDay = false;
    let hasRestOnDay = false;
    for (let r = 0; r < count; r++) {
      const item = (planner.blocks[r] && planner.blocks[r][dKey]) || {};
      const specialType = getPlannerCellSpecialType(item);
      if (specialType === 'yalda') {
        hasYaldaOnDay = true;
        parts.push('Y');
      } else if (specialType === 'rest') {
        hasRestOnDay = true;
        parts.push('R');
      } else {
        const topicStr = (item.topic !== undefined && item.topic !== null) ? String(item.topic) : '';
        const testsStr = (item.tests !== undefined && item.tests !== null) ? String(item.tests) : '';
        parts.push(`${topicStr}\x00${testsStr}`);
      }
    }
    const yaldaMeta = hasYaldaOnDay
      ? `|Y:${planner.yaldaTitle ?? ''}\x00${planner.yaldaSubtitle ?? ''}`
      : '';
    const restMeta = hasRestOnDay
      ? `|R:${planner.restTitle ?? ''}\x00${planner.restSubtitle ?? ''}`
      : '';
    return `${count}|${planner.hasNightRoutine ? 1 : 0}|${parts.join('\x01')}${yaldaMeta}${restMeta}`;
  }

  let isAdjustingPlannerDom = false;
  let measuredPlannerBodyBudget = 684;
  let lastMeasuredPlannerHeaderH = 0;
  let persistMeasuredHeightsTimer = null;

  function cancelPendingMeasuredHeightsSave() {
    if (persistMeasuredHeightsTimer) {
      clearTimeout(persistMeasuredHeightsTimer);
      persistMeasuredHeightsTimer = null;
    }
  }

  function schedulePersistMeasuredHeights(delay = 600) {
    if (persistMeasuredHeightsTimer) {
      clearTimeout(persistMeasuredHeightsTimer);
    }
    persistMeasuredHeightsTimer = setTimeout(() => {
      persistMeasuredHeightsTimer = null;
      try {
        localStorage.setItem(STORAGE_KEY_MEASURED_HEIGHTS, JSON.stringify(cachedMeasuredHeights));
      } catch (e) {}
    }, delay);
  }

  const verifiedOverflowSections = {
    planner: false,
    student: false,
    report: false,
  };

  function invalidateOverflowVerification(section = null) {
    if (!section) {
      verifiedOverflowSections.planner = false;
      verifiedOverflowSections.student = false;
      verifiedOverflowSections.report = false;
      return;
    }
    if (Object.prototype.hasOwnProperty.call(verifiedOverflowSections, section)) {
      verifiedOverflowSections[section] = false;
    }
  }

  function resetPlannerBudgets() {
    cancelPendingMeasuredHeightsSave();
    measuredPlannerBodyBudget = 684;
    lastMeasuredPlannerHeaderH = 0;
    verifiedOverflowSections.planner = false;
  }
  function checkAndFixPlannerDomOverflow(pass = 0, accumulatedSplits = null, budgetOverride = null, skipZoom = false) {
    if (isAdjustingPlannerDom) return false;
    if (typeof document === 'undefined') return false;
    const container = document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelectorAll !== 'function') return false;

    const plannerPages = Array.from(container.querySelectorAll('.page-planner'));
    if (!plannerPages.length) return false;

    // در صورتی که پنل پیش‌نمایش در صفحه مخفی باشد (مثلاً نمای ویرایشگر در موبایل)، اندازه‌گیری متوقف می‌شود
    const previewWrapper = document.getElementById('preview-panel-wrapper');
    if (previewWrapper && (previewWrapper.offsetParent === null || previewWrapper.style.display === 'none')) {
      return false;
    }
    if (plannerPages[0].offsetHeight === 0) return false;

    if (pass === 0 && typeof budgetOverride !== 'number') {
      const firstWrapper = plannerPages[0].querySelector('.planner-table-wrapper');
      const firstHeader = firstWrapper && firstWrapper.previousElementSibling;
      const firstHeaderH = firstHeader ? (firstHeader.offsetHeight || 0) : 0;
      if (firstHeaderH > 0 && lastMeasuredPlannerHeaderH > 0 && firstHeaderH < lastMeasuredPlannerHeaderH - 4) {
        measuredPlannerBodyBudget = 684;
        lastMeasuredPlannerHeaderH = firstHeaderH;
      }
    }

    const rowCount = (appState.planner && appState.planner.rowCount) || 6;
    if (!isPlainObject(cachedMeasuredHeights)) {
      cachedMeasuredHeights = {};
    }
    if (!isPlainObject(cachedMeasuredHeights[rowCount])) {
      cachedMeasuredHeights[rowCount] = {};
    }

    let effectiveBodyBudget = (typeof budgetOverride === 'number' && budgetOverride > 0)
      ? budgetOverride
      : measuredPlannerBodyBudget;
    let anyMeasurementChanged = false;
    let anyOverflowDetected = false;
    const splitBeforeDays = new Set(accumulatedSplits || []);
    const overflowingPagesInfo = [];

    const pageRowsByPage = new Array(plannerPages.length);

    // ۱. اندازه‌گیری دقیق ارتفاع تمام سطرها مستقیماً بر اساس رندر واقعی مرورگر و ثبت در کش (بدون حدس و دستکاری با perRowInc)
    plannerPages.forEach((page, pageIndex) => {
      const pageRows = Array.from(page.querySelectorAll('tbody tr[data-day]'));
      pageRowsByPage[pageIndex] = pageRows;
      for (let i = 0; i < pageRows.length; i++) {
        const tr = pageRows[i];
        const dKey = tr.getAttribute('data-day');
        const rawOffsetH = tr.offsetHeight || 0;
        // اگر سطر هنوز رندر نشده باشد (ارتفاع ۰)، از ثبت مقدار نامعتبر خودداری می‌شود
        if (rawOffsetH <= 0) continue;

        const minRowFloor = rowCount >= 10 ? 80 : 88;
        const domH = Math.max(minRowFloor, Math.ceil(rawOffsetH));
        if (dKey && domH > 0) {
          const sig = getDayContentSignature(dKey, appState.planner);
          const oldEntry = cachedMeasuredHeights[rowCount][dKey];
          const oldH = (isPlainObject(oldEntry) && typeof oldEntry.height === 'number' && Number.isFinite(oldEntry.height))
            ? oldEntry.height
            : (typeof oldEntry === 'number' && Number.isFinite(oldEntry) ? oldEntry : 0);
          const oldSig = isPlainObject(oldEntry) ? oldEntry.sig : null;
          if (oldSig !== sig || Math.abs(domH - oldH) >= 2) {
            cachedMeasuredHeights[rowCount][dKey] = { sig, height: domH };
            anyMeasurementChanged = true;
          }
        }
      }

      // بررسی سرریز صفحه چندسطری: در صورتی که صفحه بیش از ۱ سطر داشته باشد و سرریز رخ دهد، سطر آخر به صفحه بعد منتقل می‌شود
      if (pageRows.length > 1) {
        const tbody = page.querySelector('tbody');
        const tbodyH = tbody ? Math.max(tbody.offsetHeight || 0, tbody.scrollHeight || 0) : 0;
        const tableWrapper = page.querySelector('.planner-table-wrapper');
        const tableWrapperH = tableWrapper ? Math.max(tableWrapper.offsetHeight || 0, tableWrapper.scrollHeight || 0) : 0;

        if (page.scrollHeight > 797 || tbodyH > 684 || tableWrapperH > 720) {
          anyOverflowDetected = true;
          if (tbodyH > 0) {
            let tightenedBudget = effectiveBodyBudget;
            if (page.scrollHeight > 797) {
              tightenedBudget = Math.min(tightenedBudget, Math.max(200, tbodyH - (page.scrollHeight - 794) - 4));
            }
            if (tableWrapperH > 720) {
              tightenedBudget = Math.min(tightenedBudget, Math.max(200, tbodyH - (tableWrapperH - 720) - 4));
            }
            if (tbodyH > 684) {
              tightenedBudget = Math.min(tightenedBudget, 684);
            }
            effectiveBodyBudget = Math.max(200, tightenedBudget);
            measuredPlannerBodyBudget = Math.min(measuredPlannerBodyBudget, effectiveBodyBudget);
            const headerEl = tableWrapper && tableWrapper.previousElementSibling;
            const headerH = headerEl ? (headerEl.offsetHeight || 0) : 0;
            if (headerH > 0) {
              lastMeasuredPlannerHeaderH = Math.max(lastMeasuredPlannerHeaderH, headerH);
            }
          }
          const lastTr = pageRows[pageRows.length - 1];
          const lastDayKey = lastTr.getAttribute('data-day');
          if (lastDayKey) {
            overflowingPagesInfo.push({
              pageIndex,
              currentKeys: pageRows.map(tr => tr.getAttribute('data-day')).filter(Boolean),
              lastDayKey,
            });
          }
        }
      }
    });

    // ۲. بررسی بازگرداندن روز بعدی به صفحه جاری (Pull-Back) در صورت وجود فضای خالی واقعی در پایین صفحه
    let canPullBackAnyDay = false;
    const pullBackBudget = Math.min(676, effectiveBodyBudget - 8);
    if (!anyOverflowDetected && plannerPages.length > 1 && pullBackBudget > 0) {
      for (let i = 0; i < plannerPages.length - 1; i++) {
        const pCurrent = plannerPages[i];
        const nextRows = pageRowsByPage[i + 1];
        const nextFirstRow = nextRows && nextRows.length > 0 ? nextRows[0] : null;
        if (!nextFirstRow) continue;
        const nextDayKey = nextFirstRow.getAttribute('data-day');
        if (nextDayKey && splitBeforeDays.has(nextDayKey)) continue;
        const nextRowH = nextFirstRow.offsetHeight || 0;
        if (nextRowH <= 0) continue;

        const currentTbody = pCurrent.querySelector('tbody');
        const currentTbodyH = currentTbody ? currentTbody.offsetHeight : 0;
        if (currentTbodyH <= 0) continue;

        const currentRows = pageRowsByPage[i] || [];
        // سقف ارتفاع مفید سطرهای جدول بر اساس ظرفیت واقعی صفحه و حداکثر ۷ روز در هر صفحه
        if (currentRows.length < 7 && currentTbodyH + nextRowH <= pullBackBudget) {
          canPullBackAnyDay = true;
          break;
        }
      }
    }

    if (anyMeasurementChanged || anyOverflowDetected || splitBeforeDays.size > 0 || canPullBackAnyDay) {
      if (anyMeasurementChanged) {
        schedulePersistMeasuredHeights();
      }

      const startDayKey = (appState.planner && appState.planner.startDay) || 'sat';
      const dayCount = (appState.planner && appState.planner.dayCount) || 7;
      const orderedDays = getOrderedDays(startDayKey, dayCount);
      const hiddenDays = Array.isArray(appState.planner && appState.planner.hiddenDays) ? appState.planner.hiddenDays : [];
      const visibleDays = orderedDays.filter(d => !hiddenDays.includes(d.key));
      const daysToRender = visibleDays.length > 0 ? visibleDays : orderedDays;
      let partitions = partitionPlannerDays(
        daysToRender,
        appState.planner,
        rowCount,
        splitBeforeDays.size > 0 ? splitBeforeDays : null,
        effectiveBodyBudget
      );

      if (overflowingPagesInfo.length > 0) {
        let splitsChanged = false;
        const removeSplitsAfterKey = (boundaryKey) => {
          const boundaryIdx = daysToRender.findIndex(d => d.key === boundaryKey);
          if (boundaryIdx === -1) return;
          for (let k = boundaryIdx + 1; k < daysToRender.length; k++) {
            if (splitBeforeDays.delete(daysToRender[k].key)) {
              splitsChanged = true;
            }
          }
        };

        overflowingPagesInfo.forEach(info => {
          const newPageDays = partitions[info.pageIndex] || [];
          const newKeys = newPageDays.map(d => d.key);
          const didNotShedRow =
            newKeys.length >= info.currentKeys.length &&
            info.currentKeys.every((k, idx) => newKeys[idx] === k);
          if (didNotShedRow && info.lastDayKey && !splitBeforeDays.has(info.lastDayKey)) {
            removeSplitsAfterKey(info.lastDayKey);
            splitBeforeDays.add(info.lastDayKey);
            splitsChanged = true;
          } else if (!didNotShedRow && newKeys.length > 0) {
            removeSplitsAfterKey(newKeys[newKeys.length - 1]);
          }
        });
        if (splitsChanged) {
          partitions = partitionPlannerDays(
            daysToRender,
            appState.planner,
            rowCount,
            splitBeforeDays.size > 0 ? splitBeforeDays : null,
            effectiveBodyBudget
          );
        }
      }

      const currentDayDistribution = pageRowsByPage.map(rows =>
        rows.map(tr => tr.getAttribute('data-day')).join(',')
      ).join('|');
      const newDayDistribution = partitions.map(p => p.map(d => d.key).join(',')).join('|');

      if (currentDayDistribution !== newDayDistribution) {
        isAdjustingPlannerDom = true;
        try {
          const existingPages = Array.from(container.querySelectorAll('.page-planner'));
          if (existingPages.length > 0) {
            const newHtml = partitions.map((pageDays, pageIndex) => 
              renderSinglePlannerPageHtml(pageDays, pageIndex, partitions.length, appState)
            ).join('\n');
            const temp = document.createElement('div');
            temp.innerHTML = newHtml;
            const newPages = Array.from(temp.children);
            if (newPages.length > 0) {
              const firstExisting = existingPages[0];
              newPages.forEach(newPage => {
                container.insertBefore(newPage, firstExisting);
              });
              existingPages.forEach(el => el.remove());
              invalidatePreviewDomCache('planner');
            }
          }
        } finally {
          isAdjustingPlannerDom = false;
        }

        if (pass < 8) {
          checkAndFixPlannerDomOverflow(pass + 1, splitBeforeDays, effectiveBodyBudget, true);
        }
        verifiedOverflowSections.planner = true;
        if (pass === 0 && !skipZoom) {
          setZoom(currentZoom);
        }
        return true;
      }
    }
    verifiedOverflowSections.planner = true;
    return false;
  }

  // ===============================================================
  // رفع سرریز بر اساس DOM واقعی برای صفحه ۳ (نکات و پرونده دانش‌آموز)
  // ===============================================================
  let isAdjustingStudentDom = false;
  let defaultStudentFirstPageBudget = 430;
  let defaultStudentContinuationBudget = 580;
  let studentPageBudgets = {};
  let studentBudgetVersion = 0;

  function getStudentPageBudget(pageIndex) {
    if (studentPageBudgets[pageIndex] !== undefined) {
      return studentPageBudgets[pageIndex];
    }
    return pageIndex === 0 ? defaultStudentFirstPageBudget : defaultStudentContinuationBudget;
  }

  function setStudentPageBudget(pageIndex, value) {
    studentPageBudgets[pageIndex] = value;
    studentBudgetVersion++;
  }

  function resetStudentBudgets() {
    defaultStudentFirstPageBudget = 430;
    defaultStudentContinuationBudget = 580;
    studentPageBudgets = {};
    studentBudgetVersion++;
    verifiedOverflowSections.student = false;
  }

  function checkAndFixStudentDomOverflow(pass = 0, shrunkPages = null, skipZoom = false) {
    if (isAdjustingStudentDom) return false;
    if (typeof document === 'undefined') return false;
    const container = document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelectorAll !== 'function') return false;

    const studentPages = Array.from(container.querySelectorAll('.page-student'));
    if (!studentPages.length) return false;

    const previewWrapper = document.getElementById('preview-panel-wrapper');
    if (previewWrapper && (previewWrapper.offsetParent === null || previewWrapper.style.display === 'none')) {
      return false;
    }
    if (studentPages[0].offsetHeight === 0) return false;

    // مسیر سریع: صفحه ۳ تک‌صفحه‌ای بدون سرریز نیازی به پارتیشن‌بندی مجدد یادداشت‌ها ندارد
    if (studentPages.length === 1 && studentPages[0].scrollHeight <= 797) {
      verifiedOverflowSections.student = true;
      return false;
    }

    const pages = partitionStudentNotes((appState.student && appState.student.extraNotes) || '', (pIdx) => getStudentPageBudget(pIdx));
    const shrunkSet = new Set(shrunkPages || []);
    let anyBudgetChanged = false;

    // ۱. بررسی سرریز و کاهش بودجه بر اساس ارتفاع تخمینی واقعی صفحه (حتی در صورت دست‌کم‌گرفتن ارتفاع متن)
    for (let i = 0; i < studentPages.length; i++) {
      const page = studentPages[i];
      const pageNotes = pages[i] || [];
      const canSplitOrMove = pageNotes.length > 1 || (pageNotes.length === 1 && getVisibleTextLength(pageNotes[0]) > 40);
      // بررسی سرریز بر اساس DOM واقعی مرورگر (با حاشیه امن زیرپیکسل ۷۹۷ پیکسل برای A4 استاندارد)
      if (page.scrollHeight > 797 && canSplitOrMove) {
        const overflow = page.scrollHeight - 794;
        const currentBudget = getStudentPageBudget(i);
        const estHeight = estimatePageNotesHeight(pageNotes);
        const baseBudget = estHeight > 0 ? Math.min(currentBudget, estHeight) : currentBudget;
        const minBudget = 54;
        const nextBudget = Math.max(minBudget, baseBudget - Math.max(25, overflow + 15));
        if (nextBudget < currentBudget) {
          setStudentPageBudget(i, nextBudget);
          shrunkSet.add(i);
          anyBudgetChanged = true;
        }
      }
    }

    // ۲. بررسی بازگرداندن یادداشت‌ها به صفحه قبل (Pull-Back) با بررسی فضای خالی واقعی DOM برای جلوگیری از نوسان
    if (!anyBudgetChanged && studentPages.length > 1) {
      for (let i = 0; i < studentPages.length - 1; i++) {
        if (shrunkSet.has(i)) continue;
        const currentPageEl = studentPages[i];
        const nextPageEl = studentPages[i + 1];
        if (!currentPageEl || !nextPageEl || currentPageEl.scrollHeight > 794) continue;
        const nextNotes = pages[i + 1] || [];
        if (nextNotes.length === 0) continue;
        const candidateNote = nextNotes[0];
        const currentNotes = pages[i] || [];
        const combinedNotes = [...currentNotes, candidateNote];
        const combinedHeight = estimatePageNotesHeight(combinedNotes);
        const maxBudgetForPage = i === 0 ? defaultStudentFirstPageBudget : defaultStudentContinuationBudget;
        const currentBudget = getStudentPageBudget(i);

        const currentCards = Array.from(currentPageEl.querySelectorAll('.counselor-note-card'));
        const nextFirstCard = nextPageEl.querySelector('.counselor-note-card');
        const notesGrid = currentCards.length > 0 ? currentCards[0].parentElement : null;
        const notesViewport = notesGrid ? notesGrid.parentElement : null;
        if (notesViewport && notesGrid && nextFirstCard && notesViewport.clientHeight > 0) {
          const spareDomH = notesViewport.clientHeight - notesGrid.offsetHeight;
          const nextCardH = nextFirstCard.offsetHeight || 44;
          const lastCardH = currentCards.length > 0 ? (currentCards[currentCards.length - 1].offsetHeight || 0) : 0;
          const neededDomH = (currentCards.length % 2 === 1)
            ? Math.max(0, nextCardH - lastCardH)
            : (nextCardH + 10);
          if (spareDomH < neededDomH + 12) {
            continue;
          }
        }

        if (combinedHeight + 20 <= maxBudgetForPage && currentBudget < maxBudgetForPage) {
          const newBudget = Math.min(maxBudgetForPage, Math.max(currentBudget + 40, combinedHeight + 15));
          if (newBudget > currentBudget) {
            setStudentPageBudget(i, newBudget);
            anyBudgetChanged = true;
            break;
          }
        }
      }
    }

    if (anyBudgetChanged) {
      isAdjustingStudentDom = true;
      try {
        const existingPages = Array.from(container.querySelectorAll('.page-student'));
        if (existingPages.length > 0) {
          const newHtml = renderStudentPreviewPage(appState);
          const temp = document.createElement('div');
          temp.innerHTML = newHtml;
          const newPages = Array.from(temp.children);
          if (newPages.length > 0) {
            const firstExisting = existingPages[0];
            newPages.forEach(newPage => {
              container.insertBefore(newPage, firstExisting);
            });
            existingPages.forEach(el => el.remove());
            invalidatePreviewDomCache('student');
          }
        }
      } finally {
        isAdjustingStudentDom = false;
      }

      if (pass < 8) {
        checkAndFixStudentDomOverflow(pass + 1, shrunkSet, true);
      }
      verifiedOverflowSections.student = true;
      if (pass === 0 && !skipZoom) {
        setZoom(currentZoom);
      }
      updateDossierNotesCounter();
      return true;
    }
    verifiedOverflowSections.student = true;
    return false;
  }

  // ===============================================================
  // رفع سرریز بر اساس DOM واقعی برای صفحه ۴ (کارنامه انسانی و عمومی)
  // ===============================================================
  let isAdjustingReportDom = false;
  let defaultHumanitiesPageBudget = 640;
  let defaultGeneralReportBodyBudget = 650;
  let humanitiesPageBudget = 640;
  let generalReportBodyBudget = 650;
  let humanitiesPageBudgets = {};
  let generalReportPageBudgets = {};

  function getHumanitiesPageBudget(pageIndex = 0) {
    if (humanitiesPageBudgets[pageIndex] !== undefined) {
      return humanitiesPageBudgets[pageIndex];
    }
    return pageIndex === 0 ? humanitiesPageBudget : defaultHumanitiesPageBudget;
  }

  function setHumanitiesPageBudget(pageIndex, value) {
    humanitiesPageBudgets[pageIndex] = value;
    if (pageIndex === 0) {
      humanitiesPageBudget = value;
    }
  }

  function getGeneralReportPageBudget(pageIndex = 0) {
    if (generalReportPageBudgets[pageIndex] !== undefined) {
      return generalReportPageBudgets[pageIndex];
    }
    return pageIndex === 0 ? generalReportBodyBudget : defaultGeneralReportBodyBudget;
  }

  function setGeneralReportPageBudget(pageIndex, value) {
    generalReportPageBudgets[pageIndex] = value;
    if (pageIndex === 0) {
      generalReportBodyBudget = value;
    }
  }

  function resetReportBudgets() {
    defaultHumanitiesPageBudget = 640;
    defaultGeneralReportBodyBudget = 650;
    humanitiesPageBudget = 640;
    generalReportBodyBudget = 650;
    humanitiesPageBudgets = {};
    generalReportPageBudgets = {};
    resetVideoClassesLayoutState();
    verifiedOverflowSections.report = false;
  }

  function getActiveStreamReportPages(state) {
    const streamCfg = getActiveStreamConfig(state);
    if (!streamCfg) return null;
    const includeFarhangian = isFarhangianEnabled(state);
    const enabledGradeKeys = getEnabledStreamGradeKeys(streamCfg.key, state);
    const progress = (state.report && state.report[streamCfg.progressKey]) || streamCfg.getInitialProgress();
    return partitionReportByStream(streamCfg.key, progress, humanitiesPageBudget, includeFarhangian, enabledGradeKeys);
  }

  function seedReportKnownRowHeights(reportPages) {
    if (!reportPages) return;
    for (let i = 0; i < reportPages.length; i++) {
      const page = reportPages[i];
      if (!page || typeof page.querySelectorAll !== 'function') continue;
      const rows = page.querySelectorAll('tbody tr');
      for (let r = 0; r < rows.length; r++) {
        const h = rows[r].offsetHeight || 0;
        if (h > 0) rows[r]._knownRowH = h;
      }
    }
  }

  function checkAndFixReportDomOverflow(pass = 0, skipZoom = false) {
    if (isAdjustingReportDom) return false;
    if (typeof document === 'undefined') return false;
    const container = document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelectorAll !== 'function') return false;

    const reportPages = Array.from(container.querySelectorAll('.page-report'));
    if (!reportPages.length) return false;

    const previewWrapper = document.getElementById('preview-panel-wrapper');
    if (previewWrapper && (previewWrapper.offsetParent === null || previewWrapper.style.display === 'none')) {
      return false;
    }
    if (reportPages[0].offsetHeight === 0) return false;

    // مسیر سریع: اگر هیچ صفحه کارنامه‌ای سرریز ندارد، از محاسبه مجدد پارتیشن‌ها صرف‌نظر و ارتفاع سطرها را پیش‌ثبت کن
    let hasAnyOverflowingPage = false;
    for (let i = 0; i < reportPages.length; i++) {
      if (reportPages[i].scrollHeight > 797) {
        hasAnyOverflowingPage = true;
        break;
      }
    }
    if (!hasAnyOverflowingPage) {
      seedReportKnownRowHeights(reportPages);
      verifiedOverflowSections.report = true;
      return false;
    }

    const streamPages = getActiveStreamReportPages(appState);
    const isHum = Boolean(streamPages);
    const renderedStreamPages = isHum ? buildStreamReportPagesWithVideoClasses(appState, streamPages) : null;
    const generalPages = isHum ? null : partitionReportBooks((appState.report && appState.report.books) || [], generalReportBodyBudget);
    let anyBudgetChanged = false;
    let videoLayoutChanged = false;

    if (isVideoClassesEnabled(appState)) {
      const initialVideoBudget = videoClassesPageBudget;
      let targetVideoBudget = initialVideoBudget;
      reportPages.forEach((page, pageIdx) => {
        if (page.scrollHeight <= 797) return;
        const videoTable = page.querySelector('.video-classes-table');
        if (!videoTable) return;
        const isAttached = videoTable.getAttribute('data-video-attached') === 'true';
        if (isAttached) {
          const videoBlock = page.querySelector('.video-classes-block');
          const videoBlockH = videoBlock ? (videoBlock.offsetHeight + 12) : 0;
          const pageMeta = isHum ? streamPages[pageIdx] : null;
          const blockCount = pageMeta ? (pageMeta.grades.length + (pageMeta.hasFarhangian ? 1 : 0)) : 0;
          // اگر جداول دروس به تنهایی در صفحه سرریز دارند، ابتدا اجازه بده جدول دروس به صفحه ۴.۲ منتقل شود تا جدول کلاس‌ها نیز همراه آن در ۴.۲ قرار بگیرد
          if (videoBlockH > 0 && (page.scrollHeight - videoBlockH) > 797 && blockCount > 1) {
            return;
          }
          const overflow = page.scrollHeight - 794;
          const renderedPageMeta = renderedStreamPages ? renderedStreamPages[pageIdx] : null;
          const attachedRows = (renderedPageMeta && Array.isArray(renderedPageMeta.videoRows)) ? renderedPageMeta.videoRows : [];
          const lastPageBudget = getHumanitiesPageBudget(pageIdx);
          const estGradesH = pageMeta ? (Number(pageMeta.estHeight) || 0) : 0;
          const rawAvailable = Math.max(0, lastPageBudget - estGradesH - 16);
          const currentAvailable = Math.max(0, rawAvailable - attachedVideoBudgetShrink);
          const estVideoH = attachedRows.length > 0 ? estimateVideoClassesTableHeight(attachedRows) : 0;
          const baseAvailable = estVideoH > 0 ? Math.min(currentAvailable, estVideoH) : currentAvailable;
          const targetAvailable = baseAvailable - Math.max(30, overflow + 16);
          if (targetAvailable > 0 && (rawAvailable - targetAvailable) <= 640 && !forceVideoClassesNewPage) {
            attachedVideoBudgetShrink = Math.max(attachedVideoBudgetShrink + 1, rawAvailable - targetAvailable);
            videoLayoutChanged = true;
          } else if (!forceVideoClassesNewPage) {
            forceVideoClassesNewPage = true;
            videoLayoutChanged = true;
          }
        } else {
          const pageRowCount = page.querySelectorAll('.video-classes-table tbody tr').length;
          if (pageRowCount <= 1) return;
          const overflow = page.scrollHeight - 794;
          const pageMeta = renderedStreamPages ? renderedStreamPages[pageIdx] : null;
          const estPageH = (pageMeta && Array.isArray(pageMeta.videoRows) && pageMeta.videoRows.length === pageRowCount)
            ? estimateVideoClassesTableHeight(pageMeta.videoRows)
            : (58 + pageRowCount * 28);
          const baseBudget = Math.min(initialVideoBudget, estPageH);
          const candidateBudget = Math.max(80, baseBudget - Math.max(40, overflow + 20));
          if (candidateBudget < targetVideoBudget) {
            targetVideoBudget = candidateBudget;
          }
        }
      });
      if (targetVideoBudget < videoClassesPageBudget) {
        videoClassesPageBudget = targetVideoBudget;
        videoLayoutChanged = true;
      }
    }
    if (videoLayoutChanged) {
      anyBudgetChanged = true;
    }

    for (let i = 0; i < reportPages.length; i++) {
      const page = reportPages[i];
      const tableRows = page.querySelectorAll('tbody tr');
      if (videoLayoutChanged && page.querySelector('.video-classes-table')) {
        continue;
      }
      if (isHum) {
        const pageMeta = streamPages[i];
        const blockCount = pageMeta ? (pageMeta.grades.length + (pageMeta.hasFarhangian ? 1 : 0)) : 0;
        const currentBudget = getHumanitiesPageBudget(i);
        if (page.scrollHeight > 797 && blockCount > 1) {
          const videoBlock = page.querySelector('.video-classes-block');
          const videoBlockH = (videoBlock && page.querySelector('.video-classes-table[data-video-attached="true"]'))
            ? (videoBlock.offsetHeight + 12)
            : 0;
          const effectiveScrollH = videoBlockH > 0 ? Math.max(798, page.scrollHeight - videoBlockH) : page.scrollHeight;
          const overflow = effectiveScrollH - 794;
          const baseBudget = Math.min(currentBudget, pageMeta.estHeight);
          const nextBudget = Math.max(100, baseBudget - Math.max(30, overflow + 20));
          if (nextBudget < currentBudget) {
            setHumanitiesPageBudget(i, nextBudget);
            attachedVideoBudgetShrink = 0;
            forceVideoClassesNewPage = false;
            anyBudgetChanged = true;
          }
        }
      } else if (page.scrollHeight > 797 && tableRows.length > 1) {
        const overflow = page.scrollHeight - 794;
        const pageBooks = (generalPages && generalPages[i]) || [];
        const currentBudget = getGeneralReportPageBudget(i);
        const estHeight = estimateGeneralReportPageHeight(pageBooks);
        const baseBudget = estHeight > 0 ? Math.min(currentBudget, estHeight) : currentBudget;
        const nextBudget = Math.max(40, baseBudget - Math.max(30, overflow + 20));
        if (nextBudget < currentBudget) {
          setGeneralReportPageBudget(i, nextBudget);
          anyBudgetChanged = true;
        }
      }
    }

    if (anyBudgetChanged) {
      isAdjustingReportDom = true;
      try {
        const existingPages = Array.from(container.querySelectorAll('.page-report'));
        if (existingPages.length > 0) {
          const newHtml = renderReportPreviewPage(appState);
          const temp = document.createElement('div');
          temp.innerHTML = newHtml;
          const newPages = Array.from(temp.children);
          if (newPages.length > 0) {
            const firstExisting = existingPages[0];
            newPages.forEach(newPage => {
              container.insertBefore(newPage, firstExisting);
            });
            existingPages.forEach(el => el.remove());
            invalidatePreviewDomCache('report');
          }
        }
      } finally {
        isAdjustingReportDom = false;
      }

      if (pass < 6) {
        checkAndFixReportDomOverflow(pass + 1, true);
      } else {
        seedReportKnownRowHeights(Array.from(container.querySelectorAll('.page-report')));
      }
      verifiedOverflowSections.report = true;
      if (pass === 0 && !skipZoom) {
        setZoom(currentZoom);
      }
      return true;
    }
    seedReportKnownRowHeights(reportPages);
    verifiedOverflowSections.report = true;
    return false;
  }

  function checkAndFixAllDomOverflow(options = {}) {
    let changed = false;
    if (checkAndFixPlannerDomOverflow(0, null, null, true)) changed = true;
    if (checkAndFixStudentDomOverflow(0, null, true)) changed = true;
    if (checkAndFixReportDomOverflow(0, true)) changed = true;
    if (changed && !(options && options.skipZoom)) {
      setZoom(currentZoom);
    }
    return changed;
  }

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

  // کش سبک ارجاع گره‌های DOM پیش‌نمایش برای به‌روزرسانی O(1) هنگام تایپ
  const plannerPreviewCellCache = new Map();
  const reportPreviewCellCache = new Map();
  const previewMetaNodesCache = new Map();

  function invalidatePreviewDomCache(section = null) {
    previewMetaNodesCache.clear();
    if (!section || section === 'planner') {
      plannerPreviewCellCache.clear();
    }
    if (!section || section === 'report') {
      reportPreviewCellCache.clear();
    }
  }

  // هم‌جوش‌سازی به‌روزرسانی شبکه یادداشت‌های پرونده دانش‌آموز هنگام تایپ سریع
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
        const tr = container.querySelector(`.page-planner tbody tr[data-day="${dayKey}"]`);
        if (!tr) {
          needsPlannerOverflowFix = true;
          changedDays.push(dayKey);
          continue;
        }
        const rawOffsetH = tr.offsetHeight || 0;
        const minRowFloor = rowCount >= 10 ? 80 : 88;
        const domH = rawOffsetH > 0 ? Math.max(minRowFloor, Math.ceil(rawOffsetH)) : 0;
        const oldEntry = cachedMeasuredHeights[rowCount][dayKey];
        const oldH = (isPlainObject(oldEntry) && typeof oldEntry.height === 'number' && Number.isFinite(oldEntry.height))
          ? oldEntry.height
          : (typeof oldEntry === 'number' && Number.isFinite(oldEntry) ? oldEntry : 0);
        const heightChanged = domH <= 0 || oldH <= 0 || Math.abs(domH - oldH) >= 2;

        const page = tr.closest('.page-planner');
        let pageOverflowing = false;
        if (page) {
          const tbody = page.querySelector('tbody');
          const tbodyH = tbody ? Math.max(tbody.offsetHeight || 0, tbody.scrollHeight || 0) : 0;
          const tableWrapper = page.querySelector('.planner-table-wrapper');
          const tableWrapperH = tableWrapper ? Math.max(tableWrapper.offsetHeight || 0, tableWrapper.scrollHeight || 0) : 0;
          pageOverflowing = page.scrollHeight > 797 || tbodyH > 684 || tableWrapperH > 720;
        }

        if (pageOverflowing || heightChanged) {
          needsPlannerOverflowFix = true;
          changedDays.push(dayKey);
        } else {
          // ارتفاع سطر تغییری نکرده و سرریزی رخ نداده است؛ فقط امضای محتوا در کش به‌روز می‌شود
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
        if (pageOverflowing || heightChanged) {
          needsReportRepatch = true;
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

  // به‌روزرسانی مستقیم و فوری فیلدهای متنی جلد و مشخصات دانش‌آموز در پیش‌نمایش بدون بازسازی کل صفحات A4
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

  // به‌روزرسانی مستقیم شبکه یادداشت‌های پرونده دانش‌آموز هنگام تک‌صفحه‌ای بودن + بررسی سرریز در فریم بعد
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

  // به‌روزرسانی مستقیم جمله انگیزشی و گوینده روی جلد زمانی که ساختار کادر تغییر نمی‌کند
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

  // به‌روزرسانی مستقیم و فوری سلول ویرایش‌شده در پیش‌نمایش برنامه هفتگی + بررسی آنی سرریز در فریم بعد
  function patchPlannerPreviewCellDirect(dayKey, rowIdx, field, rawValue) {
    if (isPreviewHiddenForUpdates() || typeof document === 'undefined') return false;
    if (isPlannerCellSpecial(appState?.planner?.blocks?.[rowIdx]?.[dayKey])) return false;
    const container = document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelector !== 'function') return false;

    const cacheKey = `${dayKey}:${rowIdx}`;
    let entry = plannerPreviewCellCache.get(cacheKey);
    if (!entry || entry.container !== container || !entry.td || entry.td.isConnected === false) {
      const tr = container.querySelector(`.page-planner tbody tr[data-day="${dayKey}"]`);
      if (!tr) return false;
      const td = tr.querySelector(`td[data-row="${rowIdx}"]`);
      if (!td || td.hasAttribute('data-yalda-span') || td.hasAttribute('data-rest-span')) return false;
      entry = {
        container,
        tr,
        td,
        topicText: td.querySelector('.planner-topic-text'),
        topicInner: td.querySelector('.planner-topic-inner'),
        testBar: td.querySelector('.planner-test-bar'),
      };
      plannerPreviewCellCache.set(cacheKey, entry);
    }
    const { td } = entry;
    if (td.hasAttribute('data-yalda-span') || td.hasAttribute('data-rest-span')) {
      plannerPreviewCellCache.delete(cacheKey);
      return false;
    }

    let updated = false;
    if (field === 'topic') {
      const hasTopic = rawValue !== undefined && rawValue !== null && stripHighlightMarkup(rawValue).trim() !== '';
      const topicText = entry.topicText || td.querySelector('.planner-topic-text');
      const topicInner = entry.topicInner || td.querySelector('.planner-topic-inner');
      if (topicText) {
        const nextTitle = toPersianDigits(stripHighlightMarkup(rawValue || ''));
        if (topicText.getAttribute('title') !== nextTitle) {
          topicText.setAttribute('title', nextTitle);
        }
      }
      if (topicInner) {
        if (!hasTopic) {
          topicInner.innerHTML = '<span class="text-slate-300 font-normal text-[10px]">-</span>';
        } else if (!hasHighlightMarkup(rawValue) && rawValue.indexOf('\n') === -1 && rawValue.indexOf('\r') === -1) {
          topicInner.textContent = toPersianDigits(rawValue);
        } else {
          topicInner.innerHTML = renderPreviewHighlightedHtml(rawValue);
        }
        updated = true;
      }
    } else if (field === 'tests') {
      const testBar = entry.testBar || td.querySelector('.planner-test-bar');
      if (testBar) {
        const hasTests = rawValue !== undefined && rawValue !== null && stripHighlightMarkup(rawValue).trim() !== '';
        const existingBadge = hasTests ? testBar.querySelector('.planner-test-badge[title]') : null;
        const existingInner = existingBadge ? existingBadge.firstElementChild : null;
        if (hasTests && existingBadge && existingInner) {
          const plainTitle = toPersianDigits(stripHighlightMarkup(rawValue));
          if (existingBadge.getAttribute('title') !== plainTitle) {
            existingBadge.setAttribute('title', plainTitle);
          }
          if (!hasHighlightMarkup(rawValue) && rawValue.indexOf('\n') === -1 && rawValue.indexOf('\r') === -1) {
            existingInner.textContent = toPersianDigits(rawValue);
          } else {
            existingInner.innerHTML = renderPreviewHighlightedHtml(rawValue);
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
          const testBadgeClass = (isNight && hasTests)
            ? cfg.plannerNightTestBadge
            : (hasTests ? `border ${theme.testBadge} font-bold` : '');
          testBar.innerHTML = hasTests
            ? `<span class="planner-test-badge ${testBadgeClass} px-1.5 py-0.5 rounded w-full ${testFontSizeClass} shadow-2xs" title="${sanitizeHtml(toPersianDigits(stripHighlightMarkup(rawValue)))}"><span class="w-full text-center">${renderPreviewHighlightedHtml(rawValue)}</span></span>`
            : `<span class="planner-test-badge text-slate-300 font-bold w-full ${testFontSizeClass}">-</span>`;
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

  // به‌روزرسانی مستقیم و فوری سلول ویرایش‌شده در پیش‌نمایش کارنامه دروس + بررسی آنی سرریز در فریم بعد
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
    const cfg = getThemeConfig(themeName);
    const hasVal = Boolean(rawValue !== undefined && rawValue !== null && rawValue !== '' && stripHighlightMarkup(rawValue).trim() !== '');

    if (gradeKey === 'farhangian') {
      td.className = `py-2 px-1 text-center break-words whitespace-normal align-middle ${hasVal ? 'font-bold ' + cfg.humanitiesFarhangianCellActive + ' text-[11.5px]' : 'text-slate-300 font-normal'}`;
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
      td.className = `${cellPadCls} ${colWidth} text-center break-words whitespace-normal align-middle ${cellCls}`;
    }
    td.innerHTML = hasVal ? renderPreviewHighlightedHtml(rawValue) : '-';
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
    const rows = container.querySelectorAll(`.page-report tr[${rowAttr}]`);
    let targetRow = null;
    const idStr = String(rowId ?? '');
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].getAttribute(rowAttr) === idStr) {
        targetRow = rows[i];
        break;
      }
    }
    if (!targetRow || typeof targetRow.querySelector !== 'function') return false;
    const td = targetRow.querySelector(`td[data-field="${field}"]`);
    if (!td) return false;

    if (targetRow._prevDirectRowH === undefined) {
      targetRow._prevDirectRowH = (typeof targetRow._knownRowH === 'number' && targetRow._knownRowH > 0)
        ? targetRow._knownRowH
        : (targetRow.offsetHeight || 0);
    }

    const valStr = (rawValue !== undefined && rawValue !== null) ? String(rawValue) : '';
    const hasVal = Boolean(stripHighlightMarkup(valStr).trim());
    if (!hasVal) {
      td.textContent = '-';
    } else if (!hasHighlightMarkup(valStr) && (!convertNewlines || (valStr.indexOf('\n') === -1 && valStr.indexOf('\r') === -1))) {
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

  function patchPreviewPage(pageKey) {
    pendingPatchPages.delete(pageKey);
    invalidateOverflowVerification(pageKey);
    invalidatePreviewDomCache(pageKey);
    if (pageKey === 'planner') {
      pendingDirectPlannerDays.clear();
      pendingPlannerHeaderOverflowCheck = false;
    } else if (pageKey === 'student') {
      pendingDirectStudentOverflowCheck = false;
      cancelPendingStudentNotesDirectPatch();
    } else if (pageKey === 'report') {
      pendingDirectReportRows.forEach(tr => {
        if (tr) delete tr._prevDirectRowH;
      });
      pendingDirectReportRows.clear();
    }
    if (pendingPatchPages.size === 0 && !pendingPlannerHeaderOverflowCheck && !pendingDirectStudentOverflowCheck && !pendingStudentNotesDirectPatch && pendingDirectPlannerDays.size === 0 && pendingDirectReportRows.size === 0) {
      cancelScheduledPagePatch();
    }

    // هنگام مخفی بودن واقعی پنل پیش‌نمایش (موبایل یا تمام‌صفحه دسکتاپ)، بازسازی DOM به لحظه نمایش موکول می‌شود
    if (isPreviewDomHidden()) {
      previewIsDirty = true;
      if (pageKey === 'student') {
        updateDossierNotesCounter();
      }
      return;
    }

    const container = document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelectorAll !== 'function') return;

    // اگر کانتینر خالی باشد یا هنوز هیچ صفحه‌ای رندر نشده باشد، رندر کامل انجام می‌شود
    if (!container.querySelector('.a4-page')) {
      renderPreviewPages();
      return;
    }

    let newHtml = '';
    let selector = '';

    switch (pageKey) {
      case 'cover':
        newHtml = renderCoverPreviewPage(appState);
        selector = '.page-cover';
        break;
      case 'planner':
        newHtml = renderPlannerPreviewPage(appState);
        selector = '.page-planner';
        break;
      case 'student':
        newHtml = renderStudentPreviewPage(appState);
        selector = '.page-student';
        break;
      case 'report':
        newHtml = renderReportPreviewPage(appState);
        selector = '.page-report';
        break;
      default:
        renderPreviewPages();
        return;
    }

    const existingPages = Array.from(container.querySelectorAll(selector));
    const temp = document.createElement('div');
    temp.innerHTML = newHtml;
    const newPages = Array.from(temp.children);

    if (existingPages.length === 0) {
      if (newPages.length === 0) return;
      renderPreviewPages();
      return;
    }

    if (newPages.length === 0) {
      if (pageKey !== 'report') return;
      existingPages.forEach(el => el.remove());
    } else {
      const firstExisting = existingPages[0];
      newPages.forEach(newPage => {
        container.insertBefore(newPage, firstExisting);
      });
      existingPages.forEach(el => el.remove());
    }

    // بررسی سرریز DOM بر اساس رندر واقعی در مرورگر (تنظیم زوم به صورت واحد در انتها انجام می‌شود)
    let overflowChangedDom = false;
    if (pageKey === 'planner') {
      overflowChangedDom = checkAndFixPlannerDomOverflow(0, null, null, true);
    } else if (pageKey === 'student') {
      overflowChangedDom = checkAndFixStudentDomOverflow(0, null, true);
    } else if (pageKey === 'report') {
      overflowChangedDom = checkAndFixReportDomOverflow(0, true);
    }

    if (isPreviewDomHidden()) {
      previewIsDirty = true;
    }

    // در صورت تغییر در تعداد صفحات (شکست یا الحاق صفحات ادامه‌دار) یا تغییر DOM توسط سرریز، مقیاس زوم به‌روز می‌شود
    const currentPages = Array.from(container.querySelectorAll(selector));
    if (overflowChangedDom || newPages.length !== existingPages.length || currentPages.length !== existingPages.length) {
      setZoom(currentZoom);
    }
    if (pageKey === 'student') {
      updateDossierNotesCounter();
    }
  }

  function requestPagePatch(pageKey, options = {}) {
    pendingPatchPages.add(pageKey);

    if (isPreviewHiddenForUpdates()) {
      // هنگام ویرایش در نمای موبایل یا حالت تمام‌صفحه دسکتاپ، پیش‌نمایش مخفی است؛ رندر تا نمایش مجدد به تعویق می‌افتد
      previewIsDirty = true;
      cancelScheduledPagePatch();
      return;
    }

    const immediate = Boolean(options && options.immediate);
    const delayMs = (options && typeof options.delay === 'number') ? options.delay : DEFAULT_PATCH_THROTTLE_MS;

    const scheduleRafFlush = () => {
      if (patchRafId) return;
      const executeBatch = () => {
        patchRafId = null;
        patchBurstDeadline = 0;
        if (patchDebounceTimer) {
          clearTimeout(patchDebounceTimer);
          patchDebounceTimer = null;
        }
        if (pendingPatchPages.size === 0) return;
        const pagesToPatch = Array.from(pendingPatchPages);
        pendingPatchPages.clear();
        for (const key of pagesToPatch) {
          patchPreviewPage(key);
        }
      };
      if (typeof requestAnimationFrame === 'function') {
        patchRafId = requestAnimationFrame(executeBatch);
      } else {
        patchRafId = setTimeout(executeBatch, 16);
      }
    };

    if (immediate || delayMs <= 0) {
      if (patchDebounceTimer) {
        clearTimeout(patchDebounceTimer);
        patchDebounceTimer = null;
      }
      patchBurstDeadline = 0;
      scheduleRafFlush();
      return;
    }

    // تاخیر محدودشده (Throttled Debounce) تا هنگام تایپ پیوسته نیز بررسی سرریز و پیش‌نمایش هرگز متوقف نشود
    const now = Date.now();
    if (!patchBurstDeadline) {
      patchBurstDeadline = now + delayMs;
    }
    const remainingMs = Math.max(0, patchBurstDeadline - now);
    if (remainingMs === 0) {
      if (patchDebounceTimer) {
        clearTimeout(patchDebounceTimer);
        patchDebounceTimer = null;
      }
      patchBurstDeadline = 0;
      scheduleRafFlush();
      return;
    }

    if (patchDebounceTimer) {
      clearTimeout(patchDebounceTimer);
    }
    patchDebounceTimer = setTimeout(() => {
      patchDebounceTimer = null;
      patchBurstDeadline = 0;
      scheduleRafFlush();
    }, remainingMs);
  }

  function renderPreviewPages() {
    cancelScheduledPagePatch();
    invalidateOverflowVerification();
    invalidatePreviewDomCache();
    previewIsDirty = false;
    pendingPatchPages.clear();
    const container = document.getElementById('pdf-pages-wrapper');
    if (!container || typeof container.querySelectorAll !== 'function') return;

    const themeName = normalizeThemeName(appState.meta && appState.meta.theme);
    syncHighlightThemeAttribute(themeName);
    container.setAttribute('data-theme', themeName);
    container.classList.remove('theme-navy', 'theme-pink', 'theme-autumn', 'theme-winter');
    container.classList.add(`theme-${themeName}`);

    // در نمای ویرایش موبایل یا تمام‌صفحه دسکتاپ، رندر صفحات مخفی A4 به زمان نمایش پیش‌نمایش یا چاپ موکول می‌شود
    if (isPreviewDomHidden()) {
      previewIsDirty = true;
      return;
    }

    container.innerHTML = `
      ${renderCoverPreviewPage(appState)}
      ${renderPlannerPreviewPage(appState)}
      ${renderStudentPreviewPage(appState)}
      ${renderReportPreviewPage(appState)}
    `;
    checkAndFixAllDomOverflow({ skipZoom: true });
    setZoom(currentZoom);
  }

